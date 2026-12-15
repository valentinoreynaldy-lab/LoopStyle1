import { Timestamp } from 'firebase/firestore';

// --- Status Baku Aplikasi ---
export type StatusProduk =
  | 'menunggu_kurasi'
  | 'aktif'
  | 'direservasi'
  | 'terjual'
  | 'ditolak';

export type StatusPesanan =
  | 'menunggu_bayar'
  | 'dibayar'
  | 'dikirim'
  | 'diterima'
  | 'selesai'
  | 'dibatalkan'
  | 'sengketa'
  | 'refund';

export type StatusDana = 'ditahan' | 'dicairkan' | 'dikembalikan';

export type PeranPengguna = 'pembeli' | 'penjual' | 'admin';

export type StatusPenjual = 'nonaktif' | 'menunggu_verifikasi' | 'aktif';

export type TipeAkun = 'personal' | 'thrift_store';

// --- Nama Koleksi Firestore ---
export const COLLECTIONS = {
  USERS: 'users',
  STORE_PROFILES: 'store_profiles',
  PRODUCTS: 'products',
  PRODUCT_MEASUREMENTS: 'product_measurements',
  CARTS: 'carts',
  ORDERS: 'orders',
  ESCROW: 'escrow',
  SHIPMENTS: 'shipments',
  DISPUTES: 'disputes',
  MESSAGES: 'messages',
  RATINGS: 'ratings',
  ACTIVITY_LOGS: 'activity_logs',
  COINS: 'coins',
  COIN_HISTORY: 'coinHistory',
} as const;

// --- 12 Entitas Database ---
export interface UserDoc {
  id: string;
  nama: string;
  email: string;
  peran: PeranPengguna;
  status_penjual: StatusPenjual;
  rekening_simulasi: string;
  tipe_akun?: TipeAkun;
  nama_toko?: string;
}

export interface StoreProfileDoc {
  id: string;
  nama_tampilan: string;
  tipe_akun: TipeAkun;
  kota?: string;
  bio_singkat?: string;
}

export interface ProductDoc {
  id: string;
  id_penjual: string;
  judul: string;
  deskripsi: string;
  harga: number;
  kondisi: number; // Skala 1-10
  kategori: string;
  foto: string[];
  status_produk: StatusProduk;
  catatan_kurator?: string;
  alasan_tolak?: string;
  id_pereservasi?: string;
  reservasi_hingga?: Timestamp | null;
  id_order?: string;
}

export interface ProductMeasurementDoc {
  id_produk: string;
  dada_cm: number;
  panjang_cm: number;
  bahu_cm: number;
  catatan: string;
}

export interface CartDoc {
  id_pengguna: string;
  id_produk: string;
  waktu_reservasi: Timestamp;
}

export interface OrderDoc {
  id: string;
  id_pembeli: string;
  id_penjual: string;
  id_produk: string;
  harga: number;
  ongkir: number;
  komisi: number;
  status_pesanan: StatusPesanan;
  waktu_dibuat: Timestamp;
  nama_penerima?: string;
  alamat_pengiriman?: string;
  metode_pembayaran?: 'QRIS' | 'Virtual Account' | 'E-Wallet';
}

export interface EscrowDoc {
  id_order: string;
  jumlah: number;
  status_dana: StatusDana;
}

export type StatusSengketa =
  | 'menunggu_admin'
  | 'menunggu_retur'
  | 'retur_dikirim'
  | 'selesai_penjual'
  | 'selesai_refund';

export interface ShipmentDoc {
  id_order: string;
  kurir: string;
  nomor_resi: string;
  status_kirim: string;
  foto_sebelum_kirim?: string[];
  dikirim_pada?: Timestamp;
  diterima_pada?: Timestamp;
}

export interface DisputeDoc {
  id_order: string;
  alasan: string;
  foto_bukti: string[];
  keputusan_admin: string;
  status_sengketa?: StatusSengketa;
  tanggapan_penjual?: string;
  foto_pembelaan?: string[];
  kurir_retur?: string;
  resi_retur?: string;
}

export interface MessageDoc {
  id_pengirim: string;
  id_penerima: string;
  isi: string;
  id_produk: string;
  waktu?: Timestamp;
}

export interface RatingDoc {
  id_order: string;
  pemberi: string;
  penerima: string;
  skor: number;
  komentar: string;
}

export interface ActivityLogDoc {
  siapa: string;
  aksi: string;
  status_lama: string;
  status_baru: string;
  id_order?: string;
  id_produk?: string;
  judul_produk?: string;
  id_penjual?: string;
  alasan?: string;
  harga_lama?: number;
  harga_baru?: number;
  waktu: Timestamp;
}

export type SumberKoin =
  | 'pesanan_selesai'
  | 'ulasan'
  | 'check_in'
  | 'penukaran_checkout';

export interface CoinWalletDoc {
  id_pengguna: string;
  saldo: number;
  last_checkin_date?: string;
  diperbarui_pada: Timestamp;
}

export interface CoinHistoryDoc {
  id: string;
  id_pengguna: string;
  tipe: 'masuk' | 'keluar';
  jumlah: number;
  sumber: SumberKoin;
  keterangan: string;
  id_referensi?: string;
  waktu: Timestamp;
}

export interface ProductWithMeasurement extends ProductDoc {
  measurement?: ProductMeasurementDoc;
}
