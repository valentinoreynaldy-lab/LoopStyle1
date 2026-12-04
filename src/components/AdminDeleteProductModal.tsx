import React, { useEffect, useState } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';

export interface AdminDeleteTarget {
  id: string;
  judul: string;
  id_penjual?: string;
}

interface AdminDeleteProductModalProps {
  targets: AdminDeleteTarget[];
  deleting: boolean;
  errorMsg?: string | null;
  onCancel: () => void;
  onConfirm: (alasan: string) => void;
}

/**
 * Dialog konfirmasi hapus produk permanen khusus Admin,
 * dilengkapi kolom alasan penghapusan opsional untuk dicatat di activity_logs.
 */
export const AdminDeleteProductModal: React.FC<
  AdminDeleteProductModalProps
> = ({ targets, deleting, errorMsg, onCancel, onConfirm }) => {
  const [alasan, setAlasan] = useState('');

  useEffect(() => {
    setAlasan('');
  }, [targets]);

  if (targets.length === 0) return null;

  const isBulk = targets.length > 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-delete-dialog-title"
      className="fixed inset-0 z-50 bg-[#2C2623]/60 flex items-center justify-center p-4"
    >
      <div className="bg-[#FAF6EE] border border-[#E2D8C8] max-w-md w-full p-6 space-y-5 shadow-lg">
        <div className="flex items-start justify-between gap-4 border-b border-[#E2D8C8] pb-4">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-[#8B1E24] shrink-0" />
            <h2
              id="admin-delete-dialog-title"
              className="font-display text-xl text-[#2C2623]"
            >
              {isBulk ? `Hapus ${targets.length} Produk` : 'Hapus Produk'}
            </h2>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            aria-label="Tutup dialog"
            className="text-[#615751] hover:text-[#2C2623] disabled:opacity-50 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-[#2C2623] leading-relaxed">
          {isBulk
            ? `Yakin ingin menghapus ${targets.length} produk yang dipilih secara permanen? Tindakan ini tidak bisa dibatalkan.`
            : 'Yakin ingin menghapus produk ini secara permanen? Tindakan ini tidak bisa dibatalkan.'}
        </p>

        <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-3 space-y-1 max-h-36 overflow-y-auto text-xs text-[#615751]">
          {targets.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-2">
              <span className="font-medium text-[#2C2623] truncate">
                {item.judul}
              </span>
              <span className="shrink-0 tabular-nums">{item.id}</span>
            </div>
          ))}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="admin-delete-reason"
            className="block text-xs font-medium text-[#2C2623]"
          >
            Alasan penghapusan (opsional)
          </label>
          <textarea
            id="admin-delete-reason"
            rows={2}
            maxLength={400}
            disabled={deleting}
            value={alasan}
            onChange={(e) => setAlasan(e.target.value)}
            placeholder="Contoh: Tidak sesuai konsep kurasi atau membersihkan data contoh."
            className="w-full px-3 py-2 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
          />
          <p className="text-[11px] text-[#615751]">
            Alasan akan dicatat bersama ID produk dan penjual di activity_logs.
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
            disabled={deleting}
            onClick={onCancel}
            className="px-4 py-2 text-xs font-medium border border-[#E2D8C8] text-[#2C2623] hover:border-[#2C2623] disabled:opacity-60 transition-colors cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => onConfirm(alasan)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{deleting ? 'Menghapus...' : 'Ya, Hapus Permanen'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
