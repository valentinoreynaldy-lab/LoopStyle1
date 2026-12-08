import React, { useCallback, useEffect, useState } from 'react';
import { Award, CheckCircle2, Pencil, Star, Store, Trash2, User } from 'lucide-react';
import { ProductUploadForm } from '../components/ProductUploadForm';
import { ProductVisual } from '../components/ProductVisual';
import { useAuth } from '../contexts/AuthContext';
import { activateSellerMode } from '../services/authService';
import { formatRupiah } from '../services/catalogService';
import {
  deleteProductBySellerOrAdmin,
  fetchSellerProductsWithMeasurements,
  fetchSellerTransactionProductIds,
} from '../services/productService';
import {
  fetchSellerFullProfile,
  resolveStoreDisplayName,
  SellerFullProfile,
} from '../services/storeProfileService';
import { ProductWithMeasurement, TipeAkun } from '../types/database';

interface SellWithUsPageProps {
  onNavigateAccount: () => void;
  onNavigateHome: () => void;
  onSelectProduct: (product: ProductWithMeasurement) => void;
}

const SIMULATED_BANKS = ['BCA', 'Mandiri', 'BNI', 'BRI', 'CIMB Niaga'];

type SellerTab = 'produk_saya' | 'upload';

/**
 * Halaman Sell with Us: aktivasi mode penjual (Tahap 2),
 * serta pengelolaan "Produk Saya" dan "Upload Produk Baru" (Tahap 3).
 */
