import { collection, getDocs } from 'firebase/firestore';
import { MARKETPLACE_CONFIG } from '../config/marketplaceConfig';
import {
  COLLECTIONS,
  EscrowDoc,
  OrderDoc,
  ProductDoc,
  StatusPesanan,
  UserDoc,
} from '../types/database';
import { db, handleFirestoreError, OperationType } from './firebase';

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
  totalTagihan: number;
  komisiHitung: number;
  createdAtMs: number;
}

export interface AdminOrdersOverview {
  orders: AdminEnrichedOrder[];
  countsByStatus: Record<StatusPesanan, number>;
  totalHeldEscrowAmount: number;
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

/**
 * Mengambil seluruh data pesanan beserta informasi produk, pembeli, penjual,
 * dan escrow secara read-only khusus untuk Admin.
 */
export async function fetchAdminOrdersOverview(): Promise<AdminOrdersOverview> {
  let rawOrders: OrderDoc[] = [];
  let rawEscrows: EscrowDoc[] = [];
  let rawUsers: UserDoc[] = [];
  let rawProducts: ProductDoc[] = [];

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

  const enriched: AdminEnrichedOrder[] = rawOrders
    .map((order) => {
      if (order.status_pesanan in countsByStatus) {
        countsByStatus[order.status_pesanan] += 1;
      }

      const buyer = userMap.get(order.id_pembeli);
      const seller = userMap.get(order.id_penjual);
      const product = productMap.get(order.id_produk);
      const escrow = escrowMap.get(order.id) || null;
      const komisiHitung = Math.round(
        order.harga * MARKETPLACE_CONFIG.PERSENTASE_KOMISI
      );

      return {
        order,
        productTitle: product?.judul || `Produk (${order.id_produk})`,
        buyerName:
          buyer?.nama || order.nama_penerima || order.id_pembeli,
        buyerContact: buyer?.email || '-',
        sellerName: seller?.nama || order.id_penjual,
        escrow,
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
  };
}
