import React, { useEffect, useState } from 'react';
import { AlertTriangle, X, XCircle } from 'lucide-react';
import { AdminEnrichedOrder } from '../services/adminOrderService';
import { formatRupiah } from '../services/catalogService';

interface AdminCancelOrderModalProps {
  target: AdminEnrichedOrder | null;
  cancelling: boolean;
  errorMsg?: string | null;
  onCancel: () => void;
  onConfirm: (alasan: string) => void;
}

/**
 * Dialog konfirmasi pembatalan pesanan berstatus menunggu_bayar khusus Admin,
 * dilengkapi kolom alasan singkat opsional untuk dicatat ke activity_logs.
 */
export const AdminCancelOrderModal: React.FC<AdminCancelOrderModalProps> = ({
  target,
  cancelling,
  errorMsg,
  onCancel,
  onConfirm,
}) => {
  const [alasan, setAlasan] = useState('');

  useEffect(() => {
    setAlasan('');
  }, [target]);

  if (!target) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-cancel-order-dialog-title"
      className="fixed inset-0 z-50 bg-[#2C2623]/60 flex items-center justify-center p-4"
    >
      <div className="bg-[#FAF6EE] border border-[#E2D8C8] max-w-md w-full p-6 space-y-5 shadow-lg">
        <div className="flex items-start justify-between gap-4 border-b border-[#E2D8C8] pb-4">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-[#8B1E24] shrink-0" />
            <h2
              id="admin-cancel-order-dialog-title"
              className="font-display text-xl text-[#2C2623]"
            >
              Batalkan Pesanan
            </h2>
          </div>
          <button
            type="button"
            disabled={cancelling}
            onClick={onCancel}
            aria-label="Tutup dialog"
            className="text-[#615751] hover:text-[#2C2623] disabled:opacity-50 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-[#2C2623] leading-relaxed">
          Yakin ingin membatalkan pesanan yang belum dibayar ini? Status pesanan akan diubah menjadi <span className="font-medium">dibatalkan</span>, produk terkait kembali menjadi <span className="font-medium">aktif</span>, serta reservasi dan item keranjang terkait akan dilepas.
        </p>

        <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-3 space-y-1 text-xs text-[#615751]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-[#2C2623] truncate">
              {target.productTitle}
            </span>
            <span className="shrink-0 font-semibold text-[#8B1E24] tabular-nums">
              {formatRupiah(target.totalTagihan)}
            </span>
          </div>
          <p className="tabular-nums">ID Pesanan: {target.order.id}</p>
          <p>Pembeli: {target.buyerName}</p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="admin-cancel-order-reason"
            className="block text-xs font-medium text-[#2C2623]"
          >
            Alasan pembatalan (opsional)
          </label>
          <textarea
            id="admin-cancel-order-reason"
            rows={2}
            maxLength={400}
            disabled={cancelling}
            value={alasan}
            onChange={(e) => setAlasan(e.target.value)}
            placeholder="Contoh: Pesanan tes tahap percobaan atau melewati batas pembayaran."
            className="w-full px-3 py-2 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
          />
          <p className="text-[11px] text-[#615751]">
            Admin, ID pesanan, alasan, dan waktu akan dicatat di activity_logs.
          </p>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="border border-[#8B1E24] bg-[#F5F0E6] p-3 text-xs text-[#8B1E24]"
          >
            {errorMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-[#E2D8C8]">
          <button
            type="button"
            disabled={cancelling}
            onClick={onCancel}
            className="px-4 py-2 text-xs font-medium border border-[#E2D8C8] text-[#2C2623] hover:border-[#2C2623] disabled:opacity-60 transition-colors cursor-pointer"
          >
            Kembali
          </button>
          <button
            type="button"
            disabled={cancelling}
            onClick={() => onConfirm(alasan)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 transition-colors cursor-pointer"
          >
            <XCircle className="w-3.5 h-3.5" />
            <span>
              {cancelling ? 'Membatalkan...' : 'Ya, Batalkan Pesanan'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
