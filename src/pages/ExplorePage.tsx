import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import {
  AdminDeleteProductModal,
  AdminDeleteTarget,
} from '../components/AdminDeleteProductModal';
import { CategoryFilterBar } from '../components/CategoryFilterBar';
import { ProductCard } from '../components/ProductCard';
import { useAuth } from '../contexts/AuthContext';
import { fetchActiveProductsFromFirestore } from '../services/catalogService';
import {
  deleteProductByAdmin,
  fetchAllRunningOrderProductIdsAdmin,
} from '../services/productService';
import {
  fetchAllSellerDirectory,
  getSellerMetaFromDirectory,
  SellerCardMeta,
} from '../services/storeProfileService';
import { ProductWithMeasurement } from '../types/database';
import {
  isUpperBodyCategory,
  normalizeCategory,
} from '../utils/measurementSpec';
import { ALLOWED_CATEGORIES, sanitizeText } from '../utils/sanitize';

interface ExplorePageProps {
  onSelectProduct: (product: ProductWithMeasurement) => void;
  onProductMutated?: () => void;
}

type PriceRangeFilter = 'semua' | 'under_200' | '200_500' | 'above_500';
type SizeFilter = 'semua' | 'sm' | 'l' | 'xl';
type ConditionFilter = 'semua' | '8plus' | '9plus';
type SortOption = 'terbaru' | 'termurah' | 'termahal' | 'kondisi_terbaik';

