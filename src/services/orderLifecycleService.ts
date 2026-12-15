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
import { MARKETPLACE_CONFIG } from '../config/marketplaceConfig';
import {
  COLLECTIONS,
  DisputeDoc,
  EscrowDoc,
  OrderDoc,
  ProductDoc,
  RatingDoc,
  ShipmentDoc,
  UserDoc,
} from '../types/database';
import { isSafeImageSrc, MAX_PHOTO_COUNT, sanitizeText } from '../utils/sanitize';
import { formatRupiah } from './catalogService';
import {
  awardCoinsForCompletedOrder,
  awardCoinsForReview,
} from './coinService';
import { auth, db, FirestoreErrorInfo, OperationType } from './firebase';

export interface EnrichedUserOrder {
  order: OrderDoc;
  product: ProductDoc | null;
  productTitle: string;
  productPhoto: string | null;
  escrow: EscrowDoc | null;
  shipment: ShipmentDoc | null;
  dispute: DisputeDoc | null;
  rating: RatingDoc | null;
  createdAtMs: number;
  totalTagihan: number;
  komisiHitung: number;
  netPenjual: number;
}

function logTechErrorAndThrowFriendly(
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

function getOrderTimestampMs(order: OrderDoc): number {
  if (
    order.waktu_dibuat &&
    typeof order.waktu_dibuat.toMillis === 'function'
  ) {
    return order.waktu_dibuat.toMillis();
  }
  return 0;
}

async function safeGetDoc<T>(
  collectionName: string,
  docId: string
): Promise<T | null> {
  try {
    const snap = await getDoc(doc(db, collectionName, docId));
    if (!snap.exists()) return null;
    return snap.data() as T;
  } catch {
    return null;
  }
}

/**
 * Menghitung jumlah transaksi/antrean yang membutuhkan perhatian pengguna
 * untuk ditampilkan sebagai penanda ringkas pada navigasi Akun.
 */
export async function fetchPendingAttentionCountForUser(
  user: UserDoc
): Promise<number> {
  try {
    if (user.peran === 'admin') {
      const [curationSnap, disputeOrShipSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, COLLECTIONS.PRODUCTS),
            where('status_produk', '==', 'menunggu_kurasi'),
            limit(100)
          )
        ),
        getDocs(
          query(
            collection(db, COLLECTIONS.ORDERS),
            where('status_pesanan', 'in', ['dikirim', 'sengketa']),
            limit(100)
          )
        ),
      ]);
      return curationSnap.size + disputeOrShipSnap.size;
    }

    const countedIds = new Set<string>();
    const buyerSnap = await getDocs(
      query(
        collection(db, COLLECTIONS.ORDERS),
        where('id_pembeli', '==', user.id),
        limit(100)
      )
    );
    buyerSnap.docs.forEach((d) => {
      const ord = d.data() as OrderDoc;
      if (
        ord.status_pesanan === 'menunggu_bayar' ||
        ord.status_pesanan === 'dikirim' ||
        ord.status_pesanan === 'diterima' ||
        ord.status_pesanan === 'sengketa'
      ) {
        countedIds.add(ord.id || d.id);
      }
    });

    if (user.peran === 'penjual' || user.status_penjual === 'aktif') {
      const sellerSnap = await getDocs(
        query(
          collection(db, COLLECTIONS.ORDERS),
          where('id_penjual', '==', user.id),
          limit(100)
        )
      );
      sellerSnap.docs.forEach((d) => {
        const ord = d.data() as OrderDoc;
        if (
          ord.status_pesanan === 'dibayar' ||
          ord.status_pesanan === 'sengketa'
        ) {
          countedIds.add(ord.id || d.id);
        }
      });
    }

    return countedIds.size;
  } catch {
    return 0;
  }
}

/**
 * Mengambil seluruh pesanan pembeli & pesanan masuk penjual beserta detail produk,
 * status dana escrow, data pengiriman (kurir/resi), sengketa, dan ulasan.
 */
export async function fetchEnrichedOrdersForUser(user: UserDoc): Promise<{
  buyerOrders: EnrichedUserOrder[];
  sellerOrders: EnrichedUserOrder[];
}> {
  const orderMap = new Map<string, OrderDoc>();

  try {
    const buyerSnap = await getDocs(
      query(
        collection(db, COLLECTIONS.ORDERS),
        where('id_pembeli', '==', user.id)
      )
    );
    buyerSnap.docs.forEach((d) => {
      const ord = d.data() as OrderDoc;
      orderMap.set(ord.id || d.id, { ...ord, id: ord.id || d.id });
    });

    if (user.peran === 'penjual' || user.status_penjual === 'aktif') {
      const sellerSnap = await getDocs(
        query(
          collection(db, COLLECTIONS.ORDERS),
          where('id_penjual', '==', user.id)
        )
      );
      sellerSnap.docs.forEach((d) => {
        const ord = d.data() as OrderDoc;
        orderMap.set(ord.id || d.id, { ...ord, id: ord.id || d.id });
      });
    }
  } catch (error) {
    logTechErrorAndThrowFriendly(
      error,
      OperationType.LIST,
      COLLECTIONS.ORDERS,
      'Gagal memuat daftar pesanan Anda.'
    );
  }

  const uniqueProductIds = Array.from(
    new Set(Array.from(orderMap.values()).map((o) => o.id_produk))
  );

  const productMap = new Map<string, ProductDoc | null>();
  await Promise.all(
    uniqueProductIds.map(async (prodId) => {
      const prod = await safeGetDoc<ProductDoc>(COLLECTIONS.PRODUCTS, prodId);
      productMap.set(prodId, prod);
    })
  );

  const enrichedList = await Promise.all(
    Array.from(orderMap.values()).map(async (order) => {
      let [escrow, shipment, dispute, rating] = await Promise.all([
        safeGetDoc<EscrowDoc>(COLLECTIONS.ESCROW, order.id),
        safeGetDoc<ShipmentDoc>(COLLECTIONS.SHIPMENTS, order.id),
        safeGetDoc<DisputeDoc>(COLLECTIONS.DISPUTES, order.id),
        safeGetDoc<RatingDoc>(COLLECTIONS.RATINGS, order.id),
      ]);

      let currentOrder = order;
      const arrivalMs = getShipmentArrivalMs(shipment);
      const isExpiredAutoComplete =
        currentOrder.status_pesanan === 'diterima' &&
        escrow?.status_dana === 'ditahan' &&
        arrivalMs > 0 &&
        Date.now() >= arrivalMs + AUTO_COMPLETE_HOURS * 3600 * 1000;

      if (isExpiredAutoComplete) {
        try {
          const completed = await autoCompleteExpiredDeliveredOrder({
            actorUid: user.id,
            orderId: currentOrder.id,
            isAdmin: user.peran === 'admin',
          });
          if (completed) {
            currentOrder = { ...currentOrder, status_pesanan: 'selesai' };
            escrow = escrow ? { ...escrow, status_dana: 'dicairkan' } : escrow;
            shipment = shipment
              ? { ...shipment, status_kirim: 'selesai_otomatis' }
              : shipment;
          }
        } catch {
          // Abaikan jika terjadi selisih waktu server/klien atau perubahan bersamaan
        }
      }

      const product = productMap.get(currentOrder.id_produk) || null;
      const firstPhoto =
        product && product.foto.length > 0 && isSafeImageSrc(product.foto[0])
          ? product.foto[0]
          : null;
      const komisiHitung =
        typeof currentOrder.komisi === 'number' &&
        Number.isFinite(currentOrder.komisi)
          ? currentOrder.komisi
          : Math.round(
              currentOrder.harga * MARKETPLACE_CONFIG.PERSENTASE_KOMISI
            );

      return {
        order: currentOrder,
        product,
        productTitle: product?.judul || `Produk (${currentOrder.id_produk})`,
        productPhoto: firstPhoto,
        escrow,
        shipment,
        dispute,
        rating,
        createdAtMs: getOrderTimestampMs(currentOrder),
        totalTagihan: currentOrder.harga + currentOrder.ongkir,
        komisiHitung,
        netPenjual: Math.max(
          0,
          currentOrder.harga - komisiHitung + currentOrder.ongkir
        ),
      } satisfies EnrichedUserOrder;
    })
  );

  enrichedList.sort((a, b) => b.createdAtMs - a.createdAtMs);

  return {
    buyerOrders: enrichedList.filter((item) => item.order.id_pembeli === user.id),
    sellerOrders: enrichedList.filter((item) => item.order.id_penjual === user.id),
  };
}

