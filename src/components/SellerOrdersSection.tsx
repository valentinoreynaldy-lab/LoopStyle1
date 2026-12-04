import React, { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Send,
  Star,
  Truck,
} from 'lucide-react';
import { formatRupiah } from '../services/catalogService';
import {
  EnrichedUserOrder,
  shipOrderBySeller,
} from '../services/orderLifecycleService';
import { isSafeImageSrc } from '../utils/sanitize';

interface SellerOrdersSectionProps {
  sellerUid: string;
  orders: EnrichedUserOrder[];
  loading: boolean;
  onOrderUpdated: () => void | Promise<void>;
}

const COURIER_OPTIONS = [
  'JNE',
  'J&T Express',
  'SiCepat',
  'AnterAja',
  'Pos Indonesia',
] as const;

const PAID_OR_LATER = new Set([
  'dibayar',
  'dikirim',
  'diterima',
  'selesai',
  'sengketa',
  'refund',
]);

function formatOrderTime(ms: number): string {
  if (!ms) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(ms));
}

export const SellerOrdersSection: React.FC<SellerOrdersSectionProps> = ({
  sellerUid,
  orders,
  loading,
  onOrderUpdated,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [shippingOrderId, setShippingOrderId] = useState<string | null>(null);
  const [kurirByOrder, setKurirByOrder] = useState<Record<string, string>>({});
  const [resiByOrder, setResiByOrder] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleShipSubmit = async (e: React.FormEvent, orderId: string) => {
    e.preventDefault();
    const kurir = kurirByOrder[orderId] || 'JNE';
    const nomorResi = resiByOrder[orderId] || '';

    setSubmittingId(orderId);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await shipOrderBySeller({
        sellerUid,
        orderId,
        kurir,
        nomorResi,
      });
      setFeedback(
        `Pesanan ${orderId} berhasil ditandai dikirim (${kurir} · ${nomorResi}). Menunggu pembeli konfirmasi terima barang.`
      );
      setShippingOrderId(null);
      await onOrderUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menyimpan nomor resi.'
      );
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-6 space-y-4">
      <div className="space-y-1">
        <h2 className="font-display text-xl text-[#2C2623]">
          Pesanan Masuk (Produk Saya)
        </h2>
        <p className="text-xs text-[#615751]">
          Pesanan berstatus <span className="font-medium">dibayar</span> siap dikirim. Input kurir dan nomor resi agar pembeli dapat melacak dan menyelesaikan pesanan.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className="border border-[#2C2623] bg-[#F5F0E6] p-3 text-xs sm:text-sm text-[#2C2623]"
        >
          {feedback}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="border border-[#8B1E24] bg-[#F5F0E6] p-3 text-xs sm:text-sm text-[#8B1E24]"
        >
          {errorMsg}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-[#615751]">Memuat pesanan masuk...</p>
      ) : orders.length === 0 ? (
        <p className="text-sm text-[#615751]">
          Belum ada pesanan yang masuk ke produk Anda.
        </p>
      ) : (
        <ul className="divide-y divide-[#E2D8C8] border border-[#E2D8C8] bg-[#F5F0E6]">
          {orders.map((item) => {
            const { order, escrow, shipment, dispute, rating } = item;
            const isExpanded = expandedId === order.id;
            const isPaidOrLater = PAID_OR_LATER.has(order.status_pesanan);
            const canShip = order.status_pesanan === 'dibayar';
            const isShipFormOpen = shippingOrderId === order.id;
            const isBusy = submittingId === order.id;

            return (
              <li key={order.id} className="bg-[#F5F0E6] p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpandedId(isExpanded ? null : order.id)
                    }
                    className="flex-1 text-left flex items-start gap-3 min-w-0 cursor-pointer"
                  >
                    {item.productPhoto && (
                      <img
                        src={item.productPhoto}
                        alt={item.productTitle}
                        className="w-12 h-12 object-cover border border-[#E2D8C8] shrink-0"
                      />
                    )}
                    <div className="min-w-0 space-y-1 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="font-semibold text-[#2C2623] tabular-nums">
                          {order.id}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="px-2 py-0.5 border border-[#E2D8C8] bg-[#FAF6EE] text-[#2C2623] font-medium">
                          {order.status_pesanan}
                        </span>
                        {escrow && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#615751]">
                              Escrow: {escrow.status_dana}
                            </span>
                          </>
                        )}
                      </div>
                      <p className="text-sm font-medium text-[#2C2623] truncate">
                        {item.productTitle}
                      </p>
                      <p className="text-xs text-[#615751] tabular-nums">
                        Estimasi bersih diterima: {formatRupiah(item.netPenjual)} ·{' '}
                        {formatOrderTime(item.createdAtMs)}
                      </p>
                    </div>
                    <span className="text-[#615751] pt-1 shrink-0">
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </span>
                  </button>

                  {canShip && !isShipFormOpen && (
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        setShippingOrderId(order.id);
                        setKurirByOrder((prev) => ({
                          ...prev,
                          [order.id]: prev[order.id] || 'JNE',
                        }));
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] transition-colors whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
                    >
                      <Truck className="w-3.5 h-3.5" />
                      <span>Input Resi &amp; Kirim</span>
                    </button>
                  )}
                </div>

                {/* Form Input Resi Penjual */}
                {canShip && isShipFormOpen && (
                  <form
                    onSubmit={(e) => handleShipSubmit(e, order.id)}
                    className="border border-[#E2D8C8] bg-[#FAF6EE] p-4 space-y-3"
                  >
                    <p className="text-xs font-semibold text-[#2C2623]">
                      Kirim Pesanan {order.id}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label
                          htmlFor={`kurir-${order.id}`}
                          className="block text-xs font-medium text-[#2C2623]"
                        >
                          Kurir Pengiriman
                        </label>
                        <select
                          id={`kurir-${order.id}`}
                          value={kurirByOrder[order.id] || 'JNE'}
                          onChange={(e) =>
                            setKurirByOrder((prev) => ({
                              ...prev,
                              [order.id]: e.target.value,
                            }))
                          }
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                        >
                          {COURIER_OPTIONS.map((k) => (
                            <option key={k} value={k}>
                              {k}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label
                          htmlFor={`resi-${order.id}`}
                          className="block text-xs font-medium text-[#2C2623]"
                        >
                          Nomor Resi
                        </label>
                        <input
                          id={`resi-${order.id}`}
                          type="text"
                          required
                          minLength={3}
                          maxLength={80}
                          value={resiByOrder[order.id] || ''}
                          onChange={(e) =>
                            setResiByOrder((prev) => ({
                              ...prev,
                              [order.id]: e.target.value,
                            }))
                          }
                          placeholder="Contoh: JNE1234567890"
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                        />
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={isBusy}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{isBusy ? 'Menyimpan...' : 'Kirim Pesanan'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setShippingOrderId(null)}
                        className="px-3 py-2 text-xs font-medium border border-[#E2D8C8] text-[#2C2623] cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  </form>
                )}

                {isExpanded && (
                  <div className="border-t border-[#E2D8C8] pt-3 space-y-3 text-xs text-[#2C2623]">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <p className="text-[11px] uppercase tracking-wider text-[#615751]">
                          Rincian Pendapatan Penjual
                        </p>
                        <p>Harga Barang: {formatRupiah(order.harga)}</p>
                        <p>Ongkir Diterima: {formatRupiah(order.ongkir)}</p>
                        <p>Komisi Platform (10%): -{formatRupiah(item.komisiHitung)}</p>
                        <p className="font-semibold text-[#8B1E24]">
                          Bersih Diterima: {formatRupiah(item.netPenjual)}
                        </p>
                        <p>
                          Status Dana Escrow:{' '}
                          <span className="font-medium">
                            {escrow
                              ? `${escrow.status_dana} (${formatRupiah(escrow.jumlah)})`
                              : 'Belum ada dana masuk'}
                          </span>
                        </p>
                      </div>

                      <div className="space-y-1">
                        <p className="text-[11px] uppercase tracking-wider text-[#615751]">
                          Tujuan Pengiriman Pembeli
                        </p>
                        {isPaidOrLater ? (
                          <>
                            <p>Penerima: {order.nama_penerima || '-'}</p>
                            <p>Alamat: {order.alamat_pengiriman || '-'}</p>
                          </>
                        ) : (
                          <p className="text-[#615751]">
                            Alamat pengiriman ditampilkan setelah pembeli menyelesaikan pembayaran simulasi.
                          </p>
                        )}
                        {shipment && (
                          <div className="pt-1 border-t border-[#E2D8C8]/70 space-y-0.5">
                            <p className="font-medium">
                              {shipment.kurir} · Resi{' '}
                              <span className="tabular-nums">
                                {shipment.nomor_resi}
                              </span>
                            </p>
                            <p className="text-[#615751]">
                              Status Kirim: {shipment.status_kirim}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>

                    {dispute && (
                      <div className="border border-[#8B1E24]/40 bg-[#FAF6EE] p-3 space-y-1.5">
                        <p className="inline-flex items-center gap-1.5 font-semibold text-[#8B1E24]">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Sengketa Diajukan Pembeli</span>
                        </p>
                        <p>Alasan: {dispute.alasan}</p>
                        {dispute.keputusan_admin ? (
                          <p>
                            Keputusan Admin:{' '}
                            <span className="font-medium">
                              {dispute.keputusan_admin}
                            </span>
                          </p>
                        ) : (
                          <p className="text-[#615751]">
                            Sedang ditinjau Admin. Dana ditahan sementara di escrow.
                          </p>
                        )}
                        {dispute.foto_bukti.filter((s) => isSafeImageSrc(s)).length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {dispute.foto_bukti
                              .filter((s) => isSafeImageSrc(s))
                              .map((src, idx) => (
                                <img
                                  key={`${order.id}_sel_bukti_${idx}`}
                                  src={src}
                                  alt={`Bukti sengketa ${idx + 1}`}
                                  className="w-14 h-14 object-cover border border-[#E2D8C8]"
                                />
                              ))}
                          </div>
                        )}
                      </div>
                    )}

                    {rating && (
                      <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-3 space-y-1">
                        <p className="inline-flex items-center gap-1.5 font-medium">
                          <Star className="w-3.5 h-3.5 text-[#8B1E24]" />
                          <span>Ulasan Pembeli: {rating.skor} / 5</span>
                        </p>
                        {rating.komentar && (
                          <p className="text-[#615751] italic">
                            &ldquo;{rating.komentar}&rdquo;
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