export const SellWithUsPage: React.FC<SellWithUsPageProps> = ({
  onNavigateAccount,
  onNavigateHome,
  onSelectProduct,
}) => {
  const { user, authLoading, setUserProfile } = useAuth();
  const [bankName, setBankName] = useState('BCA');
  const [accountNumber, setAccountNumber] = useState('');
  const [sellerType, setSellerType] = useState<TipeAkun>('personal');
  const [storeName, setStoreName] = useState('');
  const [storeCity, setStoreCity] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [sellerSummary, setSellerSummary] = useState<SellerFullProfile | null>(null);

  useEffect(() => {
    if (user) {
      setSellerType(user.tipe_akun || 'personal');
      setStoreName(user.nama_toko || '');
    }
  }, [user]);

  const [sellerTab, setSellerTab] = useState<SellerTab>('produk_saya');
  const [myProducts, setMyProducts] = useState<ProductWithMeasurement[]>([]);
  const [txLockedIds, setTxLockedIds] = useState<Set<string>>(new Set());
  const [loadingProducts, setLoadingProducts] = useState(false);

  const [editingProduct, setEditingProduct] =
    useState<ProductWithMeasurement | null>(null);
  const [deleteTarget, setDeleteTarget] =
    useState<ProductWithMeasurement | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [manageSuccessMsg, setManageSuccessMsg] = useState<string | null>(null);
  const [manageErrorMsg, setManageErrorMsg] = useState<string | null>(null);

  const isSellerActive =
    Boolean(user) &&
    (user?.peran === 'penjual' || user?.status_penjual === 'aktif');

  const loadMyProducts = useCallback(async () => {
    if (!user || !isSellerActive) {
      setMyProducts([]);
      setTxLockedIds(new Set());
      setSellerSummary(null);
      return;
    }
    setLoadingProducts(true);
    try {
      const [items, lockedSet, fullProfile] = await Promise.all([
        fetchSellerProductsWithMeasurements(user.id),
        fetchSellerTransactionProductIds(user.id),
        fetchSellerFullProfile(user.id),
      ]);
      setMyProducts(items);
      setTxLockedIds(lockedSet);
      setSellerSummary(fullProfile);
    } catch {
      // Error dicatat di handleFirestoreError
    } finally {
      setLoadingProducts(false);
    }
  }, [user, isSellerActive]);

  useEffect(() => {
    loadMyProducts();
  }, [loadMyProducts]);

  const handleConfirmDelete = async () => {
    if (!user || !deleteTarget) return;
    setDeleting(true);
    setManageErrorMsg(null);
    setManageSuccessMsg(null);
    try {
      await deleteProductBySellerOrAdmin(
        user.id,
        user.peran === 'admin',
        deleteTarget.id
      );
      setMyProducts((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      setManageSuccessMsg(
        `Produk "${deleteTarget.judul}" dan foto-fotonya berhasil dihapus.`
      );
      setDeleteTarget(null);
    } catch (err) {
      setManageErrorMsg(
        err instanceof Error ? err.message : 'Gagal menghapus produk.'
      );
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleActivateSeller = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanDigits = accountNumber.trim();
    if (cleanDigits.length < 5) {
      setErrorMsg('Nomor rekening simulasi minimal 5 karakter.');
      return;
    }

    const formattedAccount = `${bankName}-SIM-${cleanDigits}`;
    setSubmitting(true);
    try {
      const updatedUser = await activateSellerMode(user, formattedAccount, {
        tipeAkun: sellerType,
        namaToko: storeName,
        kota: storeCity,
      });
      setUserProfile(updatedUser);
      setSuccessMsg(
        'Mode penjual berhasil diaktifkan! Akun Anda kini dapat berperan sebagai pembeli sekaligus penjual.'
      );
      setAccountNumber('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal mengaktifkan mode penjual.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading) {
    return (
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-16">
        <div className="max-w-xl border border-[#E2D8C8] bg-[#FAF6EE] p-8 animate-pulse space-y-4">
          <div className="h-6 bg-[#EDE5D7] w-1/3" />
          <div className="h-4 bg-[#EDE5D7] w-full" />
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-8">
      <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-6 sm:p-10 space-y-6">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs tracking-wider uppercase text-[#615751]">
            Sell with Us · Area Penjual
          </p>
          <h1 className="font-display text-3xl sm:text-4xl text-[#2C2623]">
            {isSellerActive
              ? 'Kelola Produk Preloved Anda'
              : 'Mulai Jual Koleksi Preloved Anda'}
          </h1>
          <p className="text-sm sm:text-base text-[#615751] leading-relaxed">
            Di loopstyle, satu akun dapat digunakan sebagai pembeli sekaligus penjual. Dana hasil penjualan ditahan aman di escrow sampai pembeli mengonfirmasi barang sesuai, atau otomatis dicairkan ke rekening Anda jika pembeli tidak mengajukan keluhan dalam 2 hari (48 jam) setelah barang sampai (dipotong komisi platform 16% dari harga barang, belum termasuk ongkir).
          </p>
        </div>

        {/* Jika belum login */}
        {!user && (
          <div className="border-t border-[#E2D8C8] pt-6 space-y-4">
            <p className="text-sm text-[#2C2623]">
              Silakan masuk atau daftar akun terlebih dahulu sebelum mengaktifkan mode penjual.
            </p>
            <button
              type="button"
              onClick={onNavigateAccount}
              className="px-6 py-3 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] transition-colors cursor-pointer"
            >
              Masuk atau Daftar Akun
            </button>
          </div>
        )}

        {/* Jika sudah login tetapi belum mengaktifkan mode penjual */}
        {user && !isSellerActive && (
          <form
            onSubmit={handleActivateSeller}
            className="border-t border-[#E2D8C8] pt-6 space-y-4 max-w-2xl"
          >
            <h2 className="font-display text-xl text-[#2C2623]">
              Isi Rekening Simulasi untuk Aktivasi Penjual
            </h2>

            {errorMsg && (
              <div
                role="alert"
                className="border border-[#8B1E24] bg-[#F5F0E6] p-3.5 text-sm text-[#8B1E24]"
              >
                {errorMsg}
              </div>
            )}

            <div className="space-y-3">
              <span className="block text-xs font-medium text-[#2C2623]">
                Identitas Penjual yang Ditampilkan ke Pembeli
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setSellerType('personal')}
                  className={`min-h-[44px] p-3 text-left border transition-colors cursor-pointer space-y-1 ${
                    sellerType === 'personal'
                      ? 'border-[#8B1E24] bg-[#F5F0E6]'
                      : 'border-[#E2D8C8] bg-transparent'
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-[#2C2623]">
                    <User className="w-3.5 h-3.5 text-[#8B1E24]" />
                    <span>Penjual Pribadi</span>
                  </span>
                  <span className="block text-[11px] text-[#615751]">
                    Menampilkan nama pribadi Anda ({user.nama})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSellerType('thrift_store')}
                  className={`min-h-[44px] p-3 text-left border transition-colors cursor-pointer space-y-1 ${
                    sellerType === 'thrift_store'
                      ? 'border-[#8B1E24] bg-[#F5F0E6]'
                      : 'border-[#E2D8C8] bg-transparent'
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-[#2C2623]">
                    <Store className="w-3.5 h-3.5 text-[#8B1E24]" />
                    <span>Thrift Store / Toko</span>
                  </span>
                  <span className="block text-[11px] text-[#615751]">
                    Menampilkan nama toko thrift Anda di katalog
                  </span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {sellerType === 'thrift_store' && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="sell-store-name"
                    className="block text-xs font-medium text-[#2C2623]"
                  >
                    Nama Thrift Store
                  </label>
                  <input
                    id="sell-store-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="Contoh: Lemari Vintage Bandung"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="sell-kota"
                  className="block text-xs font-medium text-[#2C2623]"
                >
                  Kota Asal Pengiriman (Opsional)
                </label>
                <input
                  id="sell-kota"
                  type="text"
                  maxLength={60}
                  value={storeCity}
                  onChange={(e) => setStoreCity(e.target.value)}
                  placeholder="Contoh: Jakarta Selatan"
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="sell-bank"
                  className="block text-xs font-medium text-[#2C2623]"
                >
                  Bank Simulasi
                </label>
                <select
                  id="sell-bank"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                >
                  {SIMULATED_BANKS.map((bank) => (
                    <option key={bank} value={bank}>
                      {bank}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <label
                  htmlFor="sell-rekening"
                  className="block text-xs font-medium text-[#2C2623]"
                >
                  Nomor Rekening (Simulasi)
                </label>
                <input
                  id="sell-rekening"
                  type="text"
                  required
                  minLength={5}
                  maxLength={50}
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="Contoh: 1234567890"
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                />
              </div>
            </div>

            <p className="text-xs text-[#615751]">
              Catatan akademik: Ini adalah data simulasi untuk UAS Digital Business. Jangan masukkan nomor rekening bank asli.
            </p>

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] px-6 py-3 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {submitting ? 'Mengaktifkan...' : 'Aktifkan Mode Penjual'}
            </button>
          </form>
        )}

        {/* Info status penjual aktif */}
        {user && isSellerActive && (
          <div className="border-t border-[#E2D8C8] pt-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#8B1E24] shrink-0 mt-0.5" />
              <div className="text-sm space-y-1.5">
                <p className="font-medium text-[#2C2623]">
                  {successMsg ||
                    `Mode Penjual Aktif · ${resolveStoreDisplayName(user)}`}
                </p>
                <p className="text-xs text-[#615751] tabular-nums">
                  Tipe:{' '}
                  {user.tipe_akun === 'thrift_store'
                    ? 'Thrift Store / Toko'
                    : 'Penjual Pribadi'}{' '}
                  · Rekening Simulasi: {user.rekening_simulasi || '-'}
                </p>
                {sellerSummary && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#8B1E24] text-[#F5F0E6] font-medium">
                      <Award className="w-3.5 h-3.5 shrink-0" />
                      <span>{sellerSummary.accreditation.label}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#2C2623]">
                      <Star className="w-3.5 h-3.5 text-[#8B1E24] fill-[#8B1E24] shrink-0" />
                      <span className="tabular-nums">
                        {sellerSummary.count > 0
                          ? `${sellerSummary.average} / 5 (${sellerSummary.count} ulasan)`
                          : 'Belum ada ulasan pembeli'}
                      </span>
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onNavigateHome}
                className="min-h-[44px] px-4 py-2 text-xs font-medium border border-[#E2D8C8] text-[#2C2623] hover:border-[#2C2623] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Beranda
              </button>
              <button
                type="button"
                onClick={onNavigateAccount}
                className="min-h-[44px] px-4 py-2 text-xs font-medium border border-[#E2D8C8] text-[#2C2623] hover:border-[#2C2623] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Akun Saya
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Tab "Produk Saya" & "Upload Produk Baru / Edit Produk" untuk penjual */}
      {user && isSellerActive && (
        <div className="space-y-6">
          <div
            role="tablist"
            aria-label="Menu pengelolaan penjual"
            className="flex items-center gap-2 border-b border-[#E2D8C8] pb-3"
          >
            <button
              type="button"
              role="tab"
              aria-selected={sellerTab === 'produk_saya'}
              onClick={() => {
                setSellerTab('produk_saya');
                setEditingProduct(null);
              }}
              className={`px-4 py-2 text-sm font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sellerTab === 'produk_saya'
                  ? 'bg-[#2C2623] text-[#F5F0E6] border-[#2C2623]'
                  : 'bg-transparent text-[#615751] border-[#E2D8C8] hover:text-[#2C2623]'
              }`}
            >
              Produk Saya ({myProducts.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sellerTab === 'upload'}
              onClick={() => {
                setEditingProduct(null);
                setManageErrorMsg(null);
                setManageSuccessMsg(null);
                setSellerTab('upload');
              }}
              className={`px-4 py-2 text-sm font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sellerTab === 'upload'
                  ? 'bg-[#8B1E24] text-[#F5F0E6] border-[#8B1E24]'
                  : 'bg-transparent text-[#615751] border-[#E2D8C8] hover:text-[#2C2623]'
              }`}
            >
              {editingProduct ? 'Edit Produk' : 'Upload Produk Baru'}
            </button>
          </div>

          {manageErrorMsg && sellerTab === 'produk_saya' && (
            <div
              role="alert"
              className="border border-[#8B1E24] bg-[#FAF6EE] p-4 text-sm text-[#8B1E24]"
            >
              {manageErrorMsg}
            </div>
          )}

          {manageSuccessMsg && sellerTab === 'produk_saya' && (
            <div className="border border-[#2C2623] bg-[#FAF6EE] p-4 text-sm text-[#2C2623]">
              {manageSuccessMsg}
            </div>
          )}

          {sellerTab === 'upload' ? (
            <ProductUploadForm
              sellerId={user.id}
              isAdmin={user.peran === 'admin'}
              initialProduct={editingProduct}
              onCreated={(created) => {
                setMyProducts((prev) => [created, ...prev]);
                setManageSuccessMsg(
                  `Produk "${created.judul}" berhasil dikirim dengan status menunggu_kurasi.`
                );
                setEditingProduct(null);
                setSellerTab('produk_saya');
              }}
              onUpdated={(updated) => {
                setMyProducts((prev) =>
                  prev.map((p) => (p.id === updated.id ? updated : p))
                );
                setManageSuccessMsg(
                  updated.status_produk === 'menunggu_kurasi' &&
                    editingProduct?.status_produk === 'ditolak'
                    ? `Perubahan "${updated.judul}" disimpan dan status kembali menjadi menunggu_kurasi.`
                    : `Perubahan produk "${updated.judul}" berhasil disimpan.`
                );
                setEditingProduct(null);
                setSellerTab('produk_saya');
              }}
              onCancelEdit={() => {
                setEditingProduct(null);
                setSellerTab('produk_saya');
              }}
            />
          ) : loadingProducts ? (
            <p className="text-sm text-[#615751]">Memuat Produk Saya...</p>
          ) : myProducts.length === 0 ? (
            <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-10 text-center space-y-3">
              <h2 className="font-display text-2xl text-[#2C2623]">
                Belum ada produk yang Anda unggah
              </h2>
              <p className="text-sm text-[#615751]">
                Unggah produk preloved pertama Anda untuk diperiksa oleh kurator.
              </p>
              <button
                type="button"
                onClick={() => setSellerTab('upload')}
                className="px-5 py-2.5 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] transition-colors cursor-pointer"
              >
                Upload Produk Sekarang
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {myProducts.map((item) => {
                const isEditableStatus =
                  item.status_produk === 'menunggu_kurasi' ||
                  item.status_produk === 'aktif' ||
                  item.status_produk === 'ditolak';
                const hasRunningTx = txLockedIds.has(item.id);
                const isLocked = !isEditableStatus || hasRunningTx;
                const lockMessage =
                  item.status_produk === 'terjual'
                    ? 'Produk sudah terjual (tidak dapat diedit atau dihapus).'
                    : 'Produk sedang dalam transaksi (tidak dapat diedit atau dihapus).';

                return (
                  <article
                    key={item.id}
                    className="border border-[#E2D8C8] bg-[#FAF6EE] flex flex-col justify-between"
                  >
                    <div>
                      <ProductVisual
                        foto={item.foto[0] || 'svg:scarf'}
                        judul={item.judul}
                        kategori={item.kategori}
                      />
                      <div className="p-5 space-y-2">
                        <div className="text-xs text-[#615751] flex items-center gap-1.5">
                          <span>{item.kategori}</span>
                          <span aria-hidden="true">·</span>
                          <span>Kondisi {item.kondisi}/10</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#8B1E24]">
                            {item.status_produk}
                          </span>
                        </div>

                        <h3 className="font-display text-lg text-[#2C2623]">
                          {item.judul}
                        </h3>

                        <p className="text-base font-semibold text-[#2C2623] tabular-nums">
                          {formatRupiah(item.harga)}
                        </p>

                        {item.status_produk === 'ditolak' &&
                          item.alasan_tolak && (
                            <p className="text-xs text-[#8B1E24] border-t border-[#E2D8C8] pt-2">
                              Alasan ditolak: {item.alasan_tolak}
                            </p>
                          )}

                        {item.status_produk === 'aktif' &&
                          item.catatan_kurator && (
                            <p className="text-xs text-[#615751] border-t border-[#E2D8C8] pt-2">
                              Catatan kurator: {item.catatan_kurator}
                            </p>
                          )}

                        {isLocked && (
                          <p className="text-xs text-[#8B1E24] border-t border-[#E2D8C8] pt-2">
                            {lockMessage}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="px-5 pb-5 space-y-2">
                      <button
                        type="button"
                        onClick={() => onSelectProduct(item)}
                        className="w-full py-2 text-xs font-medium border border-[#2C2623] text-[#2C2623] hover:bg-[#2C2623] hover:text-[#F5F0E6] transition-colors cursor-pointer"
                      >
                        Lihat Detail Produk
                      </button>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={isLocked}
                          onClick={() => {
                            setManageErrorMsg(null);
                            setManageSuccessMsg(null);
                            setEditingProduct(item);
                            setSellerTab('upload');
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium border border-[#E2D8C8] text-[#2C2623] hover:border-[#2C2623] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>

                        <button
                          type="button"
                          disabled={isLocked}
                          onClick={() => {
                            setManageErrorMsg(null);
                            setManageSuccessMsg(null);
                            setDeleteTarget(item);
                          }}
                          className="inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium border border-[#8B1E24] text-[#8B1E24] hover:bg-[#8B1E24] hover:text-[#F5F0E6] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Dialog Konfirmasi Hapus Produk */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="hapus-produk-judul"
          className="fixed inset-0 z-50 bg-[#2C2623]/60 flex items-center justify-center p-4"
          onClick={() => {
            if (!deleting) setDeleteTarget(null);
          }}
        >
          <div
            className="w-full max-w-md bg-[#FAF6EE] border border-[#E2D8C8] p-6 sm:p-8 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-2">
              <h2
                id="hapus-produk-judul"
                className="font-display text-2xl text-[#2C2623]"
              >
                Hapus Produk
              </h2>
              <p className="text-sm text-[#2C2623] leading-relaxed">
                Yakin ingin menghapus produk ini? Tindakan ini tidak bisa
                dibatalkan.
              </p>
              <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-3 text-xs text-[#615751] space-y-0.5">
                <p className="font-medium text-[#2C2623]">
                  {deleteTarget.judul}
                </p>
                <p className="tabular-nums">
                  {formatRupiah(deleteTarget.harga)} · Status:{' '}
                  {deleteTarget.status_produk}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2.5 text-sm font-medium border border-[#2C2623] text-[#2C2623] hover:bg-[#2C2623] hover:text-[#F5F0E6] disabled:opacity-50 transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-5 py-2.5 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {deleting ? 'Menghapus...' : 'Ya, Hapus Produk'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
