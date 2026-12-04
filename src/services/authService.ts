import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  COLLECTIONS,
  OrderDoc,
  ProductDoc,
  TipeAkun,
  UserDoc,
} from '../types/database';
import { sanitizeText } from '../utils/sanitize';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { syncStoreProfileFromUser } from './storeProfileService';

const RATE_LIMIT_KEY = 'loopstyle_login_guard_v1';
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 60 * 1000; // Kunci sementara 60 detik setelah 5 kali gagal

interface LoginGuardState {
  failedCount: number;
  lockedUntil: number;
}

function readLoginGuard(): LoginGuardState {
  try {
    const raw = window.localStorage.getItem(RATE_LIMIT_KEY);
    if (!raw) return { failedCount: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw) as Partial<LoginGuardState>;
    return {
      failedCount: typeof parsed.failedCount === 'number' ? parsed.failedCount : 0,
      lockedUntil: typeof parsed.lockedUntil === 'number' ? parsed.lockedUntil : 0,
    };
  } catch {
    return { failedCount: 0, lockedUntil: 0 };
  }
}

function saveLoginGuard(state: LoginGuardState): void {
  try {
    window.localStorage.setItem(RATE_LIMIT_KEY, JSON.stringify(state));
  } catch {
    // Abaikan jika penyimpanan browser tidak tersedia
  }
}

/**
 * Mengembalikan sisa detik kunci login apabila melebihi batas gagal berulang.
 */
export function getRemainingLockoutSeconds(): number {
  const guard = readLoginGuard();
  const remaining = guard.lockedUntil - Date.now();
  if (remaining <= 0) {
    if (guard.lockedUntil > 0) {
      saveLoginGuard({ failedCount: 0, lockedUntil: 0 });
    }
    return 0;
  }
  return Math.ceil(remaining / 1000);
}

function recordFailedLoginAttempt(): number {
  const guard = readLoginGuard();
  const nextCount = guard.failedCount + 1;
  if (nextCount >= MAX_FAILED_ATTEMPTS) {
    const lockedUntil = Date.now() + LOCKOUT_MS;
    saveLoginGuard({ failedCount: nextCount, lockedUntil });
    return Math.ceil(LOCKOUT_MS / 1000);
  }
  saveLoginGuard({ failedCount: nextCount, lockedUntil: 0 });
  return 0;
}

function resetLoginGuard(): void {
  saveLoginGuard({ failedCount: 0, lockedUntil: 0 });
}

/**
 * Mengambil profil pengguna dari koleksi users berdasarkan UID.
 */
