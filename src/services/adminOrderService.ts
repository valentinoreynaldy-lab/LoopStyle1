import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { MARKETPLACE_CONFIG } from '../config/marketplaceConfig';
import {
  ActivityLogDoc,
  COLLECTIONS,
  DisputeDoc,
  EscrowDoc,
  OrderDoc,
  ProductDoc,
  RatingDoc,
  ShipmentDoc,
  StatusPesanan,
  UserDoc,
} from '../types/database';
import { sanitizeText } from '../utils/sanitize';
import {
  auth,
  db,
  FirestoreErrorInfo,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  AUTO_COMPLETE_HOURS,
  autoCompleteExpiredDeliveredOrder,
  getShipmentArrivalMs,
} from './orderLifecycleService';

export const ALL_ORDER_STATUSES: StatusPesanan[] = [
  'menunggu_bayar',
  'dibayar',
  'dikirim',
  'diterima',
  'selesai',
  'dibatalkan',
  'sengketa',
  'refund',
];

export const PAID_OR_LATER_ORDER_STATUSES: StatusPesanan[] = [
  'dibayar',
  'dikirim',
  'diterima',
  'selesai',
  'sengketa',
  'refund',
];

export interface AdminEnrichedOrder {
  order: OrderDoc;
  productTitle: string;
  buyerName: string;
  buyerContact: string;
  sellerName: string;
  escrow: EscrowDoc | null;
  shipment: ShipmentDoc | null;
  dispute: DisputeDoc | null;
  rating: RatingDoc | null;
  totalTagihan: number;
  komisiHitung: number;
  createdAtMs: number;
}

export interface AdminOrdersOverview {
  orders: AdminEnrichedOrder[];
  countsByStatus: Record<StatusPesanan, number>;
  totalHeldEscrowAmount: number;
  totalPlatformCommissionEarned: number;
}

export interface AdminActivityLogItem extends ActivityLogDoc {
  id: string;
  waktuMs: number;
}

function getOrderTimestampMs(order: OrderDoc): number {
  if (
    order.waktu_dibuat &&
    typeof order.waktu_dibuat.toMillis === 'function'
  ) {
    return order.waktu_dibuat.toMillis();
  }
  return 0;
}

function logAdminErrorAndThrowFriendly(
  error: unknown,
  operationType: OperationType,
  path: string,
  friendlyMessage: string
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(friendlyMessage);
}

function isFirestorePermissionOrTechnicalError(error: unknown): boolean {
  if (!(error instanceof Error)) return true;
  const msg = error.message.toLowerCase();
  return (
    msg.includes('permission') ||
    msg.includes('insufficient') ||
    msg.includes('firebase') ||
    msg.trim().startsWith('{')
  );
}

/**
 * Mengambil seluruh data pesanan beserta informasi produk, pembeli, penjual,
 * escrow, pengiriman, sengketa, dan rating khusus untuk Admin.
 */
