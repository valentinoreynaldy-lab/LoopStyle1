/**
 * Konfigurasi terpusat untuk aturan simulasi marketplace loopstyle.
 * Ubah angka di file ini bila ingin menyesuaikan tarif ongkir atau durasi reservasi.
 */

export const MARKETPLACE_CONFIG = {
  // Tarif tetap ongkir simulasi per penjual dalam Rupiah
  ONGKIR_PER_PENJUAL_RP: 15000,
  // Durasi reservasi stok barang tunggal di keranjang/checkout (menit)
  DURASI_RESERVASI_MENIT: 15,
  // Persentase komisi platform dari harga barang (16%, belum termasuk ongkir)
  PERSENTASE_KOMISI: 0.16,
} as const;

export const PAYMENT_METHODS = [
  {
    id: 'QRIS' as const,
    label: 'QRIS',
    description: 'Simulasi pembayaran instan dengan kode QR.',
  },
  {
    id: 'Virtual Account' as const,
    label: 'Virtual Account',
    description: 'Simulasi transfer melalui nomor Virtual Account bank.',
  },
  {
    id: 'E-Wallet' as const,
    label: 'E-Wallet',
    description: 'Simulasi pembayaran lewat dompet digital.',
  },
];
