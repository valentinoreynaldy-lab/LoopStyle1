import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  COLLECTIONS,
  ProductDoc,
  ProductMeasurementDoc,
  ProductWithMeasurement,
  RatingDoc,
  StoreProfileDoc,
  TipeAkun,
  UserDoc,
} from '../types/database';
import { sanitizeText } from '../utils/sanitize';
import { db } from './firebase';

export type SellerAccreditationTier = 'baru' | 'aktif' | 'andal' | 'terpercaya';

export interface SellerAccreditationInfo {
  tier: SellerAccreditationTier;
  label: string;
  description: string;
}

export interface SellerCardMeta {
  sellerId: string;
  displayName: string;
  tipeAkun: TipeAkun;
  kota?: string;
  bioSingkat?: string;
  average: number;
  count: number;
  accreditation: SellerAccreditationInfo;
}

export interface SellerFullProfile extends SellerCardMeta {
  reviews: RatingDoc[];
  activeProducts: ProductWithMeasurement[];
}

export function computeSellerAccreditation(
  average: number,
  count: number
): SellerAccreditationInfo {
  if (count <= 0) {
    return {
      tier: 'baru',
      label: 'Penjual Baru',
      description:
        'Penjual baru tanpa ulasan pesanan selesai, namun setiap produknya tetap lolos kurasi loopstyle.',
    };
  }
  if (count >= 5 && average >= 4.7) {
    return {
      tier: 'terpercaya',
      label: 'Penjual Terpercaya',
      description:
        'Minimal 5 transaksi selesai dengan rata-rata penilaian pembeli ≥ 4,7 dari 5 bintang.',
    };
  }
  if (count >= 3 && average >= 4.3) {
    return {
      tier: 'andal',
      label: 'Penjual Andal',
      description:
        'Minimal 3 transaksi selesai dengan rata-rata penilaian pembeli ≥ 4,3 dari 5 bintang.',
    };
  }
  return {
    tier: 'aktif',
    label: 'Penjual Aktif',
    description:
      'Telah menyelesaikan pesanan dan menerima ulasan langsung dari pembeli terverifikasi.',
  };
}

export function resolveStoreDisplayName(
  user: Pick<UserDoc, 'nama' | 'tipe_akun' | 'nama_toko'>
): string {
  const cleanStore = user.nama_toko ? sanitizeText(user.nama_toko, 80) : '';
  if (user.tipe_akun === 'thrift_store' && cleanStore.length >= 2) {
    return cleanStore;
  }
  const cleanName = sanitizeText(user.nama, 100);
  return cleanName.length >= 2 ? cleanName : 'Penjual loopstyle';
}

export function buildFallbackSellerName(sellerId: string): string {
  if (sellerId === 'user_penjual_01') return 'Lemari Vintage Raka';
  if (sellerId === 'user_admin_01') return 'Kurator loopstyle';
  return 'Penjual Terkurasi';
}

/**
 * Menyelaraskan dokumen publik non-PII di `store_profiles/{uid}` dari profil akun.
 */
export async function syncStoreProfileFromUser(
  user: UserDoc,
  extras?: { kota?: string; bio_singkat?: string }
): Promise<StoreProfileDoc> {
  const profileRef = doc(db, COLLECTIONS.STORE_PROFILES, user.id);
  let existingProfile: StoreProfileDoc | null = null;
  try {
    const snap = await getDoc(profileRef);
    if (snap.exists()) {
      existingProfile = snap.data() as StoreProfileDoc;
    }
  } catch {
    // Abaikan jika belum ada
  }

  const tipeAkun: TipeAkun =
    user.tipe_akun === 'thrift_store' ? 'thrift_store' : 'personal';
  const displayName = resolveStoreDisplayName(user);
  const rawKota =
    extras?.kota !== undefined ? extras.kota : existingProfile?.kota || '';
  const rawBio =
    extras?.bio_singkat !== undefined
      ? extras.bio_singkat
      : existingProfile?.bio_singkat || '';

  const cleanKota = sanitizeText(rawKota, 60);
  const cleanBio = sanitizeText(rawBio, 200);

  const payload: StoreProfileDoc = {
    id: user.id,
    nama_tampilan: displayName.slice(0, 100),
    tipe_akun: tipeAkun,
    ...(cleanKota ? { kota: cleanKota } : {}),
    ...(cleanBio ? { bio_singkat: cleanBio } : {}),
  };

  await setDoc(profileRef, payload);
  return payload;
}

/**
 * Mengambil direktori ringkas semua penjual (`store_profiles` + agregat `ratings`)
 * untuk ditampilkan pada kartu produk dan detail produk.
 */
export async function fetchAllSellerDirectory(): Promise<
  Map<string, SellerCardMeta>
