import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import {
  CoinHistoryDoc,
  CoinWalletDoc,
  COLLECTIONS,
  SumberKoin,
} from '../types/database';
import { sanitizeText } from '../utils/sanitize';
import { formatRupiah } from './catalogService';
import { db, handleFirestoreError, OperationType } from './firebase';

export const COIN_REWARDS = {
  ORDER_COMPLETED: 50,
  REVIEW_WRITTEN: 20,
  DAILY_CHECKIN: 5,
} as const;

export const COIN_VALUE_RP = 100; // 100 koin = Rp 10.000
export const MAX_COIN_DISCOUNT_RATIO = 0.1; // Maksimal 10% dari harga barang

export interface CoinHistoryItem extends CoinHistoryDoc {
  createdAtMs: number;
}

export interface UserCoinSummary {
  balance: number;
  checkedInToday: boolean;
  lastCheckinDate: string;
  history: CoinHistoryItem[];
}

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Menghitung jumlah koin dan potongan diskon (100 koin = Rp 10.000, maks. 10% dari harga barang).
 */
export function calculateCoinRedemption(params: {
  balance: number;
  itemSubtotal: number;
}): {
  maxDiscountRp: number;
  maxCoinsAllowed: number;
  coinsUsed: number;
  discountRp: number;
} {
  const safeBalance = Math.max(0, Math.floor(params.balance || 0));
  const safeSubtotal = Math.max(0, Math.floor(params.itemSubtotal || 0));
  const maxDiscountRp = Math.floor(safeSubtotal * MAX_COIN_DISCOUNT_RATIO);
  const maxCoinsAllowed = Math.floor(maxDiscountRp / COIN_VALUE_RP);
  const coinsUsed = Math.max(0, Math.min(safeBalance, maxCoinsAllowed));
  const discountRp = coinsUsed * COIN_VALUE_RP;

  return {
    maxDiscountRp,
    maxCoinsAllowed,
    coinsUsed,
    discountRp,
  };
}

/**
 * Mengambil saldo koin ringkas untuk top bar atau checkout.
 */
export async function fetchUserCoinBalance(userUid: string): Promise<number> {
  if (!userUid) return 0;
  try {
    const snap = await getDoc(doc(db, COLLECTIONS.COINS, userUid));
    if (!snap.exists()) return 0;
    const data = snap.data() as CoinWalletDoc;
    return typeof data.saldo === 'number' && Number.isFinite(data.saldo)
      ? Math.max(0, Math.floor(data.saldo))
      : 0;
  } catch {
    return 0;
  }
}

/**
 * Mengambil saldo koin, status check-in hari ini, dan riwayat koin milik pengguna.
 */
