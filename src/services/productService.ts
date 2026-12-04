import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  COLLECTIONS,
  OrderDoc,
  ProductDoc,
  ProductMeasurementDoc,
  ProductWithMeasurement,
  StatusProduk,
} from '../types/database';
import {
  getMeasurementSpec,
  normalizeCategory,
} from '../utils/measurementSpec';
import {
  ALLOWED_CATEGORIES,
  isSafeImageSrc,
  MAX_PHOTO_COUNT,
  sanitizeText,
} from '../utils/sanitize';
import { formatRupiah } from './catalogService';
import { db, handleFirestoreError, OperationType } from './firebase';

export interface UploadProductInput {
  idPenjual: string;
  judul: string;
  deskripsi: string;
  harga: number;
  kondisi: number;
  kategori: string;
  foto: string[];
  dada_cm: number;
  panjang_cm: number;
  bahu_cm: number;
  catatan: string;
}

export interface EditProductInput {
  actorUid: string;
  isAdmin: boolean;
  productId: string;
  judul: string;
  deskripsi: string;
  harga: number;
  kondisi: number;
  kategori: string;
  foto: string[];
  dada_cm: number;
  panjang_cm: number;
  bahu_cm: number;
  catatan: string;
}

const EDITABLE_STATUSES: StatusProduk[] = [
  'menunggu_kurasi',
  'aktif',
  'ditolak',
];

function validateAndSanitizeProductFields(input: {
  judul: string;
  deskripsi: string;
  harga: number;
  kondisi: number;
  kategori: string;
  foto: string[];
  dada_cm: number;
  panjang_cm: number;
  bahu_cm: number;
  catatan: string;
}) {
  const judul = sanitizeText(input.judul, 120);
  const deskripsi = sanitizeText(input.deskripsi, 1000);
  const catatan = sanitizeText(input.catatan, 400);
  const kategori = normalizeCategory(sanitizeText(input.kategori, 50));

  if (judul.length < 3) {
    throw new Error('Judul produk tidak boleh kosong (minimal 3 karakter).');
  }
  if (deskripsi.length < 5) {
    throw new Error('Deskripsi produk minimal 5 karakter.');
  }
  if (
    !ALLOWED_CATEGORIES.includes(
      kategori as (typeof ALLOWED_CATEGORIES)[number]
    )
  ) {
    throw new Error('Kategori produk tidak valid.');
  }
  if (!Number.isFinite(input.harga) || input.harga <= 0 || input.harga > 50000000) {
    throw new Error('Harga harus angka lebih dari 0 (maksimal Rp 50.000.000).');
  }
  if (!Number.isFinite(input.kondisi) || input.kondisi < 1 || input.kondisi > 10) {
    throw new Error('Skala kondisi harus antara 1 sampai 10.');
  }

  const spec = getMeasurementSpec(kategori);
  const slotChecks = [
    { spec: spec.slot1, value: input.dada_cm },
    { spec: spec.slot2, value: input.panjang_cm },
    { spec: spec.slot3, value: input.bahu_cm },
  ];

  for (const { spec: slot, value } of slotChecks) {
    const unitSuffix = slot.unit === 'cm' ? ' cm' : '';
    if (!Number.isFinite(value) || value < 0) {
      throw new Error(`Nilai ${slot.label} tidak valid.`);
    }
    if (slot.required && value < slot.min) {
      throw new Error(
        `${slot.label} wajib diisi minimal ${slot.min}${unitSuffix}.`
      );
    }
    if (!slot.required && value > 0 && value < slot.min) {
      throw new Error(
        `${slot.label} minimal ${slot.min}${unitSuffix} (atau kosongkan jika tidak diisi).`
      );
    }
    if (value > slot.max) {
      throw new Error(
        `${slot.label} maksimal ${slot.max}${unitSuffix}.`
      );
    }
  }

  if (input.foto.length < 1 || input.foto.length > MAX_PHOTO_COUNT) {
    throw new Error('Minimal 1 foto dan maksimal 5 foto JPG/PNG harus tersisa.');
  }
  if (input.foto.some((src) => !isSafeImageSrc(src))) {
    throw new Error('Terdapat sumber foto yang tidak valid.');
  }

  return {
    judul,
    deskripsi,
    kategori,
    harga: Math.round(input.harga),
    kondisi: Math.round(input.kondisi),
    dada_cm: Math.round(input.dada_cm),
    panjang_cm: Math.round(input.panjang_cm),
    bahu_cm: Math.round(input.bahu_cm),
    catatan: catatan || 'Ukuran diukur manual saat barang difoto.',
  };
}

