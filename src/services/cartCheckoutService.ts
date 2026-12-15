import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
} from 'firebase/firestore';
import { MARKETPLACE_CONFIG } from '../config/marketplaceConfig';
import {
  CartDoc,
  CoinWalletDoc,
  COLLECTIONS,
  OrderDoc,
  ProductDoc,
  SumberKoin,
} from '../types/database';
import { sanitizeText } from '../utils/sanitize';
import {
  buildCoinRedemptionDescription,
  calculateCoinRedemption,
} from './coinService';
import {
  auth,
  db,
  FirestoreErrorInfo,
  handleFirestoreError,
  OperationType,
} from './firebase';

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

export interface CartItemWithProduct {
  cartId: string;
  cart: CartDoc;
  product: ProductDoc;
  expiresAtMs: number;
}

export interface FetchCartResult {
  items: CartItemWithProduct[];
  expiredTitles: string[];
}

export type MetodePembayaran = 'QRIS' | 'Virtual Account' | 'E-Wallet';

export interface CheckoutInput {
  buyerUid: string;
  items: CartItemWithProduct[];
  namaPenerima: string;
  alamatPengiriman: string;
  metodePembayaran: MetodePembayaran;
  useCoins?: boolean;
}

const RESERVATION_MS = MARKETPLACE_CONFIG.DURASI_RESERVASI_MENIT * 60 * 1000;

/**
 * Mereservasi produk berstok 1 secara atomik (runTransaction) selama 15 menit.
 * Mencegah dua pembeli mendapatkan barang yang sama secara bersamaan dan melarang beli produk sendiri.
 */
