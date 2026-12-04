import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  MessageSquareWarning,
  RotateCcw,
  Send,
  Star,
  Trash2,
  Truck,
  Upload,
  Wallet,
} from 'lucide-react';
import { formatRupiah } from '../services/catalogService';
import {
  AUTO_COMPLETE_HOURS,
  claimAutoCompleteBySeller,
  confirmReturnReceivedBySeller,
  EnrichedUserOrder,
  shipOrderBySeller,
  submitDisputeDefenseBySeller,
} from '../services/orderLifecycleService';
import { StatusSengketa } from '../types/database';
import { isSafeImageSrc, validateAndCompressImage } from '../utils/sanitize';

interface SellerOrdersSectionProps {
  sellerUid: string;
  rekeningSimulasi?: string;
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

function formatDisputeStageLabel(stage?: StatusSengketa): string {
  switch (stage) {
    case 'menunggu_admin':
      return 'Menunggu tinjauan Admin';
    case 'menunggu_retur':
      return 'Admin menyetujui retur — menunggu pembeli kirim resi';
    case 'retur_dikirim':
      return 'Barang retur dikirim pembeli — tunggu konfirmasi Anda';
    case 'selesai_penjual':
      return 'Selesai (dana dicairkan ke Anda)';
    case 'selesai_refund':
      return 'Selesai (dana dikembalikan ke pembeli)';
    default:
      return 'Menunggu tinjauan Admin';
  }
}

export const SellerOrdersSection: React.FC<SellerOrdersSectionProps> = ({
  sellerUid,
  rekeningSimulasi,
  orders,
  loading,
  onOrderUpdated,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [shippingOrderId, setShippingOrderId] = useState<string | null>(null);
  const [kurirByOrder, setKurirByOrder] = useState<Record<string, string>>({});
  const [resiByOrder, setResiByOrder] = useState<Record<string, string>>({});
  const [preShipPhotosByOrder, setPreShipPhotosByOrder] = useState<
    Record<string, string[]>
  >({});

  // Pembelaan penjual pada sengketa
  const [defenseOrderId, setDefenseOrderId] = useState<string | null>(null);
  const [defenseText, setDefenseText] = useState('');
  const [defensePhotos, setDefensePhotos] = useState<string[]>([]);

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const walletSummary = useMemo(() => {
    let saldoCair = 0;
    let danaTertahan = 0;
    orders.forEach((item) => {
      const statusDana = item.escrow?.status_dana;
      if (statusDana === 'dicairkan') {
        saldoCair += item.netPenjual;
      } else if (statusDana === 'ditahan') {
        danaTertahan += item.netPenjual;
      }
    });
    return { saldoCair, danaTertahan };
  }, [orders]);

  const handleUploadPreShipPhoto = async (
    e: React.ChangeEvent<HTMLInputElement>,
    orderId: string
  ) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const current = preShipPhotosByOrder[orderId] || [];
    if (current.length + files.length > 2) {
      setErrorMsg('Maksimal 2 foto bukti sebelum kirim.');
      return;
    }

    setUploadingPhoto(true);
    setErrorMsg(null);
    try {
      const compressed = await Promise.all(
        files.map((f) => validateAndCompressImage(f))
      );
      setPreShipPhotosByOrder((prev) => ({
        ...prev,
        [orderId]: [...(prev[orderId] || []), ...compressed],
      }));
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal memproses foto sebelum kirim.'
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleShipSubmit = async (e: React.FormEvent, orderId: string) => {
    e.preventDefault();
    const kurir = kurirByOrder[orderId] || 'JNE';
    const nomorResi = resiByOrder[orderId] || '';
    const fotoSebelumKirim = preShipPhotosByOrder[orderId] || [];

    if (fotoSebelumKirim.length < 1) {
      setErrorMsg(
        'Wajib mengunggah minimal 1 foto kondisi barang/paket sebelum dikirim.'
      );
      return;
    }

    setSubmittingId(orderId);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await shipOrderBySeller({
        sellerUid,
        orderId,
        kurir,
        nomorResi,
        fotoSebelumKirim,
      });
      setFeedback(
        `Pesanan ${orderId} dikirim (${kurir} · ${nomorResi}) beserta bukti foto sebelum kirim. Batas konfirmasi pembeli 48 jam dimulai.`
      );
      setShippingOrderId(null);
      await onOrderUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menyimpan pengiriman.'
      );
    } finally {
      setSubmittingId(null);
    }
  };

  const handleClaimAutoComplete = async (orderId: string) => {
    setSubmittingId(orderId);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await claimAutoCompleteBySeller({ sellerUid, orderId });
      setFeedback(
        `Pesanan ${orderId} diselesaikan otomatis (>48 jam setelah kirim). Dana bersih penjual telah dicairkan.`
      );
      await onOrderUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal mengklaim penyelesaian otomatis.'
      );
    } finally {
      setSubmittingId(null);
    }
  };

  const handleUploadDefensePhoto = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    if (defensePhotos.length + files.length > 3) {
      setErrorMsg('Maksimal 3 foto bukti pembelaan.');
      return;
    }

    setUploadingPhoto(true);
    setErrorMsg(null);
    try {
      const compressed = await Promise.all(
        files.map((f) => validateAndCompressImage(f))
      );
      setDefensePhotos((prev) => [...prev, ...compressed]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal memproses foto pembelaan.'
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmitDefense = async (e: React.FormEvent, orderId: string) => {
    e.preventDefault();
    setSubmittingId(orderId);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await submitDisputeDefenseBySeller({
        sellerUid,
        orderId,
        tanggapanPenjual: defenseText,
        fotoPembelaan: defensePhotos,
      });
      setFeedback(
        `Pembelaan dan bukti pembanding untuk sengketa ${orderId} terkirim ke Admin.`
      );
      setDefenseOrderId(null);
      setDefenseText('');
      setDefensePhotos([]);
      await onOrderUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal mengirim pembelaan.'
      );
    } finally {
      setSubmittingId(null);
    }
  };

  const handleConfirmReturnReceived = async (orderId: string) => {
    setSubmittingId(orderId);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await confirmReturnReceivedBySeller({ sellerUid, orderId });
      setFeedback(
        `Retur pesanan ${orderId} dikonfirmasi diterima. Dana escrow dikembalikan ke pembeli dan produk otomatis kembali aktif di katalog.`
      );
      await onOrderUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal mengonfirmasi penerimaan barang retur.'
      );
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-6 space-y-5">
      <div className="space-y-1">
        <h2 className="font-display text-xl text-[#2C2623]">
          Pesanan Masuk &amp; Dompet Penjual
        </h2>
        <p className="text-xs text-[#615751]">
          Sertakan foto kondisi barang sebelum kirim sebagai perlindungan anti-kecurangan. Dana otomatis siap dicairkan bila pembeli mengonfirmasi atau melewati 48 jam tanpa sengketa.
        </p>
      </div>

      {/* Ringkasan Dompet Penjual */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-3.5 space-y-1">
          <p className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-[#615751]">
            <Wallet className="w-3.5 h-3.5 text-[#8B1E24]" />
            <span>Saldo Bersih Cair</span>
          </p>
          <p className="text-lg font-semibold text-[#2C2623] tabular-nums">
            {formatRupiah(walletSummary.saldoCair)}
          </p>
        </div>

        <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-3.5 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-[#615751]">
            Dana Tertahan (Escrow)
          </p>
          <p className="text-lg font-semibold text-[#8B1E24] tabular-nums">
            {formatRupiah(walletSummary.danaTertahan)}
          </p>
        </div>

        <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-3.5 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-[#615751]">
            Rekening Tujuan Simulasi
          </p>
          <p className="text-sm font-medium text-[#2C2623] truncate">
            {rekeningSimulasi || 'Belum diisi'}
          </p>
        </div>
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
            const preShipPhotos = preShipPhotosByOrder[order.id] || [];

            const sentAtMs =
              shipment?.dikirim_pada &&
              typeof shipment.dikirim_pada.toMillis === 'function'
                ? shipment.dikirim_pada.toMillis()
                : 0;
            const deadlineMs = sentAtMs
              ? sentAtMs + AUTO_COMPLETE_HOURS * 3600 * 1000
              : 0;
            const isWaitingConfirmation =
              order.status_pesanan === 'dikirim' ||
              order.status_pesanan === 'diterima';
            const canAutoComplete =
              isWaitingConfirmation &&
              deadlineMs > 0 &&
              Date.now() >= deadlineMs &&
              escrow?.status_dana === 'ditahan';
            const remainingHours = deadlineMs
              ? Math.max(0, Math.ceil((deadlineMs - Date.now()) / (3600 * 1000)))
              : 0;

            const canSubmitDefense =
              order.status_pesanan === 'sengketa' &&
              dispute &&
              !dispute.tanggapan_penjual &&
              (!dispute.status_sengketa ||
                dispute.status_sengketa === 'menunggu_admin');

            const canConfirmReturn =
              order.status_pesanan === 'sengketa' &&
              dispute?.status_sengketa === 'retur_dikirim';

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
                      <span>Input Resi &amp; Foto Kirim</span>
                    </button>
                  )}
                </div>

                {/* Status Batas 48 Jam & Aksi Lanjutan */}
                {isWaitingConfirmation && sentAtMs > 0 && (
                  <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-[#615751]">
                      <Clock className="w-3.5 h-3.5 text-[#8B1E24] shrink-0" />
                      <span>
                        {canAutoComplete
                          ? 'Batas konfirmasi 48 jam telah terlewati tanpa sengketa. Dana siap dicairkan.'
                          : `Auto-selesai 48 jam: sekitar ${remainingHours} jam lagi jika pembeli belum mengonfirmasi.`}
                      </span>
                    </div>
                    {canAutoComplete && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleClaimAutoComplete(order.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#2C2623] text-[#F5F0E6] hover:bg-[#8B1E24] disabled:opacity-60 shrink-0 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {isBusy
                            ? 'Memproses...'
                            : 'Klaim Auto-Selesai (48 Jam Lewat)'}
                        </span>
                      </button>
                    )}
                  </div>
                )}

                {/* Aksi Sengketa Penjual: Pembelaan / Konfirmasi Retur */}
                {(canSubmitDefense || canConfirmReturn) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {canSubmitDefense && defenseOrderId !== order.id && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setErrorMsg(null);
                          setDefenseText('');
                          setDefensePhotos([]);
                          setDefenseOrderId(order.id);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#8B1E24] text-[#8B1E24] bg-[#FAF6EE] hover:bg-[#8B1E24] hover:text-[#F5F0E6] transition-colors cursor-pointer"
                      >
                        <MessageSquareWarning className="w-3.5 h-3.5" />
                        <span>Kirim Pembelaan &amp; Bukti Pembanding</span>
                      </button>
                    )}

                    {canConfirmReturn && (
                      <div className="w-full border border-[#8B1E24]/50 bg-[#FAF6EE] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                        <div className="space-y-0.5">
                          <p className="font-semibold text-[#8B1E24]">
                            Pembeli Telah Mengirim Barang Retur
                          </p>
                          <p className="text-[#2C2623]">
                            {dispute?.kurir_retur} · Resi{' '}
                            <span className="font-medium tabular-nums">
                              {dispute?.resi_retur}
                            </span>
                          </p>
                          <p className="text-[11px] text-[#615751]">
                            Klik konfirmasi hanya jika paket retur sudah sampai di tangan Anda. Produk otomatis aktif kembali untuk dijual ulang.
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleConfirmReturnReceived(order.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 shrink-0 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>
                            {isBusy
                              ? 'Memproses...'
                              : 'Konfirmasi Retur Diterima & Refund'}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Form Pembelaan Penjual */}
                {canSubmitDefense && defenseOrderId === order.id && (
                  <form
                    onSubmit={(e) => handleSubmitDefense(e, order.id)}
                    className="border border-[#8B1E24]/50 bg-[#FAF6EE] p-4 space-y-3"
                  >
                    <p className="text-xs font-semibold text-[#2C2623]">
                      Pembelaan Penjual untuk Sengketa {order.id}
                    </p>
                    <div className="space-y-1">
                      <label
                        htmlFor={`defense-text-${order.id}`}
                        className="block text-xs font-medium text-[#2C2623]"
                      >
                        Tanggapan / Klarifikasi Penjual (minimal 3 karakter)
                      </label>
                      <textarea
                        id={`defense-text-${order.id}`}
                        required
                        minLength={3}
                        maxLength={500}
                        rows={3}
                        value={defenseText}
                        onChange={(e) => setDefenseText(e.target.value)}
                        placeholder="Jelaskan kondisi barang saat dikirim dan lampirkan bukti pembanding jika ada."
                        className="w-full px-3 py-2 text-xs sm:text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                      />
                    </div>

                    <div className="space-y-2">
                      <p className="text-xs font-medium text-[#2C2623]">
                        Foto Bukti Pembanding (opsional, maksimal 3 foto JPG/PNG)
                      </p>
                      <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium border border-[#2C2623] text-[#2C2623] hover:bg-[#2C2623] hover:text-[#F5F0E6] transition-colors cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {uploadingPhoto
                            ? 'Memproses foto...'
                            : 'Unggah Foto Pembanding'}
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png"
                          multiple
                          disabled={uploadingPhoto || defensePhotos.length >= 3}
                          onChange={handleUploadDefensePhoto}
                          className="hidden"
                        />
                      </label>

                      {defensePhotos.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {defensePhotos.map((src, idx) => (
                            <div
                              key={`def_up_${idx}`}
                              className="relative w-16 h-16 border border-[#E2D8C8]"
                            >
                              <img
                                src={src}
                                alt={`Pembelaan ${idx + 1}`}
                                className="w-full h-full object-cover"
                              />
                              <button
                                type="button"
                                aria-label={`Hapus foto pembelaan ${idx + 1}`}
                                onClick={() =>
                                  setDefensePhotos((prev) =>
                                    prev.filter((_, i) => i !== idx)
                                  )
                                }
                                className="absolute top-0.5 right-0.5 bg-[#2C2623]/80 text-[#F5F0E6] p-0.5 hover:bg-[#8B1E24] cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={isBusy || uploadingPhoto}
                        className="px-4 py-2 text-xs font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 cursor-pointer"
                      >
                        {isBusy ? 'Mengirim...' : 'Kirim Pembelaan'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setDefenseOrderId(null)}
                        className="px-3 py-2 text-xs font-medium border border-[#E2D8C8] text-[#2C2623] cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  </form>
                )}

                {/* Form Input Resi & Foto Sebelum Kirim */}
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

                    <div className="space-y-2">
                      <p className="text-xs font-medium text-[#2C2623]">
                        Foto Kondisi Barang / Paket Sebelum Dikirim{' '}
                        <span className="text-[#8B1E24]">(wajib 1–2 foto JPG/PNG)</span>
                      </p>
                      <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium border border-[#2C2623] text-[#2C2623] hover:bg-[#2C2623] hover:text-[#F5F0E6] transition-colors cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {uploadingPhoto
                            ? 'Memproses foto...'
                            : 'Unggah Foto Sebelum Kirim'}
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png"
                          multiple
                          disabled={uploadingPhoto || preShipPhotos.length >= 2}
                          onChange={(e) => handleUploadPreShipPhoto(e, order.id)}
                          className="hidden"
                        />
                      </label>

                      {preShipPhotos.length === 0 && (
                        <p className="text-[11px] text-[#8B1E24]">
                          Bukti foto ini melindungi Anda bila pembeli mengklaim barang rusak/berbeda.
                        </p>
                      )}

                      {preShipPhotos.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {preShipPhotos.map((src, idx) => (
                            <div
                              key={`pre_up_${order.id}_${idx}`}
                              className="relative w-16 h-16 border border-[#E2D8C8]"
                            >
                              <img
                                src={src}
                                alt={`Sebelum kirim ${idx + 1}`}
                                className="w-full h-full object-cover"
                              />
                              <button
                                type="button"
                                aria-label={`Hapus foto sebelum kirim ${idx + 1}`}
                                onClick={() =>
                                  setPreShipPhotosByOrder((prev) => ({
                                    ...prev,
                                    [order.id]: (prev[order.id] || []).filter(
                                      (_, i) => i !== idx
                                    ),
                                  }))
                                }
                                className="absolute top-0.5 right-0.5 bg-[#2C2623]/80 text-[#F5F0E6] p-0.5 hover:bg-[#8B1E24] cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={
                          isBusy || uploadingPhoto || preShipPhotos.length < 1
                        }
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
                        <p>
                          Komisi Platform (10%): -{formatRupiah(item.komisiHitung)}
                        </p>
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
                          <div className="pt-1 border-t border-[#E2D8C8]/70 space-y-1">
                            <p className="font-medium">
                              {shipment.kurir} · Resi{' '}
                              <span className="tabular-nums">
                                {shipment.nomor_resi}
                              </span>
                            </p>
                            <p className="text-[#615751]">
                              Status Kirim: {shipment.status_kirim}
                            </p>
                            {shipment.foto_sebelum_kirim &&
                              shipment.foto_sebelum_kirim.filter((s) =>
                                isSafeImageSrc(s)
                              ).length > 0 && (
                                <div className="flex flex-wrap gap-2 pt-1">
                                  {shipment.foto_sebelum_kirim
                                    .filter((s) => isSafeImageSrc(s))
                                    .map((src, idx) => (
                                      <img
                                        key={`${order.id}_sel_pre_${idx}`}
                                        src={src}
                                        alt={`Bukti sebelum kirim ${idx + 1}`}
                                        className="w-12 h-12 object-cover border border-[#E2D8C8]"
                                      />
                                    ))}
                                </div>
                              )}
                          </div>
                        )}
                      </div>
                    </div>

                    {dispute && (
                      <div className="border border-[#8B1E24]/40 bg-[#FAF6EE] p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="inline-flex items-center gap-1.5 font-semibold text-[#8B1E24]">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>Sengketa Diajukan Pembeli</span>
                          </p>
                          <span className="px-2 py-0.5 border border-[#8B1E24]/40 bg-[#F5F0E6] text-[11px] text-[#2C2623]">
                            {formatDisputeStageLabel(dispute.status_sengketa)}
                          </span>
                        </div>
                        <p>Alasan Pembeli: {dispute.alasan}</p>
                        {dispute.foto_bukti.filter((s) => isSafeImageSrc(s))
                          .length > 0 && (
                          <div className="flex flex-wrap gap-2">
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
                        {dispute.tanggapan_penjual && (
                          <div className="border-t border-[#E2D8C8] pt-2 space-y-1">
                            <p className="font-medium">
                              Pembelaan Anda: {dispute.tanggapan_penjual}
                            </p>
                            {dispute.foto_pembelaan &&
                              dispute.foto_pembelaan.filter((s) =>
                                isSafeImageSrc(s)
                              ).length > 0 && (
                                <div className="flex flex-wrap gap-2">
                                  {dispute.foto_pembelaan
                                    .filter((s) => isSafeImageSrc(s))
                                    .map((src, idx) => (
                                      <img
                                        key={`${order.id}_sel_def_${idx}`}
                                        src={src}
                                        alt={`Pembelaan ${idx + 1}`}
                                        className="w-14 h-14 object-cover border border-[#E2D8C8]"
                                      />
                                    ))}
                                </div>
                              )}
                          </div>
                        )}
                        {dispute.keputusan_admin ? (
                          <p className="border-t border-[#E2D8C8] pt-2">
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