export async function fetchUserProfile(uid: string): Promise<UserDoc | null> {
  const path = `${COLLECTIONS.USERS}/${uid}`;
  try {
    const snap = await getDoc(doc(db, COLLECTIONS.USERS, uid));
    if (!snap.exists()) return null;
    return snap.data() as UserDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Mendaftar akun baru dengan email + password serta pilihan tipe akun (Personal / Thrift Store).
 * Peran awal tetap 'pembeli' dan dapat mengaktifkan mode penjual kapan saja lewat Sell with Us.
 */
export async function registerBuyerAccount(
  nama: string,
  email: string,
  password: string,
  options?: { tipeAkun?: TipeAkun; namaToko?: string }
): Promise<UserDoc> {
  const trimmedName = sanitizeText(nama, 100);
  const trimmedEmail = email.trim().toLowerCase();
  const tipeAkun: TipeAkun =
    options?.tipeAkun === 'thrift_store' ? 'thrift_store' : 'personal';
  const cleanStoreName = sanitizeText(options?.namaToko || '', 80);

  if (trimmedName.length < 2 || trimmedName.length > 100) {
    throw new Error('Nama lengkap minimal 2 karakter.');
  }
  if (tipeAkun === 'thrift_store' && cleanStoreName.length < 2) {
    throw new Error('Nama Thrift Store minimal 2 karakter.');
  }
  if (!trimmedEmail.includes('@') || trimmedEmail.length < 5) {
    throw new Error('Format email tidak valid.');
  }
  if (password.length < 6) {
    throw new Error('Password minimal 6 karakter.');
  }

  let uid = '';
  try {
    const credential = await createUserWithEmailAndPassword(
      auth,
      trimmedEmail,
      password
    );
    uid = credential.user.uid;
  } catch (error: unknown) {
    const code = (error as { code?: string })?.code || '';
    if (code === 'auth/operation-not-allowed') {
      throw new Error(
        'Metode masuk Email/Password belum diaktifkan di Firebase Console.'
      );
    }
    throw new Error(
      'Pendaftaran tidak dapat diproses. Periksa kembali email dan password Anda.'
    );
  }

  const newUser: UserDoc = {
    id: uid,
    nama: trimmedName,
    email: trimmedEmail,
    peran: 'pembeli',
    status_penjual: 'nonaktif',
    rekening_simulasi: '',
    tipe_akun: tipeAkun,
    nama_toko: tipeAkun === 'thrift_store' ? cleanStoreName : '',
  };

  const userPath = `${COLLECTIONS.USERS}/${uid}`;
  try {
    await setDoc(doc(db, COLLECTIONS.USERS, uid), newUser);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, userPath);
  }

  try {
    await syncStoreProfileFromUser(newUser);
  } catch {
    // Penyelarasan ulang akan dicoba saat sesi aktif berikutnya
  }

  return newUser;
}

/**
 * Masuk dengan email + password disertai pembatasan percobaan gagal
 * dan pesan error yang tidak membocorkan detail akun.
 */
export async function loginWithEmailPassword(
  email: string,
  password: string
): Promise<UserDoc> {
  const remainingLock = getRemainingLockoutSeconds();
  if (remainingLock > 0) {
    throw new Error(
      `Terlalu banyak percobaan masuk gagal. Tunggu ${remainingLock} detik lagi.`
    );
  }

  const trimmedEmail = email.trim().toLowerCase();
  if (!trimmedEmail || !password) {
    throw new Error('Email atau password salah.');
  }

  let uid = '';
  let authEmail = trimmedEmail;
  try {
    const credential = await signInWithEmailAndPassword(
      auth,
      trimmedEmail,
      password
    );
    uid = credential.user.uid;
    authEmail = credential.user.email || trimmedEmail;
    resetLoginGuard();
  } catch (error: unknown) {
    const code = (error as { code?: string })?.code || '';
    if (code === 'auth/operation-not-allowed') {
      throw new Error(
        'Metode masuk Email/Password belum diaktifkan di Firebase Console.'
      );
    }
    if (code === 'auth/too-many-requests') {
      throw new Error(
        'Terlalu banyak percobaan masuk gagal. Silakan coba beberapa saat lagi.'
      );
    }
    const lockedSeconds = recordFailedLoginAttempt();
    if (lockedSeconds > 0) {
      throw new Error(
        `Terlalu banyak percobaan masuk gagal. Tunggu ${lockedSeconds} detik lagi.`
      );
    }
    // Pesan sengaja generik agar tidak membocorkan apakah email terdaftar
    throw new Error('Email atau password salah.');
  }

  let profile = await fetchUserProfile(uid);
  if (!profile) {
    // Sinkronkan dokumen profil default bila akun dibuat langsung di Firebase Auth
    const fallbackUser: UserDoc = {
      id: uid,
      nama: authEmail.split('@')[0] || 'Pengguna loopstyle',
      email: authEmail,
      peran: 'pembeli',
      status_penjual: 'nonaktif',
      rekening_simulasi: '',
      tipe_akun: 'personal',
      nama_toko: '',
    };
    try {
      await setDoc(doc(db, COLLECTIONS.USERS, uid), fallbackUser);
      profile = fallbackUser;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `${COLLECTIONS.USERS}/${uid}`);
    }
  }

  if (profile) {
    syncStoreProfileFromUser(profile).catch(() => {});
  }

  return profile;
}

/**
 * Mengaktifkan mode penjual untuk akun yang sedang masuk lewat menu "Sell with Us".
 */
