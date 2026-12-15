import React, { useCallback, useEffect, useState } from 'react';
import { Award, LogOut, ShieldCheck, Star, Store, Trash2, User } from 'lucide-react';
import {
  AdminDeleteProductModal,
  AdminDeleteTarget,
} from '../components/AdminDeleteProductModal';
import { AdminOrdersPanel } from '../components/AdminOrdersPanel';
import { BuyerOrdersSection } from '../components/BuyerOrdersSection';
import { ProductChatPanel } from '../components/ProductChatPanel';
import { SellerOrdersSection } from '../components/SellerOrdersSection';
import { UserCoinsSection } from '../components/UserCoinsSection';
import { useAuth } from '../contexts/AuthContext';
import {
  fetchScopedSellerProducts,
  getRemainingLockoutSeconds,
  loginWithEmailPassword,
  logoutAccount,
  registerBuyerAccount,
  requestPasswordReset,
  testUnauthorizedAccess,
  updateUserStoreProfile,
} from '../services/authService';
import {
  fetchUserCoinSummary,
  performDailyCheckIn,
  syncCompletedOrderCoinsForBuyer,
  UserCoinSummary,
} from '../services/coinService';
import {
  EnrichedUserOrder,
  fetchEnrichedOrdersForUser,
} from '../services/orderLifecycleService';
import {
  deleteProductByAdmin,
  fetchAllRunningOrderProductIdsAdmin,
} from '../services/productService';
import {
  fetchSellerFullProfile,
  resolveStoreDisplayName,
  SellerFullProfile,
} from '../services/storeProfileService';
import { ProductDoc, TipeAkun, UserDoc } from '../types/database';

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
  const [tipeAkun, setTipeAkun] = useState<TipeAkun>('personal');
  const [namaToko, setNamaToko] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lockSeconds, setLockSeconds] = useState(0);
  const [resetMode, setResetMode] = useState(false);
  const [resetSuccessMsg, setResetSuccessMsg] = useState<string | null>(null);

  // Profil publik & akreditasi akun yang sedang login
  const [myStoreSummary, setMyStoreSummary] = useState<SellerFullProfile | null>(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [editNama, setEditNama] = useState('');
  const [editTipeAkun, setEditTipeAkun] = useState<TipeAkun>('personal');
  const [editNamaToko, setEditNamaToko] = useState('');
  const [editKota, setEditKota] = useState('');
  const [editBio, setEditBio] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Data ter-filter sesuai aturan Firestore Security Rules
  const [buyerOrders, setBuyerOrders] = useState<EnrichedUserOrder[]>([]);
  const [sellerOrders, setSellerOrders] = useState<EnrichedUserOrder[]>([]);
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

  // Koin loopstyle & riwayat singkat
  const [coinSummary, setCoinSummary] = useState<UserCoinSummary | null>(null);
  const [loadingCoins, setLoadingCoins] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [coinFeedback, setCoinFeedback] = useState<string | null>(null);
  const [coinError, setCoinError] = useState<string | null>(null);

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

  const loadAccountData = useCallback(
    async (currentUser: UserDoc) => {
      setLoadingData(true);
      setLoadingCoins(true);
      try {
        let buyerOrdersResult: EnrichedUserOrder[] = [];
        if (currentUser.peran !== 'admin') {
          const enriched = await fetchEnrichedOrdersForUser(currentUser);
          buyerOrdersResult = enriched.buyerOrders;
          setBuyerOrders(enriched.buyerOrders);
          setSellerOrders(enriched.sellerOrders);
        }

        if (
          currentUser.peran === 'penjual' ||
          currentUser.status_penjual === 'aktif' ||
          currentUser.peran === 'admin'
        ) {
          const fetchedProducts = await fetchScopedSellerProducts(currentUser);
          setSellerProducts(fetchedProducts);
        }

        if (currentUser.peran === 'admin') {
          const txIds = await fetchAllRunningOrderProductIdsAdmin();
          setAdminRunningTxIds(txIds);
        }

        const [storeProfile, initialCoinSummary] = await Promise.all([
          fetchSellerFullProfile(currentUser.id),
          fetchUserCoinSummary(currentUser.id),
        ]);

        let resolvedCoinSummary = initialCoinSummary;
        if (currentUser.peran !== 'admin') {
          const completedOrderIds = buyerOrdersResult
            .filter((item) => item.order.status_pesanan === 'selesai')
            .map((item) => item.order.id);
          if (completedOrderIds.length > 0) {
            const newlyAwarded = await syncCompletedOrderCoinsForBuyer({
              buyerUid: currentUser.id,
              completedOrderIds,
              existingHistory: initialCoinSummary.history,
            });
            if (newlyAwarded > 0) {
              resolvedCoinSummary = await fetchUserCoinSummary(currentUser.id);
              onProductMutated?.();
            }
          }
        }
        setCoinSummary(resolvedCoinSummary);

        setMyStoreSummary(storeProfile);
        setEditNama(currentUser.nama);
        setEditTipeAkun(
          currentUser.tipe_akun || storeProfile.tipeAkun || 'personal'
        );
        setEditNamaToko(currentUser.nama_toko || '');
        setEditKota(storeProfile.kota || '');
        setEditBio(storeProfile.bioSingkat || '');
      } catch {
        // Error sudah dicatat secara aman di console
      } finally {
        setLoadingData(false);
        setLoadingCoins(false);
      }
    },
    [onProductMutated]
  );

  useEffect(() => {
    if (!user) {
      setBuyerOrders([]);
      setSellerOrders([]);
      setSellerProducts([]);
      setAdminRunningTxIds(new Set());
      setMyStoreSummary(null);
      setEditingProfile(false);
      setSecurityTestResult(null);
      setCoinSummary(null);
      setLoadingCoins(false);
      setCoinFeedback(null);
      setCoinError(null);
      return;
    }

    loadAccountData(user);
  }, [user, loadAccountData]);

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
        authenticatedUser = await registerBuyerAccount(nama, email, password, {
          tipeAkun,
          namaToko,
        });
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

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingProfile(true);
    setProfileError(null);
    setProfileNotice(null);
    try {
      const updated = await updateUserStoreProfile(user, {
        nama: editNama,
        tipeAkun: editTipeAkun,
        namaToko: editNamaToko,
        kota: editKota,
        bioSingkat: editBio,
      });
      setUserProfile(updated);
      const refreshed = await fetchSellerFullProfile(updated.id);
      setMyStoreSummary(refreshed);
      setEditingProfile(false);
      setProfileNotice('Profil & identitas tampilan berhasil diperbarui.');
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'Gagal memperbarui profil.'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLogout = async () => {
    await logoutAccount();
    setUserProfile(null);
    setSecurityTestResult(null);
  };

  const handleDailyCheckIn = async () => {
    if (!user) return;
    setCheckingIn(true);
    setCoinFeedback(null);
    setCoinError(null);
    try {
      const result = await performDailyCheckIn(user.id);
      const updatedSummary = await fetchUserCoinSummary(user.id);
      setCoinSummary(updatedSummary);
      setCoinFeedback(
        `Check-in harian berhasil! +${result.awarded} koin ditambahkan ke saldo Anda.`
      );
      onProductMutated?.();
    } catch (err) {
      setCoinError(
        err instanceof Error
          ? err.message
          : 'Gagal melakukan check-in harian.'
      );
    } finally {
      setCheckingIn(false);
    }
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

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setResetSuccessMsg(null);
    setSubmitting(true);
    try {
      await requestPasswordReset(email);
      setResetSuccessMsg(
        'Jika email tersebut terdaftar, tautan untuk mengatur ulang password telah dikirim. Periksa kotak masuk atau folder spam Anda.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal mengirim tautan reset password.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Tampilan saat belum login (Masuk / Daftar / Lupa Password)
  if (!user) {
    if (resetMode) {
      return (
        <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <div className="max-w-md mx-auto border border-[#E2D8C8] bg-[#FAF6EE] p-6 sm:p-8 space-y-6">
            <div className="space-y-1.5">
              <p className="text-xs tracking-wider uppercase text-[#615751]">
                Akses Pengguna loopstyle
              </p>
              <h1 className="font-display text-3xl text-[#2C2623]">
                Atur Ulang Password
              </h1>
              <p className="text-sm text-[#615751]">
                Masukkan email yang Anda gunakan saat mendaftar untuk menerima tautan pembuatan password baru.
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="border border-[#8B1E24] bg-[#F5F0E6] p-3.5 text-sm text-[#8B1E24]"
              >
                {errorMsg}
              </div>
            )}

            {resetSuccessMsg && (
              <div
                role="status"
                className="border border-[#2C2623] bg-[#F5F0E6] p-3.5 text-sm text-[#2C2623]"
              >
                {resetSuccessMsg}
              </div>
            )}

            <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="reset-email"
                  className="block text-xs font-medium text-[#2C2623]"
                >
                  Email Terdaftar
                </label>
                <input
                  id="reset-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@contoh.com"
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[44px] py-3 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {submitting ? 'Mengirim Tautan...' : 'Kirim Tautan Reset Password'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setResetMode(false);
                  setErrorMsg(null);
                  setResetSuccessMsg(null);
                }}
                className="w-full min-h-[44px] py-2.5 text-sm font-medium border border-[#E2D8C8] text-[#2C2623] hover:border-[#2C2623] transition-colors cursor-pointer"
              >
                Kembali ke Halaman Masuk
              </button>
            </form>
          </div>
        </section>
      );
    }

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
                setResetMode(false);
                setResetSuccessMsg(null);
                setErrorMsg(null);
              }}
              className={`min-h-[44px] py-2 text-sm font-medium transition-colors cursor-pointer ${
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
                setResetMode(false);
                setResetSuccessMsg(null);
                setErrorMsg(null);
              }}
              className={`min-h-[44px] py-2 text-sm font-medium transition-colors cursor-pointer ${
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
              <>
                <div className="space-y-2">
                  <span className="block text-xs font-medium text-[#2C2623]">
                    Jenis Akun Anda
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setTipeAkun('personal')}
                      className={`min-h-[44px] p-3 text-left border transition-colors cursor-pointer space-y-1 ${
                        tipeAkun === 'personal'
                          ? 'border-[#8B1E24] bg-[#F5F0E6]'
                          : 'border-[#E2D8C8] bg-transparent hover:border-[#2C2623]'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-[#2C2623]">
                        <User className="w-3.5 h-3.5 text-[#8B1E24] shrink-0" />
                        <span>Pengguna Pribadi</span>
                      </span>
                      <span className="block text-[11px] text-[#615751] leading-snug">
                        Belanja atau jual baju preloved dari lemari sendiri
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setTipeAkun('thrift_store')}
                      className={`min-h-[44px] p-3 text-left border transition-colors cursor-pointer space-y-1 ${
                        tipeAkun === 'thrift_store'
                          ? 'border-[#8B1E24] bg-[#F5F0E6]'
                          : 'border-[#E2D8C8] bg-transparent hover:border-[#2C2623]'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-[#2C2623]">
                        <Store className="w-3.5 h-3.5 text-[#8B1E24] shrink-0" />
                        <span>Thrift Store / Toko</span>
                      </span>
                      <span className="block text-[11px] text-[#615751] leading-snug">
                        Akun toko thrift yang rutin menjual kurasi pilihan
                      </span>
                    </button>
                  </div>
                </div>

                {tipeAkun === 'thrift_store' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-nama-toko"
                      className="block text-xs font-medium text-[#2C2623]"
                    >
                      Nama Thrift Store
                    </label>
                    <input
                      id="auth-nama-toko"
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      value={namaToko}
                      onChange={(e) => setNamaToko(e.target.value)}
                      placeholder="Contoh: Lemari Vintage Jakarta"
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-nama"
                    className="block text-xs font-medium text-[#2C2623]"
                  >
                    {tipeAkun === 'thrift_store'
                      ? 'Nama Pemilik / Penanggung Jawab'
                      : 'Nama Lengkap'}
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
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                  />
                </div>
              </>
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
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-[#2C2623]"
                >
                  Password
                </label>
                {mode === 'masuk' && (
                  <button
                    type="button"
                    onClick={() => {
                      setResetMode(true);
                      setErrorMsg(null);
                      setResetSuccessMsg(null);
                    }}
                    className="text-xs font-medium text-[#8B1E24] hover:underline py-1 cursor-pointer"
                  >
                    Lupa password?
                  </button>
                )}
              </div>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || (mode === 'masuk' && lockSeconds > 0)}
              className="w-full min-h-[44px] py-3 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {submitting
                ? 'Memproses...'
                : mode === 'masuk' && lockSeconds > 0
                  ? `Tunggu ${lockSeconds} detik`
                  : mode === 'masuk'
                    ? 'Masuk'
                    : tipeAkun === 'thrift_store'
                      ? 'Daftar sebagai Thrift Store'
                      : 'Daftar sebagai Pengguna'}
            </button>
          </form>
        </div>
      </section>
    );
  }

  // Tampilan saat sudah login (Akun Saya)
  const isAdmin = !authLoading && user.peran === 'admin';
  const isSeller = user.peran === 'penjual' || user.status_penjual === 'aktif';
  const roleLabel =
    isAdmin
      ? isSeller
        ? 'Admin & Penjual'
        : 'Admin / Kurator'
      : isSeller
        ? 'Pembeli & Penjual'
        : 'Pembeli';

  const displayStoreName = resolveStoreDisplayName(user);
  const accountTypeLabel =
    user.tipe_akun === 'thrift_store' ? 'Thrift Store / Toko' : 'Pengguna Pribadi';

  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-10 sm:py-16 space-y-10">
      {/* Kartu Profil Akun */}
      <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-5 sm:p-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
          <div className="space-y-3">
            <div className="text-xs text-[#615751] flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#E2D8C8] bg-[#F5F0E6] text-[#2C2623] font-medium">
                {user.tipe_akun === 'thrift_store' ? (
                  <Store className="w-3.5 h-3.5 text-[#8B1E24]" />
                ) : (
                  <User className="w-3.5 h-3.5 text-[#8B1E24]" />
                )}
                <span>{accountTypeLabel}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>Peran: {roleLabel}</span>
              <span aria-hidden="true">·</span>
              <span>Status Penjual: {user.status_penjual}</span>
            </div>

            <div>
              <h1 className="font-display text-3xl text-[#2C2623]">
                {displayStoreName}
              </h1>
              {user.tipe_akun === 'thrift_store' &&
                displayStoreName !== user.nama && (
                  <p className="text-xs text-[#615751] mt-0.5">
                    Pemilik: {user.nama}
                  </p>
                )}
            </div>

            <div className="text-sm text-[#615751] space-y-1">
              <p>Email: {user.email}</p>
              <p className="tabular-nums">ID Akun: {user.id}</p>
              <p>
                Rekening Simulasi:{' '}
                {user.rekening_simulasi ? user.rekening_simulasi : 'Belum diisi'}
              </p>
              {myStoreSummary?.kota && <p>Kota: {myStoreSummary.kota}</p>}
              {myStoreSummary?.bioSingkat && (
                <p className="text-xs text-[#615751]">
                  Bio: {myStoreSummary.bioSingkat}
                </p>
              )}
            </div>

            {(isSeller || (myStoreSummary && myStoreSummary.count > 0)) &&
              myStoreSummary && (
                <div className="pt-1 flex flex-wrap items-center gap-2.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#8B1E24] text-[#F5F0E6] font-medium">
                    <Award className="w-3.5 h-3.5 shrink-0" />
                    <span>Akreditasi: {myStoreSummary.accreditation.label}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E2D8C8] bg-[#F5F0E6] text-[#2C2623]">
                    <Star className="w-3.5 h-3.5 text-[#8B1E24] fill-[#8B1E24] shrink-0" />
                    <span className="tabular-nums">
                      {myStoreSummary.count > 0
                        ? `${myStoreSummary.average} / 5 (${myStoreSummary.count} ulasan)`
                        : 'Belum ada ulasan pembeli'}
                    </span>
                  </span>
                </div>
              )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditingProfile((prev) => !prev);
                setProfileError(null);
                setProfileNotice(null);
              }}
              className="min-h-[44px] px-4 py-2.5 text-sm font-medium border border-[#E2D8C8] text-[#2C2623] hover:border-[#2C2623] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {editingProfile ? 'Tutup Edit Profil' : 'Ubah Profil & Tipe Akun'}
            </button>
            {isAdmin && onNavigateAdminCuration && (
              <button
                type="button"
                onClick={onNavigateAdminCuration}
                className="min-h-[44px] px-4 py-2.5 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Kurasi Produk Admin
              </button>
            )}
            {isSeller ? (
              <button
                type="button"
                onClick={onNavigateSell}
                className="min-h-[44px] px-4 py-2.5 text-sm font-medium border border-[#8B1E24] text-[#8B1E24] hover:bg-[#8B1E24] hover:text-[#F5F0E6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Produk Saya
              </button>
            ) : (
              <button
                type="button"
                onClick={onNavigateSell}
                className="min-h-[44px] px-4 py-2.5 text-sm font-medium border border-[#8B1E24] text-[#8B1E24] hover:bg-[#8B1E24] hover:text-[#F5F0E6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Aktifkan Mode Penjual
              </button>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#2C2623] text-[#F5F0E6] hover:bg-[#8B1E24] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Keluar</span>
            </button>
          </div>
        </div>

        {profileNotice && (
          <div className="border border-[#2C2623] bg-[#F5F0E6] p-3 text-sm text-[#2C2623]">
            {profileNotice}
          </div>
        )}

        {editingProfile && (
          <form
            onSubmit={handleSaveProfile}
            className="border-t border-[#E2D8C8] pt-5 space-y-4 max-w-2xl"
          >
            <h2 className="font-display text-lg text-[#2C2623]">
              Ubah Identitas Tampilan & Tipe Akun
            </h2>

            {profileError && (
              <div className="border border-[#8B1E24] bg-[#F5F0E6] p-3 text-sm text-[#8B1E24]">
                {profileError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setEditTipeAkun('personal')}
                className={`min-h-[44px] p-3 text-left border transition-colors cursor-pointer ${
                  editTipeAkun === 'personal'
                    ? 'border-[#8B1E24] bg-[#F5F0E6]'
                    : 'border-[#E2D8C8] bg-transparent'
                }`}
              >
                <span className="text-xs font-semibold text-[#2C2623] block">
                  Pengguna Pribadi
                </span>
                <span className="text-[11px] text-[#615751]">
                  Tampil menggunakan nama pribadi Anda
                </span>
              </button>
              <button
                type="button"
                onClick={() => setEditTipeAkun('thrift_store')}
                className={`min-h-[44px] p-3 text-left border transition-colors cursor-pointer ${
                  editTipeAkun === 'thrift_store'
                    ? 'border-[#8B1E24] bg-[#F5F0E6]'
                    : 'border-[#E2D8C8] bg-transparent'
                }`}
              >
                <span className="text-xs font-semibold text-[#2C2623] block">
                  Thrift Store / Toko
                </span>
                <span className="text-[11px] text-[#615751]">
                  Tampil menggunakan nama toko thrift
                </span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="edit-nama"
                  className="block text-xs font-medium text-[#2C2623]"
                >
                  Nama Lengkap
                </label>
                <input
                  id="edit-nama"
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={editNama}
                  onChange={(e) => setEditNama(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                />
              </div>

              {editTipeAkun === 'thrift_store' && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="edit-nama-toko"
                    className="block text-xs font-medium text-[#2C2623]"
                  >
                    Nama Thrift Store
                  </label>
                  <input
                    id="edit-nama-toko"
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={editNamaToko}
                    onChange={(e) => setEditNamaToko(e.target.value)}
                    placeholder="Contoh: Lemari Vintage Bandung"
                    className="w-full min-h-[44px] px-3 py-2 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="edit-kota"
                  className="block text-xs font-medium text-[#2C2623]"
                >
                  Kota (Opsional)
                </label>
                <input
                  id="edit-kota"
                  type="text"
                  maxLength={60}
                  value={editKota}
                  onChange={(e) => setEditKota(e.target.value)}
                  placeholder="Contoh: Bandung"
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label
                  htmlFor="edit-bio"
                  className="block text-xs font-medium text-[#2C2623]"
                >
                  Bio Singkat Toko / Profil (Opsional)
                </label>
                <input
                  id="edit-bio"
                  type="text"
                  maxLength={200}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  placeholder="Contoh: Kurasi jaket denim & blazer preloved bersih siap pakai."
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={savingProfile}
                className="min-h-[44px] px-5 py-2.5 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {savingProfile ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                className="min-h-[44px] px-4 py-2.5 text-sm font-medium border border-[#E2D8C8] text-[#2C2623] hover:border-[#2C2623] transition-colors cursor-pointer"
              >
                Batal
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Koin loopstyle, Check-in Harian, Cara Kerja Koin & Riwayat Singkat */}
      <UserCoinsSection
        summary={coinSummary}
        loading={loadingCoins}
        checkingIn={checkingIn}
        feedback={coinFeedback}
        errorMsg={coinError}
        onDailyCheckIn={handleDailyCheckIn}
      />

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
          <BuyerOrdersSection
            buyerUid={user.id}
            orders={buyerOrders}
            loading={loadingData}
            onOrderUpdated={async () => {
              await loadAccountData(user);
              onProductMutated?.();
            }}
          />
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
        <SellerOrdersSection
          sellerUid={user.id}
          rekeningSimulasi={user.rekening_simulasi}
          orders={sellerOrders}
          loading={loadingData}
          onOrderUpdated={async () => {
            await loadAccountData(user);
            onProductMutated?.();
          }}
        />
      )}

      {/* Kotak Pesan & Tanya Jawab Produk */}
      <ProductChatPanel mode="inbox" userId={user.id} />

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