export async function reserveProductInCart(
  buyerUid: string,
  productId: string
): Promise<void> {
  const productRef = doc(db, COLLECTIONS.PRODUCTS, productId);
  const cartId = `${buyerUid}_${productId}`;
  const cartRef = doc(db, COLLECTIONS.CARTS, cartId);
  const logRef = doc(
    db,
    COLLECTIONS.ACTIVITY_LOGS,
    `log_res_${productId}_${Date.now()}`
  );

  try {
    await runTransaction(db, async (tx) => {
      const productSnap = await tx.get(productRef);
      if (!productSnap.exists()) {
        throw new Error('Produk tidak ditemukan.');
      }

      const product = productSnap.data() as ProductDoc;

      if (product.id_penjual === buyerUid) {
        throw new Error(
          'Anda tidak boleh membeli atau mereservasi produk milik Anda sendiri.'
        );
      }

      const nowMs = Date.now();
      const expiryMs = product.reservasi_hingga
        ? product.reservasi_hingga.toMillis()
        : 0;
      const isExpiredReservation =
        product.status_produk === 'direservasi' && expiryMs > 0 && expiryMs <= nowMs;

      if (product.status_produk === 'direservasi' && !isExpiredReservation) {
        if (product.id_pereservasi === buyerUid) {
          throw new Error('Produk ini sudah ada di keranjang Anda.');
        }
        throw new Error(
          'Maaf, produk ini sedang direservasi pembeli lain.'
        );
      }

      if (product.status_produk !== 'aktif' && !isExpiredReservation) {
        throw new Error(
          'Produk tidak tersedia untuk dibeli karena statusnya bukan aktif.'
        );
      }

      const nextExpiry = Timestamp.fromMillis(nowMs + RESERVATION_MS);

      tx.update(productRef, {
        status_produk: 'direservasi',
        id_pereservasi: buyerUid,
        reservasi_hingga: nextExpiry,
      });

      tx.set(cartRef, {
        id_pengguna: buyerUid,
        id_produk: productId,
        waktu_reservasi: serverTimestamp(),
      });

      tx.set(logRef, {
        siapa: buyerUid,
        aksi: `Reservasi produk ${product.judul} ke keranjang (15 menit)`.slice(
          0,
          200
        ),
        id_produk: productId,
        status_lama: product.status_produk,
        status_baru: 'direservasi',
        waktu: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !isFirestorePermissionOrTechnicalError(error)) {
      throw error;
    }
    logTechErrorAndThrowFriendly(
      error,
      OperationType.WRITE,
      `${COLLECTIONS.PRODUCTS}/${productId}`,
      'Terjadi kendala saat mereservasi produk. Silakan coba lagi.'
    );
  }
}

/**
 * Mereservasi 1 produk secara atomik selama 15 menit untuk alur "Beli Sekarang"
 * (langsung ke checkout tanpa menambahkan produk ke daftar keranjang).
 */
export async function reserveProductForDirectCheckout(
  buyerUid: string,
  productId: string
): Promise<CartItemWithProduct> {
  const productRef = doc(db, COLLECTIONS.PRODUCTS, productId);
  const logRef = doc(
    db,
    COLLECTIONS.ACTIVITY_LOGS,
    `log_buynow_${productId}_${Date.now()}`
  );

  let reservedItem: CartItemWithProduct | null = null;

  try {
    await runTransaction(db, async (tx) => {
      const productSnap = await tx.get(productRef);
      if (!productSnap.exists()) {
        throw new Error('Produk tidak ditemukan.');
      }

      const product = productSnap.data() as ProductDoc;

      if (product.id_penjual === buyerUid) {
        throw new Error(
          'Anda tidak boleh membeli atau mereservasi produk milik Anda sendiri.'
        );
      }

      const nowMs = Date.now();
      const expiryMs = product.reservasi_hingga
        ? product.reservasi_hingga.toMillis()
        : 0;
      const isExpiredReservation =
        product.status_produk === 'direservasi' &&
        expiryMs > 0 &&
        expiryMs <= nowMs;

      if (product.status_produk === 'direservasi' && !isExpiredReservation) {
        if (product.id_pereservasi !== buyerUid) {
          throw new Error(
            'Sedang dalam transaksi oleh pembeli lain.'
          );
        }
      } else if (product.status_produk !== 'aktif' && !isExpiredReservation) {
        throw new Error(
          'Produk tidak tersedia untuk dibeli karena statusnya bukan aktif.'
        );
      }

      const nextExpiryMs = nowMs + RESERVATION_MS;
      const nextExpiry = Timestamp.fromMillis(nextExpiryMs);

      tx.update(productRef, {
        status_produk: 'direservasi',
        id_pereservasi: buyerUid,
        reservasi_hingga: nextExpiry,
      });

      tx.set(logRef, {
        siapa: buyerUid,
        aksi: `Reservasi langsung Beli Sekarang: ${product.judul}`.slice(
          0,
          200
        ),
        id_produk: productId,
        status_lama: product.status_produk,
        status_baru: 'direservasi',
        waktu: serverTimestamp(),
      });

      reservedItem = {
        cartId: `${buyerUid}_${productId}`,
        cart: {
          id_pengguna: buyerUid,
          id_produk: productId,
          waktu_reservasi: Timestamp.now(),
        },
        product: {
          ...product,
          status_produk: 'direservasi',
          id_pereservasi: buyerUid,
          reservasi_hingga: nextExpiry,
        },
        expiresAtMs: nextExpiryMs,
      };
    });
  } catch (error) {
    if (error instanceof Error && !isFirestorePermissionOrTechnicalError(error)) {
      throw error;
    }
    logTechErrorAndThrowFriendly(
      error,
      OperationType.WRITE,
      `${COLLECTIONS.PRODUCTS}/${productId}`,
      'Terjadi kendala saat memulai pembelian produk. Silakan coba lagi.'
    );
  }

  if (!reservedItem) {
    throw new Error('Gagal memulai reservasi produk untuk checkout.');
  }

  return reservedItem;
}

/**
 * Menghapus item keranjang atau melepas reservasi kedaluwarsa secara atomik,
 * sehingga status produk kembali menjadi 'aktif' dan tercatat di activity_logs.
 */
export async function releaseCartReservation(
  buyerUid: string,
  productId: string,
  reasonLabel = 'Hapus item dari keranjang'
): Promise<void> {
  const productRef = doc(db, COLLECTIONS.PRODUCTS, productId);
  const cartRef = doc(db, COLLECTIONS.CARTS, `${buyerUid}_${productId}`);
  const logRef = doc(
    db,
    COLLECTIONS.ACTIVITY_LOGS,
    `log_rel_${productId}_${Date.now()}`
  );

  try {
    await runTransaction(db, async (tx) => {
      const productSnap = await tx.get(productRef);
      const cartSnap = await tx.get(cartRef);

      if (cartSnap.exists()) {
        tx.delete(cartRef);
      }

      if (!productSnap.exists()) return;
      const product = productSnap.data() as ProductDoc;

      const isHolder = product.id_pereservasi === buyerUid;
      const isExpired =
        product.reservasi_hingga &&
        product.reservasi_hingga.toMillis() <= Date.now();

      if (product.status_produk === 'direservasi' && (isHolder || isExpired)) {
        tx.update(productRef, {
          status_produk: 'aktif',
          id_pereservasi: '',
          reservasi_hingga: null,
        });

        tx.set(logRef, {
          siapa: buyerUid,
          aksi: sanitizeText(`${reasonLabel}: ${product.judul}`, 200),
          id_produk: productId,
          status_lama: 'direservasi',
          status_baru: 'aktif',
          waktu: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    logTechErrorAndThrowFriendly(
      error,
      OperationType.WRITE,
      `${COLLECTIONS.CARTS}/${buyerUid}_${productId}`,
      'Terjadi kendala saat memperbarui keranjang. Silakan coba lagi.'
    );
  }
}

/**
 * Mengambil isi keranjang milik pengguna sekaligus membersihkan item yang reservasinya sudah lewat 15 menit.
 */
export async function fetchAndCleanUserCart(
  buyerUid: string
): Promise<FetchCartResult> {
  let cartDocs: { id: string; data: CartDoc }[] = [];
  try {
    const q = query(
      collection(db, COLLECTIONS.CARTS),
      where('id_pengguna', '==', buyerUid)
    );
    const snap = await getDocs(q);
    cartDocs = snap.docs.map((d) => ({
      id: d.id,
      data: d.data() as CartDoc,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTIONS.CARTS);
  }

  const items: CartItemWithProduct[] = [];
  const expiredTitles: string[] = [];
  const nowMs = Date.now();

  for (const entry of cartDocs) {
    const prodSnap = await getDoc(
      doc(db, COLLECTIONS.PRODUCTS, entry.data.id_produk)
    );
    if (!prodSnap.exists()) {
      await deleteDoc(doc(db, COLLECTIONS.CARTS, entry.id)).catch(() => {});
      continue;
    }

    const product = prodSnap.data() as ProductDoc;
    const cartTimeMs = entry.data.waktu_reservasi
      ? entry.data.waktu_reservasi.toMillis()
      : nowMs;
    const productExpiryMs = product.reservasi_hingga
      ? product.reservasi_hingga.toMillis()
      : cartTimeMs + RESERVATION_MS;

    const isExpired =
      productExpiryMs <= nowMs ||
      product.status_produk !== 'direservasi' ||
      (product.id_pereservasi && product.id_pereservasi !== buyerUid);

    if (isExpired) {
      await releaseCartReservation(
        buyerUid,
        product.id,
        'Reservasi keranjang kedaluwarsa (15 menit)'
      );
      expiredTitles.push(product.judul);
      continue;
    }

    items.push({
      cartId: entry.id,
      cart: entry.data,
      product,
      expiresAtMs: productExpiryMs,
    });
  }

  return { items, expiredTitles };
}

/**
 * Menghitung ringkasan ongkir (tarif tetap Rp 15.000 per penjual unik).
 */
export function calculateCartTotals(items: CartItemWithProduct[]) {
  const subtotal = items.reduce((acc, item) => acc + item.product.harga, 0);
  const uniqueSellers = new Set(items.map((item) => item.product.id_penjual));
  const sellerCount = uniqueSellers.size;
  const shippingTotal =
    sellerCount * MARKETPLACE_CONFIG.ONGKIR_PER_PENJUAL_RP;

  return {
    subtotal,
    sellerCount,
    shippingTotal,
    grandTotal: subtotal + shippingTotal,
  };
}

/**
 * Checkout atomik: membuat pesanan berstatus 'menunggu_bayar' untuk setiap item di keranjang
 * sambil memastikan tidak ada dua pembeli yang bisa mendapatkan barang yang sama.
 */
export async function submitCheckoutAtomic(
  input: CheckoutInput
): Promise<OrderDoc[]> {
  const namaPenerima = sanitizeText(input.namaPenerima, 100);
  const alamatPengiriman = sanitizeText(input.alamatPengiriman, 400);

  if (namaPenerima.length < 2) {
    throw new Error('Nama penerima minimal 2 karakter.');
  }
  if (alamatPengiriman.length < 10) {
    throw new Error('Alamat pengiriman minimal 10 karakter.');
  }
  if (input.items.length === 0) {
    throw new Error('Keranjang kosong. Tambahkan produk terlebih dahulu.');
  }

  const createdOrders: OrderDoc[] = [];

  try {
    await runTransaction(db, async (tx) => {
      // 1. Baca semua produk dan keranjang terlebih dahulu di dalam transaksi
      const productRecords: {
        item: CartItemWithProduct;
        product: ProductDoc;
        hasCartDoc: boolean;
      }[] = [];

      for (const item of input.items) {
        const prodRef = doc(db, COLLECTIONS.PRODUCTS, item.product.id);
        const cartRef = doc(db, COLLECTIONS.CARTS, item.cartId);
        const prodSnap = await tx.get(prodRef);
        const cartSnap = await tx.get(cartRef);

        if (!prodSnap.exists()) {
          throw new Error(`Produk "${item.product.judul}" tidak ditemukan.`);
        }

        const product = prodSnap.data() as ProductDoc;
        if (product.id_penjual === input.buyerUid) {
          throw new Error(
            `Anda tidak boleh membeli produk milik sendiri (${product.judul}).`
          );
        }

        const nowMs = Date.now();
        const expiryMs = product.reservasi_hingga
          ? product.reservasi_hingga.toMillis()
          : 0;
        const isExpiredReservation =
          product.status_produk === 'direservasi' &&
          expiryMs > 0 &&
          expiryMs <= nowMs;
        const reservedByThisBuyer =
          product.status_produk === 'direservasi' &&
          product.id_pereservasi === input.buyerUid &&
          expiryMs > nowMs;

        if (
          !reservedByThisBuyer &&
          product.status_produk !== 'aktif' &&
          !isExpiredReservation
        ) {
          throw new Error(
            `Produk "${product.judul}" sudah direservasi pembeli lain atau tidak tersedia.`
          );
        }

        productRecords.push({
          item,
          product,
          hasCartDoc: cartSnap.exists(),
        });
      }

      let walletData: CoinWalletDoc | null = null;
      const walletRef = doc(db, COLLECTIONS.COINS, input.buyerUid);
      if (input.useCoins) {
        const walletSnap = await tx.get(walletRef);
        walletData = walletSnap.exists()
          ? (walletSnap.data() as CoinWalletDoc)
          : null;
      }

      const itemsSubtotal = productRecords.reduce(
        (sum, rec) => sum + rec.product.harga,
        0
      );
      const currentSaldo =
        walletData &&
        typeof walletData.saldo === 'number' &&
        Number.isFinite(walletData.saldo)
          ? Math.max(0, Math.floor(walletData.saldo))
          : 0;
      const coinRedemption = input.useCoins
        ? calculateCoinRedemption({
            balance: currentSaldo,
            itemSubtotal: itemsSubtotal,
          })
        : null;

      // 2. Dalam satu transaksi atomik: buat order, reservasi produk, hapus keranjang (jika ada), dan catat activity_logs
      const billedSellers = new Set<string>();
      const nextExpiry = Timestamp.fromMillis(Date.now() + RESERVATION_MS);

      for (const { item, product, hasCartDoc } of productRecords) {
        const orderId = `ord_${Date.now()}_${Math.random()
          .toString(36)
          .slice(2, 7)}`;

        const ongkir = billedSellers.has(product.id_penjual)
          ? 0
          : MARKETPLACE_CONFIG.ONGKIR_PER_PENJUAL_RP;
        billedSellers.add(product.id_penjual);

        const komisi = Math.round(
          product.harga * MARKETPLACE_CONFIG.PERSENTASE_KOMISI
        );

        const orderRef = doc(db, COLLECTIONS.ORDERS, orderId);
        const orderPayload = {
          id: orderId,
          id_pembeli: input.buyerUid,
          id_penjual: product.id_penjual,
          id_produk: product.id,
          harga: product.harga,
          ongkir,
          komisi,
          status_pesanan: 'menunggu_bayar' as const,
          waktu_dibuat: serverTimestamp(),
          nama_penerima: namaPenerima,
          alamat_pengiriman: alamatPengiriman,
          metode_pembayaran: input.metodePembayaran,
        };

        tx.set(orderRef, orderPayload);

        tx.update(doc(db, COLLECTIONS.PRODUCTS, product.id), {
          status_produk: 'direservasi',
          id_pereservasi: input.buyerUid,
          reservasi_hingga: nextExpiry,
        });

        if (hasCartDoc) {
          tx.delete(doc(db, COLLECTIONS.CARTS, item.cartId));
        }

        tx.set(
          doc(
            db,
            COLLECTIONS.ACTIVITY_LOGS,
            `log_chk_${orderId}`
          ),
          {
            siapa: input.buyerUid,
            aksi: sanitizeText(
              `Checkout pesanan ${orderId} (${product.judul})`,
              200
            ),
            id_order: orderId,
            id_produk: product.id,
            id_penjual: product.id_penjual,
            status_lama: product.status_produk,
            status_baru: 'menunggu_bayar',
            waktu: serverTimestamp(),
          }
        );

        createdOrders.push({
          ...orderPayload,
          waktu_dibuat: Timestamp.now(),
        });
      }

      if (
        coinRedemption &&
        coinRedemption.coinsUsed > 0 &&
        createdOrders.length > 0
      ) {
        const firstOrderId = createdOrders[0].id;
        const nextSaldo = Math.max(0, currentSaldo - coinRedemption.coinsUsed);
        const walletPayload: Record<string, unknown> = {
          id_pengguna: input.buyerUid,
          saldo: nextSaldo,
          diperbarui_pada: serverTimestamp(),
        };
        if (walletData?.last_checkin_date) {
          walletPayload.last_checkin_date = walletData.last_checkin_date;
        }
        tx.set(walletRef, walletPayload);

        const coinHistoryId = `${input.buyerUid}_redeem_${firstOrderId}`;
        tx.set(doc(db, COLLECTIONS.COIN_HISTORY, coinHistoryId), {
          id: coinHistoryId,
          id_pengguna: input.buyerUid,
          tipe: 'keluar',
          jumlah: coinRedemption.coinsUsed,
          sumber: 'penukaran_checkout' as SumberKoin,
          keterangan: buildCoinRedemptionDescription(
            coinRedemption.coinsUsed,
            coinRedemption.discountRp,
            firstOrderId
          ),
          id_referensi: firstOrderId,
          waktu: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (error instanceof Error && !isFirestorePermissionOrTechnicalError(error)) {
      throw error;
    }
    logTechErrorAndThrowFriendly(
      error,
      OperationType.WRITE,
      COLLECTIONS.ORDERS,
      'Terjadi kendala saat membuat pesanan. Silakan coba lagi.'
    );
  }

  return createdOrders;
}
