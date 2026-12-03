import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Clock, ShoppingBag, Trash2 } from 'lucide-react';
import { ProductVisual } from '../components/ProductVisual';
import { MARKETPLACE_CONFIG } from '../config/marketplaceConfig';
import { useAuth } from '../contexts/AuthContext';
import {
  calculateCartTotals,
  CartItemWithProduct,
  fetchAndCleanUserCart,
  releaseCartReservation,
} from '../services/cartCheckoutService';
import { formatRupiah } from '../services/catalogService';

interface CartPageProps {
  onRequireAuth: () => void;
  onExplore: () => void;
  onProceedToCheckout: (items: CartItemWithProduct[]) => void;
  onCartCountChange: (count: number) => void;
}

function formatCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.floor(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Halaman Keranjang: menampilkan item yang direservasi (15 menit),
 * hitung mundur real-time, subtotal, dan tarif ongkir Rp 15.000 per penjual.
 */
export const CartPage: React.FC<CartPageProps> = ({
  onRequireAuth,
  onExplore,
  onProceedToCheckout,
  onCartCountChange,
}) => {
  const { user, authLoading } = useAuth();
  const [items, setItems] = useState<CartItemWithProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const releasingExpiredRef = useRef<Set<string>>(new Set());

  const loadCart = useCallback(async () => {
    if (!user) {
      setItems([]);
      onCartCountChange(0);
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const result = await fetchAndCleanUserCart(user.id);
      setItems(result.items);
      onCartCountChange(result.items.length);
      if (result.expiredTitles.length > 0) {
        setNoticeMsg(
          `Waktu reservasi 15 menit berakhir untuk: ${result.expiredTitles.join(', ')}. Status produk kembali aktif.`
        );
      }
    } catch {
      setErrorMsg('Gagal memuat isi keranjang dari database.');
    } finally {
      setLoading(false);
    }
  }, [user, onCartCountChange]);

  useEffect(() => {
    loadCart();
  }, [loadCart]);

  // Timer hitung mundur tiap detik & pelepas otomatis saat waktu reservasi habis
  useEffect(() => {
    if (!user || items.length === 0) return;

    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);

      const expiredItems = items.filter(
        (it) =>
          it.expiresAtMs <= current &&
          !releasingExpiredRef.current.has(it.product.id)
      );

      if (expiredItems.length > 0) {
        expiredItems.forEach(async (exp) => {
          releasingExpiredRef.current.add(exp.product.id);
          try {
            await releaseCartReservation(
              user.id,
              exp.product.id,
              'Reservasi keranjang kedaluwarsa (15 menit)'
            );
            setItems((prev) => {
              const next = prev.filter((p) => p.product.id !== exp.product.id);
              onCartCountChange(next.length);
              return next;
            });
            setNoticeMsg(
              `Waktu reservasi 15 menit untuk "${exp.product.judul}" telah habis. Produk kembali berstatus aktif.`
            );
          } catch {
            // Abaikan error pelepasan latar belakang agar tidak mengganggu timer
          } finally {
            releasingExpiredRef.current.delete(exp.product.id);
          }
        });
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [user, items, onCartCountChange]);

  const handleRemoveItem = async (item: CartItemWithProduct) => {
    if (!user) return;
    setRemovingId(item.product.id);
    setErrorMsg(null);
    try {
      await releaseCartReservation(
        user.id,
        item.product.id,
        'Hapus item dari keranjang'
      );
      setItems((prev) => {
        const next = prev.filter((p) => p.product.id !== item.product.id);
        onCartCountChange(next.length);
        return next;
      });
      setNoticeMsg(
        `"${item.product.judul}" dihapus dari keranjang dan kembali berstatus aktif.`
      );
    } catch {
      setErrorMsg('Gagal menghapus produk dari keranjang.');
    } finally {
      setRemovingId(null);
    }
  };

  if (authLoading) {
    return (
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-16">
        <p className="text-sm text-[#615751]">Memuat keranjang...</p>
      </section>
    );
  }

  if (!user) {
    return (
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-16">
        <div className="max-w-xl border border-[#E2D8C8] bg-[#FAF6EE] p-8 sm:p-10 space-y-5">
          <h1 className="font-display text-3xl text-[#2C2623]">Keranjang</h1>
          <p className="text-sm text-[#615751] leading-relaxed">
            Silakan masuk terlebih dahulu untuk mereservasi barang ke keranjang. Setiap barang preloved hanya tersedia 1 stok dan direservasi selama 15 menit.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="px-6 py-3 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] transition-colors cursor-pointer"
          >
            Masuk atau Daftar Akun
          </button>
        </div>
      </section>
    );
  }

  const totals = calculateCartTotals(items);

  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-8">
      <div className="border-b border-[#E2D8C8] pb-6 space-y-1.5">
        <p className="text-xs tracking-wider uppercase text-[#615751]">
          Reservasi Stok Sementara
        </p>
        <h1 className="font-display text-3xl sm:text-4xl text-[#2C2623]">
          Keranjang Belanja ({items.length})
        </h1>
        <p className="text-sm text-[#615751]">
          Barang di keranjang berstatus <span className="font-medium text-[#2C2623]">direservasi</span> selama {MARKETPLACE_CONFIG.DURASI_RESERVASI_MENIT} menit agar tidak dibeli orang lain.
        </p>
      </div>

      {noticeMsg && (
        <div className="border border-[#2C2623] bg-[#FAF6EE] p-4 text-sm text-[#2C2623]">
          {noticeMsg}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="border border-[#8B1E24] bg-[#FAF6EE] p-4 text-sm text-[#8B1E24]"
        >
          {errorMsg}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-[#615751]">Memuat item keranjang...</p>
      ) : items.length === 0 ? (
        <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-10 text-center space-y-4">
          <ShoppingBag className="w-8 h-8 text-[#8B1E24] mx-auto" />
          <h2 className="font-display text-2xl text-[#2C2623]">
            Keranjang Anda masih kosong
          </h2>
          <p className="text-sm text-[#615751]">
            Jelajahi koleksi terkurasi kami dan reservasi item pilihan Anda.
          </p>
          <button
            type="button"
            onClick={onExplore}
            className="px-6 py-3 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] transition-colors cursor-pointer"
          >
            Jelajahi Koleksi
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Daftar Item Keranjang */}
          <div className="lg:col-span-8 space-y-4">
            {items.map((item) => {
              const remainingMs = Math.max(0, item.expiresAtMs - nowMs);
              const isBusy = removingId === item.product.id;

              return (
                <article
                  key={item.cartId}
                  className="border border-[#E2D8C8] bg-[#FAF6EE] p-4 sm:p-5 flex flex-col sm:flex-row gap-5 items-start"
                >
                  <div className="w-full sm:w-36 shrink-0 border border-[#E2D8C8] overflow-hidden">
                    <ProductVisual
                      foto={item.product.foto[0] || 'svg:scarf'}
                      judul={item.product.judul}
                      kategori={item.product.kategori}
                    />
                  </div>

                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="text-xs text-[#615751] flex flex-wrap items-center gap-2">
                      <span>{item.product.kategori}</span>
                      <span aria-hidden="true">·</span>
                      <span>Kondisi {item.product.kondisi}/10</span>
                      <span aria-hidden="true">·</span>
                      <span>Penjual: {item.product.id_penjual}</span>
                    </div>

                    <h2 className="font-display text-xl text-[#2C2623]">
                      {item.product.judul}
                    </h2>

                    <p className="text-lg font-semibold text-[#8B1E24] tabular-nums">
                      {formatRupiah(item.product.harga)}
                    </p>

                    <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2C2623] tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-[#8B1E24]" />
                        <span>
                          Sisa waktu reservasi: {formatCountdown(remainingMs)}
                        </span>
                      </span>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRemoveItem(item)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8B1E24] hover:underline disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{isBusy ? 'Menghapus...' : 'Hapus'}</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Ringkasan Subtotal & Ongkir */}
          <aside className="lg:col-span-4 border border-[#E2D8C8] bg-[#FAF6EE] p-6 space-y-5">
            <h2 className="font-display text-2xl text-[#2C2623]">
              Ringkasan Keranjang
            </h2>

            <div className="space-y-2.5 text-sm border-t border-b border-[#E2D8C8] py-4">
              <div className="flex items-center justify-between gap-4">
                <span className="text-[#615751]">
                  Subtotal ({items.length} barang)
                </span>
                <span className="font-medium text-[#2C2623] tabular-nums">
                  {formatRupiah(totals.subtotal)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-[#615751]">
                  Ongkir Simulasi ({totals.sellerCount} penjual ×{' '}
                  {formatRupiah(MARKETPLACE_CONFIG.ONGKIR_PER_PENJUAL_RP)})
                </span>
                <span className="font-medium text-[#2C2623] tabular-nums">
                  {formatRupiah(totals.shippingTotal)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-[#615751]">Biaya Layanan</span>
                <span className="font-medium text-[#2C2623]">Rp 0</span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <span className="text-sm font-semibold text-[#2C2623]">
                Total Estimasi
              </span>
              <span className="text-xl font-semibold text-[#8B1E24] tabular-nums">
                {formatRupiah(totals.grandTotal)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => onProceedToCheckout(items)}
              className="w-full py-3 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] transition-colors cursor-pointer"
            >
              Lanjut ke Checkout
            </button>
          </aside>
        </div>
      )}
    </section>
  );
};
