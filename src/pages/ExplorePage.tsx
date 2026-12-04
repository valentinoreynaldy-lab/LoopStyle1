import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, SlidersHorizontal, Trash2 } from 'lucide-react';
import {
  AdminDeleteProductModal,
  AdminDeleteTarget,
} from '../components/AdminDeleteProductModal';
import { ProductVisual } from '../components/ProductVisual';
import { useAuth } from '../contexts/AuthContext';
import {
  fetchActiveProductsFromFirestore,
  formatRupiah,
} from '../services/catalogService';
import {
  deleteProductByAdmin,
  fetchAllRunningOrderProductIdsAdmin,
} from '../services/productService';
import { ProductWithMeasurement } from '../types/database';
import { ALLOWED_CATEGORIES, sanitizeText } from '../utils/sanitize';

interface ExplorePageProps {
  onSelectProduct: (product: ProductWithMeasurement) => void;
  onProductMutated?: () => void;
}

type PriceRangeFilter = 'semua' | 'under_200' | '200_500' | 'above_500';
type SizeFilter = 'semua' | 'sm' | 'l' | 'xl';
type ConditionFilter = 'semua' | '8plus' | '9plus';

/**
 * Halaman Jelajah (Koleksi): menampilkan produk berstatus 'aktif'
 * dengan pencarian kata kunci serta filter kategori, harga, dan ukuran/kondisi.
 */
