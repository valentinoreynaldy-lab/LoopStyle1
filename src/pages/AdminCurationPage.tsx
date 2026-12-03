import React, { useCallback, useEffect, useState } from 'react';
import { Check, RefreshCw, X } from 'lucide-react';
import { ProductVisual } from '../components/ProductVisual';
import { useAuth } from '../contexts/AuthContext';
import { formatRupiah } from '../services/catalogService';
import {
  approveProductByAdmin,
  fetchPendingCurationProducts,
  rejectProductByAdmin,
} from '../services/productService';
import { ProductWithMeasurement } from '../types/database';

/**
 * Halaman Admin "Kurasi": meninjau produk berstatus 'menunggu_kurasi'
 * lalu menyetujui (status jadi 'aktif' + catatan kurator) atau menolak ('ditolak' + alasan).
 */
export const AdminCurationPage: React.FC = () => {
  const { user, authLoading } = useAuth();
  const [pendingProducts, setPendingProducts] = useState<
    ProductWithMeasurement[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [curatorNotes, setCuratorNotes] = useState<Record<string, string>>({});
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>(
    {}
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadPending = useCallback(async () => {
    if (!user || user.peran !== 'admin') {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const items = await fetchPendingCurationProducts();
      setPendingProducts(items);
    } catch {
      setErrorMsg('Gagal memuat daftar produk menunggu_kurasi.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadPending();
  }, [loadPending]);

  if (authLoading) {
    return (
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-16">
        <p className="text-sm text-[#615751]">Memeriksa hak akses admin...</p>
      </section>
    );
  }

  if (!user || user.peran !== 'admin') {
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
      setPendingProducts((prev) => prev.filter((p) => p.id !== productId));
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
      setPendingProducts((prev) => prev.filter((p) => p.id !== productId));
      setFeedbackMsg(`Produk ${productId} ditandai ditolak.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menolak produk.'
      );
    } finally {
      setBusyId(null);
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
            Antrean Kurasi ({pendingProducts.length})
          </h1>
          <p className="text-sm text-[#615751]">
            Periksa produk berstatus <span className="font-medium text-[#2C2623]">menunggu_kurasi</span> sebelum ditayangkan ke pembeli.
          </p>
        </div>

        <button
          type="button"
          onClick={loadPending}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border border-[#2C2623] text-[#2C2623] hover:bg-[#2C2623] hover:text-[#F5F0E6] transition-colors self-start cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Muat Ulang Antrean</span>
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
        <p className="text-sm text-[#615751]">Memuat antrean kurasi...</p>
      ) : pendingProducts.length === 0 ? (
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

                  <p className="text-sm text-[#2C2623] leading-relaxed">
                    {product.deskripsi}
                  </p>

                  {product.measurement && (
                    <p className="text-xs text-[#615751] border-t border-[#E2D8C8] pt-3 tabular-nums">
                      Ukuran: Dada {product.measurement.dada_cm} cm · Panjang{' '}
                      {product.measurement.panjang_cm} cm · Bahu{' '}
                      {product.measurement.bahu_cm} cm —{' '}
                      {product.measurement.catatan}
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
      )}
    </section>
  );
};
