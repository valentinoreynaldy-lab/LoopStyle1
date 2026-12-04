import React, { useEffect, useState } from 'react';
import { LogOut, ShieldCheck, Trash2 } from 'lucide-react';
import {
  AdminDeleteProductModal,
  AdminDeleteTarget,
} from '../components/AdminDeleteProductModal';
import { AdminOrdersPanel } from '../components/AdminOrdersPanel';
import { useAuth } from '../contexts/AuthContext';
import {
  fetchScopedOrders,
  fetchScopedSellerProducts,
  getRemainingLockoutSeconds,
  loginWithEmailPassword,
  logoutAccount,
  registerBuyerAccount,
  testUnauthorizedAccess,
} from '../services/authService';
import { formatRupiah } from '../services/catalogService';
import {
  deleteProductByAdmin,
  fetchAllRunningOrderProductIdsAdmin,
} from '../services/productService';
import { OrderDoc, ProductDoc, UserDoc } from '../types/database';

interface AccountPageProps {
  authNotice?: string | null;
  onAuthSuccess?: (loggedInUser: UserDoc) => void | Promise<void>;
  onNavigateSell: () => void;
  onNavigateAdminCuration?: () => void;
  onProductMutated?: () => void;
}

type AuthMode = 'masuk' | 'daftar';

/**
 * Halaman Akun: menampilkan form Masuk/Daftar saat belum login,
 * atau ringkasan akun, tombol Keluar, dan verifikasi aturan akses saat sudah login.
 */