function attachMeasurements(
  products: ProductDoc[],
  measurements: ProductMeasurementDoc[]
): ProductWithMeasurement[] {
  const map = new Map<string, ProductMeasurementDoc>();
  measurements.forEach((m) => map.set(m.id_produk, m));
  return products
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((p) => ({
      ...p,
      kategori: normalizeCategory(p.kategori, p.id),
      measurement: map.get(p.id),
    }));
}

/**
 * Mengambil produk milik penjual beserta ukuran dan statusnya (untuk "Produk Saya").
 */
export async function fetchSellerProductsWithMeasurements(
  sellerUid: string
): Promise<ProductWithMeasurement[]> {
  try {
    const pSnap = await getDocs(
      query(
        collection(db, COLLECTIONS.PRODUCTS),
        where('id_penjual', '==', sellerUid)
      )
    );
    const products = pSnap.docs.map((d) => d.data() as ProductDoc);
    if (products.length === 0) return [];

    const mSnap = await getDocs(
      collection(db, COLLECTIONS.PRODUCT_MEASUREMENTS)
    );
    const measurements = mSnap.docs.map(
      (d) => d.data() as ProductMeasurementDoc
    );
    return attachMeasurements(products, measurements);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTIONS.PRODUCTS);
  }
}

/**
 * Mengambil daftar produk berstatus 'menunggu_kurasi' untuk halaman Kurasi Admin.
 */
export async function fetchPendingCurationProducts(): Promise<
  ProductWithMeasurement[]
> {
  try {
    const pSnap = await getDocs(
      query(
        collection(db, COLLECTIONS.PRODUCTS),
        where('status_produk', '==', 'menunggu_kurasi')
      )
    );
    const products = pSnap.docs.map((d) => d.data() as ProductDoc);
    if (products.length === 0) return [];

    const mSnap = await getDocs(
      collection(db, COLLECTIONS.PRODUCT_MEASUREMENTS)
    );
    const measurements = mSnap.docs.map(
      (d) => d.data() as ProductMeasurementDoc
    );
    return attachMeasurements(products, measurements);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTIONS.PRODUCTS);
  }
}

/**
 * Mengunggah produk baru oleh penjual dengan validasi input, sanitasi teks,
 * dan status awal wajib 'menunggu_kurasi'.
 */
export async function createProductForCuration(
  input: UploadProductInput
): Promise<ProductWithMeasurement> {
  const clean = validateAndSanitizeProductFields(input);

  const productId = `prod_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 7)}`;

  const productDoc: ProductDoc = {
    id: productId,
    id_penjual: input.idPenjual,
    judul: clean.judul,
    deskripsi: clean.deskripsi,
    harga: clean.harga,
    kondisi: clean.kondisi,
    kategori: clean.kategori,
    foto: input.foto,
    status_produk: 'menunggu_kurasi',
  };

  const measurementDoc: ProductMeasurementDoc = {
    id_produk: productId,
    dada_cm: clean.dada_cm,
    panjang_cm: clean.panjang_cm,
    bahu_cm: clean.bahu_cm,
    catatan: clean.catatan,
  };

  try {
    // Tulis produk terlebih dahulu agar aturan product_measurements bisa memverifikasi eksistensinya
    await setDoc(doc(db, COLLECTIONS.PRODUCTS, productId), productDoc);
    await setDoc(
      doc(db, COLLECTIONS.PRODUCT_MEASUREMENTS, productId),
      measurementDoc
    );
    await setDoc(
      doc(db, COLLECTIONS.ACTIVITY_LOGS, `log_upload_${productId}`),
      {
        siapa: input.idPenjual,
        aksi: `Unggah produk baru: ${clean.judul}`.slice(0, 200),
        id_produk: productId,
        status_lama: '-',
        status_baru: 'menunggu_kurasi',
        waktu: serverTimestamp(),
      }
    );
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `${COLLECTIONS.PRODUCTS}/${productId}`
    );
  }

  return {
    ...productDoc,
    measurement: measurementDoc,
  };
}