/**
 * Simulasi pembayaran pembeli secara atomik:
 * - Mengubah status pesanan `menunggu_bayar` -> `dibayar`
 * - Membuat dokumen `escrow/{orderId}` berstatus `ditahan` sebesar harga + ongkir
 * - Mengubah status produk menjadi `terjual` dan menghubungkannya ke `id_order`
 * - Menghapus item keranjang bila masih tersisa
 * - Mencatat ke `activity_logs`
 */
export async function payOrderSimulation(params: {
  buyerUid: string;
  orderId: string;
}): Promise<void> {
  const { buyerUid, orderId } = params;
  const orderRef = doc(db, COLLECTIONS.ORDERS, orderId);
  const escrowRef = doc(db, COLLECTIONS.ESCROW, orderId);
  const logRef = doc(
    db,
    COLLECTIONS.ACTIVITY_LOGS,
    `log_pay_${orderId}_${Date.now()}`
  );

  try {
    await runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) {
        throw new Error('Pesanan tidak ditemukan.');
      }
      const order = orderSnap.data() as OrderDoc;

      if (order.id_pembeli !== buyerUid) {
        throw new Error('Anda hanya dapat membayar pesanan milik akun Anda sendiri.');
      }
      if (order.status_pesanan !== 'menunggu_bayar') {
        throw new Error(
          `Pesanan berstatus "${order.status_pesanan}" tidak dapat dibayar lagi.`
        );
      }

      const productRef = doc(db, COLLECTIONS.PRODUCTS, order.id_produk);
      const cartRef = doc(
        db,
        COLLECTIONS.CARTS,
        `${buyerUid}_${order.id_produk}`
      );

      const [productSnap, escrowSnap, cartSnap] = await Promise.all([
        tx.get(productRef),
        tx.get(escrowRef),
        tx.get(cartRef),
      ]);

      if (!productSnap.exists()) {
        throw new Error('Produk untuk pesanan ini tidak ditemukan.');
      }
      const product = productSnap.data() as ProductDoc;

      if (product.status_produk === 'terjual') {
        throw new Error('Produk ini sudah terjual pada transaksi lain.');
      }

      const isHeldByOther =
        product.status_produk === 'direservasi' &&
        product.id_pereservasi &&
        product.id_pereservasi !== buyerUid &&
        product.reservasi_hingga &&
        typeof product.reservasi_hingga.toMillis === 'function' &&
        product.reservasi_hingga.toMillis() > Date.now();

      if (isHeldByOther) {
        throw new Error(
          'Produk sedang direservasi oleh pembeli lain.'
        );
      }

      if (escrowSnap.exists()) {
        throw new Error('Dana escrow untuk pesanan ini sudah tercatat.');
      }

      const totalDana = order.harga + order.ongkir;

      tx.update(orderRef, {
        status_pesanan: 'dibayar',
      });

      tx.set(escrowRef, {
        id_order: orderId,
        jumlah: totalDana,
        status_dana: 'ditahan',
      });

      tx.update(productRef, {
        status_produk: 'terjual',
        id_pereservasi: buyerUid,
        reservasi_hingga: null,
        id_order: orderId,
      });

      if (cartSnap.exists()) {
        tx.delete(cartRef);
      }

      tx.set(logRef, {
        siapa: buyerUid,
        aksi: sanitizeText(
          `Pembayaran simulasi (${order.metode_pembayaran || 'QRIS'}) berhasil · Dana ${formatRupiah(totalDana)} ditahan di escrow`,
          200
        ),
        id_order: orderId,
        id_produk: order.id_produk,
        id_penjual: order.id_penjual,
        status_lama: 'menunggu_bayar',
        status_baru: 'dibayar',
        waktu: serverTimestamp(),
      });
    });
  } catch (error) {
    if (!isFirestorePermissionOrTechnicalError(error)) {
      throw error;
    }
    logTechErrorAndThrowFriendly(
      error,
      OperationType.UPDATE,
      `${COLLECTIONS.ORDERS}/${orderId}`,
      'Gagal memproses pembayaran simulasi. Pastikan pesanan masih menunggu bayar dan coba lagi.'
    );
  }
}

/**
 * Penjual menginput kurir, nomor resi, dan 1-2 foto bukti kondisi paket sebelum dikirim:
 * - Mengubah status pesanan `dibayar` -> `dikirim`
 * - Membuat dokumen `shipments/{orderId}` berisi `foto_sebelum_kirim` & `dikirim_pada`
 * - Mencatat ke `activity_logs`
 */