export async function activateSellerMode(
  user: UserDoc,
  rekeningSimulasi: string,
  options?: {
    tipeAkun?: TipeAkun;
    namaToko?: string;
    kota?: string;
    bioSingkat?: string;
  }
): Promise<UserDoc> {
  const cleanAccount = rekeningSimulasi.trim();
  if (cleanAccount.length < 5 || cleanAccount.length > 80) {
    throw new Error('Nomor rekening simulasi harus 5 sampai 80 karakter.');
  }

  const tipeAkun: TipeAkun =
    options?.tipeAkun || user.tipe_akun || 'personal';
  const cleanStoreName = sanitizeText(
    options?.namaToko !== undefined ? options.namaToko : user.nama_toko || '',
    80
  );

  if (tipeAkun === 'thrift_store' && cleanStoreName.length < 2) {
    throw new Error('Nama Thrift Store minimal 2 karakter.');
  }

  const nextRole = user.peran === 'admin' ? 'admin' : 'penjual';
  const userRef = doc(db, COLLECTIONS.USERS, user.id);

  try {
    await updateDoc(userRef, {
      peran: nextRole,
      status_penjual: 'aktif',
      rekening_simulasi: cleanAccount,
      tipe_akun: tipeAkun,
      nama_toko: tipeAkun === 'thrift_store' ? cleanStoreName : '',
    });

    await setDoc(
      doc(db, COLLECTIONS.ACTIVITY_LOGS, `log_sell_${user.id}_${Date.now()}`),
      {
        siapa: user.id,
        aksi: 'Aktivasi mode penjual lewat Sell with Us',
        status_lama: user.status_penjual,
        status_baru: 'aktif',
        waktu: serverTimestamp(),
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLLECTIONS.USERS}/${user.id}`);
  }

  const updatedUser: UserDoc = {
    ...user,
    peran: nextRole,
    status_penjual: 'aktif',
    rekening_simulasi: cleanAccount,
    tipe_akun: tipeAkun,
    nama_toko: tipeAkun === 'thrift_store' ? cleanStoreName : '',
  };

  try {
    await syncStoreProfileFromUser(updatedUser, {
      kota: options?.kota,
      bio_singkat: options?.bioSingkat,
    });
  } catch {
    // Abaikan jika gagal sinkronisasi profil publik sekunder
  }

  return updatedUser;
}

/**
 * Memperbarui nama tampilan, tipe akun (Pengguna Pribadi / Thrift Store), nama toko,
 * kota, dan bio singkat baik di dokumen pribadi maupun profil toko publik.
 */
export async function updateUserStoreProfile(
  user: UserDoc,
  params: {
    nama: string;
    tipeAkun: TipeAkun;
    namaToko?: string;
    kota?: string;
    bioSingkat?: string;
  }
): Promise<UserDoc> {
  const cleanName = sanitizeText(params.nama, 100);
  const tipeAkun: TipeAkun =
    params.tipeAkun === 'thrift_store' ? 'thrift_store' : 'personal';
  const cleanStoreName = sanitizeText(params.namaToko || '', 80);

  if (cleanName.length < 2) {
    throw new Error('Nama lengkap minimal 2 karakter.');
  }
  if (tipeAkun === 'thrift_store' && cleanStoreName.length < 2) {
    throw new Error('Nama Thrift Store minimal 2 karakter.');
  }

  const userRef = doc(db, COLLECTIONS.USERS, user.id);
  try {
    await updateDoc(userRef, {
      nama: cleanName,
      tipe_akun: tipeAkun,
      nama_toko: tipeAkun === 'thrift_store' ? cleanStoreName : '',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLLECTIONS.USERS}/${user.id}`);
  }

  const updatedUser: UserDoc = {
    ...user,
    nama: cleanName,
    tipe_akun: tipeAkun,
    nama_toko: tipeAkun === 'thrift_store' ? cleanStoreName : '',
  };

  await syncStoreProfileFromUser(updatedUser, {
    kota: params.kota ?? '',
    bio_singkat: params.bioSingkat ?? '',
  });

  return updatedUser;
}