export const ExplorePage: React.FC<ExplorePageProps> = ({
  onSelectProduct,
  onProductMutated,
}) => {
  const { user, authLoading } = useAuth();
  const isAdmin = !authLoading && user?.peran === 'admin';

  const [products, setProducts] = useState<ProductWithMeasurement[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [adminFeedback, setAdminFeedback] = useState<string | null>(null);

  const [runningTxIds, setRunningTxIds] = useState<Set<string>>(new Set());
  const [deleteTarget, setDeleteTarget] = useState<AdminDeleteTarget | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [keyword, setKeyword] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('Semua');
  const [priceFilter, setPriceFilter] = useState<PriceRangeFilter>('semua');
  const [sizeFilter, setSizeFilter] = useState<SizeFilter>('semua');
  const [conditionFilter, setConditionFilter] =
    useState<ConditionFilter>('semua');

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const items = await fetchActiveProductsFromFirestore();
      setProducts(items);
    } catch {
      setErrorMsg('Gagal memuat katalog produk dari database.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    let active = true;
    if (!isAdmin) {
      setRunningTxIds(new Set());
      return;
    }
    fetchAllRunningOrderProductIdsAdmin()
      .then((ids) => {
        if (active) setRunningTxIds(ids);
      })
      .catch(() => {
        // Pengecekan ulang tetap berjalan di deleteProductByAdmin
      });
    return () => {
      active = false;
    };
  }, [isAdmin]);

  const handleConfirmAdminDelete = async (alasan: string) => {
    if (!isAdmin || !user || !deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    setAdminFeedback(null);
    try {
      await deleteProductByAdmin({
        adminUid: user.id,
        productId: deleteTarget.id,
        alasan,
      });
      setProducts((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      setAdminFeedback(
        `Produk "${deleteTarget.judul}" berhasil dihapus permanen dan dicatat di activity_logs.`
      );
      setDeleteTarget(null);
      onProductMutated?.();
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Gagal menghapus produk.'
      );
    } finally {
      setDeleting(false);
    }
  };

  const filteredProducts = useMemo(() => {
    const cleanQuery = sanitizeText(keyword, 80).toLowerCase();

    return products.filter((item) => {
      if (item.status_produk !== 'aktif') return false;

      if (cleanQuery) {
        const matchText =
          item.judul.toLowerCase().includes(cleanQuery) ||
          item.deskripsi.toLowerCase().includes(cleanQuery) ||
          item.kategori.toLowerCase().includes(cleanQuery);
        if (!matchText) return false;
      }

      if (categoryFilter !== 'Semua' && item.kategori !== categoryFilter) {
        return false;
      }

      if (priceFilter === 'under_200' && item.harga >= 200000) return false;
      if (
        priceFilter === '200_500' &&
        (item.harga < 200000 || item.harga > 500000)
      ) {
        return false;
      }
      if (priceFilter === 'above_500' && item.harga <= 500000) return false;

      if (conditionFilter === '8plus' && item.kondisi < 8) return false;
      if (conditionFilter === '9plus' && item.kondisi < 9) return false;

      if (sizeFilter !== 'semua') {
        const chest = item.measurement?.dada_cm ?? 0;
        if (sizeFilter === 'sm' && (chest <= 0 || chest > 104)) return false;
        if (sizeFilter === 'l' && (chest < 105 || chest > 112)) return false;
        if (sizeFilter === 'xl' && chest <= 112) return false;
      }

      return true;
    });
  }, [
    products,
    keyword,
    categoryFilter,
    priceFilter,
    sizeFilter,
    conditionFilter,
  ]);

  const resetFilters = () => {
    setKeyword('');
    setCategoryFilter('Semua');
    setPriceFilter('semua');
    setSizeFilter('semua');
    setConditionFilter('semua');
  };

  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-8">
      <div className="border-b border-[#E2D8C8] pb-6 space-y-2">
        <p className="text-xs tracking-wider uppercase text-[#615751]">
          Jelajah Koleksi Terkurasi
        </p>
        <h1 className="font-display text-3xl sm:text-4xl text-[#2C2623]">
          Temukan Pakaian Preloved Pilihan
        </h1>
        <p className="text-sm text-[#615751]">
          Menampilkan {filteredProducts.length} produk berstatus aktif yang telah lolos kurasi.
        </p>
      </div>

      {/* Panel Pencarian & Filter */}
      <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-5 space-y-1.5">
            <label
              htmlFor="jelajah-cari"
              className="block text-xs font-medium text-[#2C2623]"
            >
              Kata Kunci
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-[#615751] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="jelajah-cari"
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Cari jaket, blazer, sutra, rajut..."
                className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
              />
            </div>
          </div>

          <div className="md:col-span-2 space-y-1.5">
            <label
              htmlFor="filter-kategori"
              className="block text-xs font-medium text-[#2C2623]"
            >
              Kategori
            </label>
            <select
              id="filter-kategori"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full px-3 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
            >
              <option value="Semua">Semua</option>
              {ALLOWED_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 space-y-1.5">
            <label
              htmlFor="filter-harga"
              className="block text-xs font-medium text-[#2C2623]"
            >
              Rentang Harga
            </label>
            <select
              id="filter-harga"
              value={priceFilter}
              onChange={(e) =>
                setPriceFilter(e.target.value as PriceRangeFilter)
              }
              className="w-full px-3 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
            >
              <option value="semua">Semua Harga</option>
              <option value="under_200">&lt; Rp 200.000</option>
              <option value="200_500">Rp 200rb – 500rb</option>
              <option value="above_500">&gt; Rp 500.000</option>
            </select>
          </div>

          <div className="md:col-span-3 grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="filter-ukuran"
                className="block text-xs font-medium text-[#2C2623]"
              >
                Ukuran Dada
              </label>
              <select
                id="filter-ukuran"
                value={sizeFilter}
                onChange={(e) => setSizeFilter(e.target.value as SizeFilter)}
                className="w-full px-2.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
              >
                <option value="semua">Semua</option>
                <option value="sm">S/M (≤104 cm)</option>
                <option value="l">L (105-112 cm)</option>
                <option value="xl">XL (&gt;112 cm)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="filter-kondisi"
                className="block text-xs font-medium text-[#2C2623]"
              >
                Kondisi
              </label>
              <select
                id="filter-kondisi"
                value={conditionFilter}
                onChange={(e) =>
                  setConditionFilter(e.target.value as ConditionFilter)
                }
                className="w-full px-2.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
              >
                <option value="semua">Semua</option>
                <option value="8plus">Skala ≥ 8/10</option>
                <option value="9plus">Skala ≥ 9/10</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-[#E2D8C8] text-xs text-[#615751]">
          <span className="inline-flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Menampilkan {filteredProducts.length} hasil cocok</span>
          </span>
          <button
            type="button"
            onClick={resetFilters}
            className="text-[#8B1E24] hover:underline font-medium cursor-pointer"
          >
            Atur Ulang Filter
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="border border-[#8B1E24] bg-[#FAF6EE] p-4 text-sm text-[#8B1E24]">
          {errorMsg}
        </div>
      )}

      {isAdmin && adminFeedback && (
        <div className="border border-[#2C2623] bg-[#FAF6EE] p-4 text-sm text-[#2C2623]">
          {adminFeedback}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="border border-[#E2D8C8] bg-[#FAF6EE] p-4 space-y-3 animate-pulse"
            >
              <div className="aspect-[4/3] bg-[#EDE5D7]" />
              <div className="h-4 bg-[#EDE5D7] w-2/3" />
              <div className="h-4 bg-[#EDE5D7] w-1/3" />
            </div>
          ))}
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-10 text-center space-y-3">
          <p className="font-display text-2xl text-[#2C2623]">
            Tidak ada produk yang cocok
          </p>
          <p className="text-sm text-[#615751]">
            Coba ubah kata kunci pencarian atau atur ulang filter di atas.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="px-5 py-2.5 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] transition-colors cursor-pointer"
          >
            Tampilkan Semua Produk Aktif
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
          {filteredProducts.map((product) => (
            <article
              key={product.id}
              className="group border border-[#E2D8C8] bg-[#FAF6EE] flex flex-col justify-between transition-transform duration-200 ease-out hover:-translate-y-0.5"
            >
              <div>
                <button
                  type="button"
                  onClick={() => onSelectProduct(product)}
                  className="w-full text-left block cursor-pointer"
                >
                  <ProductVisual
                    foto={product.foto[0] || 'svg:scarf'}
                    judul={product.judul}
                    kategori={product.kategori}
                  />
                </button>
                <div className="p-5 space-y-2">
                  <div className="text-xs text-[#615751] flex items-center gap-1.5">
                    <span>{product.kategori}</span>
                    <span aria-hidden="true">·</span>
                    <span>Kondisi {product.kondisi}/10</span>
                  </div>
                  <h2 className="font-display text-lg text-[#2C2623] leading-snug">
                    <button
                      type="button"
                      onClick={() => onSelectProduct(product)}
                      className="text-left hover:text-[#8B1E24] transition-colors cursor-pointer"
                    >
                      {product.judul}
                    </button>
                  </h2>
                  <p className="text-base font-semibold text-[#8B1E24] tabular-nums">
                    {formatRupiah(product.harga)}
                  </p>
                  {product.measurement && (
                    <p className="text-xs text-[#615751] tabular-nums pt-1">
                      Dada {product.measurement.dada_cm} cm · Panjang{' '}
                      {product.measurement.panjang_cm} cm
                    </p>
                  )}
                </div>
              </div>
              <div className="px-5 pb-5 space-y-2">
                <button
                  type="button"
                  onClick={() => onSelectProduct(product)}
                  className="w-full py-2.5 text-xs font-medium border border-[#2C2623] text-[#2C2623] hover:bg-[#2C2623] hover:text-[#F5F0E6] transition-colors cursor-pointer"
                >
                  Lihat Detail Produk
                </button>

                {/* Tombol Hapus Produk hanya dirender untuk Admin */}
                {isAdmin && (() => {
                  const inTransaction = runningTxIds.has(product.id);
                  return (
                    <div className="space-y-1">
                      <button
                        type="button"
                        disabled={inTransaction}
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget({
                            id: product.id,
                            judul: product.judul,
                            id_penjual: product.id_penjual,
                          });
                        }}
                        className="w-full py-2 inline-flex items-center justify-center gap-1.5 text-xs font-medium border border-[#8B1E24] text-[#8B1E24] hover:bg-[#8B1E24] hover:text-[#F5F0E6] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus Produk</span>
                      </button>
                      {inTransaction && (
                        <p className="text-[11px] text-[#8B1E24] text-center">
                          Produk sedang dalam transaksi
                        </p>
                      )}
                    </div>
                  );
                })()}
              </div>
            </article>
          ))}
        </div>
      )}

      {isAdmin && (
        <AdminDeleteProductModal
          targets={deleteTarget ? [deleteTarget] : []}
          deleting={deleting}
          errorMsg={deleteError}
          onCancel={() => {
            if (!deleting) {
              setDeleteTarget(null);
              setDeleteError(null);
            }
          }}
          onConfirm={handleConfirmAdminDelete}
        />
      )}
    </section>
  );
};
