import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, RefreshCw, Trash2, X } from 'lucide-react';
import {
  AdminDeleteProductModal,
  AdminDeleteTarget,
} from '../components/AdminDeleteProductModal';
import { ProductVisual } from '../components/ProductVisual';
import { useAuth } from '../contexts/AuthContext';
import { formatRupiah } from '../services/catalogService';
import {
  approveProductByAdmin,
  bulkDeleteProductsByAdmin,
  deleteProductByAdmin,
  fetchAllProductsWithMeasurementsAdmin,
  fetchAllRunningOrderProductIdsAdmin,
  rejectProductByAdmin,
} from '../services/productService';
import { ProductWithMeasurement, StatusProduk } from '../types/database';
import { formatMeasurementSummary } from '../utils/measurementSpec';

type AdminTab = 'kurasi' | 'semua';

interface AdminCurationPageProps {
  onProductMutated?: () => void;
}

/**
 * Halaman Admin "Kurasi":
 * 1. Tab Antrean Kurasi: tinjau produk 'menunggu_kurasi' (Setujui, Tolak, atau Hapus).
 * 2. Tab Semua Produk & Hapus Massal: daftar semua produk dengan filter penjual,
 *    kotak centang hapus massal, serta penguncian otomatis jika produk sedang dalam transaksi.
 */
