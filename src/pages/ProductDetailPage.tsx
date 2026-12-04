import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  MapPin,
  ShoppingBag,
  Star,
  Store,
  Trash2,
  User,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { AdminDeleteProductModal } from '../components/AdminDeleteProductModal';
import { ProductChatPanel } from '../components/ProductChatPanel';
import { ProductVisual } from '../components/ProductVisual';
import { SellerProfileModal } from '../components/SellerProfileModal';
import { useAuth } from '../contexts/AuthContext';
import {
  CartItemWithProduct,
  reserveProductForDirectCheckout,
  reserveProductInCart,
} from '../services/cartCheckoutService';
import { formatRupiah } from '../services/catalogService';
import { db } from '../services/firebase';
import {
  deleteProductByAdmin,
  isProductInRunningTransactionAdmin,
} from '../services/productService';
import {
  fetchSellerFullProfile,
  SellerFullProfile,
} from '../services/storeProfileService';
import {
  COLLECTIONS,
  ProductDoc,
  ProductWithMeasurement,
} from '../types/database';
import { isSafeImageSrc } from '../utils/sanitize';

interface ProductDetailPageProps {
  product: ProductWithMeasurement;
  initialFeedback?: string | null;
  initialError?: string | null;
  onBack: () => void;
  onRequireAuth: (intent: 'buy_now' | 'add_to_cart' | 'chat') => void;
  onOpenCart: () => void;
  onProceedDirectCheckout: (item: CartItemWithProduct) => void;
  onCartChanged: () => void;
  onSelectProduct?: (product: ProductWithMeasurement) => void;
}

/**
 * Halaman Detail Produk: menampilkan galeri foto, tabel ukuran aktual (cm),
 * catatan kurator, badge Verified by Curator, tombol Beli Sekarang (langsung checkout),
 * dan Tambah ke Keranjang (reservasi 15 menit).
 */