/**
 * Mengambil ID produk milik penjual yang sedang memiliki pesanan berjalan (belum dibatalkan/refund).
 */
export async function fetchSellerTransactionProductIds(
  sellerUid: string
): Promise<Set<string>> {
  const lockedIds = new Set<string>();
  try {
    const snap = await getDocs(
      query(
        collection(db, COLLECTIONS.ORDERS),
        where('id_penjual', '==', sellerUid)
      )
    );
    snap.docs.forEach((d) => {
      const ord = d.data() as OrderDoc;
      if (
        ord.status_pesanan !== 'dibatalkan' &&
        ord.status_pesanan !== 'refund'
      ) {
        lockedIds.add(ord.id_produk);
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTIONS.ORDERS);
  }
  return lockedIds;
}

async function hasRunningOrderForProduct(
  productId: string,
  sellerUid: string,
  isAdmin: boolean
): Promise<boolean> {
  const q = isAdmin
    ? query(
        collection(db, COLLECTIONS.ORDERS),
        where('id_produk', '==', productId)
      )
    : query(
        collection(db, COLLECTIONS.ORDERS),
        where('id_penjual', '==', sellerUid)
      );

  const snap = await getDocs(q);
  return snap.docs.some((d) => {
    const ord = d.data() as OrderDoc;
    return (
      ord.id_produk === productId &&
      ord.status_pesanan !== 'dibatalkan' &&
      ord.status_pesanan !== 'refund'
    );
  });
}

/**
 * Memperbarui data produk & ukuran oleh pemilik produk atau Admin.
 * Status tidak berubah kecuali produk berstatus 'ditolak' dikembalikan ke 'menunggu_kurasi'.
 */
export async function updateProductBySellerOrAdmin(
  input: EditProductInput
): Promise<ProductWithMeasurement> {
  const clean = validateAndSanitizeProductFields(input);
  const productRef = doc(db, COLLECTIONS.PRODUCTS, input.productId);
  const measurementRef = doc(
    db,
    COLLECTIONS.PRODUCT_MEASUREMENTS,
    input.productId
  );

  let existingProduct: ProductDoc;
  let hasMeasurement = false;
  try {
    const prodSnap = await getDoc(productRef);
    if (!prodSnap.exists()) {
      throw new Error('Produk tidak ditemukan.');
    }
    existingProduct = prodSnap.data() as ProductDoc;

    if (!input.isAdmin && existingProduct.id_penjual !== input.actorUid) {
      throw new Error('Anda tidak memiliki izin untuk mengedit produk ini.');
    }

    if (!EDITABLE_STATUSES.includes(existingProduct.status_produk)) {
      throw new Error(
        'Produk sedang dalam transaksi atau sudah terjual sehingga tidak dapat diedit.'
      );
    }

    const runningOrder = await hasRunningOrderForProduct(
      input.productId,
      existingProduct.id_penjual,
      input.isAdmin
    );
    if (runningOrder) {
      throw new Error(
        'Produk sedang memiliki pesanan berjalan sehingga tidak dapat diedit.'
      );
    }

    const mSnap = await getDoc(measurementRef);
    hasMeasurement = mSnap.exists();
  } catch (error) {
    if (error instanceof Error && !error.message.includes('permission')) {
      throw error;
    }
    handleFirestoreError(
      error,
      OperationType.GET,
      `${COLLECTIONS.PRODUCTS}/${input.productId}`
    );
  }

  const nextStatus: StatusProduk =
    existingProduct.status_produk === 'ditolak'
      ? 'menunggu_kurasi'
      : existingProduct.status_produk;

  const priceChanged = existingProduct.harga !== clean.harga;
  const actionText = (
    priceChanged
      ? `Edit produk ${input.productId} (harga: ${formatRupiah(existingProduct.harga)} -> ${formatRupiah(clean.harga)})`
      : `Edit produk ${input.productId}`
  ).slice(0, 200);

  const measurementDoc: ProductMeasurementDoc = {
    id_produk: input.productId,
    dada_cm: clean.dada_cm,
    panjang_cm: clean.panjang_cm,
    bahu_cm: clean.bahu_cm,
    catatan: clean.catatan,
  };

  const batch = writeBatch(db);
  const productUpdates: Record<string, unknown> = {
    judul: clean.judul,
    deskripsi: clean.deskripsi,
    harga: clean.harga,
    kondisi: clean.kondisi,
    kategori: clean.kategori,
    foto: input.foto,
  };

  if (existingProduct.status_produk === 'ditolak') {
    productUpdates.status_produk = 'menunggu_kurasi';
    productUpdates.alasan_tolak = '';
  }

  batch.update(productRef, productUpdates);

  if (hasMeasurement) {
    batch.update(measurementRef, {
      dada_cm: clean.dada_cm,
      panjang_cm: clean.panjang_cm,
      bahu_cm: clean.bahu_cm,
      catatan: clean.catatan,
    });
  } else {
    batch.set(measurementRef, measurementDoc);
  }

  const logPayload: Record<string, unknown> = {
    siapa: input.actorUid,
    aksi: actionText,
    id_produk: input.productId,
    status_lama: existingProduct.status_produk,
    status_baru: nextStatus,
    waktu: serverTimestamp(),
  };
  if (priceChanged) {
    logPayload.harga_lama = existingProduct.harga;
    logPayload.harga_baru = clean.harga;
  }

  batch.set(
    doc(
      db,
      COLLECTIONS.ACTIVITY_LOGS,
      `log_edit_${input.productId}_${Date.now()}`
    ),
    logPayload
  );

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `${COLLECTIONS.PRODUCTS}/${input.productId}`
    );
  }

  return {
    ...existingProduct,
    judul: clean.judul,
    deskripsi: clean.deskripsi,
    harga: clean.harga,
    kondisi: clean.kondisi,
    kategori: clean.kategori,
    foto: input.foto,
    status_produk: nextStatus,
    alasan_tolak:
      existingProduct.status_produk === 'ditolak'
        ? ''
        : existingProduct.alasan_tolak,
    measurement: measurementDoc,
  };
}