export const AccountPage: React.FC<AccountPageProps> = ({
  authNotice = null,
  onAuthSuccess,
  onNavigateSell,
  onNavigateAdminCuration,
  onProductMutated,
}) => {
  const { user, authLoading, setUserProfile } = useAuth();

  const [mode, setMode] = useState<AuthMode>('masuk');
  const [nama, setNama] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lockSeconds, setLockSeconds] = useState(0);

  // Data ter-filter sesuai aturan Firestore Security Rules
  const [orders, setOrders] = useState<OrderDoc[]>([]);
  const [sellerProducts, setSellerProducts] = useState<ProductDoc[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [securityTestResult, setSecurityTestResult] = useState<string | null>(
    null
  );
  const [testingSecurity, setTestingSecurity] = useState(false);

  const [adminRunningTxIds, setAdminRunningTxIds] = useState<Set<string>>(
    new Set()
  );
  const [adminDeleteTarget, setAdminDeleteTarget] =
    useState<AdminDeleteTarget | null>(null);
  const [adminDeleting, setAdminDeleting] = useState(false);
  const [adminDeleteError, setAdminDeleteError] = useState<string | null>(null);
  const [adminDeleteFeedback, setAdminDeleteFeedback] = useState<string | null>(
    null
  );

  useEffect(() => {
    setLockSeconds(getRemainingLockoutSeconds());
  }, []);

  useEffect(() => {
    if (lockSeconds <= 0) return;
    const timer = window.setInterval(() => {
      const next = getRemainingLockoutSeconds();
      setLockSeconds(next);
      if (next <= 0) {
        window.clearInterval(timer);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockSeconds]);

  useEffect(() => {
    if (!user) {
      setOrders([]);
      setSellerProducts([]);
      setAdminRunningTxIds(new Set());
      setSecurityTestResult(null);
      return;
    }

    let active = true;
    const loadScopedData = async () => {
      setLoadingData(true);
      try {
        if (user.peran !== 'admin') {
          const fetchedOrders = await fetchScopedOrders(user);
          if (active) setOrders(fetchedOrders);
        }

        if (
          user.peran === 'penjual' ||
          user.status_penjual === 'aktif' ||
          user.peran === 'admin'
        ) {
          const fetchedProducts = await fetchScopedSellerProducts(user);
          if (active) setSellerProducts(fetchedProducts);
        }

        if (user.peran === 'admin') {
          const txIds = await fetchAllRunningOrderProductIdsAdmin();
          if (active) setAdminRunningTxIds(txIds);
        }
      } catch {
        // Error sudah dicatat di handleFirestoreError
      } finally {
        if (active) setLoadingData(false);
      }
    };

    loadScopedData();
    return () => {
      active = false;
    };
  }, [user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (mode === 'masuk') {
      const remaining = getRemainingLockoutSeconds();
      if (remaining > 0) {
        setLockSeconds(remaining);
        setErrorMsg(
          `Terlalu banyak percobaan masuk gagal. Tunggu ${remaining} detik lagi.`
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      let authenticatedUser: UserDoc;
      if (mode === 'daftar') {
        authenticatedUser = await registerBuyerAccount(nama, email, password);
      } else {
        authenticatedUser = await loginWithEmailPassword(email, password);
      }
      setUserProfile(authenticatedUser);
      setPassword('');
      await onAuthSuccess?.(authenticatedUser);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Terjadi kesalahan autentikasi.';
      setErrorMsg(message);
      setLockSeconds(getRemainingLockoutSeconds());
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await logoutAccount();
    setUserProfile(null);
    setSecurityTestResult(null);
  };

  const handleTestUnauthorizedAccess = async () => {
    if (!user || user.peran !== 'admin') return;
    setTestingSecurity(true);
    setSecurityTestResult(null);
    try {
      const result = await testUnauthorizedAccess(
        'user_pembeli_01',
        'order_orang_lain_01'
      );

      if (user.peran === 'admin') {
        setSecurityTestResult(
          'Akun Anda berperan Admin, sehingga akses baca ke seluruh data diizinkan oleh aturan Firestore.'
        );
      } else if (result.userAccessBlocked && result.orderAccessBlocked) {
        setSecurityTestResult(
          'Berhasil diverifikasi: Permintaan baca ke profil akun lain dan pesanan orang lain ditolak oleh Firestore (PERMISSION_DENIED).'
        );
      } else {
        setSecurityTestResult(
          `Hasil uji — Profil orang lain ditolak: ${result.userAccessBlocked ? 'Ya' : 'Tidak'}, Pesanan orang lain ditolak: ${result.orderAccessBlocked ? 'Ya' : 'Tidak'}.`
        );
      }
    } finally {
      setTestingSecurity(false);
    }
  };

  if (authLoading) {
    return (
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-16">
        <div className="max-w-md border border-[#E2D8C8] bg-[#FAF6EE] p-8 animate-pulse space-y-4">
          <div className="h-6 bg-[#EDE5D7] w-1/2" />
          <div className="h-4 bg-[#EDE5D7] w-full" />
          <div className="h-10 bg-[#EDE5D7] w-full" />
        </div>
      </section>
    );
  }

  // Tampilan saat belum login (Masuk / Daftar)
  if (!user) {
    return (
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <div className="max-w-md mx-auto border border-[#E2D8C8] bg-[#FAF6EE] p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <p className="text-xs tracking-wider uppercase text-[#615751]">
              Akses Pengguna loopstyle
            </p>
            <h1 className="font-display text-3xl text-[#2C2623]">
              {mode === 'masuk' ? 'Masuk ke Akun' : 'Daftar Akun Baru'}
            </h1>
            <p className="text-sm text-[#615751]">
              {mode === 'masuk'
                ? 'Masuk menggunakan email dan password yang sudah terdaftar.'
                : 'Akun baru otomatis terdaftar sebagai Pembeli. Peran Admin hanya ditetapkan lewat database.'}
            </p>
          </div>

          {authNotice && (
            <div
              role="status"
              className="border border-[#8B1E24] bg-[#F5F0E6] p-3.5 text-sm text-[#8B1E24] font-medium"
            >
              {authNotice}
            </div>
          )}

          <div
            role="tablist"
            aria-label="Pilih mode autentikasi"
            className="grid grid-cols-2 border border-[#E2D8C8] bg-[#F5F0E6] p-1 gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'masuk'}
              onClick={() => {
                setMode('masuk');
                setErrorMsg(null);
              }}
              className={`py-2 text-sm font-medium transition-colors cursor-pointer ${
                mode === 'masuk'
                  ? 'bg-[#2C2623] text-[#F5F0E6]'
                  : 'text-[#615751] hover:text-[#2C2623]'
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'daftar'}
              onClick={() => {
                setMode('daftar');
                setErrorMsg(null);
              }}
              className={`py-2 text-sm font-medium transition-colors cursor-pointer ${
                mode === 'daftar'
                  ? 'bg-[#2C2623] text-[#F5F0E6]'
                  : 'text-[#615751] hover:text-[#2C2623]'
              }`}
            >
              Daftar
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="border border-[#8B1E24] bg-[#F5F0E6] p-3.5 text-sm text-[#8B1E24]"
            >
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'daftar' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-nama"
                  className="block text-xs font-medium text-[#2C2623]"
                >
                  Nama Lengkap
                </label>
                <input
                  id="auth-nama"
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  placeholder="Contoh: Sinta Dewi"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-[#2C2623]"
              >
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@contoh.com"
                className="w-full px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-[#2C2623]"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || (mode === 'masuk' && lockSeconds > 0)}
              className="w-full py-3 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {submitting
                ? 'Memproses...'
                : mode === 'masuk' && lockSeconds > 0
                  ? `Tunggu ${lockSeconds} detik`
                  : mode === 'masuk'
                    ? 'Masuk'
                    : 'Daftar sebagai Pembeli'}
            </button>
          </form>
        </div>
      </section>
    );
  }

  // Tampilan saat sudah login (Akun Saya)
  const isAdmin = !authLoading && user.peran === 'admin';
  const isSeller = user.peran === 'penjual' || user.status_penjual === 'aktif';
  const buyerOrders = orders.filter((ord) => ord.id_pembeli === user.id);
  const incomingSellerOrders = orders.filter((ord) => ord.id_penjual === user.id);
  const roleLabel =
    isAdmin
      ? isSeller
        ? 'Admin & Penjual'
        : 'Admin / Kurator'
      : isSeller
        ? 'Pembeli & Penjual'
        : 'Pembeli';

  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-10">
      {/* Kartu Profil Akun */}
      <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-6 sm:p-8 flex flex-col md:flex-row md:items-start justify-between gap-6">
        <div className="space-y-3">
          <div className="text-xs text-[#615751] flex flex-wrap items-center gap-2">
            <span>Akun Terdaftar</span>
            <span aria-hidden="true">·</span>
            <span>Peran: {roleLabel}</span>
            <span aria-hidden="true">·</span>
            <span>Status Penjual: {user.status_penjual}</span>
          </div>

          <h1 className="font-display text-3xl text-[#2C2623]">{user.nama}</h1>

          <div className="text-sm text-[#615751] space-y-1">
            <p>Email: {user.email}</p>
            <p className="tabular-nums">ID Akun: {user.id}</p>
            <p>
              Rekening Simulasi:{' '}
              {user.rekening_simulasi ? user.rekening_simulasi : 'Belum diisi'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {isAdmin && onNavigateAdminCuration && (
            <button
              type="button"
              onClick={onNavigateAdminCuration}
              className="px-4 py-2.5 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Kurasi Produk Admin
            </button>
          )}
          {isSeller ? (
            <button
              type="button"
              onClick={onNavigateSell}
              className="px-4 py-2.5 text-sm font-medium border border-[#8B1E24] text-[#8B1E24] hover:bg-[#8B1E24] hover:text-[#F5F0E6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Produk Saya
            </button>
          ) : (
            <button
              type="button"
              onClick={onNavigateSell}
              className="px-4 py-2.5 text-sm font-medium border border-[#8B1E24] text-[#8B1E24] hover:bg-[#8B1E24] hover:text-[#F5F0E6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Aktifkan Mode Penjual
            </button>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#2C2623] text-[#F5F0E6] hover:bg-[#8B1E24] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Keluar</span>
          </button>
        </div>
      </div>

      {/* Ringkasan Data Terbatas Sesuai Peran */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {isAdmin ? (
          <AdminOrdersPanel
            onOrderCancelled={async () => {
              try {
                const [fetchedProducts, txIds] = await Promise.all([
                  fetchScopedSellerProducts(user),
                  fetchAllRunningOrderProductIdsAdmin(),
                ]);
                setSellerProducts(fetchedProducts);
                setAdminRunningTxIds(txIds);
              } catch {
                // Abaikan jika refresh sekunder gagal; data utama sudah tersimpan
              }
              onProductMutated?.();
            }}
          />
        ) : (
          <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-6 space-y-3">
            <h2 className="font-display text-xl text-[#2C2623]">
              Pesanan Saya
            </h2>
            <p className="text-xs text-[#615751]">
              Menampilkan pesanan pembelian milik akun Anda.
            </p>
            {loadingData ? (
              <p className="text-sm text-[#615751]">Memuat pesanan...</p>
            ) : buyerOrders.length === 0 ? (
              <p className="text-sm text-[#615751]">
                Belum ada pesanan untuk akun ini.
              </p>
            ) : (
              <ul className="divide-y divide-[#E2D8C8] text-sm">
                {buyerOrders.map((ord) => (
                  <li
                    key={ord.id}
                    className="py-2.5 flex items-center justify-between gap-4"
                  >
                    <span className="text-[#2C2623]">
                      {ord.id} · {ord.status_pesanan}
                    </span>
                    <span className="font-medium text-[#8B1E24] tabular-nums">
                      {formatRupiah(ord.harga)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div
          className={`border border-[#E2D8C8] bg-[#FAF6EE] p-6 space-y-3 ${
            isAdmin ? 'lg:col-span-2' : ''
          }`}
        >
          <h2 className="font-display text-xl text-[#2C2623]">
            {isAdmin
              ? 'Semua Produk (Admin)'
              : isSeller
                ? 'Produk Toko Saya'
                : 'Area Penjual'}
          </h2>
          {!isSeller && !isAdmin ? (
            <div className="space-y-3">
              <p className="text-sm text-[#615751] leading-relaxed">
                Akun Anda saat ini hanya berperan sebagai Pembeli. Aktifkan mode penjual melalui menu Sell with Us untuk mengelola produk sendiri.
              </p>
              <button
                type="button"
                onClick={onNavigateSell}
                className="px-4 py-2 text-xs font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] transition-colors cursor-pointer"
              >
                Buka Sell with Us
              </button>
            </div>
          ) : loadingData ? (
            <p className="text-sm text-[#615751]">Memuat produk...</p>
          ) : sellerProducts.length === 0 ? (
            <p className="text-sm text-[#615751]">
              {isAdmin
                ? 'Belum ada produk di database.'
                : 'Mode penjual aktif. Belum ada produk yang Anda unggah.'}
            </p>
          ) : (
            <div className="space-y-3">
              {isAdmin && adminDeleteFeedback && (
                <div className="border border-[#2C2623] bg-[#F5F0E6] p-3 text-xs text-[#2C2623]">
                  {adminDeleteFeedback}
                </div>
              )}
              <ul className="divide-y divide-[#E2D8C8] text-sm">
                {sellerProducts.map((prod) => {
                  const inTransaction = isAdmin && adminRunningTxIds.has(prod.id);
                  return (
                    <li
                      key={prod.id}
                      className="py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-[#2C2623] truncate">{prod.judul}</p>
                        <p className="text-xs text-[#615751]">
                          {prod.status_produk}
                          {isAdmin ? ` · Penjual: ${prod.id_penjual}` : ''}
                        </p>
                      </div>
                      {isAdmin ? (
                        <div className="flex flex-col items-end gap-0.5 shrink-0">
                          <button
                            type="button"
                            disabled={inTransaction}
                            onClick={() => {
                              setAdminDeleteError(null);
                              setAdminDeleteTarget({
                                id: prod.id,
                                judul: prod.judul,
                                id_penjual: prod.id_penjual,
                              });
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-[#8B1E24] text-[#8B1E24] hover:bg-[#8B1E24] hover:text-[#F5F0E6] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Hapus Produk</span>
                          </button>
                          {inTransaction && (
                            <span className="text-[11px] text-[#8B1E24]">
                              Produk sedang dalam transaksi
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-[#615751] shrink-0">
                          {prod.status_produk}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Pesanan Masuk untuk Penjual (selain Admin yang sudah melihat semua pesanan) */}
      {isSeller && !isAdmin && (
        <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-6 space-y-3">
          <h2 className="font-display text-xl text-[#2C2623]">
            Pesanan Masuk (Produk Saya)
          </h2>
          <p className="text-xs text-[#615751]">
            Daftar pesanan dari pembeli yang masuk ke produk yang Anda jual.
          </p>
          {loadingData ? (
            <p className="text-sm text-[#615751]">Memuat pesanan masuk...</p>
          ) : incomingSellerOrders.length === 0 ? (
            <p className="text-sm text-[#615751]">
              Belum ada pesanan yang masuk ke produk Anda.
            </p>
          ) : (
            <ul className="divide-y divide-[#E2D8C8] text-sm">
              {incomingSellerOrders.map((ord) => (
                <li
                  key={ord.id}
                  className="py-2.5 flex items-center justify-between gap-4"
                >
                  <span className="text-[#2C2623]">
                    {ord.id} · Produk {ord.id_produk} · {ord.status_pesanan}
                  </span>
                  <span className="font-medium text-[#8B1E24] tabular-nums">
                    {formatRupiah(ord.harga)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Pengujian Langsung Aturan Akses Firestore (hanya dirender untuk Admin) */}
      {isAdmin && (
        <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-6 space-y-3">
          <div className="flex items-center gap-2 text-[#2C2623]">
            <ShieldCheck className="w-5 h-5 text-[#8B1E24] shrink-0" />
            <h2 className="font-display text-xl">
              Uji Aturan Keamanan Database (Firestore Rules)
            </h2>
          </div>
          <p className="text-sm text-[#615751] leading-relaxed">
            Klik tombol di bawah untuk menguji permintaan baca langsung ke dokumen profil dan pesanan milik pengguna lain.
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-1">
            <button
              type="button"
              disabled={testingSecurity}
              onClick={handleTestUnauthorizedAccess}
              className="px-4 py-2.5 text-sm font-medium border border-[#2C2623] text-[#2C2623] hover:bg-[#2C2623] hover:text-[#F5F0E6] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {testingSecurity
                ? 'Menguji Akses...'
                : 'Coba Akses Data Orang Lain'}
            </button>
            {securityTestResult && (
              <p className="text-sm text-[#8B1E24] font-medium">
                {securityTestResult}
              </p>
            )}
          </div>
        </div>
      )}
      {isAdmin && (
        <AdminDeleteProductModal
          targets={adminDeleteTarget ? [adminDeleteTarget] : []}
          deleting={adminDeleting}
          errorMsg={adminDeleteError}
          onCancel={() => {
            if (!adminDeleting) {
              setAdminDeleteTarget(null);
              setAdminDeleteError(null);
            }
          }}
          onConfirm={async (alasan) => {
            if (!adminDeleteTarget) return;
            setAdminDeleting(true);
            setAdminDeleteError(null);
            setAdminDeleteFeedback(null);
            try {
              await deleteProductByAdmin({
                adminUid: user.id,
                productId: adminDeleteTarget.id,
                alasan,
              });
              setSellerProducts((prev) =>
                prev.filter((p) => p.id !== adminDeleteTarget.id)
              );
              setAdminDeleteFeedback(
                `Produk "${adminDeleteTarget.judul}" berhasil dihapus permanen dan dicatat di activity_logs.`
              );
              setAdminDeleteTarget(null);
              onProductMutated?.();
            } catch (err) {
              setAdminDeleteError(
                err instanceof Error ? err.message : 'Gagal menghapus produk.'
              );
            } finally {
              setAdminDeleting(false);
            }
          }}
        />
      )}
    </section>
  );
};