function extractProductOrderScore(id: string): number {
  const match = id.match(/(\d+)/);
  return match ? Number(match[1]) : 0;
}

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
  const [sortBy, setSortBy] = useState<SortOption>('terbaru');

  const sizeFilterMode = useMemo(() => {
    if (categoryFilter === 'Bawahan') return 'bottom' as const;
    if (categoryFilter === 'Sepatu') return 'shoe' as const;
    if (
      categoryFilter === 'Tas' ||
      categoryFilter === 'Topi' ||
      categoryFilter === 'Aksesori'
    ) {
      return 'none' as const;
    }
    return 'upper' as const;
  }, [categoryFilter]);

  const handleCategoryChange = (nextCategory: string) => {
    setCategoryFilter(nextCategory);
    setSizeFilter('semua');
  };

  const [sellerDirectory, setSellerDirectory] = useState<
    Map<string, SellerCardMeta>
  >(new Map());

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [items, directory] = await Promise.all([
        fetchActiveProductsFromFirestore(),
        fetchAllSellerDirectory(),
      ]);
      setProducts(items);
      setSellerDirectory(directory);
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

      const itemCat = normalizeCategory(item.kategori);
      if (categoryFilter !== 'Semua' && itemCat !== categoryFilter) {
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

      if (sizeFilter !== 'semua' && sizeFilterMode !== 'none') {
        const primaryMetric = item.measurement?.dada_cm ?? 0;
        if (sizeFilterMode === 'upper') {
          if (!isUpperBodyCategory(itemCat)) return false;
          if (sizeFilter === 'sm' && (primaryMetric <= 0 || primaryMetric > 104))
            return false;
          if (
            sizeFilter === 'l' &&
            (primaryMetric < 105 || primaryMetric > 112)
          )
            return false;
          if (sizeFilter === 'xl' && primaryMetric <= 112) return false;
        } else if (sizeFilterMode === 'bottom') {
          if (sizeFilter === 'sm' && (primaryMetric <= 0 || primaryMetric > 76))
            return false;
          if (sizeFilter === 'l' && (primaryMetric < 77 || primaryMetric > 86))
            return false;
          if (sizeFilter === 'xl' && primaryMetric <= 86) return false;
        } else if (sizeFilterMode === 'shoe') {
          if (sizeFilter === 'sm' && (primaryMetric <= 0 || primaryMetric > 38))
            return false;
          if (sizeFilter === 'l' && (primaryMetric < 39 || primaryMetric > 41))
            return false;
          if (sizeFilter === 'xl' && primaryMetric < 42) return false;
        }
      }

      return true;
    }).sort((a, b) => {
      if (sortBy === 'termurah') return a.harga - b.harga;
      if (sortBy === 'termahal') return b.harga - a.harga;
      if (sortBy === 'kondisi_terbaik') {
        return b.kondisi - a.kondisi || b.harga - a.harga;
      }
      return extractProductOrderScore(b.id) - extractProductOrderScore(a.id);
    });
  }, [
    products,
    keyword,
    categoryFilter,
    priceFilter,
    sizeFilter,
    sizeFilterMode,
    conditionFilter,
    sortBy,
  ]);

  const resetFilters = () => {
    setKeyword('');
    setCategoryFilter('Semua');
    setPriceFilter('semua');
    setSizeFilter('semua');
    setConditionFilter('semua');
    setSortBy('terbaru');
  };

  const exploreCategories = useMemo(
    () => ['Semua', ...ALLOWED_CATEGORIES],
    []
  );

  return (
    <section className="max-w-[1200px] mx-auto px-3 sm:px-6 py-6 sm:py-12 space-y-5 sm:space-y-8">
      <div className="border-b border-[#E2D8C8] pb-4 sm:pb-6 space-y-2">
        <p className="text-xs tracking-wider uppercase text-[#615751]">
          Jelajah Koleksi Terkurasi
        </p>
        <h1 className="font-display text-2xl sm:text-4xl text-[#2C2623]">
          Temukan Pakaian Preloved Pilihan
        </h1>
        <p className="text-sm text-[#615751]">
          Menampilkan {filteredProducts.length} produk berstatus aktif yang telah lolos kurasi.
        </p>
      </div>

      {/* Filter Kategori Sticky & Geser Horizontal */}
      <CategoryFilterBar
        categories={exploreCategories}
        selectedCategory={categoryFilter}
        onSelectCategory={handleCategoryChange}
      />

      {/* Panel Pencarian & Filter */}
      <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-3.5 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 sm:gap-4 items-end">
          <div className="md:col-span-5 space-y-1.5 min-w-0">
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
                placeholder="Cari jaket, celana, sepatu, tas, topi, rajut..."
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
              />
            </div>
          </div>

          <div className="md:col-span-2 space-y-1.5 min-w-0">
            <label
              htmlFor="filter-kategori"
              className="block text-xs font-medium text-[#2C2623]"
            >
              Kategori
            </label>
            <select
              id="filter-kategori"
              value={categoryFilter}
              onChange={(e) => handleCategoryChange(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
            >
              <option value="Semua">Semua</option>
              {ALLOWED_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 space-y-1.5 min-w-0">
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
              className="w-full min-h-[44px] px-3 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
            >
              <option value="semua">Semua Harga</option>
              <option value="under_200">&lt; Rp 200.000</option>
              <option value="200_500">Rp 200rb – 500rb</option>
              <option value="above_500">&gt; Rp 500.000</option>
            </select>
          </div>

          <div className="md:col-span-3 grid grid-cols-2 gap-2.5 sm:gap-3 min-w-0">
            <div className="space-y-1.5 min-w-0">
              <label
                htmlFor="filter-ukuran"
                className="block text-xs font-medium text-[#2C2623]"
              >
                {sizeFilterMode === 'bottom'
                  ? 'Lingkar Pinggang'
                  : sizeFilterMode === 'shoe'
                    ? 'Ukuran Sepatu'
                    : sizeFilterMode === 'none'
                      ? 'Ukuran'
                      : 'Ukuran Dada'}
              </label>
              <select
                id="filter-ukuran"
                value={sizeFilter}
                disabled={sizeFilterMode === 'none'}
                onChange={(e) => setSizeFilter(e.target.value as SizeFilter)}
                className="w-full min-h-[44px] px-2.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] disabled:opacity-60 focus:outline-none focus:border-[#8B1E24]"
              >
                {sizeFilterMode === 'none' ? (
                  <option value="semua">Semua Dimensi</option>
                ) : sizeFilterMode === 'bottom' ? (
                  <>
                    <option value="semua">Semua</option>
                    <option value="sm">S/M (≤76 cm)</option>
                    <option value="l">L (77–86 cm)</option>
                    <option value="xl">XL (&gt;86 cm)</option>
                  </>
                ) : sizeFilterMode === 'shoe' ? (
                  <>
                    <option value="semua">Semua</option>
                    <option value="sm">EU ≤38</option>
                    <option value="l">EU 39–41</option>
                    <option value="xl">EU ≥42</option>
                  </>
                ) : (
                  <>
                    <option value="semua">Semua</option>
                    <option value="sm">S/M (≤104 cm)</option>
                    <option value="l">L (105-112 cm)</option>
                    <option value="xl">XL (&gt;112 cm)</option>
                  </>
                )}
              </select>
            </div>

            <div className="space-y-1.5 min-w-0">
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
                className="w-full min-h-[44px] px-2.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
              >
                <option value="semua">Semua</option>
                <option value="8plus">Skala ≥ 8/10</option>
                <option value="9plus">Skala ≥ 9/10</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E2D8C8] text-xs text-[#615751]">
          <span className="inline-flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>Menampilkan {filteredProducts.length} hasil cocok</span>
          </span>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label
                htmlFor="filter-urutkan"
                className="font-medium text-[#2C2623] whitespace-nowrap"
              >
                Urutkan:
              </label>
              <select
                id="filter-urutkan"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="min-h-[36px] px-2.5 py-1.5 text-xs bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
              >
                <option value="terbaru">Terbaru</option>
                <option value="termurah">Harga Terendah</option>
                <option value="termahal">Harga Tertinggi</option>
                <option value="kondisi_terbaik">Kondisi Terbaik</option>
              </select>
            </div>

            <button
              type="button"
              onClick={resetFilters}
              className="min-h-[44px] px-2 inline-flex items-center text-[#8B1E24] hover:underline font-medium cursor-pointer"
            >
              Atur Ulang Filter
            </button>
          </div>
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
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-5 lg:gap-6">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="border border-[#E2D8C8] bg-[#FAF6EE] p-2.5 sm:p-4 space-y-2.5 animate-pulse"
            >
              <div className="aspect-square bg-[#EDE5D7]" />
              <div className="h-4 bg-[#EDE5D7] w-3/4" />
              <div className="h-4 bg-[#EDE5D7] w-1/2" />
              <div className="h-3 bg-[#EDE5D7] w-2/3" />
            </div>
          ))}
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-8 sm:p-10 text-center space-y-3">
          <p className="font-display text-2xl text-[#2C2623]">
            Tidak ada produk yang cocok
          </p>
          <p className="text-sm text-[#615751]">
            Coba ubah kata kunci pencarian atau atur ulang filter di atas.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="min-h-[44px] px-5 py-2.5 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] transition-colors cursor-pointer"
          >
            Tampilkan Semua Produk Aktif
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-5 lg:gap-6">
          {filteredProducts.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              sellerMeta={getSellerMetaFromDirectory(
                sellerDirectory,
                product.id_penjual
              )}
              onSelect={onSelectProduct}
              isAdmin={isAdmin}
              inTransaction={runningTxIds.has(product.id)}
              onAdminDelete={(target) => {
                setDeleteError(null);
                setDeleteTarget({
                  id: target.id,
                  judul: target.judul,
                  id_penjual: target.id_penjual,
                });
              }}
            />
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