/**
 * Menghapus produk, data ukuran, foto terlampir, dan mencatat penghapusan ke activity_logs.
 */
export async function deleteProductBySellerOrAdmin(
  actorUid: string,
  isAdmin: boolean,
  productId: string
): Promise<void> {
  const productRef = doc(db, COLLECTIONS.PRODUCTS, productId);
  const measurementRef = doc(db, COLLECTIONS.PRODUCT_MEASUREMENTS, productId);

  let existingProduct: ProductDoc;
  let hasMeasurement = false;
  try {
    const prodSnap = await getDoc(productRef);
    if (!prodSnap.exists()) {
      throw new Error('Produk tidak ditemukan.');
    }
    existingProduct = prodSnap.data() as ProductDoc;

    if (!isAdmin && existingProduct.id_penjual !== actorUid) {
      throw new Error('Anda tidak memiliki izin untuk menghapus produk ini.');
    }

    if (!EDITABLE_STATUSES.includes(existingProduct.status_produk)) {
      throw new Error(
        'Produk sedang dalam transaksi atau sudah terjual sehingga tidak dapat dihapus.'
      );
    }

    const runningOrder = await hasRunningOrderForProduct(
      productId,
      existingProduct.id_penjual,
      isAdmin
    );
    if (runningOrder) {
      throw new Error(
        'Produk sedang memiliki pesanan berjalan sehingga tidak dapat dihapus.'
      );
    }

    const mSnap = await getDoc(measurementRef);
    hasMeasurement = mSnap.exists();
  } catch (error) {
    if (error instanceof Error && !error.message.includes('permission')) {
      throw error;
    }
    handleFirestoreError(
      error,
      OperationType.GET,
      `${COLLECTIONS.PRODUCTS}/${productId}`
    );
  }

  const batch = writeBatch(db);

  if (isAdmin) {
    try {
      const cartSnap = await getDocs(
        query(
          collection(db, COLLECTIONS.CARTS),
          where('id_produk', '==', productId)
        )
      );
      cartSnap.docs.forEach((cDoc) => batch.delete(cDoc.ref));
    } catch {
      // Abaikan jika gagal membaca keranjang; fetchAndCleanUserCart tetap membersihkan item hantu
    }
  }

  if (hasMeasurement) {
    batch.delete(measurementRef);
  }
  batch.delete(productRef);

  batch.set(
    doc(db, COLLECTIONS.ACTIVITY_LOGS, `log_del_${productId}_${Date.now()}`),
    {
      siapa: actorUid,
      aksi: `Hapus produk ${productId}`.slice(0, 200),
      id_produk: productId,
      harga_lama: existingProduct.harga,
      status_lama: existingProduct.status_produk,
      status_baru: 'dihapus',
      waktu: serverTimestamp(),
    }
  );

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `${COLLECTIONS.PRODUCTS}/${productId}`
    );
  }
}

