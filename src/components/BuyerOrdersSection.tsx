import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  ShieldCheck,
  Star,
  Trash2,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import { formatRupiah } from '../services/catalogService';
import {
  confirmOrderReceivedByBuyer,
  EnrichedUserOrder,
  payOrderSimulation,
  submitDisputeByBuyer,
  submitOrderRatingByBuyer,
} from '../services/orderLifecycleService';
import {
  isSafeImageSrc,
  MAX_PHOTO_COUNT,
  validateAndCompressImage,
} from '../utils/sanitize';

interface BuyerOrdersSectionProps {
  buyerUid: string;
  orders: EnrichedUserOrder[];
  loading: boolean;
  onOrderUpdated: () => void | Promise<void>;
}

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

export const BuyerOrdersSection: React.FC<BuyerOrdersSectionProps> = ({
  buyerUid,
  orders,
  loading,
  onOrderUpdated,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Konfirmasi bayar simulasi
  const [payTarget, setPayTarget] = useState<EnrichedUserOrder | null>(null);
  // Konfirmasi terima barang
  const [confirmTarget, setConfirmTarget] = useState<EnrichedUserOrder | null>(
    null
  );
  // Form ajukan sengketa
  const [disputeTarget, setDisputeTarget] = useState<EnrichedUserOrder | null>(
    null
  );
  const [disputeReason, setDisputeReason] = useState('');
  const [disputePhotos, setDisputePhotos] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Form ulasan per order
  const [ratingTargetId, setRatingTargetId] = useState<string | null>(null);
  const [ratingScore, setRatingScore] = useState<number>(5);
  const [ratingComment, setRatingComment] = useState('');

  const handlePaySimulation = async () => {
    if (!payTarget) return;
    setBusyOrderId(payTarget.order.id);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await payOrderSimulation({
        buyerUid,
        orderId: payTarget.order.id,
      });
      setFeedback(
        `Pembayaran simulasi pesanan ${payTarget.order.id} berhasil. Dana ${formatRupiah(payTarget.totalTagihan)} ditahan di escrow sampai barang Anda terima.`
      );
      setPayTarget(null);
      await onOrderUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memproses pembayaran.'
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleConfirmReceived = async () => {
    if (!confirmTarget) return;
    setBusyOrderId(confirmTarget.order.id);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await confirmOrderReceivedByBuyer({
        buyerUid,
        orderId: confirmTarget.order.id,
      });
      setFeedback(
        `Pesanan ${confirmTarget.order.id} selesai. Dana escrow telah dicairkan ke penjual dan kini Anda dapat memberi ulasan.`
      );
      setConfirmTarget(null);
      await onOrderUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal mengonfirmasi penerimaan pesanan.'
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleUploadDisputePhotos = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    if (disputePhotos.length + files.length > MAX_PHOTO_COUNT) {
      setErrorMsg(`Maksimal ${MAX_PHOTO_COUNT} foto bukti yang diperbolehkan.`);
      return;
    }

    setUploadingPhoto(true);
    setErrorMsg(null);
    try {
      const compressed = await Promise.all(
        files.map((f) => validateAndCompressImage(f))
      );
      setDisputePhotos((prev) => [...prev, ...compressed]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memproses foto bukti.'
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmitDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeTarget) return;
    setBusyOrderId(disputeTarget.order.id);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await submitDisputeByBuyer({
        buyerUid,
        orderId: disputeTarget.order.id,
        alasan: disputeReason,
        fotoBukti: disputePhotos,
      });
      setFeedback(
        `Sengketa pesanan ${disputeTarget.order.id} berhasil diajukan. Dana tetap ditahan di escrow sampai Admin meninjau bukti.`
      );
      setDisputeTarget(null);
      setDisputeReason('');
      setDisputePhotos([]);
      await onOrderUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal mengajukan sengketa.'
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleSubmitRating = async (orderId: string) => {
    setBusyOrderId(orderId);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await submitOrderRatingByBuyer({
        buyerUid,
        orderId,
        skor: ratingScore,
        komentar: ratingComment,
      });
      setFeedback(`Terima kasih! Ulasan ${ratingScore}/5 untuk pesanan ${orderId} tersimpan.`);
      setRatingTargetId(null);
      setRatingComment('');
      setRatingScore(5);
      await onOrderUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menyimpan ulasan.'
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  return (
    <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-6 space-y-4">
      <div className="space-y-1">
        <h2 className="font-display text-xl text-[#2C2623]">Pesanan Saya</h2>
        <p className="text-xs text-[#615751]">
          Pantau pembayaran simulasi, status escrow, nomor resi pengiriman, konfirmasi terima barang, atau ajukan sengketa.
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
        <p className="text-sm text-[#615751]">Memuat pesanan...</p>
      ) : orders.length === 0 ? (
        <p className="text-sm text-[#615751]">
          Belum ada pesanan untuk akun ini.
        </p>
      ) : (
        <ul className="divide-y divide-[#E2D8C8] border border-[#E2D8C8] bg-[#F5F0E6]">
          {orders.map((item) => {
            const { order, escrow, shipment, dispute, rating } = item;
            const isExpanded = expandedId === order.id;
            const isBusy = busyOrderId === order.id;
            const canPay = order.status_pesanan === 'menunggu_bayar';
            const canConfirmOrDispute =
              order.status_pesanan === 'dikirim' ||
              order.status_pesanan === 'diterima';
            const canRate = order.status_pesanan === 'selesai' && !rating;

            return (
              <li key={order.id} className="bg-[#F5F0E6]">
                <div className="p-4 space-y-3">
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
                          Total: {formatRupiah(item.totalTagihan)} ·{' '}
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
                  </div>

                  {/* Aksi Utama Berdasarkan Status */}
                  {(canPay || canConfirmOrDispute || canRate) && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {canPay && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setErrorMsg(null);
                            setPayTarget(item);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 transition-colors cursor-pointer"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          <span>Bayar Simulasi Sekarang</span>
                        </button>
                      )}

                      {canConfirmOrDispute && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setErrorMsg(null);
                              setConfirmTarget(item);
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#2C2623] text-[#F5F0E6] hover:bg-[#8B1E24] disabled:opacity-60 transition-colors cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Pesanan Diterima &amp; Selesaikan</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setErrorMsg(null);
                              setDisputeReason('');
                              setDisputePhotos([]);
                              setDisputeTarget(item);
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#8B1E24] text-[#8B1E24] bg-[#FAF6EE] hover:bg-[#8B1E24] hover:text-[#F5F0E6] disabled:opacity-60 transition-colors cursor-pointer"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>Ajukan Sengketa</span>
                          </button>
                        </>
                      )}

                      {canRate && ratingTargetId !== order.id && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setErrorMsg(null);
                            setRatingTargetId(order.id);
                            setRatingScore(5);
                            setRatingComment('');
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#2C2623] text-[#2C2623] bg-[#FAF6EE] hover:bg-[#2C2623] hover:text-[#F5F0E6] transition-colors cursor-pointer"
                        >
                          <Star className="w-3.5 h-3.5" />
                          <span>Beri Ulasan</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Form Ulasan Inline */}
                  {canRate && ratingTargetId === order.id && (
                    <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-4 space-y-3">
                      <p className="text-xs font-semibold text-[#2C2623]">
                        Beri Penilaian untuk Pesanan {order.id}
                      </p>
                      <div className="flex items-center gap-1.5">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            onClick={() => setRatingScore(star)}
                            aria-label={`Pilih ${star} bintang`}
                            className={`p-1.5 border transition-colors cursor-pointer ${
                              star <= ratingScore
                                ? 'border-[#8B1E24] bg-[#8B1E24] text-[#F5F0E6]'
                                : 'border-[#E2D8C8] bg-[#F5F0E6] text-[#615751]'
                            }`}
                          >
                            <Star className="w-3.5 h-3.5" />
                          </button>
                        ))}
                        <span className="text-xs text-[#615751] ml-1">
                          {ratingScore} / 5
                        </span>
                      </div>
                      <textarea
                        rows={2}
                        maxLength={500}
                        value={ratingComment}
                        onChange={(e) => setRatingComment(e.target.value)}
                        placeholder="Tulis pengalaman belanja Anda (opsional)"
                        className="w-full px-3 py-2 text-xs sm:text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSubmitRating(order.id)}
                          className="px-4 py-2 text-xs font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 cursor-pointer"
                        >
                          {isBusy ? 'Menyimpan...' : 'Kirim Ulasan'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setRatingTargetId(null)}
                          className="px-3 py-2 text-xs font-medium border border-[#E2D8C8] text-[#2C2623] cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Detail Terbuka */}
                  {isExpanded && (
                    <div className="border-t border-[#E2D8C8] pt-3 space-y-3 text-xs text-[#2C2623]">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <p className="text-[11px] uppercase tracking-wider text-[#615751]">
                            Rincian Pembayaran
                          </p>
                          <p>Harga Barang: {formatRupiah(order.harga)}</p>
                          <p>Ongkir Simulasi: {formatRupiah(order.ongkir)}</p>
                          <p className="font-semibold text-[#8B1E24]">
                            Total: {formatRupiah(item.totalTagihan)}
                          </p>
                          <p>
                            Metode: {order.metode_pembayaran || 'QRIS'}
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
                            Pengiriman &amp; Alamat
                          </p>
                          <p>Penerima: {order.nama_penerima || '-'}</p>
                          <p>Alamat: {order.alamat_pengiriman || '-'}</p>
                          {shipment ? (
                            <div className="pt-1 border-t border-[#E2D8C8]/70 space-y-0.5">
                              <p className="inline-flex items-center gap-1 font-medium text-[#2C2623]">
                                <Truck className="w-3.5 h-3.5 text-[#8B1E24]" />
                                <span>
                                  {shipment.kurir} · Resi{' '}
                                  <span className="tabular-nums">
                                    {shipment.nomor_resi}
                                  </span>
                                </span>
                              </p>
                              <p className="text-[#615751]">
                                Status Pengiriman: {shipment.status_kirim}
                              </p>
                            </div>
                          ) : PAID_OR_LATER.has(order.status_pesanan) ? (
                            <p className="text-[#615751]">
                              Menunggu penjual menginput nomor resi pengiriman.
                            </p>
                          ) : null}
                        </div>
                      </div>

                      {dispute && (
                        <div className="border border-[#8B1E24]/40 bg-[#FAF6EE] p-3 space-y-1.5">
                          <p className="font-semibold text-[#8B1E24]">
                            Informasi Sengketa
                          </p>
                          <p>Alasan Anda: {dispute.alasan}</p>
                          {dispute.keputusan_admin ? (
                            <p>
                              Keputusan Admin:{' '}
                              <span className="font-medium">
                                {dispute.keputusan_admin}
                              </span>
                            </p>
                          ) : (
                            <p className="text-[#615751]">
                              Menunggu peninjauan Admin. Dana tetap ditahan aman di escrow.
                            </p>
                          )}
                          {dispute.foto_bukti.filter((s) => isSafeImageSrc(s)).length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              {dispute.foto_bukti
                                .filter((s) => isSafeImageSrc(s))
                                .map((src, idx) => (
                                  <img
                                    key={`${order.id}_bukti_${idx}`}
                                    src={src}
                                    alt={`Bukti ${idx + 1}`}
                                    className="w-14 h-14 object-cover border border-[#E2D8C8]"
                                  />
                                ))}
                            </div>
                          )}
                        </div>
                      )}

                      {rating && (
                        <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-3 space-y-1">
                          <p className="font-medium">
                            Ulasan Anda: {rating.skor} / 5 bintang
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
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Modal Simulasi Pembayaran */}
      {payTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="buyer-pay-dialog-title"
          className="fixed inset-0 z-50 bg-[#2C2623]/60 flex items-center justify-center p-4"
        >
          <div className="bg-[#FAF6EE] border border-[#E2D8C8] max-w-md w-full p-6 space-y-5 shadow-lg">
            <div className="flex items-start justify-between gap-4 border-b border-[#E2D8C8] pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#8B1E24]" />
                <h3
                  id="buyer-pay-dialog-title"
                  className="font-display text-xl text-[#2C2623]"
                >
                  Konfirmasi Pembayaran Simulasi
                </h3>
              </div>
              <button
                type="button"
                disabled={busyOrderId === payTarget.order.id}
                onClick={() => setPayTarget(null)}
                aria-label="Tutup dialog"
                className="text-[#615751] hover:text-[#2C2623] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-4 space-y-1.5 text-xs">
              <p className="font-medium text-sm text-[#2C2623]">
                {payTarget.productTitle}
              </p>
              <p className="text-[#615751] tabular-nums">
                ID Pesanan: {payTarget.order.id}
              </p>
              <p className="text-[#615751]">
                Metode Simulasi:{' '}
                <span className="font-medium text-[#2C2623]">
                  {payTarget.order.metode_pembayaran || 'QRIS'}
                </span>
              </p>
              <p className="text-base font-semibold text-[#8B1E24] tabular-nums pt-1">
                Total: {formatRupiah(payTarget.totalTagihan)}
              </p>
            </div>

            <p className="text-xs text-[#615751] leading-relaxed">
              Ini adalah pembayaran simulasi akademik (tidak menggunakan uang asli). Dana akan dicatat ke dokumen <span className="font-medium text-[#2C2623]">escrow</span> dengan status <span className="font-medium text-[#2C2623]">ditahan</span> dan produk ditandai <span className="font-medium text-[#2C2623]">terjual</span>.
            </p>

            <div className="flex items-center justify-end gap-3 border-t border-[#E2D8C8] pt-3">
              <button
                type="button"
                disabled={busyOrderId === payTarget.order.id}
                onClick={() => setPayTarget(null)}
                className="px-4 py-2 text-xs font-medium border border-[#E2D8C8] text-[#2C2623] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busyOrderId === payTarget.order.id}
                onClick={handlePaySimulation}
                className="px-4 py-2 text-xs font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 cursor-pointer"
              >
                {busyOrderId === payTarget.order.id
                  ? 'Memproses...'
                  : 'Bayar Sekarang (Simulasi)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Pesanan Diterima */}
      {confirmTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="buyer-confirm-dialog-title"
          className="fixed inset-0 z-50 bg-[#2C2623]/60 flex items-center justify-center p-4"
        >
          <div className="bg-[#FAF6EE] border border-[#E2D8C8] max-w-md w-full p-6 space-y-5 shadow-lg">
            <div className="flex items-start justify-between gap-4 border-b border-[#E2D8C8] pb-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-[#8B1E24]" />
                <h3
                  id="buyer-confirm-dialog-title"
                  className="font-display text-xl text-[#2C2623]"
                >
                  Konfirmasi Pesanan Diterima
                </h3>
              </div>
              <button
                type="button"
                disabled={busyOrderId === confirmTarget.order.id}
                onClick={() => setConfirmTarget(null)}
                aria-label="Tutup dialog"
                className="text-[#615751] hover:text-[#2C2623] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-[#2C2623] leading-relaxed">
              Pastikan barang <span className="font-medium">{confirmTarget.productTitle}</span> sudah Anda terima sesuai deskripsi dan ukuran. Setelah dikonfirmasi, pesanan berstatus <span className="font-medium">selesai</span> dan dana escrow sebesar{' '}
              <span className="font-semibold text-[#8B1E24] tabular-nums">
                {formatRupiah(confirmTarget.totalTagihan)}
              </span>{' '}
              akan dicairkan ke penjual (dipotong komisi 10%).
            </p>

            <div className="flex items-center justify-end gap-3 border-t border-[#E2D8C8] pt-3">
              <button
                type="button"
                disabled={busyOrderId === confirmTarget.order.id}
                onClick={() => setConfirmTarget(null)}
                className="px-4 py-2 text-xs font-medium border border-[#E2D8C8] text-[#2C2623] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busyOrderId === confirmTarget.order.id}
                onClick={handleConfirmReceived}
                className="px-4 py-2 text-xs font-medium bg-[#2C2623] text-[#F5F0E6] hover:bg-[#8B1E24] disabled:opacity-60 cursor-pointer"
              >
                {busyOrderId === confirmTarget.order.id
                  ? 'Menyelesaikan...'
                  : 'Ya, Barang Sudah Diterima'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Ajukan Sengketa */}
      {disputeTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="buyer-dispute-dialog-title"
          className="fixed inset-0 z-50 bg-[#2C2623]/60 flex items-center justify-center p-4 overflow-y-auto"
        >
          <form
            onSubmit={handleSubmitDispute}
            className="bg-[#FAF6EE] border border-[#E2D8C8] max-w-lg w-full p-6 space-y-4 shadow-lg my-8"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#E2D8C8] pb-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-[#8B1E24]" />
                <h3
                  id="buyer-dispute-dialog-title"
                  className="font-display text-xl text-[#2C2623]"
                >
                  Ajukan Sengketa Pesanan
                </h3>
              </div>
              <button
                type="button"
                disabled={busyOrderId === disputeTarget.order.id}
                onClick={() => setDisputeTarget(null)}
                aria-label="Tutup dialog"
                className="text-[#615751] hover:text-[#2C2623] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-3 text-xs text-[#615751]">
              <p className="font-medium text-[#2C2623]">
                {disputeTarget.productTitle}
              </p>
              <p className="tabular-nums">ID: {disputeTarget.order.id}</p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="buyer-dispute-reason"
                className="block text-xs font-medium text-[#2C2623]"
              >
                Alasan Sengketa (minimal 5 karakter)
              </label>
              <textarea
                id="buyer-dispute-reason"
                required
                minLength={5}
                maxLength={500}
                rows={3}
                value={disputeReason}
                onChange={(e) => setDisputeReason(e.target.value)}
                placeholder="Jelaskan ketidaksesuaian barang, cacat, atau kendala pengiriman."
                className="w-full px-3 py-2 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
              />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-[#2C2623]">
                Foto Bukti (opsional, maksimal {MAX_PHOTO_COUNT} foto JPG/PNG)
              </p>
              <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium border border-[#2C2623] text-[#2C2623] hover:bg-[#2C2623] hover:text-[#F5F0E6] transition-colors cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {uploadingPhoto ? 'Memproses foto...' : 'Unggah Foto Bukti'}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png"
                  multiple
                  disabled={uploadingPhoto || disputePhotos.length >= MAX_PHOTO_COUNT}
                  onChange={handleUploadDisputePhotos}
                  className="hidden"
                />
              </label>

              {disputePhotos.length > 0 && (
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 pt-1">
                  {disputePhotos.map((src, idx) => (
                    <div
                      key={`dispute_up_${idx}`}
                      className="relative aspect-square border border-[#E2D8C8] bg-[#F5F0E6]"
                    >
                      <img
                        src={src}
                        alt={`Pratinjau bukti ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        aria-label={`Hapus foto bukti ${idx + 1}`}
                        onClick={() =>
                          setDisputePhotos((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        className="absolute top-1 right-1 bg-[#2C2623]/80 text-[#F5F0E6] p-1 hover:bg-[#8B1E24] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-[#E2D8C8] pt-3">
              <button
                type="button"
                disabled={busyOrderId === disputeTarget.order.id}
                onClick={() => setDisputeTarget(null)}
                className="px-4 py-2 text-xs font-medium border border-[#E2D8C8] text-[#2C2623] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={
                  busyOrderId === disputeTarget.order.id || uploadingPhoto
                }
                className="px-4 py-2 text-xs font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 cursor-pointer"
              >
                {busyOrderId === disputeTarget.order.id
                  ? 'Mengajukan...'
                  : 'Kirim Sengketa'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
