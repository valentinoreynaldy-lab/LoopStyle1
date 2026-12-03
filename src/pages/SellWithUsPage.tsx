import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { ProductUploadForm } from '../components/ProductUploadForm';
import { ProductVisual } from '../components/ProductVisual';
import { useAuth } from '../contexts/AuthContext';
import { activateSellerMode } from '../services/authService';
import { formatRupiah } from '../services/catalogService';
import { fetchSellerProductsWithMeasurements } from '../services/productService';
import { ProductWithMeasurement } from '../types/database';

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
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [sellerTab, setSellerTab] = useState<SellerTab>('produk_saya');
  const [myProducts, setMyProducts] = useState<ProductWithMeasurement[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);

  const isSellerActive =
    Boolean(user) &&
    (user?.peran === 'penjual' || user?.status_penjual === 'aktif');

  const loadMyProducts = useCallback(async () => {
    if (!user || !isSellerActive) {
      setMyProducts([]);
      return;
    }
    setLoadingProducts(true);
    try {
      const items = await fetchSellerProductsWithMeasurements(user.id);
      setMyProducts(items);
    } catch {
      // Error dicatat di handleFirestoreError
    } finally {
      setLoadingProducts(false);
    }
  }, [user, isSellerActive]);

  useEffect(() => {
    loadMyProducts();
  }, [loadMyProducts]);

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
      const updatedUser = await activateSellerMode(user, formattedAccount);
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
            Di loopstyle, satu akun dapat digunakan sebagai pembeli sekaligus penjual. Dana hasil penjualan akan ditahan di sistem escrow simulasi sampai barang diterima pembeli, lalu dicairkan ke rekening Anda setelah dipotong komisi platform 10%.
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
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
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
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                />
              </div>
            </div>

            <p className="text-xs text-[#615751]">
              Catatan akademik: Ini adalah data simulasi untuk UAS Digital Business. Jangan masukkan nomor rekening bank asli.
            </p>

            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-3 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 transition-colors cursor-pointer"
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
              <div className="text-sm space-y-0.5">
                <p className="font-medium text-[#2C2623]">
                  {successMsg || `Mode Penjual Aktif · ${user.nama}`}
                </p>
                <p className="text-[#615751] tabular-nums">
                  Rekening Simulasi: {user.rekening_simulasi || '-'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onNavigateHome}
                className="px-4 py-2 text-xs font-medium border border-[#E2D8C8] text-[#2C2623] hover:border-[#2C2623] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Beranda
              </button>
              <button
                type="button"
                onClick={onNavigateAccount}
                className="px-4 py-2 text-xs font-medium border border-[#E2D8C8] text-[#2C2623] hover:border-[#2C2623] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Akun Saya
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Tab "Produk Saya" & "Upload Produk Baru" untuk penjual */}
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
              onClick={() => setSellerTab('produk_saya')}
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
              onClick={() => setSellerTab('upload')}
              className={`px-4 py-2 text-sm font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sellerTab === 'upload'
                  ? 'bg-[#8B1E24] text-[#F5F0E6] border-[#8B1E24]'
                  : 'bg-transparent text-[#615751] border-[#E2D8C8] hover:text-[#2C2623]'
              }`}
            >
              Upload Produk Baru
            </button>
          </div>

          {sellerTab === 'upload' ? (
            <ProductUploadForm
              sellerId={user.id}
              onCreated={(created) => {
                setMyProducts((prev) => [created, ...prev]);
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
              {myProducts.map((item) => (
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

                      {item.status_produk === 'ditolak' && item.alasan_tolak && (
                        <p className="text-xs text-[#8B1E24] border-t border-[#E2D8C8] pt-2">
                          Alasan ditolak: {item.alasan_tolak}
                        </p>
                      )}

                      {item.status_produk === 'aktif' && item.catatan_kurator && (
                        <p className="text-xs text-[#615751] border-t border-[#E2D8C8] pt-2">
                          Catatan kurator: {item.catatan_kurator}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="px-5 pb-5">
                    <button
                      type="button"
                      onClick={() => onSelectProduct(item)}
                      className="w-full py-2 text-xs font-medium border border-[#2C2623] text-[#2C2623] hover:bg-[#2C2623] hover:text-[#F5F0E6] transition-colors cursor-pointer"
                    >
                      Lihat Detail Produk
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