export async function fetchUserCoinSummary(
  userUid: string
): Promise<UserCoinSummary> {
  const todayKey = getLocalDateKey();
  try {
    const [walletSnap, historySnap] = await Promise.all([
      getDoc(doc(db, COLLECTIONS.COINS, userUid)),
      getDocs(
        query(
          collection(db, COLLECTIONS.COIN_HISTORY),
          where('id_pengguna', '==', userUid),
          limit(30)
        )
      ),
    ]);

    const wallet = walletSnap.exists()
      ? (walletSnap.data() as CoinWalletDoc)
      : null;
    const balance =
      wallet && typeof wallet.saldo === 'number' && Number.isFinite(wallet.saldo)
        ? Math.max(0, Math.floor(wallet.saldo))
        : 0;
    const lastCheckinDate = wallet?.last_checkin_date || '';
    const checkedInToday = lastCheckinDate === todayKey;

    const history: CoinHistoryItem[] = historySnap.docs
      .map((d) => {
        const item = d.data() as CoinHistoryDoc;
        const createdAtMs =
          item.waktu && typeof item.waktu.toMillis === 'function'
            ? item.waktu.toMillis()
            : 0;
        return {
          ...item,
          id: item.id || d.id,
          createdAtMs,
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);

    return {
      balance,
      checkedInToday,
      lastCheckinDate,
      history,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${COLLECTIONS.COINS}/${userUid}`);
  }
}

/**
 * Check-in harian sekali per hari (+5 koin).
 */
export async function performDailyCheckIn(userUid: string): Promise<{
  newBalance: number;
  awarded: number;
}> {
  const todayKey = getLocalDateKey();
  const walletRef = doc(db, COLLECTIONS.COINS, userUid);
  const historyId = `${userUid}_checkin_${todayKey}`;
  const historyRef = doc(db, COLLECTIONS.COIN_HISTORY, historyId);

  let newBalance = 0;

  try {
    await runTransaction(db, async (tx) => {
      const [walletSnap, historySnap] = await Promise.all([
        tx.get(walletRef),
        tx.get(historyRef),
      ]);

      const existingWallet = walletSnap.exists()
        ? (walletSnap.data() as CoinWalletDoc)
        : null;

      if (
        historySnap.exists() ||
        existingWallet?.last_checkin_date === todayKey
      ) {
        throw new Error(
          'Anda sudah melakukan check-in harian hari ini. Coba lagi besok!'
        );
      }

      const prevSaldo =
        existingWallet &&
        typeof existingWallet.saldo === 'number' &&
        Number.isFinite(existingWallet.saldo)
          ? Math.max(0, Math.floor(existingWallet.saldo))
          : 0;
      newBalance = prevSaldo + COIN_REWARDS.DAILY_CHECKIN;

      tx.set(walletRef, {
        id_pengguna: userUid,
        saldo: newBalance,
        last_checkin_date: todayKey,
        diperbarui_pada: serverTimestamp(),
      });

      tx.set(historyRef, {
        id: historyId,
        id_pengguna: userUid,
        tipe: 'masuk',
        jumlah: COIN_REWARDS.DAILY_CHECKIN,
        sumber: 'check_in' as SumberKoin,
        keterangan: sanitizeText(
          `Check-in harian (${todayKey}) · +${COIN_REWARDS.DAILY_CHECKIN} koin`,
          200
        ),
        id_referensi: todayKey,
        waktu: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('check-in harian')) {
      throw error;
    }
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `${COLLECTIONS.COINS}/${userUid}`
    );
  }

  return {
    newBalance,
    awarded: COIN_REWARDS.DAILY_CHECKIN,
  };
}

async function awardCoinsIdempotent(params: {
  userUid: string;
  historyId: string;
  amount: number;
  sumber: Extract<SumberKoin, 'pesanan_selesai' | 'ulasan'>;
  keterangan: string;
  idReferensi: string;
}): Promise<boolean> {
  const walletRef = doc(db, COLLECTIONS.COINS, params.userUid);
  const historyRef = doc(db, COLLECTIONS.COIN_HISTORY, params.historyId);
  let awarded = false;

  try {
    await runTransaction(db, async (tx) => {
      const [walletSnap, historySnap] = await Promise.all([
        tx.get(walletRef),
        tx.get(historyRef),
      ]);

      if (historySnap.exists()) {
        return;
      }

      const existingWallet = walletSnap.exists()
        ? (walletSnap.data() as CoinWalletDoc)
        : null;
      const prevSaldo =
        existingWallet &&
        typeof existingWallet.saldo === 'number' &&
        Number.isFinite(existingWallet.saldo)
          ? Math.max(0, Math.floor(existingWallet.saldo))
          : 0;

      const walletPayload: Record<string, unknown> = {
        id_pengguna: params.userUid,
        saldo: prevSaldo + params.amount,
        diperbarui_pada: serverTimestamp(),
      };
      if (existingWallet?.last_checkin_date) {
        walletPayload.last_checkin_date = existingWallet.last_checkin_date;
      }

      tx.set(walletRef, walletPayload);
      tx.set(historyRef, {
        id: params.historyId,
        id_pengguna: params.userUid,
        tipe: 'masuk',
        jumlah: params.amount,
        sumber: params.sumber,
        keterangan: sanitizeText(params.keterangan, 200),
        id_referensi: sanitizeText(params.idReferensi, 128),
        waktu: serverTimestamp(),
      });
      awarded = true;
    });
  } catch {
    // Jangan ganggu alur transaksi utama jika pencatatan bonus koin gagal
    return false;
  }

  return awarded;
}

export async function awardCoinsForCompletedOrder(
  buyerUid: string,
  orderId: string
): Promise<boolean> {
  return awardCoinsIdempotent({
    userUid: buyerUid,
    historyId: `${buyerUid}_order_${orderId}`,
    amount: COIN_REWARDS.ORDER_COMPLETED,
    sumber: 'pesanan_selesai',
    keterangan: `Pesanan selesai (${orderId}) · +${COIN_REWARDS.ORDER_COMPLETED} koin`,
    idReferensi: orderId,
  });
}

export async function awardCoinsForReview(
  buyerUid: string,
  orderId: string
): Promise<boolean> {
  return awardCoinsIdempotent({
    userUid: buyerUid,
    historyId: `${buyerUid}_rating_${orderId}`,
    amount: COIN_REWARDS.REVIEW_WRITTEN,
    sumber: 'ulasan',
    keterangan: `Menulis ulasan pesanan (${orderId}) · +${COIN_REWARDS.REVIEW_WRITTEN} koin`,
    idReferensi: orderId,
  });
}

/**
 * Menyinkronkan bonus +50 koin untuk pesanan berstatus selesai yang belum tercatat
 * (misalnya jika pesanan auto-selesai dipicu oleh penjual atau admin saat pembeli offline).
 */
export async function syncCompletedOrderCoinsForBuyer(params: {
  buyerUid: string;
  completedOrderIds: string[];
  existingHistory: CoinHistoryItem[];
}): Promise<number> {
  const creditedOrderIds = new Set(
    params.existingHistory
      .filter((h) => h.sumber === 'pesanan_selesai' && h.id_referensi)
      .map((h) => h.id_referensi as string)
  );

  let newlyAwardedCount = 0;
  for (const orderId of params.completedOrderIds) {
    if (!creditedOrderIds.has(orderId)) {
      const ok = await awardCoinsForCompletedOrder(params.buyerUid, orderId);
      if (ok) newlyAwardedCount += 1;
    }
  }
  return newlyAwardedCount;
}

export function buildCoinRedemptionDescription(
  coinsUsed: number,
  discountRp: number,
  orderId: string
): string {
  return sanitizeText(
    `Tukar ${coinsUsed} koin (diskon ${formatRupiah(discountRp)}) pada checkout ${orderId}`,
    200
  );
}