/**
 * Mengambil pesanan milik pengguna (pembeli/penjual) atau semua pesanan jika admin.
 */
export async function fetchScopedOrders(user: UserDoc): Promise<OrderDoc[]> {
  try {
    if (user.peran === 'admin') {
      const snap = await getDocs(collection(db, COLLECTIONS.ORDERS));
      return snap.docs.map((d) => d.data() as OrderDoc);
    }

    const buyerQ = query(
      collection(db, COLLECTIONS.ORDERS),
      where('id_pembeli', '==', user.id)
    );
    const buyerSnap = await getDocs(buyerQ);
    const results = new Map<string, OrderDoc>();
    buyerSnap.docs.forEach((d) => results.set(d.id, d.data() as OrderDoc));

    if (user.peran === 'penjual' || user.status_penjual === 'aktif') {
      const sellerQ = query(
        collection(db, COLLECTIONS.ORDERS),
        where('id_penjual', '==', user.id)
      );
      const sellerSnap = await getDocs(sellerQ);
      sellerSnap.docs.forEach((d) => results.set(d.id, d.data() as OrderDoc));
    }

    return Array.from(results.values());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTIONS.ORDERS);
  }
}

/**
 * Mengambil produk milik penjual atau semua produk jika admin.
 */
export async function fetchScopedSellerProducts(user: UserDoc): Promise<ProductDoc[]> {
  try {
    if (user.peran === 'admin') {
      const snap = await getDocs(collection(db, COLLECTIONS.PRODUCTS));
      return snap.docs.map((d) => d.data() as ProductDoc);
    }
    const q = query(
      collection(db, COLLECTIONS.PRODUCTS),
      where('id_penjual', '==', user.id)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ProductDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTIONS.PRODUCTS);
  }
}

/**
 * Menguji apakah akses langsung ke data akun atau pesanan milik orang lain ditolak Firestore.
 */
export async function testUnauthorizedAccess(
  targetUserId: string,
  targetOrderId: string
): Promise<{ userAccessBlocked: boolean; orderAccessBlocked: boolean }> {
  let userAccessBlocked = false;
  let orderAccessBlocked = false;

  try {
    await getDoc(doc(db, COLLECTIONS.USERS, targetUserId));
  } catch {
    userAccessBlocked = true;
  }

  try {
    await getDoc(doc(db, COLLECTIONS.ORDERS, targetOrderId));
  } catch {
    orderAccessBlocked = true;
  }

  return { userAccessBlocked, orderAccessBlocked };
}

/**
 * Mengirim tautan atur ulang password lewat Firebase Auth tanpa membocorkan
 * apakah email tersebut terdaftar atau tidak (anti-enumerasi).
 */
export async function requestPasswordReset(email: string): Promise<void> {
  const trimmedEmail = email.trim().toLowerCase();
  if (!trimmedEmail || !trimmedEmail.includes('@') || trimmedEmail.length < 5) {
    throw new Error('Masukkan alamat email yang valid.');
  }

  try {
    await sendPasswordResetEmail(auth, trimmedEmail);
  } catch (error: unknown) {
    const code = (error as { code?: string })?.code || '';
    // Tetap berhasil secara diam-diam bila email tidak ditemukan agar tidak membocorkan akun terdaftar
    if (code === 'auth/user-not-found') {
      return;
    }
    if (code === 'auth/invalid-email') {
      throw new Error('Format email tidak valid.');
    }
    if (code === 'auth/too-many-requests') {
      throw new Error(
        'Terlalu banyak permintaan reset password. Silakan tunggu beberapa saat lagi.'
      );
    }
    console.error('Gagal mengirim email reset password:', error);
    throw new Error(
      'Gagal mengirim tautan reset password. Silakan coba lagi nanti.'
    );
  }
}

/**
 * Keluar dari akun aktif.
 */
export async function logoutAccount(): Promise<void> {
  await signOut(auth);
}