export async function shipOrderBySeller(params: {
  sellerUid: string;
  orderId: string;
  kurir: string;
  nomorResi: string;
  fotoSebelumKirim: string[];
}): Promise<void> {
  const { sellerUid, orderId, kurir, nomorResi, fotoSebelumKirim } = params;
  const cleanKurir = sanitizeText(kurir, 60);
  const cleanResi = sanitizeText(nomorResi, 80);

  if (cleanKurir.length < 2) {
    throw new Error('Nama kurir harus diisi (minimal 2 karakter).');
  }
  if (cleanResi.length < 3) {
    throw new Error('Nomor resi harus diisi (minimal 3 karakter).');
  }
  if (fotoSebelumKirim.length < 1 || fotoSebelumKirim.length > 2) {
    throw new Error(
      'Wajib mengunggah 1 sampai 2 foto kondisi barang/paket sebelum dikirim.'
    );
  }
  const cleanPreShipPhotos = fotoSebelumKirim.filter(
    (src) => isSafeImageSrc(src) && src.length <= 350000
  );
  if (cleanPreShipPhotos.length !== fotoSebelumKirim.length) {
    throw new Error(
      'Terdapat file foto sebelum kirim yang tidak valid atau terlalu besar.'
    );
  }

  const orderRef = doc(db, COLLECTIONS.ORDERS, orderId);
  const shipmentRef = doc(db, COLLECTIONS.SHIPMENTS, orderId);
  const logRef = doc(
    db,
    COLLECTIONS.ACTIVITY_LOGS,
    `log_ship_${orderId}_${Date.now()}`
  );

  try {
    await runTransaction(db, async (tx) => {
      const [orderSnap, shipmentSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(shipmentRef),
      ]);

      if (!orderSnap.exists()) {
        throw new Error('Pesanan tidak ditemukan.');
      }
      const order = orderSnap.data() as OrderDoc;

      if (order.id_penjual !== sellerUid) {
        throw new Error('Anda hanya dapat mengirim pesanan produk milik Anda.');
      }
      if (order.status_pesanan !== 'dibayar') {
        throw new Error(
          `Pesanan berstatus "${order.status_pesanan}" tidak dapat dikirim. Pengiriman hanya untuk pesanan berstatus dibayar.`
        );
      }
      if (shipmentSnap.exists()) {
        throw new Error('Data pengiriman untuk pesanan ini sudah tercatat.');
      }

      tx.update(orderRef, {
        status_pesanan: 'dikirim',
      });

      tx.set(shipmentRef, {
        id_order: orderId,
        kurir: cleanKurir,
        nomor_resi: cleanResi,
        status_kirim: 'dikirim',
        foto_sebelum_kirim: cleanPreShipPhotos,
        dikirim_pada: serverTimestamp(),
      });

      tx.set(logRef, {
        siapa: sellerUid,
        aksi: sanitizeText(
          `Penjual mengirim pesanan via ${cleanKurir} (Resi: ${cleanResi}) beserta ${cleanPreShipPhotos.length} foto bukti`,
          200
        ),
        id_order: orderId,
        id_produk: order.id_produk,
        id_penjual: sellerUid,
        status_lama: 'dibayar',
        status_baru: 'dikirim',
        waktu: serverTimestamp(),
      });
    });
  } catch (error) {
    if (!isFirestorePermissionOrTechnicalError(error)) {
      throw error;
    }
    logTechErrorAndThrowFriendly(
      error,
      OperationType.UPDATE,
      `${COLLECTIONS.ORDERS}/${orderId}`,
      'Gagal menyimpan data pengiriman. Pastikan pesanan sudah dibayar dan foto bukti terlampir.'
    );
  }
}

/**
 * Pembeli mengonfirmasi barang diterima secara atomik:
 * - Mengubah status pesanan `dikirim`/`diterima` -> `selesai`
 * - Mencairkan dana di `escrow/{orderId}` (`ditahan` -> `dicairkan`)
 * - Memperbarui `shipments/{orderId}` (`status_kirim` -> `diterima`) bila ada
 * - Mencatat komisi 16% (dari harga barang) dan nilai bersih penjual ke `activity_logs`
 */
export async function confirmOrderReceivedByBuyer(params: {
  buyerUid: string;
  orderId: string;
}): Promise<void> {
  const { buyerUid, orderId } = params;
  const orderRef = doc(db, COLLECTIONS.ORDERS, orderId);
  const escrowRef = doc(db, COLLECTIONS.ESCROW, orderId);
  const shipmentRef = doc(db, COLLECTIONS.SHIPMENTS, orderId);
  const logRef = doc(
    db,
    COLLECTIONS.ACTIVITY_LOGS,
    `log_done_${orderId}_${Date.now()}`
  );

  try {
    await runTransaction(db, async (tx) => {
      const [orderSnap, escrowSnap, shipmentSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(escrowRef),
        tx.get(shipmentRef),
      ]);

      if (!orderSnap.exists()) {
        throw new Error('Pesanan tidak ditemukan.');
      }
      const order = orderSnap.data() as OrderDoc;

      if (order.id_pembeli !== buyerUid) {
        throw new Error('Anda hanya dapat menyelesaikan pesanan milik akun Anda.');
      }
      if (
        order.status_pesanan !== 'dikirim' &&
        order.status_pesanan !== 'diterima'
      ) {
        throw new Error(
          `Pesanan berstatus "${order.status_pesanan}" belum dapat dikonfirmasi selesai.`
        );
      }

      if (!escrowSnap.exists()) {
        throw new Error('Data escrow untuk pesanan ini tidak ditemukan.');
      }
      const escrow = escrowSnap.data() as EscrowDoc;
      if (escrow.status_dana !== 'ditahan') {
        throw new Error(
          `Dana escrow berstatus "${escrow.status_dana}" tidak dapat dicairkan lagi.`
        );
      }

      const komisi =
        typeof order.komisi === 'number' && Number.isFinite(order.komisi)
          ? order.komisi
          : Math.round(order.harga * MARKETPLACE_CONFIG.PERSENTASE_KOMISI);
      const netPenjual = Math.max(0, order.harga - komisi + order.ongkir);

      tx.update(orderRef, {
        status_pesanan: 'selesai',
      });

      tx.update(escrowRef, {
        status_dana: 'dicairkan',
      });

      if (shipmentSnap.exists()) {
        tx.update(shipmentRef, {
          status_kirim: 'diterima',
        });
      }

      tx.set(logRef, {
        siapa: buyerUid,
        aksi: sanitizeText(
          `Pesanan selesai · Escrow dicairkan (Bersih penjual: ${formatRupiah(netPenjual)}, Komisi 16%: ${formatRupiah(komisi)})`,
          200
        ),
        id_order: orderId,
        id_produk: order.id_produk,
        id_penjual: order.id_penjual,
        status_lama: order.status_pesanan,
        status_baru: 'selesai',
        waktu: serverTimestamp(),
      });
    });
    await awardCoinsForCompletedOrder(buyerUid, orderId);
  } catch (error) {
    if (!isFirestorePermissionOrTechnicalError(error)) {
      throw error;
    }
    logTechErrorAndThrowFriendly(
      error,
      OperationType.UPDATE,
      `${COLLECTIONS.ORDERS}/${orderId}`,
      'Gagal mengonfirmasi penerimaan pesanan. Silakan coba lagi.'
    );
  }
}