export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({
  product,
  initialFeedback = null,
  initialError = null,
  onBack,
  onRequireAuth,
  onOpenCart,
  onProceedDirectCheckout,
  onCartChanged,
  onSelectProduct,
}) => {
  const { user, authLoading } = useAuth();
  const safePhotos = product.foto.filter((f) => isSafeImageSrc(f));
  const photos = safePhotos.length > 0 ? safePhotos : ['svg:scarf'];

  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [currentStatus, setCurrentStatus] = useState(product.status_produk);
  const [reservedBy, setReservedBy] = useState(product.id_pereservasi || '');
  const [reservedUntilMs, setReservedUntilMs] = useState<number>(
    product.reservasi_hingga ? product.reservasi_hingga.toMillis() : 0
  );
  const [productMissing, setProductMissing] = useState(false);

  const [buyingNow, setBuyingNow] = useState(false);
  const [addingCart, setAddingCart] = useState(false);
  const [cartFeedback, setCartFeedback] = useState<string | null>(
    initialFeedback
  );
  const [cartError, setCartError] = useState<string | null>(initialError);

  const isAdmin = !authLoading && user?.peran === 'admin';
  const [inRunningTransaction, setInRunningTransaction] = useState(false);
  const [showAdminDeleteModal, setShowAdminDeleteModal] = useState(false);
  const [adminDeleting, setAdminDeleting] = useState(false);
  const [adminDeleteError, setAdminDeleteError] = useState<string | null>(null);
  const [sellerProfile, setSellerProfile] = useState<SellerFullProfile | null>(
    null
  );
  const [loadingSellerProfile, setLoadingSellerProfile] = useState(true);
  const [showSellerModal, setShowSellerModal] = useState(false);

  useEffect(() => {
    let active = true;
    setLoadingSellerProfile(true);
    fetchSellerFullProfile(product.id_penjual)
      .then((profile) => {
        if (active) setSellerProfile(profile);
      })
      .finally(() => {
        if (active) setLoadingSellerProfile(false);
      });
    return () => {
      active = false;
    };
  }, [product.id_penjual]);

  useEffect(() => {
    setCartFeedback(initialFeedback);
  }, [initialFeedback]);

  useEffect(() => {
    setCartError(initialError);
  }, [initialError]);

  // Sinkronkan status produk terbaru untuk mendeteksi reservasi aktif oleh pembeli lain
  useEffect(() => {
    let active = true;
    const syncLatestStatus = async () => {
      try {
        const snap = await getDoc(doc(db, COLLECTIONS.PRODUCTS, product.id));
        if (!active) return;
        if (!snap.exists()) {
          setProductMissing(true);
          return;
        }
        const latest = snap.data() as ProductDoc;
        setCurrentStatus(latest.status_produk);
        setReservedBy(latest.id_pereservasi || '');
        setReservedUntilMs(
          latest.reservasi_hingga ? latest.reservasi_hingga.toMillis() : 0
        );
      } catch {
        // Tamu belum login ditolak membaca status non-aktif oleh Firestore Rules; abaikan dengan aman
      }
    };

    syncLatestStatus();
    return () => {
      active = false;
    };
  }, [product.id, user?.id]);

  useEffect(() => {
    let active = true;
    if (!isAdmin) {
      setInRunningTransaction(false);
      return;
    }
    isProductInRunningTransactionAdmin(product.id)
      .then((locked) => {
        if (active) setInRunningTransaction(locked);
      })
      .catch(() => {
        // Pengecekan ulang tetap berjalan saat konfirmasi hapus
      });
    return () => {
      active = false;
    };
  }, [isAdmin, product.id]);

  const measurement = product.measurement;
  const activePhoto = photos[activePhotoIndex] || photos[0];
  const isVerifiedCurated =
    currentStatus === 'aktif' || currentStatus === 'direservasi';
  const isOwnProduct = Boolean(user && user.id === product.id_penjual);

  const nowMs = Date.now();
  const reservationAlive =
    currentStatus === 'direservasi' &&
    (reservedUntilMs === 0 || reservedUntilMs > nowMs);
  const isReservedByOther = Boolean(
    reservationAlive && (!user || reservedBy !== user.id)
  );

  const isPurchaseDisabled =
    productMissing ||
    buyingNow ||
    addingCart ||
    isOwnProduct ||
    isReservedByOther ||
    currentStatus === 'terjual' ||
    currentStatus === 'menunggu_kurasi' ||
    currentStatus === 'ditolak';

  const handleBuyNow = async () => {
    if (!user) {
      onRequireAuth('buy_now');
      return;
    }

    setBuyingNow(true);
    setCartFeedback(null);
    setCartError(null);
    try {
      const reservedItem = await reserveProductForDirectCheckout(
        user.id,
        product.id
      );
      setCurrentStatus('direservasi');
      setReservedBy(user.id);
      setReservedUntilMs(reservedItem.expiresAtMs);
      onProceedDirectCheckout(reservedItem);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal memulai checkout langsung.';
      setCartError(msg);
      if (msg.toLowerCase().includes('sedang dalam transaksi')) {
        setCurrentStatus('direservasi');
        setReservedBy('pembeli_lain');
        setReservedUntilMs(Date.now() + 15 * 60 * 1000);
      }
    } finally {
      setBuyingNow(false);
    }
  };

  const handleAddToCart = async () => {
    if (!user) {
      onRequireAuth('add_to_cart');
      return;
    }

    setAddingCart(true);
    setCartFeedback(null);
    setCartError(null);
    try {
      await reserveProductInCart(user.id, product.id);
      setCurrentStatus('direservasi');
      setReservedBy(user.id);
      setReservedUntilMs(Date.now() + 15 * 60 * 1000);
      onCartChanged();
      setCartFeedback(
        'Produk berhasil direservasi selama 15 menit dan ditambahkan ke keranjang.'
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal menambahkan produk ke keranjang.';
      setCartError(msg);
      if (msg.toLowerCase().includes('direservasi pembeli lain')) {
        setCurrentStatus('direservasi');
        setReservedBy('pembeli_lain');
        setReservedUntilMs(Date.now() + 15 * 60 * 1000);
      }
    } finally {
      setAddingCart(false);
    }
  };

  const handleConfirmAdminDelete = async (alasan: string) => {
    if (!isAdmin || !user) return;
    setAdminDeleting(true);
    setAdminDeleteError(null);
    try {
      await deleteProductByAdmin({
        adminUid: user.id,
        productId: product.id,
        alasan,
      });
      setShowAdminDeleteModal(false);
      onCartChanged();
      onBack();
    } catch (err) {
      setAdminDeleteError(
        err instanceof Error ? err.message : 'Gagal menghapus produk.'
      );
    } finally {
      setAdminDeleting(false);
    }
  };

  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      <div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#615751] hover:text-[#2C2623] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke Katalog</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Galeri Foto (Kiri) */}
        <div className="lg:col-span-6 space-y-3">
          <div className="border border-[#E2D8C8] bg-[#FAF6EE] overflow-hidden">
            <ProductVisual
              foto={activePhoto}
              judul={product.judul}
              kategori={product.kategori}
            />
          </div>

          {photos.length > 1 && (
            <div className="grid grid-cols-5 gap-2.5">
              {photos.map((src, idx) => {
                const isSelected = idx === activePhotoIndex;
                return (
                  <button
                    key={`${product.id}_thumb_${idx}`}
                    type="button"
                    onClick={() => setActivePhotoIndex(idx)}
                    aria-label={`Lihat foto ${idx + 1}`}
                    className={`border overflow-hidden transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[#8B1E24]'
                        : 'border-[#E2D8C8] hover:border-[#2C2623]'
                    }`}
                  >
                    <ProductVisual
                      foto={src}
                      judul={`${product.judul} ${idx + 1}`}
                      kategori={product.kategori}
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Modul Informasi & Pembelian (Kanan) */}
        <div className="lg:col-span-6 space-y-6">
          <div className="space-y-3 border-b border-[#E2D8C8] pb-6">
            <div className="text-xs text-[#615751] flex flex-wrap items-center gap-2">
              <span>{product.kategori}</span>
              <span aria-hidden="true">·</span>
              <span>Kondisi {product.kondisi}/10</span>
              <span aria-hidden="true">·</span>
              <span>Status: {currentStatus}</span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl text-[#2C2623] leading-tight">
              {product.judul}
            </h1>

            <p className="text-2xl font-semibold text-[#8B1E24] tabular-nums">
              {formatRupiah(product.harga)}
            </p>

            {isVerifiedCurated && (
              <div className="pt-1 flex flex-wrap items-center gap-3 text-xs font-medium text-[#2C2623]">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#8B1E24] shrink-0" />
                  <span>Verified by Curator</span>
                </span>
              </div>
            )}
          </div>

          {/* Kartu Penjual, Bintang & Akreditasi */}
          <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#E2D8C8] bg-[#F5F0E6] text-[11px] font-medium text-[#2C2623]">
                    {sellerProfile?.tipeAkun === 'thrift_store' ? (
                      <Store className="w-3 h-3 text-[#8B1E24] shrink-0" />
                    ) : (
                      <User className="w-3 h-3 text-[#8B1E24] shrink-0" />
                    )}
                    <span>
                      {sellerProfile?.tipeAkun === 'thrift_store'
                        ? 'Thrift Store'
                        : 'Penjual Pribadi'}
                    </span>
                  </span>
                  {sellerProfile && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#8B1E24] text-[#F5F0E6] text-[11px] font-medium">
                      <Award className="w-3 h-3 shrink-0" />
                      <span>{sellerProfile.accreditation.label}</span>
                    </span>
                  )}
                </div>

                <p className="font-display text-lg text-[#2C2623] truncate">
                  {loadingSellerProfile
                    ? 'Memuat profil penjual...'
                    : sellerProfile?.displayName || 'Penjual Terkurasi'}
                </p>

                <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#615751]">
                  <span className="inline-flex items-center gap-1 text-[#2C2623] font-medium">
                    <Star className="w-3.5 h-3.5 text-[#8B1E24] fill-[#8B1E24] shrink-0" />
                    <span className="tabular-nums">
                      {sellerProfile && sellerProfile.count > 0
                        ? `${sellerProfile.average.toFixed(1)} / 5 (${sellerProfile.count} ulasan)`
                        : 'Penjual Baru · Lolos Kurasi'}
                    </span>
                  </span>
                  {sellerProfile?.kota && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span>{sellerProfile.kota}</span>
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowSellerModal(true)}
                className="min-h-[44px] px-4 py-2 text-xs font-medium border border-[#2C2623] text-[#2C2623] hover:bg-[#2C2623] hover:text-[#F5F0E6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Lihat Profil & Ulasan
              </button>
            </div>

            {sellerProfile && sellerProfile.reviews.length > 0 && (
              <div className="pt-2.5 border-t border-[#E2D8C8] text-xs text-[#615751]">
                <span className="font-medium text-[#2C2623]">
                  Ulasan Terbaru ({sellerProfile.reviews[0].skor}/5):
                </span>{' '}
                <span>
                  {sellerProfile.reviews[0].komentar
                    ? `“${sellerProfile.reviews[0].komentar}”`
                    : 'Pembeli memberikan penilaian bintang penuh.'}
                </span>
              </div>
            )}
          </div>

          {/* Deskripsi */}
          <div className="space-y-2">
            <h2 className="text-xs tracking-wider uppercase text-[#615751]">
              Deskripsi Produk
            </h2>
            <p className="text-sm sm:text-base text-[#2C2623] leading-relaxed">
              {product.deskripsi}
            </p>
          </div>

          {/* Catatan Kurator */}
          <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-4 space-y-1.5">
            <p className="text-xs tracking-wider uppercase text-[#615751]">
              Catatan Kurator
            </p>
            <p className="text-sm text-[#2C2623] leading-relaxed">
              {product.catatan_kurator ||
                'Lolos pemeriksaan kurator: bahan, jahitan, dan kebersihan sesuai standar loopstyle.'}
            </p>
          </div>

          {/* Tabel Ukuran Aktual (cm) */}
          {measurement && (
            <div className="space-y-3">
              <h2 className="text-xs tracking-wider uppercase text-[#615751]">
                Tabel Ukuran Aktual (cm)
              </h2>
              <div className="border border-[#E2D8C8] bg-[#FAF6EE] overflow-hidden">
                <table className="w-full text-sm text-left">
                  <thead className="border-b border-[#E2D8C8] bg-[#EDE5D7] text-xs text-[#615751]">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Bagian Ukur</th>
                      <th className="py-2.5 px-4 font-medium text-right">
                        Ukuran Aktual
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2D8C8]">
                    <tr>
                      <td className="py-2.5 px-4 text-[#2C2623]">
                        Lingkar / Lebar Dada
                      </td>
                      <td className="py-2.5 px-4 text-right font-medium text-[#2C2623] tabular-nums">
                        {measurement.dada_cm} cm
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 text-[#2C2623]">Panjang</td>
                      <td className="py-2.5 px-4 text-right font-medium text-[#2C2623] tabular-nums">
                        {measurement.panjang_cm} cm
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 text-[#2C2623]">
                        Lebar Bahu / Sisi
                      </td>
                      <td className="py-2.5 px-4 text-right font-medium text-[#2C2623] tabular-nums">
                        {measurement.bahu_cm} cm
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-[#615751] leading-relaxed">
                Catatan kondisi & ukuran: {measurement.catatan}
              </p>
            </div>
          )}

          {/* Tombol Aksi */}
          <div className="pt-2 space-y-3">
            {isOwnProduct && (
              <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-3 text-sm text-[#615751]">
                Ini adalah produk Anda sendiri sehingga tidak dapat dibeli dengan akun yang sama.
              </div>
            )}

            {isReservedByOther && (
              <div
                role="status"
                className="border border-[#8B1E24] bg-[#FAF6EE] p-3.5 text-sm text-[#8B1E24] font-medium"
              >
                Sedang dalam transaksi — produk ini sedang direservasi oleh pembeli lain selama 15 menit.
              </div>
            )}

            {productMissing && (
              <div
                role="alert"
                className="border border-[#8B1E24] bg-[#FAF6EE] p-3 text-sm text-[#8B1E24]"
              >
                Produk ini sudah tidak tersedia di katalog.
              </div>
            )}

            {cartFeedback && (
              <div className="border border-[#2C2623] bg-[#FAF6EE] p-3.5 text-sm text-[#2C2623] flex flex-wrap items-center justify-between gap-3">
                <span>{cartFeedback}</span>
                <button
                  type="button"
                  onClick={onOpenCart}
                  className="text-xs font-semibold text-[#8B1E24] hover:underline cursor-pointer"
                >
                  Buka Keranjang
                </button>
              </div>
            )}

            {cartError && (
              <div
                role="alert"
                className="border border-[#8B1E24] bg-[#FAF6EE] p-3 text-sm text-[#8B1E24]"
              >
                {cartError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={isPurchaseDisabled}
                onClick={handleBuyNow}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <span>
                  {buyingNow
                    ? 'Memproses...'
                    : isReservedByOther
                      ? 'Sedang dalam transaksi'
                      : isOwnProduct
                        ? 'Produk Milik Anda'
                        : 'Beli Sekarang'}
                </span>
              </button>

              <button
                type="button"
                disabled={isPurchaseDisabled}
                onClick={handleAddToCart}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-medium border border-[#2C2623] text-[#2C2623] hover:bg-[#2C2623] hover:text-[#F5F0E6] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>
                  {addingCart
                    ? 'Mereservasi...'
                    : isReservedByOther
                      ? 'Sedang dalam transaksi'
                      : 'Tambah ke Keranjang'}
                </span>
              </button>

              {cartFeedback && (
                <button
                  type="button"
                  onClick={onOpenCart}
                  className="w-full sm:w-auto px-5 py-3.5 text-sm font-medium border border-[#E2D8C8] text-[#2C2623] hover:border-[#2C2623] transition-colors cursor-pointer"
                >
                  Lihat Keranjang
                </button>
              )}

              {/* Tombol Hapus Produk hanya dirender untuk Admin */}
              {isAdmin && (
                <div className="flex flex-col items-start gap-1">
                  <button
                    type="button"
                    disabled={inRunningTransaction}
                    onClick={() => {
                      setAdminDeleteError(null);
                      setShowAdminDeleteModal(true);
                    }}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm font-medium border border-[#8B1E24] text-[#8B1E24] hover:bg-[#8B1E24] hover:text-[#F5F0E6] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Hapus Produk</span>
                  </button>
                  {inRunningTransaction && (
                    <span className="text-xs text-[#8B1E24]">
                      Produk sedang dalam transaksi
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Tanya Penjual tentang Produk */}
      <ProductChatPanel
        mode="product"
        productId={product.id}
        productTitle={product.judul}
        sellerUid={product.id_penjual}
        onRequireAuth={() => onRequireAuth('chat')}
      />

      {isAdmin && (
        <AdminDeleteProductModal
          targets={
            showAdminDeleteModal
              ? [
                  {
                    id: product.id,
                    judul: product.judul,
                    id_penjual: product.id_penjual,
                  },
                ]
              : []
          }
          deleting={adminDeleting}
          errorMsg={adminDeleteError}
          onCancel={() => {
            if (!adminDeleting) {
              setShowAdminDeleteModal(false);
              setAdminDeleteError(null);
            }
          }}
          onConfirm={handleConfirmAdminDelete}
        />
      )}
      {showSellerModal && (
        <SellerProfileModal
          profile={sellerProfile}
          loading={loadingSellerProfile}
          currentProductId={product.id}
          onClose={() => setShowSellerModal(false)}
          onSelectProduct={onSelectProduct}
        />
      )}
    </section>
  );
};
