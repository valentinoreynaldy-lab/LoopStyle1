import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Database, RefreshCw, Trash2 } from 'lucide-react';
import {
  AdminDeleteProductModal,
  AdminDeleteTarget,
} from '../components/AdminDeleteProductModal';
import { ProductVisual } from '../components/ProductVisual';
import { useAuth } from '../contexts/AuthContext';
import {
  fetchActiveProductsFromFirestore,
  formatRupiah,
  seedInitialDatabaseAsAdmin,
} from '../services/catalogService';
import {
  deleteProductByAdmin,
  fetchAllRunningOrderProductIdsAdmin,
} from '../services/productService';
import { ProductWithMeasurement } from '../types/database';

interface HomePageProps {
  onNavigateSell: () => void;
  onSelectProduct: (product: ProductWithMeasurement) => void;
  onProductMutated?: () => void;
}

/**
 * Halaman Beranda: menampilkan hero editorial dan daftar produk langsung dari Firestore.
 */
export const HomePage: React.FC<HomePageProps> = ({
  onNavigateSell,
  onSelectProduct,
  onProductMutated,
}) => {
  const { user, authLoading } = useAuth();
  const [products, setProducts] = useState<ProductWithMeasurement[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [adminFeedback, setAdminFeedback] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [heroImgError, setHeroImgError] = useState(false);

  const isAdmin = !authLoading && user?.peran === 'admin';
  const showEmptySkeleton = loading || (products.length === 0 && authLoading);

  const [runningTxIds, setRunningTxIds] = useState<Set<string>>(new Set());
  const [deleteTarget, setDeleteTarget] = useState<AdminDeleteTarget | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const catalogRef = useRef<HTMLElement | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const items = await fetchActiveProductsFromFirestore();
      setProducts(items);
    } catch {
      setErrorMessage(
        'Gagal memuat daftar produk dari Firestore. Periksa koneksi internet atau aturan keamanan database.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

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

  const handleSeedDatabase = async () => {
    if (!isAdmin) return;
    setSeeding(true);
    setErrorMessage(null);
    try {
      const seededItems = await seedInitialDatabaseAsAdmin();
      setProducts(seededItems);
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Gagal mengisi data contoh.';
      if (msg.includes('popup-closed-by-user')) {
        setErrorMessage(
          'Jendela verifikasi Google ditutup sebelum selesai. Silakan coba lagi.'
        );
      } else {
        setErrorMessage(
          'Penulisan ke Firestore ditolak. Pastikan akun Google yang dipilih adalah akun Admin yang terdaftar.'
        );
      }
    } finally {
      setSeeding(false);
    }
  };

  const categories = useMemo(() => {
    const unique = Array.from(new Set(products.map((p) => p.kategori)));
    return ['Semua', ...unique];
  }, [products]);

  const filteredProducts = useMemo(() => {
    if (selectedCategory === 'Semua') return products;
    return products.filter((p) => p.kategori === selectedCategory);
  }, [products, selectedCategory]);

  const scrollToCatalog = () => {
    catalogRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div>
      {/* Bagian 1: Hero Editorial */}
      <section className="border-b border-[#E2D8C8]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-xs tracking-wider uppercase text-[#615751]">
              Kurasi Preloved & Thrift Terpercaya
            </p>
            <h1 className="font-display text-4xl sm:text-5xl text-[#2C2623] leading-[1.15] text-balance">
              Pakaian berkarakter dengan ukuran jelas dan transaksi aman.
            </h1>
            <p className="text-base text-[#615751] leading-relaxed max-w-xl">
              Setiap item di loopstyle dikurasi dari lemari pilihan, diukur ulang dalam sentimeter, dan dilindungi simulasi sistem escrow sampai barang tiba di tanganmu.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={scrollToCatalog}
                className="px-6 py-3 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Lihat Katalog
              </button>
              <button
                type="button"
                onClick={onNavigateSell}
                className="px-4 py-3 text-sm font-medium text-[#2C2623] border border-[#E2D8C8] hover:border-[#2C2623] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Pelajari Sell with Us
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[260px] lg:min-h-[380px] border border-[#E2D8C8] bg-[#EDE5D7] overflow-hidden">
              {!heroImgError ? (
                <img
                  src="/src/assets/images/hero_vintage_wardrobe_1796263918155.jpg"
                  alt="Rak kurasi pakaian preloved vintage loopstyle"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center p-8 text-center">
                  <span className="font-display text-2xl text-[#615751]">
                    loopstyle · Koleksi Pilihan
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Bagian 2: Daftar Produk dari Database Firestore */}
      <section
        ref={catalogRef}
        className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-8"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E2D8C8] pb-6">
          <div className="space-y-1.5">
            <p className="text-xs tracking-wider uppercase text-[#615751]">
              Katalog Langsung dari Firestore
            </p>
            <h2 className="font-display text-2xl sm:text-3xl text-[#2C2623]">
              Koleksi Aktif ({filteredProducts.length})
            </h2>
          </div>

          {products.length > 0 && (
            <div
              role="tablist"
              aria-label="Filter kategori produk"
              className="flex flex-wrap items-center gap-1.5"
            >
              {categories.map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3.5 py-2 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#2C2623] text-[#F5F0E6] border-[#2C2623]'
                        : 'bg-transparent text-[#615751] border-[#E2D8C8] hover:text-[#2C2623] hover:border-[#2C2623]'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Status Error */}
        {errorMessage && (
          <div
            role="alert"
            className="border border-[#8B1E24] bg-[#FAF6EE] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <p className="text-sm text-[#8B1E24]">{errorMessage}</p>
            <button
              type="button"
              onClick={loadProducts}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border border-[#8B1E24] text-[#8B1E24] hover:bg-[#8B1E24] hover:text-[#F5F0E6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Coba Lagi</span>
            </button>
          </div>
        )}

        {isAdmin && adminFeedback && (
          <div className="border border-[#2C2623] bg-[#FAF6EE] p-4 text-sm text-[#2C2623]">
            {adminFeedback}
          </div>
        )}

        {/* Status Memuat (tunggu authLoading jika produk kosong agar tampilan sesuai peran tidak berkedip) */}
        {showEmptySkeleton && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="border border-[#E2D8C8] bg-[#FAF6EE] p-4 space-y-4 animate-pulse"
              >
                <div className="aspect-[4/3] bg-[#EDE5D7]" />
                <div className="h-4 bg-[#EDE5D7] w-1/3" />
                <div className="h-5 bg-[#EDE5D7] w-3/4" />
                <div className="h-4 bg-[#EDE5D7] w-1/2" />
              </div>
            ))}
          </div>
        )}

        {/* Status Kosong: Admin melihat tombol isi data contoh, peran lain melihat pesan netral */}
        {!loading && !authLoading && products.length === 0 && (
          isAdmin ? (
            <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-8 sm:p-10 max-w-2xl space-y-5">
              <div className="flex items-center gap-3 text-[#8B1E24]">
                <Database className="w-5 h-5 shrink-0" />
                <h3 className="font-display text-xl text-[#2C2623]">
                  Database Firestore Terhubung — Data Contoh Belum Diisi
                </h3>
              </div>
              <p className="text-sm text-[#615751] leading-relaxed">
                Koneksi ke koleksi <span className="font-medium text-[#2C2623]">products</span> di Firestore sudah aktif dan kosong. Karena Anda masuk sebagai Admin, klik tombol di bawah untuk mengisi 12 produk contoh, ukuran detail (cm), dan 3 akun contoh sekali saja.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleSeedDatabase}
                  className="px-5 py-2.5 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {seeding
                    ? 'Mengisi Data Contoh...'
                    : 'Isi 12 Data Contoh ke Firestore'}
                </button>
                <button
                  type="button"
                  onClick={loadProducts}
                  className="px-4 py-2.5 text-sm font-medium border border-[#E2D8C8] text-[#2C2623] hover:border-[#2C2623] transition-colors cursor-pointer"
                >
                  Muat Ulang Data
                </button>
              </div>
            </div>
          ) : (
            <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-8 sm:p-10 max-w-2xl">
              <p className="text-sm text-[#615751]">
                Belum ada produk yang tersedia.
              </p>
            </div>
          )
        )}

        {/* Grid Produk Aktif */}
        {!loading && filteredProducts.length > 0 && (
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

                  <div className="p-5 space-y-2.5">
                    <div className="text-xs text-[#615751] flex items-center gap-1.5">
                      <span>{product.kategori}</span>
                      <span aria-hidden="true">·</span>
                      <span>Kondisi {product.kondisi}/10</span>
                    </div>

                    <h3 className="font-display text-lg text-[#2C2623] leading-snug">
                      <button
                        type="button"
                        onClick={() => onSelectProduct(product)}
                        className="text-left hover:text-[#8B1E24] transition-colors cursor-pointer"
                      >
                        {product.judul}
                      </button>
                    </h3>

                    <p className="text-base font-semibold text-[#8B1E24] tabular-nums">
                      {formatRupiah(product.harga)}
                    </p>

                    {product.measurement && (
                      <div className="pt-2 border-t border-[#E2D8C8] space-y-1">
                        <p className="text-xs text-[#2C2623] tabular-nums">
                          Dada {product.measurement.dada_cm} cm · Panjang{' '}
                          {product.measurement.panjang_cm} cm · Bahu{' '}
                          {product.measurement.bahu_cm} cm
                        </p>
                        <p className="text-xs text-[#615751] line-clamp-2 leading-relaxed">
                          {product.measurement.catatan}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="px-5 pb-5 pt-1 space-y-2">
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
      </section>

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
    </div>
  );
};