/**
 * Pembeli membatalkan pesanan yang masih berstatus `menunggu_bayar` secara atomik:
 * - Status pesanan -> `dibatalkan`
 * - Produk kembali `aktif` bila sedang direservasi oleh pembeli tersebut
 * - Item keranjang terkait dihapus bila masih ada
 */
export async function cancelUnpaidOrderByBuyer(params: {
  buyerUid: string;
  orderId: string;
  alasan?: string;
}): Promise<void> {
  const { buyerUid, orderId, alasan = '' } = params;
  const cleanReason = sanitizeText(alasan, 400);
  const orderRef = doc(db, COLLECTIONS.ORDERS, orderId);
  const logRef = doc(
    db,
    COLLECTIONS.ACTIVITY_LOGS,
    `log_buyer_cancel_${orderId}_${Date.now()}`
  );

  try {
    await runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) {
        throw new Error('Pesanan tidak ditemukan.');
      }
      const order = orderSnap.data() as OrderDoc;

      if (order.id_pembeli !== buyerUid) {
        throw new Error('Anda hanya dapat membatalkan pesanan milik akun Anda.');
      }
      if (order.status_pesanan !== 'menunggu_bayar') {
        throw new Error(
          `Pesanan berstatus "${order.status_pesanan}" tidak dapat dibatalkan.`
        );
      }

      const productRef = doc(db, COLLECTIONS.PRODUCTS, order.id_produk);
      const cartRef = doc(
        db,
        COLLECTIONS.CARTS,
        `${buyerUid}_${order.id_produk}`
      );
      const [productSnap, cartSnap] = await Promise.all([
        tx.get(productRef),
        tx.get(cartRef),
      ]);

      tx.update(orderRef, {
        status_pesanan: 'dibatalkan',
      });

      if (productSnap.exists()) {
        const product = productSnap.data() as ProductDoc;
        if (
          product.status_produk === 'direservasi' &&
          product.id_pereservasi === buyerUid
        ) {
          tx.update(productRef, {
            status_produk: 'aktif',
            id_pereservasi: '',
            reservasi_hingga: null,
          });
        }
      }

      if (cartSnap.exists()) {
        tx.delete(cartRef);
      }

      tx.set(logRef, {
        siapa: buyerUid,
        aksi: sanitizeText(`Pembeli membatalkan pesanan ${orderId}`, 200),
        id_order: orderId,
        id_produk: order.id_produk,
        id_penjual: order.id_penjual,
        ...(cleanReason ? { alasan: cleanReason } : {}),
        status_lama: 'menunggu_bayar',
        status_baru: 'dibatalkan',
        waktu: serverTimestamp(),
      });
    });
  } catch (error) {
    if (!isFirestorePermissionOrTechnicalError(error)) {
      throw error;
    }
    logTechErrorAndThrowFriendly(
      error,
      OperationType.UPDATE,
      `${COLLECTIONS.ORDERS}/${orderId}`,
      'Gagal membatalkan pesanan. Silakan coba lagi.'
    );
  }
}

export const AUTO_COMPLETE_HOURS = 48;
export const AUTO_COMPLETE_DAYS = 2;

export function getShipmentArrivalMs(shipment: ShipmentDoc | null): number {
  if (
    shipment?.diterima_pada &&
    typeof shipment.diterima_pada.toMillis === 'function'
  ) {
    return shipment.diterima_pada.toMillis();
  }
  return 0;
}

export function formatRemainingConfirmationWindow(deadlineMs: number): string {
  const diffMs = deadlineMs - Date.now();
  if (diffMs <= 0) return 'waktu habis';
  const totalMinutes = Math.ceil(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) {
    return hours > 0 ? `${days} hari ${hours} jam` : `${days} hari`;
  }
  if (hours > 0) {
    return minutes > 0 ? `${hours} jam ${minutes} menit` : `${hours} jam`;
  }
  return `${Math.max(1, minutes)} menit`;
}

/**
 * Menandai bahwa paket sudah sampai di alamat pembeli (`dikirim` -> `diterima`).
 * Mencatat `diterima_pada` di `shipments/{orderId}` sebagai titik awal batas
 * konfirmasi pembeli selama 2 hari (48 jam).
 */