export const RUNNING_ORDER_STATUSES_ADMIN = [
  'menunggu_bayar',
  'dibayar',
  'dikirim',
  'sengketa',
] as const;

/**
 * Mengambil seluruh produk (semua status) beserta ukuran detailnya untuk manajemen Admin.
 */
export async function fetchAllProductsWithMeasurementsAdmin(): Promise<
  ProductWithMeasurement[]
> {
  try {
    const pSnap = await getDocs(collection(db, COLLECTIONS.PRODUCTS));
    const products = pSnap.docs.map((d) => d.data() as ProductDoc);
    if (products.length === 0) return [];

    const mSnap = await getDocs(
      collection(db, COLLECTIONS.PRODUCT_MEASUREMENTS)
    );
    const measurements = mSnap.docs.map(
      (d) => d.data() as ProductMeasurementDoc
    );
    return attachMeasurements(products, measurements);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTIONS.PRODUCTS);
  }
}

/**
 * Mengambil seluruh ID produk yang sedang memiliki pesanan berjalan
 * (menunggu_bayar, dibayar, dikirim, atau sengketa) untuk validasi Admin.
 */
export async function fetchAllRunningOrderProductIdsAdmin(): Promise<
  Set<string>
> {
  const lockedIds = new Set<string>();
  try {
    const snap = await getDocs(collection(db, COLLECTIONS.ORDERS));
    snap.docs.forEach((d) => {
      const ord = d.data() as OrderDoc;
      if (
        (RUNNING_ORDER_STATUSES_ADMIN as readonly string[]).includes(
          ord.status_pesanan
        )
      ) {
        lockedIds.add(ord.id_produk);
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTIONS.ORDERS);
  }
  return lockedIds;
}

/**
 * Mengecek apakah suatu produk memiliki pesanan berjalan (menunggu_bayar, dibayar, dikirim, sengketa).
 */
export async function isProductInRunningTransactionAdmin(
  productId: string
): Promise<boolean> {
  try {
    const snap = await getDocs(
      query(
        collection(db, COLLECTIONS.ORDERS),
        where('id_produk', '==', productId)
      )
    );
    return snap.docs.some((d) => {
      const ord = d.data() as OrderDoc;
      return (RUNNING_ORDER_STATUSES_ADMIN as readonly string[]).includes(
        ord.status_pesanan
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTIONS.ORDERS);
  }
}

/**
 * Menghapus produk mana pun oleh Admin:
 * - Menolak jika ada pesanan berjalan (menunggu_bayar, dibayar, dikirim, sengketa).
 * - Menghapus dari keranjang pembeli dan melepas reservasi terlebih dahulu jika sedang direservasi.
 * - Menghapus dokumen produk (beserta daftar foto), data ukuran, dan mencatat ke activity_logs.
 */
export async function deleteProductByAdmin(params: {
  adminUid: string;
  productId: string;
  alasan?: string;
}): Promise<void> {
  const { adminUid, productId, alasan = '' } = params;
  const cleanReason = sanitizeText(alasan, 400);
  const productRef = doc(db, COLLECTIONS.PRODUCTS, productId);
  const measurementRef = doc(db, COLLECTIONS.PRODUCT_MEASUREMENTS, productId);

  let existingProduct: ProductDoc;
  let hasMeasurement = false;
  try {
    const prodSnap = await getDoc(productRef);
    if (!prodSnap.exists()) {
      throw new Error('Produk tidak ditemukan.');
    }
    existingProduct = prodSnap.data() as ProductDoc;

    const inRunningTx = await isProductInRunningTransactionAdmin(productId);
    if (inRunningTx) {
      throw new Error('Produk sedang dalam transaksi sehingga tidak dapat dihapus.');
    }

    const mSnap = await getDoc(measurementRef);
    hasMeasurement = mSnap.exists();
  } catch (error) {
    if (error instanceof Error && !error.message.includes('permission')) {
      throw error;
    }
    handleFirestoreError(
      error,
      OperationType.GET,
      `${COLLECTIONS.PRODUCTS}/${productId}`
    );
  }

  // Langkah 1: Hapus item keranjang yang menunjuk ke produk ini dan lepaskan reservasi sebelum produk dihapus
  try {
    const cartSnap = await getDocs(
      query(
        collection(db, COLLECTIONS.CARTS),
        where('id_produk', '==', productId)
      )
    );
    if (!cartSnap.empty || existingProduct.status_produk === 'direservasi') {
      const releaseBatch = writeBatch(db);
      cartSnap.docs.forEach((cDoc) => releaseBatch.delete(cDoc.ref));
      if (existingProduct.status_produk === 'direservasi') {
        releaseBatch.update(productRef, {
          status_produk: 'aktif',
          id_pereservasi: '',
          reservasi_hingga: null,
        });
      }
      await releaseBatch.commit();
    }
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `${COLLECTIONS.PRODUCTS}/${productId}`
    );
  }

  // Langkah 2: Hapus data ukuran, dokumen produk (beserta daftar foto di dalamnya), dan catat activity_logs
  const deleteBatch = writeBatch(db);
  if (hasMeasurement) {
    deleteBatch.delete(measurementRef);
  }
  deleteBatch.delete(productRef);

  const logId = `log_admin_del_${productId}_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 6)}`;
  const logPayload: Record<string, unknown> = {
    siapa: adminUid,
    aksi: sanitizeText(`Admin hapus produk: ${existingProduct.judul}`, 200),
    id_produk: productId,
    judul_produk: sanitizeText(existingProduct.judul, 120),
    id_penjual: existingProduct.id_penjual,
    alasan: cleanReason,
    harga_lama: existingProduct.harga,
    status_lama: existingProduct.status_produk,
    status_baru: 'dihapus',
    waktu: serverTimestamp(),
  };

  deleteBatch.set(doc(db, COLLECTIONS.ACTIVITY_LOGS, logId), logPayload);

  try {
    await deleteBatch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `${COLLECTIONS.PRODUCTS}/${productId}`
    );
  }
}

/**
 * Menghapus beberapa produk sekaligus oleh Admin dengan melewati produk yang sedang dalam transaksi.
 */
export async function bulkDeleteProductsByAdmin(params: {
  adminUid: string;
  productIds: string[];
  alasan?: string;
}): Promise<{ deletedIds: string[]; skippedInTransactionIds: string[] }> {
  const uniqueIds = Array.from(new Set(params.productIds));
  const deletedIds: string[] = [];
  const skippedInTransactionIds: string[] = [];

  for (const productId of uniqueIds) {
    const inTx = await isProductInRunningTransactionAdmin(productId);
    if (inTx) {
      skippedInTransactionIds.push(productId);
      continue;
    }
    await deleteProductByAdmin({
      adminUid: params.adminUid,
      productId,
      alasan: params.alasan,
    });
    deletedIds.push(productId);
  }

  return { deletedIds, skippedInTransactionIds };
}

/**
 * Kurasi Admin: menyetujui produk menjadi 'aktif' dengan catatan kurator opsional.
 */
export async function approveProductByAdmin(
  adminId: string,
  productId: string,
  catatanKurator: string
): Promise<void> {
  const cleanNote =
    sanitizeText(catatanKurator, 400) ||
    'Telah diperiksa kelayakan bahan, kebersihan, dan kesesuaian ukuran.';

  const batch = writeBatch(db);
  batch.update(doc(db, COLLECTIONS.PRODUCTS, productId), {
    status_produk: 'aktif',
    catatan_kurator: cleanNote,
    alasan_tolak: '',
  });
  batch.set(
    doc(db, COLLECTIONS.ACTIVITY_LOGS, `log_kurasi_ok_${productId}_${Date.now()}`),
    {
      siapa: adminId,
      aksi: `Setujui kurasi produk ${productId}`,
      id_produk: productId,
      status_lama: 'menunggu_kurasi',
      status_baru: 'aktif',
      waktu: serverTimestamp(),
    }
  );

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `${COLLECTIONS.PRODUCTS}/${productId}`
    );
  }
}

