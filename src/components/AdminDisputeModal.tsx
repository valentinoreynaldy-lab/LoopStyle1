import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  PackageCheck,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  AdminDisputeResolution,
  AdminEnrichedOrder,
} from '../services/adminOrderService';
import { formatRupiah } from '../services/catalogService';
import { isSafeImageSrc } from '../utils/sanitize';

interface AdminDisputeModalProps {
  target: AdminEnrichedOrder | null;
  resolving: boolean;
  errorMsg?: string | null;
  onCancel: () => void;
  onResolve: (
    resolution: AdminDisputeResolution,
    keputusanAdmin: string
  ) => void;
}

/**
 * Dialog keputusan sengketa khusus Admin:
 * menampilkan bukti pembeli, foto sebelum kirim & pembelaan penjual,
 * lalu mengizinkan Admin memilih: Menangkan Penjual, Setujui Retur Barang Dulu, atau Refund Langsung.
 */
export const AdminDisputeModal: React.FC<AdminDisputeModalProps> = ({
  target,
  resolving,
  errorMsg,
  onCancel,
  onResolve,
}) => {
  const [keputusanAdmin, setKeputusanAdmin] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setKeputusanAdmin('');
    setLocalError(null);
  }, [target]);

  if (!target || !target.dispute) return null;

  const safeBuyerPhotos = (target.dispute.foto_bukti || []).filter((src) =>
    isSafeImageSrc(src)
  );
  const safePreShipPhotos = (
    target.shipment?.foto_sebelum_kirim || []
  ).filter((src) => isSafeImageSrc(src));
  const safeDefensePhotos = (target.dispute.foto_pembelaan || []).filter(
    (src) => isSafeImageSrc(src)
  );

  const stage = target.dispute.status_sengketa || 'menunggu_admin';
  const alreadyInReturn =
    stage === 'menunggu_retur' || stage === 'retur_dikirim';

  const handleChoose = (resolution: AdminDisputeResolution) => {
    const clean = keputusanAdmin.trim();
    if (clean.length < 3) {
      setLocalError('Catatan keputusan admin wajib diisi (minimal 3 karakter).');
      return;
    }
    setLocalError(null);
    onResolve(resolution, clean);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-dispute-dialog-title"
      className="fixed inset-0 z-50 bg-[#2C2623]/60 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-[#FAF6EE] border border-[#E2D8C8] max-w-2xl w-full p-6 space-y-5 shadow-lg my-8">
        <div className="flex items-start justify-between gap-4 border-b border-[#E2D8C8] pb-4">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-[#8B1E24] shrink-0" />
            <h2
              id="admin-dispute-dialog-title"
              className="font-display text-xl text-[#2C2623]"
            >
              Selesaikan Sengketa Pesanan
            </h2>
          </div>
          <button
            type="button"
            disabled={resolving}
            onClick={onCancel}
            aria-label="Tutup dialog"
            className="text-[#615751] hover:text-[#2C2623] disabled:opacity-50 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-3.5 space-y-1 text-xs text-[#615751]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-[#2C2623] truncate">
              {target.productTitle}
            </span>
            <span className="shrink-0 font-semibold text-[#8B1E24] tabular-nums">
              {formatRupiah(target.totalTagihan)}
            </span>
          </div>
          <p className="tabular-nums">ID Pesanan: {target.order.id}</p>
          <p>
            Pembeli: {target.buyerName} · Penjual: {target.sellerName}
          </p>
          <p>
            Tahap Sengketa:{' '}
            <span className="font-medium text-[#2C2623]">{stage}</span>
            {target.dispute.kurir_retur && target.dispute.resi_retur
              ? ` · Retur: ${target.dispute.kurir_retur} (${target.dispute.resi_retur})`
              : ''}
          </p>
        </div>

        {/* Bukti Pembeli */}
        <div className="space-y-2 border border-[#E2D8C8] bg-[#F5F0E6] p-3.5">
          <p className="text-xs font-semibold text-[#8B1E24]">
            1. Klaim &amp; Bukti Pembeli
          </p>
          <p className="text-sm text-[#2C2623] leading-relaxed">
            {target.dispute.alasan}
          </p>

          {safeBuyerPhotos.length > 0 && (
            <div className="pt-1 space-y-1.5">
              <p className="text-xs text-[#615751]">
                Foto Bukti Pembeli ({safeBuyerPhotos.length}):
              </p>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {safeBuyerPhotos.map((src, idx) => (
                  <div
                    key={`${target.order.id}_bukti_${idx}`}
                    className="aspect-square border border-[#E2D8C8] bg-[#FAF6EE] overflow-hidden"
                  >
                    <img
                      src={src}
                      alt={`Bukti sengketa ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Bukti Penjual (Sebelum Kirim & Pembelaan) */}
        <div className="space-y-2 border border-[#E2D8C8] bg-[#F5F0E6] p-3.5">
          <p className="text-xs font-semibold text-[#2C2623]">
            2. Bukti Pengiriman &amp; Pembelaan Penjual
          </p>

          {safePreShipPhotos.length > 0 ? (
            <div className="space-y-1">
              <p className="text-xs text-[#615751]">
                Foto Paket Sebelum Dikirim ({safePreShipPhotos.length}):
              </p>
              <div className="flex flex-wrap gap-2">
                {safePreShipPhotos.map((src, idx) => (
                  <img
                    key={`${target.order.id}_pre_${idx}`}
                    src={src}
                    alt={`Foto sebelum kirim ${idx + 1}`}
                    className="w-16 h-16 object-cover border border-[#E2D8C8]"
                  />
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#615751]">
              Tidak ada foto sebelum kirim tercatat.
            </p>
          )}

          {target.dispute.tanggapan_penjual ? (
            <div className="pt-2 border-t border-[#E2D8C8] space-y-1.5">
              <p className="text-xs font-medium text-[#2C2623]">
                Tanggapan Penjual:
              </p>
              <p className="text-sm text-[#2C2623] leading-relaxed">
                {target.dispute.tanggapan_penjual}
              </p>
              {safeDefensePhotos.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {safeDefensePhotos.map((src, idx) => (
                    <img
                      key={`${target.order.id}_def_${idx}`}
                      src={src}
                      alt={`Foto pembelaan ${idx + 1}`}
                      className="w-16 h-16 object-cover border border-[#E2D8C8]"
                    />
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-[#615751] italic">
              Penjual belum mengirimkan tanggapan pembelaan tambahan.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="admin-dispute-decision"
            className="block text-xs font-medium text-[#2C2623]"
          >
            Catatan Keputusan Admin (wajib)
          </label>
          <textarea
            id="admin-dispute-decision"
            rows={3}
            maxLength={300}
            disabled={resolving}
            value={keputusanAdmin}
            onChange={(e) => setKeputusanAdmin(e.target.value)}
            placeholder="Contoh: Pembeli wajib mengembalikan barang terlebih dahulu sebelum dana escrow di-refund."
            className="w-full px-3 py-2 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
          />
          <p className="text-[11px] text-[#615751]">
            Gunakan &ldquo;Setujui Retur Barang Dulu&rdquo; agar pembeli mengirim balik barang sebelum refund cair (mencegah klaim palsu).
          </p>
        </div>

        {(localError || errorMsg) && (
          <div
            role="alert"
            className="border border-[#8B1E24] bg-[#F5F0E6] p-3 text-xs text-[#8B1E24]"
          >
            {localError || errorMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E2D8C8]">
          <button
            type="button"
            disabled={resolving}
            onClick={onCancel}
            className="px-4 py-2 text-xs font-medium border border-[#E2D8C8] text-[#2C2623] hover:border-[#2C2623] disabled:opacity-60 transition-colors cursor-pointer"
          >
            Batal
          </button>

          <button
            type="button"
            disabled={resolving}
            onClick={() => handleChoose('selesai_refund')}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#8B1E24] text-[#8B1E24] hover:bg-[#8B1E24] hover:text-[#F5F0E6] disabled:opacity-60 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>
              {resolving ? 'Memproses...' : 'Refund Langsung ke Pembeli'}
            </span>
          </button>

          {!alreadyInReturn && (
            <button
              type="button"
              disabled={resolving}
              onClick={() => handleChoose('menunggu_retur')}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <PackageCheck className="w-3.5 h-3.5" />
              <span>
                {resolving ? 'Memproses...' : 'Setujui Retur Barang Dulu'}
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={resolving}
            onClick={() => handleChoose('selesai_penjual')}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#2C2623] text-[#F5F0E6] hover:bg-[#8B1E24] disabled:opacity-60 transition-colors cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>
              {resolving ? 'Memproses...' : 'Menangkan Penjual (Cairkan)'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