export async function markOrderArrivedAtBuyer(params: {
  actorUid: string;
  orderId: string;
  isAdmin?: boolean;
}): Promise<void> {
  const { actorUid, orderId, isAdmin = false } = params;
  const orderRef = doc(db, COLLECTIONS.ORDERS, orderId);
  const shipmentRef = doc(db, COLLECTIONS.SHIPMENTS, orderId);
  const logRef = doc(
    db,
    COLLECTIONS.ACTIVITY_LOGS,
    `log_arrived_${orderId}_${Date.now()}`
  );

  try {
    await runTransaction(db, async (tx) => {
      const [orderSnap, shipmentSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(shipmentRef),
      ]);

      if (!orderSnap.exists()) {
        throw new Error('Pesanan tidak ditemukan.');
      }
      const order = orderSnap.data() as OrderDoc;

      const isParticipant =
        order.id_pembeli === actorUid || order.id_penjual === actorUid;
      if (!isAdmin && !isParticipant) {
        throw new Error('Anda tidak memiliki akses untuk memperbarui pesanan ini.');
      }

      if (order.status_pesanan !== 'dikirim') {
        throw new Error(
          `Pesanan berstatus "${order.status_pesanan}" tidak dapat ditandai baru sampai.`
        );
      }

      if (!shipmentSnap.exists()) {
        throw new Error('Data pengiriman belum tercatat untuk pesanan ini.');
      }
      const shipment = shipmentSnap.data() as ShipmentDoc;
      if (shipment.diterima_pada) {
        throw new Error('Waktu paket sampai sudah tercatat sebelumnya.');
      }

      const actorLabel = isAdmin
        ? 'Admin'
        : order.id_pembeli === actorUid
          ? 'Pembeli'
          : 'Penjual';

      tx.update(orderRef, {
        status_pesanan: 'diterima',
      });
      tx.update(shipmentRef, {
        status_kirim: 'tiba_di_pembeli',
        diterima_pada: serverTimestamp(),
      });
      tx.set(logRef, {
        siapa: actorUid,
        aksi: sanitizeText(
          `${actorLabel} menandai paket sudah sampai di pembeli — batas konfirmasi 2 hari (48 jam) dimulai`,
          200
        ),
        id_order: orderId,
        id_produk: order.id_produk,
        id_penjual: order.id_penjual,
        status_lama: 'dikirim',
        status_baru: 'diterima',
        waktu: serverTimestamp(),
      });
    });
  } catch (error) {
    if (!isFirestorePermissionOrTechnicalError(error)) {
      throw error;
    }
    logTechErrorAndThrowFriendly(
      error,
      OperationType.UPDATE,
      `${COLLECTIONS.ORDERS}/${orderId}`,
      'Gagal menandai barang sudah sampai di pembeli. Silakan coba lagi.'
    );
  }
}

/**
 * Menyelesaikan pesanan `diterima` secara otomatis jika sudah lewat 2 hari (48 jam)
 * sejak barang sampai (`diterima_pada`) tanpa konfirmasi atau sengketa dari pembeli.
 * Pembeli dianggap puas sehingga dana escrow otomatis dicairkan ke penjual.
 */
export async function autoCompleteExpiredDeliveredOrder(params: {
  actorUid: string;
  orderId: string;
  isAdmin?: boolean;
}): Promise<boolean> {
  const { actorUid, orderId, isAdmin = false } = params;
  const orderRef = doc(db, COLLECTIONS.ORDERS, orderId);
  const escrowRef = doc(db, COLLECTIONS.ESCROW, orderId);
  const shipmentRef = doc(db, COLLECTIONS.SHIPMENTS, orderId);
  const logRef = doc(
    db,
    COLLECTIONS.ACTIVITY_LOGS,
    `log_autocomp_${orderId}_${Date.now()}`
  );

  let didComplete = false;
  let completedBuyerUid = '';
  await runTransaction(db, async (tx) => {
    const [orderSnap, escrowSnap, shipmentSnap] = await Promise.all([
      tx.get(orderRef),
      tx.get(escrowRef),
      tx.get(shipmentRef),
    ]);

    if (!orderSnap.exists() || !escrowSnap.exists() || !shipmentSnap.exists()) {
      return;
    }

    const order = orderSnap.data() as OrderDoc;
    const escrow = escrowSnap.data() as EscrowDoc;
    const shipment = shipmentSnap.data() as ShipmentDoc;

    if (
      !isAdmin &&
      order.id_pembeli !== actorUid &&
      order.id_penjual !== actorUid
    ) {
      return;
    }
    if (order.status_pesanan !== 'diterima') return;
    if (escrow.status_dana !== 'ditahan') return;

    const arrivalMs = getShipmentArrivalMs(shipment);
    if (!arrivalMs) return;

    const deadlineMs = arrivalMs + AUTO_COMPLETE_HOURS * 3600 * 1000;
    if (Date.now() < deadlineMs) return;

    const komisi =
      typeof order.komisi === 'number' && Number.isFinite(order.komisi)
        ? order.komisi
        : Math.round(order.harga * MARKETPLACE_CONFIG.PERSENTASE_KOMISI);
    const netPenjual = Math.max(0, order.harga - komisi + order.ongkir);

    tx.update(orderRef, {
      status_pesanan: 'selesai',
    });
    tx.update(escrowRef, {
      status_dana: 'dicairkan',
    });
    tx.update(shipmentRef, {
      status_kirim: 'selesai_otomatis',
    });
    tx.set(logRef, {
      siapa: actorUid,
      aksi: sanitizeText(
        `Auto-selesai 2 hari (48 jam) setelah barang sampai — pembeli dianggap puas · Escrow dicairkan (Bersih penjual: ${formatRupiah(netPenjual)})`,
        200
      ),
      id_order: orderId,
      id_produk: order.id_produk,
      id_penjual: order.id_penjual,
      status_lama: 'diterima',
      status_baru: 'selesai',
      waktu: serverTimestamp(),
    });
    didComplete = true;
    completedBuyerUid = order.id_pembeli;
  });

  if (didComplete && completedBuyerUid === actorUid) {
    await awardCoinsForCompletedOrder(actorUid, orderId);
  }

  return didComplete;
}

/**
 * Penjual memproses penyelesaian otomatis jika batas waktu 2 hari (48 jam) sejak
 * barang sampai (`diterima_pada`) sudah terlewati dan pembeli tidak mengajukan sengketa.
 */
