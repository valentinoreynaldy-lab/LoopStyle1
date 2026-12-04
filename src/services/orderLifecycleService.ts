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
      const [escrow, shipment, dispute, rating] = await Promise.all([
        safeGetDoc<EscrowDoc>(COLLECTIONS.ESCROW, order.id),
        safeGetDoc<ShipmentDoc>(COLLECTIONS.SHIPMENTS, order.id),
        safeGetDoc<DisputeDoc>(COLLECTIONS.DISPUTES, order.id),
        safeGetDoc<RatingDoc>(COLLECTIONS.RATINGS, order.id),
      ]);

      const product = productMap.get(order.id_produk) || null;
      const firstPhoto =
        product && product.foto.length > 0 && isSafeImageSrc(product.foto[0])
          ? product.foto[0]
          : null;
      const komisiHitung =
        typeof order.komisi === 'number' && Number.isFinite(order.komisi)
          ? order.komisi
          : Math.round(order.harga * MARKETPLACE_CONFIG.PERSENTASE_KOMISI);

      return {
        order,
        product,
        productTitle: product?.judul || `Produk (${order.id_produk})`,
        productPhoto: firstPhoto,
        escrow,
        shipment,
        dispute,
        rating,
        createdAtMs: getOrderTimestampMs(order),
        totalTagihan: order.harga + order.ongkir,
        komisiHitung,
        netPenjual: Math.max(0, order.harga - komisiHitung + order.ongkir),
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
 * Penjual menginput kurir dan nomor resi secara atomik:
 * - Mengubah status pesanan `dibayar` -> `dikirim`
 * - Membuat/memperbarui dokumen `shipments/{orderId}`
 * - Mencatat ke `activity_logs`
 */
export async function shipOrderBySeller(params: {
  sellerUid: string;
  orderId: string;
  kurir: string;
  nomorResi: string;
}): Promise<void> {
  const { sellerUid, orderId, kurir, nomorResi } = params;
  const cleanKurir = sanitizeText(kurir, 60);
  const cleanResi = sanitizeText(nomorResi, 80);

  if (cleanKurir.length < 2) {
    throw new Error('Nama kurir harus diisi (minimal 2 karakter).');
  }
  if (cleanResi.length < 3) {
    throw new Error('Nomor resi harus diisi (minimal 3 karakter).');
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

      tx.update(orderRef, {
        status_pesanan: 'dikirim',
      });

      if (shipmentSnap.exists()) {
        tx.update(shipmentRef, {
          kurir: cleanKurir,
          nomor_resi: cleanResi,
          status_kirim: 'dikirim',
        });
      } else {
        tx.set(shipmentRef, {
          id_order: orderId,
          kurir: cleanKurir,
          nomor_resi: cleanResi,
          status_kirim: 'dikirim',
        });
      }

      tx.set(logRef, {
        siapa: sellerUid,
        aksi: sanitizeText(
          `Penjual mengirim pesanan via ${cleanKurir} (Resi: ${cleanResi})`,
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
      'Gagal menyimpan data pengiriman. Pastikan pesanan sudah dibayar dan coba lagi.'
    );
  }
}

/**
 * Pembeli mengonfirmasi barang diterima secara atomik:
 * - Mengubah status pesanan `dikirim`/`diterima` -> `selesai`
 * - Mencairkan dana di `escrow/{orderId}` (`ditahan` -> `dicairkan`)
 * - Memperbarui `shipments/{orderId}` (`status_kirim` -> `diterima`) bila ada
 * - Mencatat komisi 10% dan nilai bersih penjual ke `activity_logs`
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
          `Pesanan selesai · Escrow dicairkan (Bersih penjual: ${formatRupiah(netPenjual)}, Komisi 10%: ${formatRupiah(komisi)})`,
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
 * Pembeli mengajukan sengketa secara atomik:
 * - Mengubah status pesanan `dikirim`/`diterima` -> `sengketa`
 * - Membuat dokumen `disputes/{orderId}` dengan alasan & maksimal 5 foto bukti
 * - Dana escrow tetap berstatus `ditahan` sampai keputusan admin
 * - Mencatat ke `activity_logs`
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
    throw new Error('Alasan sengketa minimal 5 karakter.');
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
      });

      tx.set(logRef, {
        siapa: buyerUid,
        aksi: sanitizeText(`Pembeli mengajukan sengketa pesanan ${orderId}`, 200),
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
      'Gagal mengajukan sengketa. Silakan periksa data lalu coba lagi.'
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
