import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Coins,
  CreditCard,
  ShieldCheck,
} from 'lucide-react';
import {
  MARKETPLACE_CONFIG,
  PAYMENT_METHODS,
} from '../config/marketplaceConfig';
import { useAuth } from '../contexts/AuthContext';
import {
  calculateCartTotals,
  CartItemWithProduct,
  MetodePembayaran,
  submitCheckoutAtomic,
} from '../services/cartCheckoutService';
import { formatRupiah } from '../services/catalogService';
import {
  calculateCoinRedemption,
  fetchUserCoinBalance,
} from '../services/coinService';
import { payOrderSimulation } from '../services/orderLifecycleService';
import { OrderDoc } from '../types/database';

interface CheckoutPageProps {
  items: CartItemWithProduct[];
  checkoutMode?: 'cart' | 'direct';
  onBackToCart: () => void;
  onBackFromDirect?: () => void;
  onCartUpdated: () => void;
  onNavigateAccount: () => void;
}

function formatCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.floor(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Halaman Checkout: form nama & alamat pengiriman, rincian biaya (harga + ongkir),
 * pilihan pembayaran simulasi, Escrow Guarantee, dan tombol Bayar Sekarang (menunggu_bayar).
 */
export const CheckoutPage: React.FC<CheckoutPageProps> = ({
  items,
  checkoutMode = 'cart',
  onBackToCart,
  onBackFromDirect,
  onCartUpdated,
  onNavigateAccount,
}) => {
  const { user } = useAuth();
  const [namaPenerima, setNamaPenerima] = useState(user?.nama || '');
  const [alamatPengiriman, setAlamatPengiriman] = useState('');
  const [metodePembayaran, setMetodePembayaran] =
    useState<MetodePembayaran>('QRIS');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdOrders, setCreatedOrders] = useState<OrderDoc[] | null>(null);
  const [payingSimulation, setPayingSimulation] = useState(false);
  const [paymentSimError, setPaymentSimError] = useState<string | null>(null);
  const [paymentSimSuccess, setPaymentSimSuccess] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [coinBalance, setCoinBalance] = useState(0);
  const [loadingCoins, setLoadingCoins] = useState(false);
  const [useCoins, setUseCoins] = useState(false);
  const [appliedRedemption, setAppliedRedemption] = useState<{
    coinsUsed: number;
    discountRp: number;
  } | null>(null);

  useEffect(() => {
    if (user && !namaPenerima) {
      setNamaPenerima(user.nama);
    }
  }, [user, namaPenerima]);

  useEffect(() => {
    let active = true;
    if (!user?.id) {
      setCoinBalance(0);
      return;
    }
    setLoadingCoins(true);
    fetchUserCoinBalance(user.id)
      .then((bal) => {
        if (active) setCoinBalance(bal);
      })
      .finally(() => {
        if (active) setLoadingCoins(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  useEffect(() => {
    if (createdOrders || items.length === 0) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [createdOrders, items.length]);

  const shortestExpiryMs = items.reduce(
    (min, it) => Math.min(min, it.expiresAtMs),
    Infinity
  );
  const remainingMs =
    shortestExpiryMs === Infinity ? 0 : Math.max(0, shortestExpiryMs - nowMs);
  const isExpired = items.length > 0 && remainingMs <= 0;

  const totals = calculateCartTotals(items);
  const coinCalc = calculateCoinRedemption({
    balance: coinBalance,
    itemSubtotal: totals.subtotal,
  });
  const isRedeemingCoins = useCoins && coinCalc.coinsUsed > 0;
  const activeCoinDiscount = isRedeemingCoins ? coinCalc.discountRp : 0;
  const netGrandTotal = Math.max(0, totals.grandTotal - activeCoinDiscount);

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    setErrorMsg(null);
    if (isExpired) {
      setErrorMsg(
        checkoutMode === 'direct'
          ? 'Waktu reservasi 15 menit telah habis. Kembali ke Detail Produk untuk mereservasi ulang.'
          : 'Waktu reservasi 15 menit telah habis. Kembali ke Keranjang untuk mereservasi ulang.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const redeemNow = isRedeemingCoins;
      const orders = await submitCheckoutAtomic({
        buyerUid: user.id,
        items,
        namaPenerima,
        alamatPengiriman,
        metodePembayaran,
        useCoins: redeemNow,
      });
      setAppliedRedemption(
        redeemNow
          ? {
              coinsUsed: coinCalc.coinsUsed,
              discountRp: coinCalc.discountRp,
            }
          : null
      );
      setCreatedOrders(orders);
      onCartUpdated();
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : '';
      const isTechnicalOrJson =
        !rawMessage ||
        rawMessage.trim().startsWith('{') ||
        rawMessage.toLowerCase().includes('permission') ||
        rawMessage.toLowerCase().includes('insufficient') ||
        rawMessage.toLowerCase().includes('authinfo');

      if (isTechnicalOrJson) {
        console.error('Checkout error detail:', err);
        setErrorMsg(
          'Terjadi kendala saat membuat pesanan. Silakan coba lagi.'
        );
      } else {
        setErrorMsg(rawMessage);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handlePaySimulationNow = async () => {
    if (!user || !createdOrders || createdOrders.length === 0) return;
    setPayingSimulation(true);
    setPaymentSimError(null);
    try {
      for (const ord of createdOrders) {
        if (ord.status_pesanan === 'menunggu_bayar') {
          await payOrderSimulation({
            buyerUid: user.id,
            orderId: ord.id,
          });
        }
      }
      setCreatedOrders((prev) =>
        prev
          ? prev.map((ord) => ({ ...ord, status_pesanan: 'dibayar' }))
          : prev
      );
      setPaymentSimSuccess(true);
      onCartUpdated();
    } catch (err) {
      setPaymentSimError(
        err instanceof Error
          ? err.message
          : 'Gagal menyelesaikan pembayaran simulasi.'
      );
    } finally {
      setPayingSimulation(false);
    }
  };

  if (createdOrders) {
    const totalOriginal = createdOrders.reduce(
      (sum, o) => sum + o.harga + o.ongkir,
      0
    );
    const diskonKoin = appliedRedemption?.discountRp ?? 0;
    const totalTagihan = Math.max(0, totalOriginal - diskonKoin);

    return (
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <div className="max-w-2xl border border-[#E2D8C8] bg-[#FAF6EE] p-8 sm:p-10 space-y-6">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-[#8B1E24] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-xs tracking-wider uppercase text-[#615751]">
                {paymentSimSuccess
                  ? 'Pembayaran Simulasi Berhasil'
                  : 'Pesanan Berhasil Dibuat'}
              </p>
              <h1 className="font-display text-3xl text-[#2C2623]">
                {paymentSimSuccess
                  ? 'Dana Ditahan Aman di Escrow'
                  : 'Menunggu Pembayaran Simulasi'}
              </h1>
            </div>
          </div>

          <p className="text-sm text-[#615751] leading-relaxed">
            {paymentSimSuccess ? (
              <>
                Pembayaran simulasi telah dikonfirmasi. Status pesanan berubah menjadi{' '}
                <span className="font-semibold text-[#8B1E24]">dibayar</span>, dana ditahan di{' '}
                <span className="font-semibold text-[#2C2623]">escrow</span>, dan produk ditandai{' '}
                <span className="font-semibold text-[#2C2623]">terjual</span>. Penjual kini dapat menginput nomor resi pengiriman.
              </>
            ) : (
              <>
                Pesanan Anda telah tercatat di database dengan status{' '}
                <span className="font-semibold text-[#8B1E24]">menunggu_bayar</span>.
                Klik tombol simulasi di bawah untuk langsung membayar dan menahan dana di escrow, atau bayar nanti dari menu Pesanan Saya.
              </>
            )}
          </p>

          {paymentSimError && (
            <div
              role="alert"
              className="border border-[#8B1E24] bg-[#F5F0E6] p-3.5 text-sm text-[#8B1E24]"
            >
              {paymentSimError}
            </div>
          )}

          <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-4 space-y-2 text-sm">
            {createdOrders.map((ord) => (
              <div
                key={ord.id}
                className="flex items-center justify-between gap-4 border-b border-[#E2D8C8] last:border-b-0 pb-2 last:pb-0"
              >
                <span className="text-[#2C2623]">
                  {ord.id} · {ord.status_pesanan}
                </span>
                <span className="font-medium text-[#2C2623] tabular-nums">
                  {formatRupiah(ord.harga + ord.ongkir)}
                </span>
              </div>
            ))}
            {diskonKoin > 0 && appliedRedemption && (
              <div className="pt-2 border-t border-[#E2D8C8] flex items-center justify-between text-[#8B1E24] font-medium">
                <span>
                  Diskon Koin ({appliedRedemption.coinsUsed} koin · ditanggung platform)
                </span>
                <span className="tabular-nums">-{formatRupiah(diskonKoin)}</span>
              </div>
            )}
            <div className="pt-2 border-t border-[#E2D8C8] flex items-center justify-between font-semibold">
              <span>Total Tagihan ({metodePembayaran})</span>
              <span className="text-[#8B1E24] tabular-nums">
                {formatRupiah(totalTagihan)}
              </span>
            </div>
            {diskonKoin > 0 && (
              <p className="text-[11px] text-[#615751] pt-1">
                Nilai escrow, komisi 16%, dan pendapatan penjual tetap dihitung dari harga barang asli ({formatRupiah(totalOriginal)} termasuk ongkir).
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {!paymentSimSuccess && (
              <button
                type="button"
                disabled={payingSimulation}
                onClick={handlePaySimulationNow}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <CreditCard className="w-4 h-4" />
                <span>
                  {payingSimulation
                    ? 'Memproses Pembayaran...'
                    : 'Bayar Simulasi Sekarang'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onNavigateAccount}
              className={`px-6 py-3 text-sm font-medium transition-colors cursor-pointer ${
                paymentSimSuccess
                  ? 'bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B]'
                  : 'border border-[#2C2623] text-[#2C2623] hover:bg-[#2C2623] hover:text-[#F5F0E6]'
              }`}
            >
              Lihat Pesanan di Akun Saya
            </button>
            {!paymentSimSuccess && (
              <button
                type="button"
                onClick={onBackToCart}
                className="px-5 py-3 text-sm font-medium border border-[#E2D8C8] text-[#2C2623] hover:border-[#2C2623] transition-colors cursor-pointer"
              >
                Kembali ke Keranjang
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E2D8C8] pb-6">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={
              checkoutMode === 'direct' && onBackFromDirect
                ? onBackFromDirect
                : onBackToCart
            }
            className="inline-flex items-center gap-2 text-xs font-medium text-[#615751] hover:text-[#2C2623] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>
              {checkoutMode === 'direct'
                ? 'Kembali ke Detail Produk'
                : 'Kembali ke Keranjang'}
            </span>
          </button>
          <h1 className="font-display text-3xl sm:text-4xl text-[#2C2623]">
            Checkout Pesanan
          </h1>
        </div>

        <div className="inline-flex items-center gap-2 border border-[#E2D8C8] bg-[#FAF6EE] px-4 py-2 text-xs font-medium text-[#2C2623] tabular-nums self-start sm:self-auto">
          <Clock className="w-4 h-4 text-[#8B1E24]" />
          <span>
            {isExpired
              ? 'Reservasi habis'
              : `Sisa waktu reservasi: ${formatCountdown(remainingMs)}`}
          </span>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="border border-[#8B1E24] bg-[#FAF6EE] p-4 text-sm text-[#8B1E24]"
        >
          {errorMsg}
        </div>
      )}

      <form
        onSubmit={handlePlaceOrder}
        className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
      >
        {/* Kiri: Alamat & Metode Pembayaran */}
        <div className="lg:col-span-7 space-y-6">
          <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-6 space-y-4">
            <h2 className="font-display text-2xl text-[#2C2623]">
              Informasi Pengiriman
            </h2>

            <div className="space-y-1.5">
              <label
                htmlFor="chk-nama"
                className="block text-xs font-medium text-[#2C2623]"
              >
                Nama Penerima
              </label>
              <input
                id="chk-nama"
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={namaPenerima}
                onChange={(e) => setNamaPenerima(e.target.value)}
                placeholder="Nama lengkap penerima"
                className="w-full px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="chk-alamat"
                className="block text-xs font-medium text-[#2C2623]"
              >
                Alamat Pengiriman Lengkap
              </label>
              <textarea
                id="chk-alamat"
                required
                minLength={10}
                maxLength={400}
                rows={3}
                value={alamatPengiriman}
                onChange={(e) => setAlamatPengiriman(e.target.value)}
                placeholder="Nama jalan, nomor rumah, kecamatan, kota, dan kode pos"
                className="w-full px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
              />
            </div>
          </div>

          <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-6 space-y-4">
            <h2 className="font-display text-2xl text-[#2C2623]">
              Pilihan Pembayaran (Simulasi)
            </h2>

            <div className="space-y-3">
              {PAYMENT_METHODS.map((method) => {
                const selected = metodePembayaran === method.id;
                return (
                  <label
                    key={method.id}
                    className={`flex items-start gap-3 p-4 border cursor-pointer transition-colors ${
                      selected
                        ? 'border-[#8B1E24] bg-[#F5F0E6]'
                        : 'border-[#E2D8C8] bg-transparent hover:border-[#2C2623]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="metode_pembayaran"
                      value={method.id}
                      checked={selected}
                      onChange={() => setMetodePembayaran(method.id)}
                      className="mt-1 accent-[#8B1E24]"
                    />
                    <div>
                      <p className="text-sm font-semibold text-[#2C2623]">
                        {method.label}
                      </p>
                      <p className="text-xs text-[#615751]">
                        {method.description}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Escrow Guarantee */}
          <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-6 flex items-start gap-4">
            <ShieldCheck className="w-6 h-6 text-[#8B1E24] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="font-display text-lg text-[#2C2623]">
                Escrow Guarantee
              </h3>
              <p className="text-xs sm:text-sm text-[#615751] leading-relaxed">
                Dana simulasi Anda ditahan oleh loopstyle sampai barang tiba dan Anda mengonfirmasi sesuai deskripsi. Setelah barang sampai, Anda memiliki waktu 2 hari (48 jam) untuk memeriksa barang; jika tidak ada konfirmasi atau keluhan setelah 2 hari, pembeli dianggap puas dan dana otomatis dicairkan ke penjual (dipotong komisi 16% dari harga barang, belum termasuk ongkir).
              </p>
            </div>
          </div>
        </div>

        {/* Kanan: Ringkasan Pesanan & Rincian Biaya */}
        <aside className="lg:col-span-5 border border-[#E2D8C8] bg-[#FAF6EE] p-6 space-y-5">
          <h2 className="font-display text-2xl text-[#2C2623]">
            Ringkasan Pesanan
          </h2>

          <ul className="divide-y divide-[#E2D8C8] text-sm">
            {items.map((item) => (
              <li
                key={item.cartId}
                className="py-3 flex items-start justify-between gap-4"
              >
                <div className="min-w-0">
                  <p className="font-medium text-[#2C2623] truncate">
                    {item.product.judul}
                  </p>
                  <p className="text-xs text-[#615751]">
                    Penjual: {item.product.id_penjual}
                  </p>
                </div>
                <span className="font-medium text-[#2C2623] tabular-nums shrink-0">
                  {formatRupiah(item.product.harga)}
                </span>
              </li>
            ))}
          </ul>

          {/* Toggle Pakai Koin */}
          <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-4 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Coins className="w-4 h-4 text-[#8B1E24] shrink-0" />
                <span className="text-sm font-semibold text-[#2C2623]">
                  Pakai Koin
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isRedeemingCoins}
                aria-label="Pakai Koin saat checkout"
                disabled={loadingCoins || coinCalc.coinsUsed <= 0}
                onClick={() => setUseCoins((prev) => !prev)}
                className={`relative inline-flex items-center w-11 h-6 border transition-colors shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  isRedeemingCoins
                    ? 'bg-[#8B1E24] border-[#8B1E24]'
                    : 'bg-[#E2D8C8] border-[#C9BCAA]'
                }`}
              >
                <span
                  className={`inline-block w-4 h-4 bg-[#FAF6EE] transition-transform ${
                    isRedeemingCoins ? 'translate-x-5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
            <p className="text-xs text-[#615751] leading-relaxed">
              Saldo Anda:{' '}
              <span className="font-medium text-[#2C2623] tabular-nums">
                {loadingCoins ? '...' : `${coinBalance} koin`}
              </span>{' '}
              · 100 koin = Rp 10.000 (maks. 10% dari harga barang).
            </p>
            {coinCalc.coinsUsed > 0 ? (
              <p className="text-xs text-[#8B1E24] font-medium tabular-nums">
                {isRedeemingCoins
                  ? `Menukar ${coinCalc.coinsUsed} koin untuk diskon ${formatRupiah(coinCalc.discountRp)}.`
                  : `Dapat ditukar hingga ${coinCalc.coinsUsed} koin (-${formatRupiah(coinCalc.discountRp)}).`}
              </p>
            ) : (
              !loadingCoins && (
                <p className="text-[11px] text-[#615751]">
                  Saldo koin belum tersedia atau belum mencukupi untuk ditukar pada pesanan ini.
                </p>
              )
            )}
          </div>

          <div className="space-y-2.5 text-sm border-t border-b border-[#E2D8C8] py-4">
            <div className="flex items-center justify-between gap-4">
              <span className="text-[#615751]">Subtotal Harga</span>
              <span className="text-[#2C2623] tabular-nums">
                {formatRupiah(totals.subtotal)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-[#615751]">
                Ongkir Simulasi ({totals.sellerCount} penjual ×{' '}
                {formatRupiah(MARKETPLACE_CONFIG.ONGKIR_PER_PENJUAL_RP)})
              </span>
              <span className="text-[#2C2623] tabular-nums">
                {formatRupiah(totals.shippingTotal)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-[#615751]">Biaya Layanan</span>
              <span className="text-[#2C2623]">Rp 0</span>
            </div>
            {activeCoinDiscount > 0 && (
              <div className="flex items-center justify-between gap-4">
                <span className="text-[#8B1E24] font-medium">
                  Diskon Koin ({coinCalc.coinsUsed} koin)
                </span>
                <span className="text-[#8B1E24] font-medium tabular-nums">
                  -{formatRupiah(activeCoinDiscount)}
                </span>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-4">
              <span className="text-base font-semibold text-[#2C2623]">
                Total Pembayaran
              </span>
              <span className="text-2xl font-semibold text-[#8B1E24] tabular-nums">
                {formatRupiah(netGrandTotal)}
              </span>
            </div>
            {activeCoinDiscount > 0 && (
              <p className="text-[11px] text-[#615751] leading-relaxed">
                Diskon koin ditanggung platform. Dana escrow, komisi 16%, dan hak penjual tetap dihitung dari harga barang asli.
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting || isExpired || items.length === 0}
            className="w-full py-3.5 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 transition-colors cursor-pointer"
          >
            {submitting ? 'Membuat Pesanan...' : 'Bayar Sekarang'}
          </button>
        </aside>
      </form>
    </section>
  );
};