export async function claimAutoCompleteBySeller(params: {
  sellerUid: string;
  orderId: string;
}): Promise<void> {
  const { sellerUid, orderId } = params;
  const orderRef = doc(db, COLLECTIONS.ORDERS, orderId);
  const escrowRef = doc(db, COLLECTIONS.ESCROW, orderId);
  const shipmentRef = doc(db, COLLECTIONS.SHIPMENTS, orderId);
  const logRef = doc(
    db,
    COLLECTIONS.ACTIVITY_LOGS,
    `log_autocomp_${orderId}_${Date.now()}`
  );

  try {
    await runTransaction(db, async (tx) => {
      const [orderSnap, escrowSnap, shipmentSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(escrowRef),
        tx.get(shipmentRef),
      ]);

      if (!orderSnap.exists()) {
        throw new Error('Pesanan tidak ditemukan.');
      }
      const order = orderSnap.data() as OrderDoc;

      if (order.id_penjual !== sellerUid) {
        throw new Error('Anda hanya dapat menyelesaikan pesanan produk milik Anda.');
      }
      if (order.status_pesanan !== 'diterima') {
        throw new Error(
          order.status_pesanan === 'dikirim'
            ? 'Tandai paket sudah sampai di pembeli terlebih dahulu agar hitungan 2 hari (48 jam) dimulai.'
            : `Pesanan berstatus "${order.status_pesanan}" tidak memenuhi syarat auto-selesai.`
        );
      }

      if (!shipmentSnap.exists()) {
        throw new Error('Data pengiriman tidak ditemukan.');
      }
      const shipment = shipmentSnap.data() as ShipmentDoc;
      const arrivalMs = getShipmentArrivalMs(shipment);
      if (!arrivalMs) {
        throw new Error(
          'Waktu paket sampai belum tercatat sehingga batas 2 hari (48 jam) belum dimulai.'
        );
      }

      const deadlineMs = arrivalMs + AUTO_COMPLETE_HOURS * 3600 * 1000;
      if (Date.now() < deadlineMs) {
        throw new Error(
          `Batas konfirmasi 2 hari (48 jam) setelah barang sampai belum lewat. Sisa ${formatRemainingConfirmationWindow(deadlineMs)} lagi.`
        );
      }

      if (!escrowSnap.exists()) {
        throw new Error('Data escrow untuk pesanan ini tidak ditemukan.');
      }
      const escrow = escrowSnap.data() as EscrowDoc;
      if (escrow.status_dana !== 'ditahan') {
        throw new Error('Dana escrow sudah tidak berstatus ditahan.');
      }

      const komisi =
        typeof order.komisi === 'number' && Number.isFinite(order.komisi)
          ? order.komisi
          : Math.round(order.harga * MARKETPLACE_CONFIG.PERSENTASE_KOMISI);
      const netPenjual = Math.max(0, order.harga - komisi + order.ongkir);

      tx.update(orderRef, {
        status_pesanan: 'selesai',
      });
      tx.update(escrowRef, {
        status_dana: 'dicairkan',
      });
      tx.update(shipmentRef, {
        status_kirim: 'selesai_otomatis',
      });
      tx.set(logRef, {
        siapa: sellerUid,
        aksi: sanitizeText(
          `Auto-selesai 2 hari (48 jam) setelah barang sampai — pembeli dianggap puas · Escrow dicairkan (Bersih penjual: ${formatRupiah(netPenjual)})`,
          200
        ),
        id_order: orderId,
        id_produk: order.id_produk,
        id_penjual: sellerUid,
        status_lama: 'diterima',
        status_baru: 'selesai',
        waktu: serverTimestamp(),
      });
    });
  } catch (error) {
    if (!isFirestorePermissionOrTechnicalError(error)) {
      throw error;
    }
    logTechErrorAndThrowFriendly(
      error,
      OperationType.UPDATE,
      `${COLLECTIONS.ORDERS}/${orderId}`,
      'Gagal memproses auto-selesai 2 hari. Pastikan barang sudah sampai lebih dari 48 jam.'
    );
  }
}

/**
 * Pembeli mengajukan pengembalian / sengketa secara atomik (wajib >= 1 foto bukti nyata):
 * - Mengubah status pesanan `dikirim`/`diterima` -> `sengketa`
 * - Membuat dokumen `disputes/{orderId}` dengan alasan, 1..5 foto bukti, dan `status_sengketa: 'menunggu_admin'`
 * - Dana escrow tetap berstatus `ditahan` sampai keputusan admin / retur selesai
 */
export async function submitDisputeByBuyer(params: {
  buyerUid: string;
  orderId: string;
  alasan: string;
  fotoBukti: string[];
}): Promise<void> {
  const { buyerUid, orderId, alasan, fotoBukti } = params;
  const cleanReason = sanitizeText(alasan, 500);

  if (cleanReason.length < 5) {
    throw new Error('Alasan pengembalian/sengketa minimal 5 karakter.');
  }
  if (fotoBukti.length < 1) {
    throw new Error(
      'Wajib melampirkan minimal 1 foto bukti nyata kondisi barang.'
    );
  }
  if (fotoBukti.length > MAX_PHOTO_COUNT) {
    throw new Error(`Maksimal ${MAX_PHOTO_COUNT} foto bukti yang diperbolehkan.`);
  }
  const cleanPhotos = fotoBukti.filter(
    (src) => isSafeImageSrc(src) && src.length <= 350000
  );
  if (cleanPhotos.length !== fotoBukti.length) {
    throw new Error('Terdapat file foto bukti yang tidak valid atau terlalu besar.');
  }

  const orderRef = doc(db, COLLECTIONS.ORDERS, orderId);
  const disputeRef = doc(db, COLLECTIONS.DISPUTES, orderId);
  const logRef = doc(
    db,
    COLLECTIONS.ACTIVITY_LOGS,
    `log_dispute_${orderId}_${Date.now()}`
  );

  try {
    await runTransaction(db, async (tx) => {
      const [orderSnap, disputeSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(disputeRef),
      ]);

      if (!orderSnap.exists()) {
        throw new Error('Pesanan tidak ditemukan.');
      }
      const order = orderSnap.data() as OrderDoc;

      if (order.id_pembeli !== buyerUid) {
        throw new Error('Anda hanya dapat mengajukan sengketa untuk pesanan Anda.');
      }
      if (
        order.status_pesanan !== 'dikirim' &&
        order.status_pesanan !== 'diterima'
      ) {
        throw new Error(
          `Pesanan berstatus "${order.status_pesanan}" tidak dapat diajukan sengketa.`
        );
      }
      if (disputeSnap.exists()) {
        throw new Error('Sengketa untuk pesanan ini sudah pernah diajukan.');
      }

      tx.update(orderRef, {
        status_pesanan: 'sengketa',
      });

      tx.set(disputeRef, {
        id_order: orderId,
        alasan: cleanReason,
        foto_bukti: cleanPhotos,
        keputusan_admin: '',
        status_sengketa: 'menunggu_admin',
      });

      tx.set(logRef, {
        siapa: buyerUid,
        aksi: sanitizeText(
          `Pembeli mengajukan pengembalian/sengketa pesanan ${orderId}`,
          200
        ),
        id_order: orderId,
        id_produk: order.id_produk,
        id_penjual: order.id_penjual,
        alasan: sanitizeText(cleanReason, 400),
        status_lama: order.status_pesanan,
        status_baru: 'sengketa',
        waktu: serverTimestamp(),
      });
    });
  } catch (error) {
    if (!isFirestorePermissionOrTechnicalError(error)) {
      throw error;
    }
    logTechErrorAndThrowFriendly(
      error,
      OperationType.UPDATE,
      `${COLLECTIONS.ORDERS}/${orderId}`,
      'Gagal mengajukan pengembalian/sengketa. Pastikan foto bukti terlampir lalu coba lagi.'
    );
  }
}

