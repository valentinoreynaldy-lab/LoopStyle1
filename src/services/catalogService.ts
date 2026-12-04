import { signInWithPopup } from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  SEED_MEASUREMENTS,
  SEED_PRODUCTS,
  SEED_STORE_PROFILES,
  SEED_USERS,
} from '../data/seedData';
import {
  COLLECTIONS,
  ProductDoc,
  ProductMeasurementDoc,
  ProductWithMeasurement,
} from '../types/database';
import { normalizeCategory } from '../utils/measurementSpec';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';

/**
 * Memformat angka menjadi format Rupiah baku (contoh: Rp 750.000).
 */
export function formatRupiah(nominal: number): string {
  const formatted = new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(nominal);
  return `Rp ${formatted}`;
}

/**
 * Mengambil seluruh produk berstatus 'aktif' beserta ukuran detailnya dari Firestore.
 */
export async function fetchActiveProductsFromFirestore(): Promise<ProductWithMeasurement[]> {
  const productsPath = COLLECTIONS.PRODUCTS;
  const measurementsPath = COLLECTIONS.PRODUCT_MEASUREMENTS;

  let productDocs: ProductDoc[] = [];
  try {
    const q = query(
      collection(db, productsPath),
      where('status_produk', '==', 'aktif')
    );
    const snapshot = await getDocs(q);
    productDocs = snapshot.docs.map((d) => d.data() as ProductDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, productsPath);
  }

  if (productDocs.length === 0) {
    return [];
  }

  const measurementMap = new Map<string, ProductMeasurementDoc>();
  try {
    const mSnapshot = await getDocs(collection(db, measurementsPath));
    mSnapshot.docs.forEach((d) => {
      const m = d.data() as ProductMeasurementDoc;
      measurementMap.set(m.id_produk, m);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, measurementsPath);
  }

  return productDocs
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((product) => ({
      ...product,
      kategori: normalizeCategory(product.kategori, product.id),
      measurement: measurementMap.get(product.id),
    }));
}

/**
 * Mengisi data contoh awal (3 akun, 12 produk aktif, 12 ukuran, 1 log aktivitas)
 * menggunakan otorisasi Google Admin yang sesuai aturan keamanan Firestore.
 */
export async function seedInitialDatabaseAsAdmin(): Promise<ProductWithMeasurement[]> {
  // Verifikasi akun Google Admin agar penulisan diizinkan oleh firestore.rules
  if (!auth.currentUser) {
    await signInWithPopup(auth, googleProvider);
  }

  const batch = writeBatch(db);

  for (const user of SEED_USERS) {
    batch.set(doc(db, COLLECTIONS.USERS, user.id), user);
  }

  for (const storeProfile of SEED_STORE_PROFILES) {
    batch.set(
      doc(db, COLLECTIONS.STORE_PROFILES, storeProfile.id),
      storeProfile
    );
  }

  for (const product of SEED_PRODUCTS) {
    batch.set(doc(db, COLLECTIONS.PRODUCTS, product.id), product);
  }

  for (const measurement of SEED_MEASUREMENTS) {
    batch.set(
      doc(db, COLLECTIONS.PRODUCT_MEASUREMENTS, measurement.id_produk),
      measurement
    );
  }

  batch.set(doc(db, COLLECTIONS.ACTIVITY_LOGS, 'log_seed_tahap_1'), {
    siapa: auth.currentUser?.email || 'admin',
    aksi: 'Inisialisasi 12 produk contoh dan 3 akun contoh Tahap 1',
    status_lama: '-',
    status_baru: 'aktif',
    waktu: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, COLLECTIONS.PRODUCTS);
  }

  return fetchActiveProductsFromFirestore();
}