/**
 * Kurasi Admin: menolak produk menjadi 'ditolak' beserta alasan wajib.
 */
export async function rejectProductByAdmin(
  adminId: string,
  productId: string,
  alasanTolak: string
): Promise<void> {
  const cleanReason = sanitizeText(alasanTolak, 400);
  if (cleanReason.length < 5) {
    throw new Error('Alasan penolakan minimal 5 karakter.');
  }

  const productRef = doc(db, COLLECTIONS.PRODUCTS, productId);
  let previousStatus = 'menunggu_kurasi';
  try {
    const snap = await getDoc(productRef);
    if (snap.exists()) {
      previousStatus = (snap.data() as ProductDoc).status_produk;
    }
  } catch {
    // Gunakan default jika pembacaan gagal
  }

  const batch = writeBatch(db);
  batch.update(productRef, {
    status_produk: 'ditolak',
    alasan_tolak: cleanReason,
  });
  batch.set(
    doc(db, COLLECTIONS.ACTIVITY_LOGS, `log_kurasi_no_${productId}_${Date.now()}`),
    {
      siapa: adminId,
      aksi: `Tolak kurasi produk ${productId}`,
      id_produk: productId,
      status_lama: previousStatus,
      status_baru: 'ditolak',
      alasan: cleanReason,
      waktu: serverTimestamp(),
    }
  );

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `${COLLECTIONS.PRODUCTS}/${productId}`
    );
  }
}

/**
 * Menambahkan produk ke koleksi carts di Firestore untuk pengguna yang sedang masuk.
 */
export async function addProductToCart(
  userId: string,
  productId: string
): Promise<void> {
  const cartId = `${userId}_${productId}`;
  try {
    await setDoc(doc(db, COLLECTIONS.CARTS, cartId), {
      id_pengguna: userId,
      id_produk: productId,
      waktu_reservasi: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `${COLLECTIONS.CARTS}/${cartId}`
    );
  }
}