/**
 * Penjual mengirimkan pembelaan & maksimal 3 foto pembanding saat sengketa menunggu tinjauan Admin.
 */
export async function submitDisputeDefenseBySeller(params: {
  sellerUid: string;
  orderId: string;
  tanggapanPenjual: string;
  fotoPembelaan: string[];
}): Promise<void> {
  const { sellerUid, orderId, tanggapanPenjual, fotoPembelaan } = params;
  const cleanDefense = sanitizeText(tanggapanPenjual, 500);

  if (cleanDefense.length < 3) {
    throw new Error('Tanggapan pembelaan penjual minimal 3 karakter.');
  }
  if (fotoPembelaan.length > 3) {
    throw new Error('Maksimal 3 foto bukti pembelaan yang diperbolehkan.');
  }
  const cleanPhotos = fotoPembelaan.filter(
    (src) => isSafeImageSrc(src) && src.length <= 350000
  );
  if (cleanPhotos.length !== fotoPembelaan.length) {
    throw new Error(
      'Terdapat file foto pembelaan yang tidak valid atau terlalu besar.'
    );
  }

  const orderRef = doc(db, COLLECTIONS.ORDERS, orderId);
  const disputeRef = doc(db, COLLECTIONS.DISPUTES, orderId);
  const logRef = doc(
    db,
    COLLECTIONS.ACTIVITY_LOGS,
    `log_defense_${orderId}_${Date.now()}`
  );

  try {
    await runTransaction(db, async (tx) => {
      const [orderSnap, disputeSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(disputeRef),
      ]);

      if (!orderSnap.exists()) {
        throw new Error('Pesanan tidak ditemukan.');
      }
      const order = orderSnap.data() as OrderDoc;
      if (order.id_penjual !== sellerUid) {
        throw new Error('Anda hanya dapat menanggapi sengketa produk Anda.');
      }
      if (order.status_pesanan !== 'sengketa') {
        throw new Error('Pesanan ini tidak sedang berada dalam sengketa.');
      }
      if (!disputeSnap.exists()) {
        throw new Error('Dokumen sengketa tidak ditemukan.');
      }
      const dispute = disputeSnap.data() as DisputeDoc;
      if (
        dispute.status_sengketa &&
        dispute.status_sengketa !== 'menunggu_admin'
      ) {
        throw new Error(
          'Tahap pembelaan penjual sudah ditutup untuk sengketa ini.'
        );
      }

      tx.update(disputeRef, {
        tanggapan_penjual: cleanDefense,
        foto_pembelaan: cleanPhotos,
      });

      tx.set(logRef, {
        siapa: sellerUid,
        aksi: sanitizeText(
          `Penjual mengirim pembelaan sengketa pesanan ${orderId}`,
          200
        ),
        id_order: orderId,
        id_produk: order.id_produk,
        id_penjual: sellerUid,
        alasan: sanitizeText(cleanDefense, 400),
        status_lama: 'sengketa',
        status_baru: 'sengketa',
        waktu: serverTimestamp(),
      });
    });
  } catch (error) {
    if (!isFirestorePermissionOrTechnicalError(error)) {
      throw error;
    }
    logTechErrorAndThrowFriendly(
      error,
      OperationType.UPDATE,
      `${COLLECTIONS.DISPUTES}/${orderId}`,
      'Gagal mengirim tanggapan pembelaan. Silakan coba lagi.'
    );
  }
}

/**
 * Pembeli menginput kurir dan resi pengembalian barang setelah Admin menyetujui retur fisik.
 */
export async function submitReturnTrackingByBuyer(params: {
  buyerUid: string;
  orderId: string;
  kurirRetur: string;
  resiRetur: string;
}): Promise<void> {
  const { buyerUid, orderId, kurirRetur, resiRetur } = params;
  const cleanKurir = sanitizeText(kurirRetur, 60);
  const cleanResi = sanitizeText(resiRetur, 80);

  if (cleanKurir.length < 2) {
    throw new Error('Kurir pengembalian harus diisi (minimal 2 karakter).');
  }
  if (cleanResi.length < 3) {
    throw new Error('Nomor resi pengembalian harus diisi (minimal 3 karakter).');
  }

  const orderRef = doc(db, COLLECTIONS.ORDERS, orderId);
  const disputeRef = doc(db, COLLECTIONS.DISPUTES, orderId);
  const logRef = doc(
    db,
    COLLECTIONS.ACTIVITY_LOGS,
    `log_retship_${orderId}_${Date.now()}`
  );

  try {
    await runTransaction(db, async (tx) => {
      const [orderSnap, disputeSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(disputeRef),
      ]);

      if (!orderSnap.exists()) {
        throw new Error('Pesanan tidak ditemukan.');
      }
      const order = orderSnap.data() as OrderDoc;
      if (order.id_pembeli !== buyerUid) {
        throw new Error('Anda hanya dapat mengisi resi retur untuk pesanan Anda.');
      }
      if (order.status_pesanan !== 'sengketa') {
        throw new Error('Pesanan ini tidak sedang dalam proses sengketa.');
      }
      if (!disputeSnap.exists()) {
        throw new Error('Dokumen sengketa tidak ditemukan.');
      }
      const dispute = disputeSnap.data() as DisputeDoc;
      if (dispute.status_sengketa !== 'menunggu_retur') {
        throw new Error(
          'Pengembalian barang belum disetujui Admin atau resi retur sudah dikirim.'
        );
      }

      tx.update(disputeRef, {
        kurir_retur: cleanKurir,
        resi_retur: cleanResi,
        status_sengketa: 'retur_dikirim',
      });

      tx.set(logRef, {
        siapa: buyerUid,
        aksi: sanitizeText(
          `Pembeli mengirim barang retur (${cleanKurir} · ${cleanResi})`,
          200
        ),
        id_order: orderId,
        id_produk: order.id_produk,
        id_penjual: order.id_penjual,
        status_lama: 'sengketa',
        status_baru: 'sengketa',
        waktu: serverTimestamp(),
      });
    });
  } catch (error) {
    if (!isFirestorePermissionOrTechnicalError(error)) {
      throw error;
    }
    logTechErrorAndThrowFriendly(
      error,
      OperationType.UPDATE,
      `${COLLECTIONS.DISPUTES}/${orderId}`,
      'Gagal menyimpan resi pengembalian barang. Silakan coba lagi.'
    );
  }
}