export const AdminCurationPage: React.FC<AdminCurationPageProps> = ({
  onProductMutated,
}) => {
  const { user, authLoading } = useAuth();
  const [activeAdminTab, setActiveAdminTab] = useState<AdminTab>('kurasi');
  const [allProducts, setAllProducts] = useState<ProductWithMeasurement[]>([]);
  const [runningTxIds, setRunningTxIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [curatorNotes, setCuratorNotes] = useState<Record<string, string>>({});
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>(
    {}
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  // Filter & pilihan hapus massal (tab Semua Produk)
  const [sellerFilter, setSellerFilter] = useState<string>('Semua');
  const [statusFilter, setStatusFilter] = useState<'Semua' | StatusProduk>(
    'Semua'
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // State modal konfirmasi hapus permanen
  const [deleteTargets, setDeleteTargets] = useState<AdminDeleteTarget[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const isAdmin = !authLoading && user?.peran === 'admin';

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const [products, txIds] = await Promise.all([
        fetchAllProductsWithMeasurementsAdmin(),
        fetchAllRunningOrderProductIdsAdmin(),
      ]);
      setAllProducts(products);
      setRunningTxIds(txIds);
      setSelectedIds((prev) => {
        const next = new Set<string>();
        const existingSet = new Set(products.map((p) => p.id));
        prev.forEach((id) => {
          if (existingSet.has(id) && !txIds.has(id)) {
            next.add(id);
          }
        });
        return next;
      });
    } catch {
      setErrorMsg('Gagal memuat daftar produk dan status transaksi admin.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const pendingProducts = useMemo(
    () => allProducts.filter((p) => p.status_produk === 'menunggu_kurasi'),
    [allProducts]
  );

  const sellerOptions = useMemo(() => {
    const counts = new Map<string, number>();
    allProducts.forEach((p) => {
      counts.set(p.id_penjual, (counts.get(p.id_penjual) || 0) + 1);
    });
    return Array.from(counts.entries()).sort((a, b) =>
      a[0].localeCompare(b[0])
    );
  }, [allProducts]);

  const filteredAllProducts = useMemo(() => {
    return allProducts.filter((p) => {
      if (sellerFilter !== 'Semua' && p.id_penjual !== sellerFilter) {
        return false;
      }
      if (statusFilter !== 'Semua' && p.status_produk !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [allProducts, sellerFilter, statusFilter]);

  const deletableFilteredIds = useMemo(
    () =>
      filteredAllProducts
        .filter((p) => !runningTxIds.has(p.id))
        .map((p) => p.id),
    [filteredAllProducts, runningTxIds]
  );

  const allDeletableSelected =
    deletableFilteredIds.length > 0 &&
    deletableFilteredIds.every((id) => selectedIds.has(id));

  if (authLoading) {
    return (
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-16">
        <p className="text-sm text-[#615751]">Memeriksa hak akses admin...</p>
      </section>
    );
  }

  if (!isAdmin || !user) {
    return (
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-16">
        <div className="max-w-lg border border-[#8B1E24] bg-[#FAF6EE] p-8 space-y-3">
          <h1 className="font-display text-2xl text-[#2C2623]">
            Akses Dibatasi
          </h1>
          <p className="text-sm text-[#615751]">
            Halaman Kurasi hanya dapat diakses oleh akun dengan peran Admin yang ditetapkan di database.
          </p>
        </div>
      </section>
    );
  }

  const handleApprove = async (productId: string) => {
    setBusyId(productId);
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      await approveProductByAdmin(
        user.id,
        productId,
        curatorNotes[productId] || ''
      );
      await loadAdminData();
      setFeedbackMsg(
        `Produk ${productId} disetujui menjadi aktif dan siap tampil di Jelajah.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menyetujui produk.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (productId: string) => {
    setBusyId(productId);
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      await rejectProductByAdmin(
        user.id,
        productId,
        rejectReasons[productId] || ''
      );
      await loadAdminData();
      setFeedbackMsg(`Produk ${productId} ditandai ditolak.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menolak produk.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const toggleSelectOne = (productId: string) => {
    if (runningTxIds.has(productId)) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) {
        next.delete(productId);
      } else {
        next.add(productId);
      }
      return next;
    });
  };

  const toggleSelectAllDeletable = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allDeletableSelected) {
        deletableFilteredIds.forEach((id) => next.delete(id));
      } else {
        deletableFilteredIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const openSingleDeleteModal = (product: ProductWithMeasurement) => {
    if (runningTxIds.has(product.id)) return;
    setDeleteError(null);
    setDeleteTargets([
      {
        id: product.id,
        judul: product.judul,
        id_penjual: product.id_penjual,
      },
    ]);
  };

  const openBulkDeleteModal = () => {
    const targets = allProducts
      .filter((p) => selectedIds.has(p.id) && !runningTxIds.has(p.id))
      .map((p) => ({
        id: p.id,
        judul: p.judul,
        id_penjual: p.id_penjual,
      }));
    if (targets.length === 0) return;
    setDeleteError(null);
    setDeleteTargets(targets);
  };

  const handleConfirmDelete = async (alasan: string) => {
    if (deleteTargets.length === 0) return;
    setDeleting(true);
    setDeleteError(null);
    setErrorMsg(null);
    setFeedbackMsg(null);

    try {
      if (deleteTargets.length === 1) {
        const target = deleteTargets[0];
        await deleteProductByAdmin({
          adminUid: user.id,
          productId: target.id,
          alasan,
        });
        setFeedbackMsg(
          `Produk "${target.judul}" (${target.id}) beserta data ukuran dan fotonya berhasil dihapus permanen dan dicatat di activity_logs.`
        );
      } else {
        const result = await bulkDeleteProductsByAdmin({
          adminUid: user.id,
          productIds: deleteTargets.map((t) => t.id),
          alasan,
        });
        const skippedNote =
          result.skippedInTransactionIds.length > 0
            ? ` (${result.skippedInTransactionIds.length} produk dilewati karena sedang dalam transaksi).`
            : '';
        setFeedbackMsg(
          `${result.deletedIds.length} produk berhasil dihapus permanen dan dicatat di activity_logs.${skippedNote}`
        );
      }

      setDeleteTargets([]);
      setSelectedIds(new Set());
      await loadAdminData();
      onProductMutated?.();
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Gagal menghapus produk.'
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E2D8C8] pb-6">
        <div className="space-y-1.5">
          <p className="text-xs tracking-wider uppercase text-[#615751]">
            Panel Kurator Admin
          </p>
          <h1 className="font-display text-3xl text-[#2C2623]">
            {activeAdminTab === 'kurasi'
              ? `Antrean Kurasi (${pendingProducts.length})`
              : `Kelola Semua Produk (${allProducts.length})`}
          </h1>
          <p className="text-sm text-[#615751]">
            {activeAdminTab === 'kurasi'
              ? 'Periksa produk berstatus menunggu_kurasi sebelum ditayangkan ke pembeli.'
              : 'Filter berdasarkan penjual, hapus satu per satu, atau hapus massal produk yang tidak sesuai konsep.'}
          </p>
        </div>

        <button
          type="button"
          onClick={loadAdminData}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border border-[#2C2623] text-[#2C2623] hover:bg-[#2C2623] hover:text-[#F5F0E6] transition-colors self-start cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Muat Ulang Data</span>
        </button>
      </div>

      {/* Tab Navigasi Admin */}
      <div
        role="tablist"
        aria-label="Menu kurasi dan manajemen produk admin"
        className="flex flex-wrap gap-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeAdminTab === 'kurasi'}
          onClick={() => setActiveAdminTab('kurasi')}
          className={`px-4 py-2 text-xs font-medium border transition-colors cursor-pointer ${
            activeAdminTab === 'kurasi'
              ? 'bg-[#2C2623] text-[#F5F0E6] border-[#2C2623]'
              : 'bg-[#FAF6EE] text-[#615751] border-[#E2D8C8] hover:text-[#2C2623]'
          }`}
        >
          Antrean Kurasi ({pendingProducts.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeAdminTab === 'semua'}
          onClick={() => setActiveAdminTab('semua')}
          className={`px-4 py-2 text-xs font-medium border transition-colors cursor-pointer ${
            activeAdminTab === 'semua'
              ? 'bg-[#2C2623] text-[#F5F0E6] border-[#2C2623]'
              : 'bg-[#FAF6EE] text-[#615751] border-[#E2D8C8] hover:text-[#2C2623]'
          }`}
        >
          Semua Produk &amp; Hapus Massal ({allProducts.length})
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="border border-[#8B1E24] bg-[#FAF6EE] p-4 text-sm text-[#8B1E24]"
        >
          {errorMsg}
        </div>
      )}

      {feedbackMsg && (
        <div className="border border-[#2C2623] bg-[#FAF6EE] p-4 text-sm text-[#2C2623]">
          {feedbackMsg}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-[#615751]">Memuat daftar produk...</p>
      ) : activeAdminTab === 'kurasi' ? (
        pendingProducts.length === 0 ? (
          <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-10 text-center space-y-2">
            <h2 className="font-display text-2xl text-[#2C2623]">
              Tidak ada produk menunggu_kurasi
            </h2>
            <p className="text-sm text-[#615751]">
              Semua produk yang diunggah penjual sudah selesai diperiksa.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {pendingProducts.map((product) => {
              const isBusy = busyId === product.id;
              const inTransaction = runningTxIds.has(product.id);
              return (
                <article
                  key={product.id}
                  className="border border-[#E2D8C8] bg-[#FAF6EE] p-6 grid grid-cols-1 lg:grid-cols-12 gap-6"
                >
                  <div className="lg:col-span-4 space-y-2">
                    <div className="border border-[#E2D8C8] overflow-hidden">
                      <ProductVisual
                        foto={product.foto[0] || 'svg:scarf'}
                        judul={product.judul}
                        kategori={product.kategori}
                      />
                    </div>
                    {product.foto.length > 1 && (
                      <p className="text-xs text-[#615751] tabular-nums">
                        Total foto terlampir: {product.foto.length} foto
                      </p>
                    )}
                  </div>

                  <div className="lg:col-span-8 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="text-xs text-[#615751] flex flex-wrap items-center gap-2">
                          <span>{product.kategori}</span>
                          <span aria-hidden="true">·</span>
                          <span>Kondisi {product.kondisi}/10</span>
                          <span aria-hidden="true">·</span>
                          <span>Penjual: {product.id_penjual}</span>
                        </div>
                        <h2 className="font-display text-2xl text-[#2C2623]">
                          {product.judul}
                        </h2>
                        <p className="text-lg font-semibold text-[#8B1E24] tabular-nums">
                          {formatRupiah(product.harga)}
                        </p>
                      </div>

                      <div className="flex flex-col items-start sm:items-end gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy || inTransaction}
                          onClick={() => openSingleDeleteModal(product)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#8B1E24] text-[#8B1E24] hover:bg-[#8B1E24] hover:text-[#F5F0E6] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hapus Produk</span>
                        </button>
                        {inTransaction && (
                          <span className="text-[11px] text-[#8B1E24]">
                            Produk sedang dalam transaksi
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="text-sm text-[#2C2623] leading-relaxed">
                      {product.deskripsi}
                    </p>

                    {product.measurement && (
                      <p className="text-xs text-[#615751] border-t border-[#E2D8C8] pt-3 tabular-nums">
                        Ukuran ({product.kategori}):{' '}
                        {formatMeasurementSummary(
                          product.kategori,
                          product.measurement
                        )}{' '}
                        — {product.measurement.catatan}
                      </p>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-[#E2D8C8] pt-4">
                      <div className="space-y-2">
                        <label
                          htmlFor={`note-${product.id}`}
                          className="block text-xs font-medium text-[#2C2623]"
                        >
                          Catatan Kurator (jika disetujui)
                        </label>
                        <input
                          id={`note-${product.id}`}
                          type="text"
                          maxLength={400}
                          value={curatorNotes[product.id] || ''}
                          onChange={(e) =>
                            setCuratorNotes((prev) => ({
                              ...prev,
                              [product.id]: e.target.value,
                            }))
                          }
                          placeholder="Contoh: Bahan katun asli, bersih, siap kirim."
                          className="w-full px-3 py-2 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#2C2623]"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleApprove(product.id)}
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#2C2623] text-[#F5F0E6] hover:bg-[#8B1E24] disabled:opacity-60 transition-colors cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Setujui Jadi Aktif</span>
                        </button>
                      </div>

                      <div className="space-y-2">
                        <label
                          htmlFor={`reason-${product.id}`}
                          className="block text-xs font-medium text-[#2C2623]"
                        >
                          Alasan Penolakan (wajib jika ditolak)
                        </label>
                        <input
                          id={`reason-${product.id}`}
                          type="text"
                          maxLength={400}
                          value={rejectReasons[product.id] || ''}
                          onChange={(e) =>
                            setRejectReasons((prev) => ({
                              ...prev,
                              [product.id]: e.target.value,
                            }))
                          }
                          placeholder="Contoh: Foto buram atau ukuran cm belum lengkap."
                          className="w-full px-3 py-2 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleReject(product.id)}
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border border-[#8B1E24] text-[#8B1E24] hover:bg-[#8B1E24] hover:text-[#F5F0E6] disabled:opacity-60 transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Tolak Produk</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : (
        <div className="space-y-6">
          {/* Bar Filter Penjual, Status, dan Hapus Massal */}
          <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-5 space-y-1.5">
                <label
                  htmlFor="admin-filter-penjual"
                  className="block text-xs font-medium text-[#2C2623]"
                >
                  Filter Berdasarkan Penjual
                </label>
                <select
                  id="admin-filter-penjual"
                  value={sellerFilter}
                  onChange={(e) => setSellerFilter(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                >
                  <option value="Semua">
                    Semua Penjual ({allProducts.length} produk)
                  </option>
                  {sellerOptions.map(([sellerId, count]) => (
                    <option key={sellerId} value={sellerId}>
                      {sellerId} ({count} produk)
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3 space-y-1.5">
                <label
                  htmlFor="admin-filter-status"
                  className="block text-xs font-medium text-[#2C2623]"
                >
                  Status Produk
                </label>
                <select
                  id="admin-filter-status"
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as 'Semua' | StatusProduk)
                  }
                  className="w-full px-3 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                >
                  <option value="Semua">Semua Status</option>
                  <option value="aktif">aktif</option>
                  <option value="menunggu_kurasi">menunggu_kurasi</option>
                  <option value="direservasi">direservasi</option>
                  <option value="terjual">terjual</option>
                  <option value="ditolak">ditolak</option>
                </select>
              </div>

              <div className="md:col-span-4 flex flex-wrap items-center md:justify-end gap-2">
                <button
                  type="button"
                  disabled={selectedIds.size === 0}
                  onClick={openBulkDeleteModal}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus yang Dipilih ({selectedIds.size})</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E2D8C8] text-xs text-[#615751]">
              <label className="inline-flex items-center gap-2 cursor-pointer text-[#2C2623] font-medium">
                <input
                  type="checkbox"
                  checked={allDeletableSelected}
                  disabled={deletableFilteredIds.length === 0}
                  onChange={toggleSelectAllDeletable}
                  className="w-4 h-4 accent-[#8B1E24]"
                />
                <span>
                  Pilih semua yang bisa dihapus ({deletableFilteredIds.length}{' '}
                  produk)
                </span>
              </label>
              <span>
                Menampilkan {filteredAllProducts.length} dari{' '}
                {allProducts.length} produk
              </span>
            </div>
          </div>

          {filteredAllProducts.length === 0 ? (
            <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-10 text-center text-sm text-[#615751]">
              Tidak ada produk yang cocok dengan filter penjual/status ini.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredAllProducts.map((product) => {
                const inTransaction = runningTxIds.has(product.id);
                const isChecked = selectedIds.has(product.id);
                const isBusy = busyId === product.id;

                return (
                  <article
                    key={product.id}
                    className="border border-[#E2D8C8] bg-[#FAF6EE] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-4 min-w-0">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={inTransaction}
                        aria-label={`Pilih ${product.judul}`}
                        onChange={() => toggleSelectOne(product.id)}
                        className="mt-1 w-4 h-4 accent-[#8B1E24] shrink-0 disabled:opacity-40"
                      />

                      <div className="w-20 h-16 border border-[#E2D8C8] overflow-hidden shrink-0">
                        <ProductVisual
                          foto={product.foto[0] || 'svg:scarf'}
                          judul={product.judul}
                          kategori={product.kategori}
                        />
                      </div>

                      <div className="space-y-1 min-w-0">
                        <div className="text-xs text-[#615751] flex flex-wrap items-center gap-2">
                          <span className="font-medium text-[#2C2623]">
                            {product.status_produk}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{product.kategori}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">ID: {product.id}</span>
                          <span aria-hidden="true">·</span>
                          <span>Penjual: {product.id_penjual}</span>
                        </div>
                        <h3 className="font-display text-lg text-[#2C2623] truncate">
                          {product.judul}
                        </h3>
                        <p className="text-sm font-semibold text-[#8B1E24] tabular-nums">
                          {formatRupiah(product.harga)} · {product.foto.length}{' '}
                          foto
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0 pl-8 lg:pl-0">
                      {inTransaction && product.status_produk !== 'ditolak' && (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            maxLength={400}
                            value={rejectReasons[product.id] || ''}
                            onChange={(e) =>
                              setRejectReasons((prev) => ({
                                ...prev,
                                [product.id]: e.target.value,
                              }))
                            }
                            placeholder="Alasan tolak (min. 5 karakter)"
                            className="px-2.5 py-1.5 text-xs bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleReject(product.id)}
                            className="px-3 py-1.5 text-xs font-medium border border-[#2C2623] text-[#2C2623] hover:bg-[#2C2623] hover:text-[#F5F0E6] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                          >
                            Tandai Ditolak
                          </button>
                        </div>
                      )}

                      <div className="flex flex-col items-start sm:items-end gap-1">
                        <button
                          type="button"
                          disabled={inTransaction || isBusy}
                          onClick={() => openSingleDeleteModal(product)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#8B1E24] text-[#8B1E24] hover:bg-[#8B1E24] hover:text-[#F5F0E6] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hapus Produk</span>
                        </button>
                        {inTransaction && (
                          <span className="text-[11px] text-[#8B1E24]">
                            Produk sedang dalam transaksi
                          </span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      <AdminDeleteProductModal
        targets={deleteTargets}
        deleting={deleting}
        errorMsg={deleteError}
        onCancel={() => {
          if (!deleting) {
            setDeleteTargets([]);
            setDeleteError(null);
          }
        }}
        onConfirm={handleConfirmDelete}
      />
    </section>
  );
};