> {
  const [profileRes, ratingRes] = await Promise.all([
    getDocs(collection(db, COLLECTIONS.STORE_PROFILES)).catch(() => null),
    getDocs(collection(db, COLLECTIONS.RATINGS)).catch(() => null),
  ]);

  const profileMap = new Map<string, StoreProfileDoc>();
  if (profileRes) {
    profileRes.docs.forEach((d) => {
      const p = d.data() as StoreProfileDoc;
      profileMap.set(p.id, p);
    });
  }

  const ratingsBySeller = new Map<string, RatingDoc[]>();
  if (ratingRes) {
    ratingRes.docs.forEach((d) => {
      const r = d.data() as RatingDoc;
      const list = ratingsBySeller.get(r.penerima) || [];
      list.push(r);
      ratingsBySeller.set(r.penerima, list);
    });
  }

  const allSellerIds = new Set<string>([
    ...profileMap.keys(),
    ...ratingsBySeller.keys(),
  ]);

  const result = new Map<string, SellerCardMeta>();
  allSellerIds.forEach((sellerId) => {
    const profile = profileMap.get(sellerId);
    const reviews = ratingsBySeller.get(sellerId) || [];
    const count = reviews.length;
    const sum = reviews.reduce((acc, r) => acc + (Number(r.skor) || 0), 0);
    const average = count > 0 ? Math.round((sum / count) * 10) / 10 : 0;

    result.set(sellerId, {
      sellerId,
      displayName: profile?.nama_tampilan || buildFallbackSellerName(sellerId),
      tipeAkun:
        profile?.tipe_akun ||
        (sellerId === 'user_penjual_01' ? 'thrift_store' : 'personal'),
      kota: profile?.kota,
      bioSingkat: profile?.bio_singkat,
      average,
      count,
      accreditation: computeSellerAccreditation(average, count),
    });
  });

  return result;
}

export function getSellerMetaFromDirectory(
  directory: Map<string, SellerCardMeta>,
  sellerId: string
): SellerCardMeta {
  const existing = directory.get(sellerId);
  if (existing) return existing;
  return {
    sellerId,
    displayName: buildFallbackSellerName(sellerId),
    tipeAkun: sellerId === 'user_penjual_01' ? 'thrift_store' : 'personal',
    average: 0,
    count: 0,
    accreditation: computeSellerAccreditation(0, 0),
  };
}

/**
 * Mengambil profil lengkap penjual (toko/user, akreditasi, ulasan, dan produk aktif lainnya).
 */
export async function fetchSellerFullProfile(
  sellerId: string
): Promise<SellerFullProfile> {
  const [profileSnap, ratingSnap, productsSnap, measurementsSnap] =
    await Promise.all([
      getDoc(doc(db, COLLECTIONS.STORE_PROFILES, sellerId)).catch(() => null),
      getDocs(
        query(
          collection(db, COLLECTIONS.RATINGS),
          where('penerima', '==', sellerId)
        )
      ).catch(() => null),
      getDocs(
        query(
          collection(db, COLLECTIONS.PRODUCTS),
          where('id_penjual', '==', sellerId),
          where('status_produk', '==', 'aktif')
        )
      ).catch(() => null),
      getDocs(collection(db, COLLECTIONS.PRODUCT_MEASUREMENTS)).catch(
        () => null
      ),
    ]);

  const profile =
    profileSnap && profileSnap.exists()
      ? (profileSnap.data() as StoreProfileDoc)
      : null;

  const reviews: RatingDoc[] = ratingSnap
    ? ratingSnap.docs.map((d) => d.data() as RatingDoc)
    : [];

  const count = reviews.length;
  const sum = reviews.reduce((acc, r) => acc + (Number(r.skor) || 0), 0);
  const average = count > 0 ? Math.round((sum / count) * 10) / 10 : 0;

  const measurementMap = new Map<string, ProductMeasurementDoc>();
  if (measurementsSnap) {
    measurementsSnap.docs.forEach((d) => {
      const m = d.data() as ProductMeasurementDoc;
      measurementMap.set(m.id_produk, m);
    });
  }

  const activeProducts: ProductWithMeasurement[] = productsSnap
    ? productsSnap.docs.map((d) => {
        const prod = d.data() as ProductDoc;
        return {
          ...prod,
          measurement: measurementMap.get(prod.id),
        };
      })
    : [];

  return {
    sellerId,
    displayName: profile?.nama_tampilan || buildFallbackSellerName(sellerId),
    tipeAkun:
      profile?.tipe_akun ||
      (sellerId === 'user_penjual_01' ? 'thrift_store' : 'personal'),
    kota: profile?.kota,
    bioSingkat: profile?.bio_singkat,
    average,
    count,
    accreditation: computeSellerAccreditation(average, count),
    reviews,
    activeProducts: activeProducts.sort((a, b) => a.id.localeCompare(b.id)),
  };
}