/**
 * Penjual mengonfirmasi barang retur telah diterima kembali secara fisik:
 * - Status pesanan `sengketa` -> `refund`
 * - Dana escrow `ditahan` -> `dikembalikan` ke pembeli
 * - `disputes.status_sengketa` -> `selesai_refund`
 * - Produk kembali berstatus `aktif` agar penjual bisa menjualnya lagi
 */
export async function confirmReturnReceivedBySeller(params: {
  sellerUid: string;
  orderId: string;
}): Promise<void> {
  const { sellerUid, orderId } = params;
  const orderRef = doc(db, COLLECTIONS.ORDERS, orderId);
  const disputeRef = doc(db, COLLECTIONS.DISPUTES, orderId);
  const escrowRef = doc(db, COLLECTIONS.ESCROW, orderId);
  const logRef = doc(
    db,
    COLLECTIONS.ACTIVITY_LOGS,
    `log_retok_${orderId}_${Date.now()}`
  );

  try {
    await runTransaction(db, async (tx) => {
      const [orderSnap, disputeSnap, escrowSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(disputeRef),
        tx.get(escrowRef),
      ]);

      if (!orderSnap.exists()) {
        throw new Error('Pesanan tidak ditemukan.');
      }
      const order = orderSnap.data() as OrderDoc;
      if (order.id_penjual !== sellerUid) {
        throw new Error('Anda hanya dapat mengonfirmasi retur produk milik Anda.');
      }
      if (order.status_pesanan !== 'sengketa') {
        throw new Error('Pesanan tidak berada dalam status sengketa.');
      }
      if (!disputeSnap.exists()) {
        throw new Error('Dokumen sengketa tidak ditemukan.');
      }
      const dispute = disputeSnap.data() as DisputeDoc;
      if (dispute.status_sengketa !== 'retur_dikirim') {
        throw new Error(
          'Pembeli belum mengirimkan resi barang retur atau retur sudah diproses.'
        );
      }
      if (!escrowSnap.exists()) {
        throw new Error('Data escrow pesanan tidak ditemukan.');
      }
      const escrow = escrowSnap.data() as EscrowDoc;
      if (escrow.status_dana !== 'ditahan') {
        throw new Error('Dana escrow sudah tidak berstatus ditahan.');
      }

      const productRef = doc(db, COLLECTIONS.PRODUCTS, order.id_produk);
      const productSnap = await tx.get(productRef);

      tx.update(orderRef, {
        status_pesanan: 'refund',
      });
      tx.update(escrowRef, {
        status_dana: 'dikembalikan',
      });
      tx.update(disputeRef, {
        status_sengketa: 'selesai_refund',
      });

      if (productSnap.exists()) {
        const product = productSnap.data() as ProductDoc;
        if (
          product.status_produk === 'terjual' &&
          product.id_order === orderId
        ) {
          tx.update(productRef, {
            status_produk: 'aktif',
            id_pereservasi: '',
            reservasi_hingga: null,
            id_order: '',
          });
        }
      }

      tx.set(logRef, {
        siapa: sellerUid,
        aksi: sanitizeText(
          `Penjual konfirmasi barang retur diterima · Dana di-refund & produk diaktifkan kembali`,
          200
        ),
        id_order: orderId,
        id_produk: order.id_produk,
        id_penjual: sellerUid,
        status_lama: 'sengketa',
        status_baru: 'refund',
        waktu: serverTimestamp(),
      });
    });
  } catch (error) {
    if (!isFirestorePermissionOrTechnicalError(error)) {
      throw error;
    }
    logTechErrorAndThrowFriendly(
      error,
      OperationType.UPDATE,
      `${COLLECTIONS.ORDERS}/${orderId}`,
      'Gagal mengonfirmasi penerimaan retur. Silakan coba lagi.'
    );
  }
}

/**
 * Pembeli memberikan rating & ulasan untuk pesanan berstatus `selesai` (1x per pesanan).
 */
export async function submitOrderRatingByBuyer(params: {
  buyerUid: string;
  orderId: string;
  skor: number;
  komentar: string;
}): Promise<void> {
  const { buyerUid, orderId, skor, komentar } = params;
  const intScore = Math.round(skor);
  const cleanComment = sanitizeText(komentar, 500);

  if (!Number.isInteger(intScore) || intScore < 1 || intScore > 5) {
    throw new Error('Skor penilaian harus antara 1 sampai 5 bintang.');
  }

  const orderRef = doc(db, COLLECTIONS.ORDERS, orderId);
  const ratingRef = doc(db, COLLECTIONS.RATINGS, orderId);
  const logRef = doc(
    db,
    COLLECTIONS.ACTIVITY_LOGS,
    `log_rating_${orderId}_${Date.now()}`
  );

  try {
    await runTransaction(db, async (tx) => {
      const [orderSnap, ratingSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(ratingRef),
      ]);

      if (!orderSnap.exists()) {
        throw new Error('Pesanan tidak ditemukan.');
      }
      const order = orderSnap.data() as OrderDoc;

      if (order.id_pembeli !== buyerUid) {
        throw new Error('Anda hanya dapat memberi ulasan untuk pesanan Anda.');
      }
      if (order.status_pesanan !== 'selesai') {
        throw new Error('Ulasan hanya dapat diberikan setelah pesanan selesai.');
      }
      if (ratingSnap.exists()) {
        throw new Error('Anda sudah memberikan ulasan untuk pesanan ini.');
      }

      tx.set(ratingRef, {
        id_order: orderId,
        pemberi: buyerUid,
        penerima: order.id_penjual,
        skor: intScore,
        komentar: cleanComment,
      });

      tx.set(logRef, {
        siapa: buyerUid,
        aksi: sanitizeText(
          `Pembeli memberi ulasan ${intScore}/5 untuk pesanan ${orderId}`,
          200
        ),
        id_order: orderId,
        id_produk: order.id_produk,
        id_penjual: order.id_penjual,
        status_lama: 'selesai',
        status_baru: 'selesai',
        waktu: serverTimestamp(),
      });
    });
    await awardCoinsForReview(buyerUid, orderId);
  } catch (error) {
    if (!isFirestorePermissionOrTechnicalError(error)) {
      throw error;
    }
    logTechErrorAndThrowFriendly(
      error,
      OperationType.CREATE,
      `${COLLECTIONS.RATINGS}/${orderId}`,
      'Gagal mengirim ulasan pesanan. Silakan coba lagi.'
    );
  }
}