export async function fetchAdminOrdersOverview(): Promise<AdminOrdersOverview> {
  let rawOrders: OrderDoc[] = [];
  let rawEscrows: EscrowDoc[] = [];
  let rawUsers: UserDoc[] = [];
  let rawProducts: ProductDoc[] = [];
  let rawShipments: ShipmentDoc[] = [];
  let rawDisputes: DisputeDoc[] = [];
  let rawRatings: RatingDoc[] = [];

  try {
    const orderSnap = await getDocs(collection(db, COLLECTIONS.ORDERS));
    rawOrders = orderSnap.docs.map((d) => d.data() as OrderDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTIONS.ORDERS);
  }

  try {
    const escrowSnap = await getDocs(collection(db, COLLECTIONS.ESCROW));
    rawEscrows = escrowSnap.docs.map((d) => {
      const data = d.data() as EscrowDoc;
      return {
        ...data,
        id_order: data.id_order || d.id,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTIONS.ESCROW);
  }

  try {
    const userSnap = await getDocs(collection(db, COLLECTIONS.USERS));
    rawUsers = userSnap.docs.map((d) => d.data() as UserDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTIONS.USERS);
  }

  try {
    const prodSnap = await getDocs(collection(db, COLLECTIONS.PRODUCTS));
    rawProducts = prodSnap.docs.map((d) => d.data() as ProductDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTIONS.PRODUCTS);
  }

  try {
    const shipSnap = await getDocs(collection(db, COLLECTIONS.SHIPMENTS));
    rawShipments = shipSnap.docs.map((d) => {
      const data = d.data() as ShipmentDoc;
      return {
        ...data,
        id_order: data.id_order || d.id,
      };
    });
  } catch {
    rawShipments = [];
  }

  try {
    const disputeSnap = await getDocs(collection(db, COLLECTIONS.DISPUTES));
    rawDisputes = disputeSnap.docs.map((d) => {
      const data = d.data() as DisputeDoc;
      return {
        ...data,
        id_order: data.id_order || d.id,
      };
    });
  } catch {
    rawDisputes = [];
  }

  try {
    const ratingSnap = await getDocs(collection(db, COLLECTIONS.RATINGS));
    rawRatings = ratingSnap.docs.map((d) => {
      const data = d.data() as RatingDoc;
      return {
        ...data,
        id_order: data.id_order || d.id,
      };
    });
  } catch {
    rawRatings = [];
  }

  const userMap = new Map<string, UserDoc>();
  rawUsers.forEach((u) => userMap.set(u.id, u));

  const productMap = new Map<string, ProductDoc>();
  rawProducts.forEach((p) => productMap.set(p.id, p));

  const escrowMap = new Map<string, EscrowDoc>();
  let totalHeldEscrowAmount = 0;
  rawEscrows.forEach((e) => {
    escrowMap.set(e.id_order, e);
    if (e.status_dana === 'ditahan' && Number.isFinite(e.jumlah)) {
      totalHeldEscrowAmount += e.jumlah;
    }
  });

  const shipmentMap = new Map<string, ShipmentDoc>();
  rawShipments.forEach((s) => shipmentMap.set(s.id_order, s));

  const disputeMap = new Map<string, DisputeDoc>();
  rawDisputes.forEach((d) => disputeMap.set(d.id_order, d));

  const ratingMap = new Map<string, RatingDoc>();
  rawRatings.forEach((r) => ratingMap.set(r.id_order, r));

  // Auto-selesaikan pesanan berstatus 'diterima' yang sudah lewat 2 hari (48 jam)
  const adminActorUid = auth.currentUser?.uid;
  if (adminActorUid) {
    await Promise.all(
      rawOrders.map(async (order, idx) => {
        const escrow = escrowMap.get(order.id);
        const shipment = shipmentMap.get(order.id) || null;
        const arrivalMs = getShipmentArrivalMs(shipment);
        const isExpired =
          order.status_pesanan === 'diterima' &&
          escrow?.status_dana === 'ditahan' &&
          arrivalMs > 0 &&
          Date.now() >= arrivalMs + AUTO_COMPLETE_HOURS * 3600 * 1000;

        if (!isExpired) return;
        try {
          const completed = await autoCompleteExpiredDeliveredOrder({
            actorUid: adminActorUid,
            orderId: order.id,
            isAdmin: true,
          });
          if (completed) {
            rawOrders[idx] = { ...order, status_pesanan: 'selesai' };
            if (escrow) {
              if (escrow.status_dana === 'ditahan' && Number.isFinite(escrow.jumlah)) {
                totalHeldEscrowAmount = Math.max(0, totalHeldEscrowAmount - escrow.jumlah);
              }
              escrowMap.set(order.id, { ...escrow, status_dana: 'dicairkan' });
            }
            if (shipment) {
              shipmentMap.set(order.id, {
                ...shipment,
                status_kirim: 'selesai_otomatis',
              });
            }
          }
        } catch {
          // Abaikan bila gagal karena selisih waktu server
        }
      })
    );
  }

  const countsByStatus: Record<StatusPesanan, number> = {
    menunggu_bayar: 0,
    dibayar: 0,
    dikirim: 0,
    diterima: 0,
    selesai: 0,
    dibatalkan: 0,
    sengketa: 0,
    refund: 0,
  };

  let totalPlatformCommissionEarned = 0;

  const enriched: AdminEnrichedOrder[] = rawOrders
    .map((order) => {
      if (order.status_pesanan in countsByStatus) {
        countsByStatus[order.status_pesanan] += 1;
      }

      const buyer = userMap.get(order.id_pembeli);
      const seller = userMap.get(order.id_penjual);
      const product = productMap.get(order.id_produk);
      const escrow = escrowMap.get(order.id) || null;
      const shipment = shipmentMap.get(order.id) || null;
      const dispute = disputeMap.get(order.id) || null;
      const rating = ratingMap.get(order.id) || null;
      const komisiHitung =
        typeof order.komisi === 'number' && Number.isFinite(order.komisi)
          ? order.komisi
          : Math.round(order.harga * MARKETPLACE_CONFIG.PERSENTASE_KOMISI);

      if (order.status_pesanan === 'selesai') {
        totalPlatformCommissionEarned += komisiHitung;
      }

      return {
        order,
        productTitle: product?.judul || `Produk (${order.id_produk})`,
        buyerName:
          buyer?.nama || order.nama_penerima || order.id_pembeli,
        buyerContact: buyer?.email || '-',
        sellerName: seller?.nama || order.id_penjual,
        escrow,
        shipment,
        dispute,
        rating,
        totalTagihan: order.harga + order.ongkir,
        komisiHitung,
        createdAtMs: getOrderTimestampMs(order),
      };
    })
    .sort((a, b) => b.createdAtMs - a.createdAtMs);

  return {
    orders: enriched,
    countsByStatus,
    totalHeldEscrowAmount,
    totalPlatformCommissionEarned,
  };
}

/**
 * Membatalkan pesanan berstatus 'menunggu_bayar' oleh Admin secara atomik:
 * - Menolak jika status bukan 'menunggu_bayar' (dibayar, dikirim, sengketa, selesai, dll).
 * - Mengubah status_pesanan menjadi 'dibatalkan'.
 * - Mengembalikan produk berstatus 'direservasi' menjadi 'aktif' dan melepas reservasi.
 * - Menghapus item keranjang terkait produk pesanan tersebut.
 * - Mencatat siapa admin, id_order, alasan, dan waktu ke activity_logs.
 */
export async function cancelUnpaidOrderByAdmin(params: {
  adminUid: string;
  orderId: string;
  alasan?: string;
}): Promise<void> {
  const { adminUid, orderId, alasan = '' } = params;
  const cleanReason = sanitizeText(alasan, 400);
  const orderRef = doc(db, COLLECTIONS.ORDERS, orderId);

  let initialOrder: OrderDoc;
  try {
    const initialSnap = await getDoc(orderRef);
    if (!initialSnap.exists()) {
      throw new Error('Pesanan tidak ditemukan.');
    }
    initialOrder = initialSnap.data() as OrderDoc;
  } catch (error) {
    if (error instanceof Error && !error.message.includes('permission')) {
      throw error;
    }
    handleFirestoreError(
      error,
      OperationType.GET,
      `${COLLECTIONS.ORDERS}/${orderId}`
    );
  }

  if (initialOrder.status_pesanan !== 'menunggu_bayar') {
    throw new Error(
      `Pesanan berstatus "${initialOrder.status_pesanan}" tidak boleh dibatalkan. Hanya pesanan berstatus menunggu_bayar yang dapat dibatalkan.`
    );
  }

  // Kumpulkan semua ID keranjang yang menunjuk ke produk pesanan ini untuk dilepas
  const cartIdsToDelete = new Set<string>([
    `${initialOrder.id_pembeli}_${initialOrder.id_produk}`,
  ]);
  try {
    const cartSnap = await getDocs(
      query(
        collection(db, COLLECTIONS.CARTS),
        where('id_produk', '==', initialOrder.id_produk)
      )
    );
    cartSnap.docs.forEach((cDoc) => cartIdsToDelete.add(cDoc.id));
  } catch {
    // Tetap hapus ID keranjang standar pembeli_produk di dalam transaksi
  }

  // Cek apakah ada pesanan berjalan lain yang memegang produk yang sama
  let hasOtherActiveOrder = false;
  try {
    const prodOrdersSnap = await getDocs(
      query(
        collection(db, COLLECTIONS.ORDERS),
        where('id_produk', '==', initialOrder.id_produk)
      )
    );
    hasOtherActiveOrder = prodOrdersSnap.docs.some((d) => {
      const ord = d.data() as OrderDoc;
      return (
        ord.id !== orderId &&
        ['menunggu_bayar', 'dibayar', 'dikirim', 'sengketa'].includes(
          ord.status_pesanan
        )
      );
    });
  } catch {
    hasOtherActiveOrder = false;
  }

  const logId = `log_admin_cancel_${orderId}_${Date.now()}`;

  try {
    await runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) {
        throw new Error('Pesanan tidak ditemukan.');
      }

      const order = orderSnap.data() as OrderDoc;
      if (order.status_pesanan !== 'menunggu_bayar') {
        throw new Error(
          `Pesanan berstatus "${order.status_pesanan}" tidak boleh dibatalkan. Hanya pesanan berstatus menunggu_bayar yang dapat dibatalkan.`
        );
      }

      const productRef = doc(db, COLLECTIONS.PRODUCTS, order.id_produk);
      const productSnap = await tx.get(productRef);

      tx.update(orderRef, {
        status_pesanan: 'dibatalkan',
      });

      if (productSnap.exists() && !hasOtherActiveOrder) {
        const product = productSnap.data() as ProductDoc;
        if (
          product.status_produk === 'direservasi' ||
          product.status_produk === 'aktif'
        ) {
          tx.update(productRef, {
            status_produk: 'aktif',
            id_pereservasi: '',
            reservasi_hingga: null,
          });
        }
      }

      cartIdsToDelete.forEach((cartId) => {
        tx.delete(doc(db, COLLECTIONS.CARTS, cartId));
      });

      tx.set(doc(db, COLLECTIONS.ACTIVITY_LOGS, logId), {
        siapa: adminUid,
        aksi: sanitizeText(`Admin batalkan pesanan ${orderId}`, 200),
        id_order: orderId,
        id_produk: order.id_produk,
        id_penjual: order.id_penjual,
        alasan: cleanReason,
        status_lama: 'menunggu_bayar',
        status_baru: 'dibatalkan',
        waktu: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('permission')) {
      throw error;
    }
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `${COLLECTIONS.ORDERS}/${orderId}`
    );
  }
}

export type AdminDisputeResolution =
  | 'selesai_penjual'
  | 'menunggu_retur'
  | 'selesai_refund';

/**
 * Menyelesaikan atau memproses sengketa pesanan oleh Admin secara atomik:
 * - `selesai_penjual`: status pesanan -> `selesai`, dana escrow -> `dicairkan` ke penjual.
 * - `menunggu_retur`: pesanan tetap `sengketa` & dana tetap `ditahan`, pembeli diminta mengirim barang retur terlebih dahulu.
 * - `selesai_refund`: status pesanan -> `refund`, dana escrow -> `dikembalikan` langsung ke pembeli.
 * - Mencatat `keputusan_admin` & `status_sengketa` pada `disputes/{orderId}` serta log ke `activity_logs`.
 */
export async function resolveDisputeByAdmin(params: {
  adminUid: string;
  orderId: string;
  resolution: AdminDisputeResolution;
  keputusanAdmin: string;
}): Promise<void> {
  const { adminUid, orderId, resolution, keputusanAdmin } = params;
  const cleanDecision = sanitizeText(keputusanAdmin, 300);

  if (cleanDecision.length < 3) {
    throw new Error('Catatan keputusan admin wajib diisi (minimal 3 karakter).');
  }

  const orderRef = doc(db, COLLECTIONS.ORDERS, orderId);
  const escrowRef = doc(db, COLLECTIONS.ESCROW, orderId);
  const disputeRef = doc(db, COLLECTIONS.DISPUTES, orderId);
  const logRef = doc(
    db,
    COLLECTIONS.ACTIVITY_LOGS,
    `log_admin_dispute_${orderId}_${Date.now()}`
  );

  try {
    await runTransaction(db, async (tx) => {
      const [orderSnap, escrowSnap, disputeSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(escrowRef),
        tx.get(disputeRef),
      ]);

      if (!orderSnap.exists()) {
        throw new Error('Pesanan tidak ditemukan.');
      }
      const order = orderSnap.data() as OrderDoc;
      if (order.status_pesanan !== 'sengketa') {
        throw new Error(
          `Pesanan berstatus "${order.status_pesanan}" bukan dalam status sengketa.`
        );
      }

      if (!escrowSnap.exists()) {
        throw new Error('Data escrow untuk pesanan ini tidak ditemukan.');
      }
      const escrow = escrowSnap.data() as EscrowDoc;
      if (escrow.status_dana !== 'ditahan') {
        throw new Error(
          `Dana escrow berstatus "${escrow.status_dana}" sudah tidak ditahan lagi.`
        );
      }

      if (!disputeSnap.exists()) {
        throw new Error('Dokumen sengketa untuk pesanan ini tidak ditemukan.');
      }

      if (resolution === 'menunggu_retur') {
        tx.update(disputeRef, {
          keputusan_admin: cleanDecision,
          status_sengketa: 'menunggu_retur',
        });

        tx.set(logRef, {
          siapa: adminUid,
          aksi: sanitizeText(
            `Admin setujui retur fisik untuk sengketa ${orderId} · Dana tetap ditahan sampai barang kembali`,
            200
          ),
          id_order: orderId,
          id_produk: order.id_produk,
          id_penjual: order.id_penjual,
          alasan: cleanDecision,
          status_lama: 'sengketa',
          status_baru: 'sengketa',
          waktu: serverTimestamp(),
        });
        return;
      }

      const nextOrderStatus: StatusPesanan =
        resolution === 'selesai_penjual' ? 'selesai' : 'refund';
      const nextEscrowStatus =
        resolution === 'selesai_penjual' ? 'dicairkan' : 'dikembalikan';

      tx.update(orderRef, {
        status_pesanan: nextOrderStatus,
      });

      tx.update(escrowRef, {
        status_dana: nextEscrowStatus,
      });

      tx.update(disputeRef, {
        keputusan_admin: cleanDecision,
        status_sengketa: resolution,
      });

      tx.set(logRef, {
        siapa: adminUid,
        aksi: sanitizeText(
          resolution === 'selesai_penjual'
            ? `Admin menangkan penjual pada sengketa ${orderId} · Dana dicairkan`
            : `Admin menangkan pembeli pada sengketa ${orderId} · Dana di-refund langsung`,
          200
        ),
        id_order: orderId,
        id_produk: order.id_produk,
        id_penjual: order.id_penjual,
        alasan: cleanDecision,
        status_lama: 'sengketa',
        status_baru: nextOrderStatus,
        waktu: serverTimestamp(),
      });
    });
  } catch (error) {
    if (!isFirestorePermissionOrTechnicalError(error)) {
      throw error;
    }
    logAdminErrorAndThrowFriendly(
      error,
      OperationType.UPDATE,
      `${COLLECTIONS.ORDERS}/${orderId}`,
      'Gagal menyelesaikan sengketa pesanan. Pastikan status masih sengketa dan coba lagi.'
    );
  }
}

/**
 * Mengambil catatan audit aktivitas terbaru khusus untuk Admin (diurutkan dari terbaru).
 */
export async function fetchRecentActivityLogsAdmin(
  limitCount = 40
): Promise<AdminActivityLogItem[]> {
  try {
    const snap = await getDocs(collection(db, COLLECTIONS.ACTIVITY_LOGS));
    return snap.docs
      .map((d) => {
        const data = d.data() as ActivityLogDoc;
        const waktuMs =
          data.waktu && typeof data.waktu.toMillis === 'function'
            ? data.waktu.toMillis()
            : 0;
        return {
          ...data,
          id: d.id,
          waktuMs,
        };
      })
      .sort((a, b) => b.waktuMs - a.waktuMs)
      .slice(0, limitCount);
  } catch (error) {
    logAdminErrorAndThrowFriendly(
      error,
      OperationType.LIST,
      COLLECTIONS.ACTIVITY_LOGS,
      'Gagal memuat audit log aktivitas admin.'
    );
  }
}

