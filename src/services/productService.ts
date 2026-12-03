import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  COLLECTIONS,
  ProductDoc,
  ProductMeasurementDoc,
  ProductWithMeasurement,
} from '../types/database';
import {
  ALLOWED_CATEGORIES,
  isSafeImageSrc,
  MAX_PHOTO_COUNT,
  sanitizeText,
} from '../utils/sanitize';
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
  const judul = sanitizeText(input.judul, 120);
  const deskripsi = sanitizeText(input.deskripsi, 1000);
  const catatan = sanitizeText(input.catatan, 400);
  const kategori = sanitizeText(input.kategori, 50);

  if (judul.length < 3) {
    throw new Error('Judul produk minimal 3 karakter.');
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
  if (!Number.isFinite(input.harga) || input.harga < 10000 || input.harga > 50000000) {
    throw new Error('Harga harus antara Rp 10.000 sampai Rp 50.000.000.');
  }
  if (!Number.isFinite(input.kondisi) || input.kondisi < 1 || input.kondisi > 10) {
    throw new Error('Skala kondisi harus antara 1 sampai 10.');
  }
  if (
    !Number.isFinite(input.dada_cm) ||
    input.dada_cm <= 0 ||
    input.dada_cm > 300 ||
    !Number.isFinite(input.panjang_cm) ||
    input.panjang_cm <= 0 ||
    input.panjang_cm > 300 ||
    !Number.isFinite(input.bahu_cm) ||
    input.bahu_cm < 0 ||
    input.bahu_cm > 200
  ) {
    throw new Error('Nilai ukuran cm tidak valid.');
  }
  if (input.foto.length < 1 || input.foto.length > MAX_PHOTO_COUNT) {
    throw new Error('Unggah minimal 1 foto dan maksimal 5 foto JPG/PNG.');
  }
  if (input.foto.some((src) => !isSafeImageSrc(src))) {
    throw new Error('Terdapat sumber foto yang tidak valid.');
  }

  const productId = `prod_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 7)}`;

  const productDoc: ProductDoc = {
    id: productId,
    id_penjual: input.idPenjual,
    judul,
    deskripsi,
    harga: Math.round(input.harga),
    kondisi: Math.round(input.kondisi),
    kategori,
    foto: input.foto,
    status_produk: 'menunggu_kurasi',
  };

  const measurementDoc: ProductMeasurementDoc = {
    id_produk: productId,
    dada_cm: Math.round(input.dada_cm),
    panjang_cm: Math.round(input.panjang_cm),
    bahu_cm: Math.round(input.bahu_cm),
    catatan: catatan || 'Ukuran diukur manual saat barang difoto.',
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
        aksi: `Unggah produk baru: ${judul}`,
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

  const batch = writeBatch(db);
  batch.update(doc(db, COLLECTIONS.PRODUCTS, productId), {
    status_produk: 'ditolak',
    alasan_tolak: cleanReason,
  });
  batch.set(
    doc(db, COLLECTIONS.ACTIVITY_LOGS, `log_kurasi_no_${productId}_${Date.now()}`),
    {
      siapa: adminId,
      aksi: `Tolak kurasi produk ${productId}`,
      status_lama: 'menunggu_kurasi',
      status_baru: 'ditolak',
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
