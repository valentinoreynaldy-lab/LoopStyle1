import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Database, RefreshCw } from 'lucide-react';
import {
  AdminDeleteProductModal,
  AdminDeleteTarget,
} from '../components/AdminDeleteProductModal';
import { CategoryFilterBar } from '../components/CategoryFilterBar';
import { ProductCard } from '../components/ProductCard';
import { useAuth } from '../contexts/AuthContext';
import { MISI_ITEMS, VISI_TEXT } from '../data/visionMissionData';
import {
  fetchActiveProductsFromFirestore,
  seedInitialDatabaseAsAdmin,
} from '../services/catalogService';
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
import { ALLOWED_CATEGORIES } from '../utils/sanitize';

interface HomePageProps {
  onNavigateSell: () => void;
  onNavigateVisionMission: () => void;
  onSelectProduct: (product: ProductWithMeasurement) => void;
  onProductMutated?: () => void;
}

/**
 * Halaman Beranda: menampilkan hero editorial dan daftar produk langsung dari Firestore.
 */
export const HomePage: React.FC<HomePageProps> = ({
  onNavigateSell,
  onNavigateVisionMission,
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

  const [sellerDirectory, setSellerDirectory] = useState<
    Map<string, SellerCardMeta>
  >(new Map());

  const catalogRef = useRef<HTMLElement | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [items, directory] = await Promise.all([
        fetchActiveProductsFromFirestore(),
        fetchAllSellerDirectory(),
      ]);
      setProducts(items);
      setSellerDirectory(directory);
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
    const allowedSet = new Set<string>(ALLOWED_CATEGORIES);
    const extra = Array.from(
      new Set(products.map((p) => p.kategori).filter((k) => !allowedSet.has(k)))
    );
    return ['Semua', ...ALLOWED_CATEGORIES, ...extra];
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
        <div className="max-w-[1200px] mx-auto px-3 sm:px-6 py-10 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-xs tracking-wider uppercase text-[#615751]">
              Kurasi Preloved & Thrift Terpercaya
            </p>
            <h1 className="font-display text-3xl sm:text-5xl text-[#2C2623] leading-[1.15] text-balance">
              Pakaian berkarakter dengan ukuran jelas dan transaksi aman.
            </h1>
            <p className="text-base text-[#615751] leading-relaxed max-w-xl">
              Setiap item di loopstyle dikurasi dari lemari pilihan, diukur ulang dalam sentimeter, dan dilindungi simulasi sistem escrow sampai barang tiba di tanganmu.
            </p>
            <div className="flex flex-wrap items-center gap-3 sm:gap-4 pt-2">
              <button
                type="button"
                onClick={scrollToCatalog}
                className="min-h-[44px] px-6 py-3 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Lihat Katalog
              </button>
              <button
                type="button"
                onClick={onNavigateSell}
                className="min-h-[44px] px-4 py-3 text-sm font-medium text-[#2C2623] border border-[#E2D8C8] hover:border-[#2C2623] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Pelajari Sell with Us
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[260px] lg:min-h-[380px] border border-[#E2D8C8] bg-[#EDE5D7] overflow-hidden">
              {!heroImgError ? (
                <>
                  <img
                    src="/assets/aistudio/WhatsApp_Image_2026-12-04_at_15.30.40_529037d7.jpeg"
                    alt="Koleksi kurasi fashion thrifting loopstyle"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgError(true)}
                    className="w-full h-full object-cover object-center sepia-[0.14] saturate-[0.9] contrast-[1.04] brightness-[0.96]"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-[#2C2623]/15 via-[#8B1E24]/[0.05] to-[#F5F0E6]/20"
                  />
                </>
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

      {/* Bagian 1.5: Ringkasan Alur Sistem loopstyle untuk Pengunjung */}
      <section className="border-b border-[#E2D8C8] bg-[#FAF6EE]">
        <div className="max-w-[1200px] mx-auto px-3 sm:px-6 py-8 sm:py-10 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div className="space-y-1">
              <p className="text-xs tracking-wider uppercase text-[#615751]">
                Cara Kerja loopstyle
              </p>
              <h2 className="font-display text-2xl sm:text-3xl text-[#2C2623]">
                Belanja &amp; Jual Preloved Tanpa Tebak-Tebakan
              </h2>
            </div>
            <p className="text-xs text-[#615751]">
              Alur terlindungi dari kurasi hingga pencairan dana.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            <div className="border-t border-[#E2D8C8] pt-3 space-y-1.5">
              <p className="text-xs font-semibold text-[#8B1E24] tabular-nums">
                01. Kurasi &amp; Ukuran Nyata
              </p>
              <p className="text-xs sm:text-sm text-[#615751] leading-relaxed">
                Setiap item diperiksa kurator dan wajib menyertakan ukuran aktual dalam cm atau nomor sepatu EU.
              </p>
            </div>

            <div className="border-t border-[#E2D8C8] pt-3 space-y-1.5">
              <p className="text-xs font-semibold text-[#8B1E24] tabular-nums">
                02. Kunci Stok &amp; Escrow
              </p>
              <p className="text-xs sm:text-sm text-[#615751] leading-relaxed">
                Item tunggal dikunci 15 menit saat checkout agar tidak dibeli ganda; dana ditahan aman di escrow.
              </p>
            </div>

            <div className="border-t border-[#E2D8C8] pt-3 space-y-1.5">
              <p className="text-xs font-semibold text-[#8B1E24] tabular-nums">
                03. Bukti Kirim &amp; Cek 2 Hari
              </p>
              <p className="text-xs sm:text-sm text-[#615751] leading-relaxed">
                Penjual wajib unggah foto kondisi sebelum kirim; pembeli punya 48 jam cek barang saat tiba.
              </p>
            </div>

            <div className="border-t border-[#E2D8C8] pt-3 space-y-1.5">
              <p className="text-xs font-semibold text-[#8B1E24] tabular-nums">
                04. Cair Otomatis &amp; Komisi 16%
              </p>
              <p className="text-xs sm:text-sm text-[#615751] leading-relaxed">
                Jika 2 hari tanpa keluhan, dana cair otomatis ke penjual (komisi 16% dari harga barang, di luar ongkir).
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Bagian 1.75: Blok Ringkas Visi & Misi */}
      <section className="border-b border-[#E2D8C8] bg-[#F5F0E6]">
        <div className="max-w-[1200px] mx-auto px-3 sm:px-6 py-8 sm:py-10 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs tracking-wider uppercase text-[#615751]">
                Arah &amp; Komitmen
              </p>
              <h2 className="font-display text-2xl sm:text-3xl text-[#2C2623]">
                Visi &amp; Misi
              </h2>
            </div>

            <button
              type="button"
              onClick={onNavigateVisionMission}
              className="min-h-[44px] px-5 py-2.5 text-xs sm:text-sm font-medium border border-[#8B1E24] text-[#8B1E24] hover:bg-[#8B1E24] hover:text-[#F5F0E6] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B1E24] cursor-pointer"
            >
              Baca Selengkapnya
            </button>
          </div>

          <div className="border border-[#8B1E24] bg-[#8B1E24] text-[#F5F0E6] p-5 sm:p-7 space-y-2">
            <p className="text-xs tracking-wider uppercase text-[#F5F0E6]/80">
              Visi
            </p>
            <p className="font-display text-lg sm:text-2xl leading-snug text-balance">
              {VISI_TEXT}
            </p>
          </div>

          <div className="flex gap-3 overflow-x-auto pb-1 lg:grid lg:grid-cols-5 lg:overflow-visible">
            {MISI_ITEMS.map((item) => (
              <div
                key={item.number}
                className="min-w-[205px] sm:min-w-[220px] lg:min-w-0 shrink-0 border border-[#E2D8C8] bg-[#FAF6EE] p-4 space-y-1.5"
              >
                <p className="text-xs font-semibold text-[#8B1E24] tabular-nums">
                  {item.number}.
                </p>
                <h3 className="font-display text-base text-[#2C2623] leading-snug">
                  {item.title}
                </h3>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Bagian 2: Daftar Produk dari Database Firestore */}
      <section
        ref={catalogRef}
        className="max-w-[1200px] mx-auto px-3 sm:px-6 py-8 sm:py-14 space-y-5 sm:space-y-8"
      >
        <div className="space-y-1.5 border-b border-[#E2D8C8] pb-4 sm:pb-6">
          <p className="text-xs tracking-wider uppercase text-[#615751]">
            Katalog Langsung dari Firestore
          </p>
          <h2 className="font-display text-2xl sm:text-3xl text-[#2C2623]">
            Koleksi Aktif ({filteredProducts.length})
          </h2>
        </div>

        {/* Filter Kategori Sticky & Geser Horizontal */}
        {products.length > 0 && (
          <CategoryFilterBar
            categories={categories}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
          />
        )}

        {/* Status Error */}
        {errorMessage && (
          <div
            role="alert"
            className="border border-[#8B1E24] bg-[#FAF6EE] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <p className="text-sm text-[#8B1E24]">{errorMessage}</p>
            <button
              type="button"
              onClick={loadProducts}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium border border-[#8B1E24] text-[#8B1E24] hover:bg-[#8B1E24] hover:text-[#F5F0E6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                  className="min-h-[44px] px-5 py-2.5 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {seeding
                    ? 'Mengisi Data Contoh...'
                    : 'Isi 12 Data Contoh ke Firestore'}
                </button>
                <button
                  type="button"
                  onClick={loadProducts}
                  className="min-h-[44px] px-4 py-2.5 text-sm font-medium border border-[#E2D8C8] text-[#2C2623] hover:border-[#2C2623] transition-colors cursor-pointer"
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

        {/* Status Kategori Kosong */}
        {!loading &&
          products.length > 0 &&
          filteredProducts.length === 0 && (
            <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-8 sm:p-10 text-center space-y-3">
              <p className="font-display text-2xl text-[#2C2623]">
                Belum ada produk di kategori {selectedCategory}
              </p>
              <p className="text-sm text-[#615751]">
                Lihat kategori lain atau tampilkan seluruh koleksi aktif yang tersedia.
              </p>
              <button
                type="button"
                onClick={() => setSelectedCategory('Semua')}
                className="min-h-[44px] px-5 py-2.5 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] transition-colors cursor-pointer"
              >
                Tampilkan Semua Koleksi
              </button>
            </div>
          )}

        {/* Grid Produk Aktif: 2 kolom HP, 3 kolom tablet, 4 kolom desktop */}
        {!loading && filteredProducts.length > 0 && (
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
