import {
  ProductDoc,
  ProductMeasurementDoc,
  StoreProfileDoc,
  UserDoc,
} from '../types/database';

// 3 Akun Contoh (1 pembeli, 1 penjual, 1 admin)
export const SEED_USERS: UserDoc[] = [
  {
    id: 'user_pembeli_01',
    nama: 'Nadia Kusuma',
    email: 'nadia.pembeli@contoh.loopstyle.id',
    peran: 'pembeli',
    status_penjual: 'nonaktif',
    rekening_simulasi: 'BCA-SIM-88011234',
    tipe_akun: 'personal',
    nama_toko: '',
  },
  {
    id: 'user_penjual_01',
    nama: 'Raka Pratama',
    email: 'raka.penjual@contoh.loopstyle.id',
    peran: 'penjual',
    status_penjual: 'aktif',
    rekening_simulasi: 'MANDIRI-SIM-99024567',
    tipe_akun: 'thrift_store',
    nama_toko: 'Lemari Vintage Raka',
  },
  {
    id: 'user_admin_01',
    nama: 'Kurator Utama loopstyle',
    email: 'janjimuking@gmail.com',
    peran: 'admin',
    status_penjual: 'nonaktif',
    rekening_simulasi: 'ESCROW-PLAT-000001',
    tipe_akun: 'thrift_store',
    nama_toko: 'Kurator loopstyle',
  },
];

export const SEED_STORE_PROFILES: StoreProfileDoc[] = [
  {
    id: 'user_pembeli_01',
    nama_tampilan: 'Nadia Kusuma',
    tipe_akun: 'personal',
  },
  {
    id: 'user_penjual_01',
    nama_tampilan: 'Lemari Vintage Raka',
    tipe_akun: 'thrift_store',
    kota: 'Bandung',
    bio_singkat: 'Kurasi outerwear, denim selvedge, dan koleksi vintage tahun 90-an.',
  },
  {
    id: 'user_admin_01',
    nama_tampilan: 'Kurator loopstyle',
    tipe_akun: 'thrift_store',
    kota: 'Jakarta',
    bio_singkat: 'Koleksi kurasi resmi dan verifikasi kualitas loopstyle.',
  },
];

// 12 Produk Fashion Thrift Contoh (status aktif, harga Rp 50.000 - Rp 800.000)
export const SEED_PRODUCTS: ProductDoc[] = [
  {
    id: 'prod_01',
    id_penjual: 'user_penjual_01',
    judul: 'Jaket Denim Selvedge Indigo Tahun 90-an',
    deskripsi:
      'Jaket trucker berbahan denim tebal dengan pudar alami di bagian lipatan lengan. Kancing kuningan masih kokoh dan jahitan rantai rapi.',
    harga: 650000,
    kondisi: 9,
    kategori: 'Luaran',
    foto: ['/src/assets/images/thrift_denim_jacket_1796263917172.jpg'],
    status_produk: 'aktif',
  },
  {
    id: 'prod_02',
    id_penjual: 'user_penjual_01',
    judul: 'Blazer Wol Herringbone Espresso',
    deskripsi:
      'Blazer potongan klasik dengan motif tenun tulang ikan (herringbone) hangat. Lapisan furing dalam masih utuh tanpa noda.',
    harga: 780000,
    kondisi: 9,
    kategori: 'Blazer',
    foto: ['/src/assets/images/thrift_wool_blazer_1796263917266.jpg'],
    status_produk: 'aktif',
  },
  {
    id: 'prod_03',
    id_penjual: 'user_penjual_01',
    judul: 'Tas Selempang Kulit Sapi Burgundy',
    deskripsi:
      'Tas satchel kulit asli dengan patina vintage alami dan gesper kuningan tua. Muat tablet 11 inci, tali bahu bisa diatur panjangnya.',
    harga: 800000,
    kondisi: 8,
    kategori: 'Aksesori',
    foto: ['/src/assets/images/thrift_leather_bag_1796263917081.jpg'],
    status_produk: 'aktif',
  },
  {
    id: 'prod_04',
    id_penjual: 'user_penjual_01',
    judul: 'Kardigan Rajut Cable-Knit Oatmeal',
    deskripsi:
      'Kardigan rajut tebal warna gandum dengan kancing motif tempurung. Hangat, empuk, dan nyaman untuk lapisan harian.',
    harga: 320000,
    kondisi: 9,
    kategori: 'Rajutan',
    foto: ['/src/assets/images/thrift_knit_cardigan_1796263917591.jpg'],
    status_produk: 'aktif',
  },
  {
    id: 'prod_05',
    id_penjual: 'user_penjual_01',
    judul: 'Kemeja Sutra Gading Potongan Santai',
    deskripsi:
      'Blus kemeja berbahan campuran sutra lembut dengan kilau matte halus. Cocok untuk tampilan formal maupun kasual.',
    harga: 275000,
    kondisi: 8,
    kategori: 'Atasan',
    foto: ['/src/assets/images/thrift_silk_blouse_1796263916644.jpg'],
    status_produk: 'aktif',
  },
  {
    id: 'prod_06',
    id_penjual: 'user_penjual_01',
    judul: 'Mantel Trench Gabardine Khaki',
    deskripsi:
      'Mantel panjang anti-gerimis ringan dengan sabuk pinggang asli lengkap. Kancing tanduk utuh dan kerah rapi.',
    harga: 740000,
    kondisi: 9,
    kategori: 'Luaran',
    foto: ['svg:trench'],
    status_produk: 'aktif',
  },
  {
    id: 'prod_07',
    id_penjual: 'user_penjual_01',
    judul: 'Celana Bahan Lipit High-Waist Cokelat Tua',
    deskripsi:
      'Celana panjang potongan lebar (wide-leg) berbahan wol ringan dengan dua lipatan depan. Resleting YKK lancar.',
    harga: 240000,
    kondisi: 8,
    kategori: 'Bawahan',
    foto: ['svg:trousers'],
    status_produk: 'aktif',
  },
  {
    id: 'prod_08',
    id_penjual: 'user_penjual_01',
    judul: 'Gaun Midi Linen Kerah Persegi Zaitun',
    deskripsi:
      'Gaun midi bahan linen bernapas sejuk dengan saku tersembunyi di sisi kanan dan kiri. Warna zaitun lembut tetap cerah.',
    harga: 290000,
    kondisi: 9,
    kategori: 'Gaun',
    foto: ['svg:dress'],
    status_produk: 'aktif',
  },
  {
    id: 'prod_09',
    id_penjual: 'user_penjual_01',
    judul: 'Sweter Polo Rajut Halus Merona',
    deskripsi:
      'Sweter rajut tipis lengan panjang dengan kerah polo tiga kancing. Tidak berbulu (no pilling) dan sangat terawat.',
    harga: 165000,
    kondisi: 8,
    kategori: 'Rajutan',
    foto: ['svg:sweater'],
    status_produk: 'aktif',
  },
  {
    id: 'prod_10',
    id_penjual: 'user_penjual_01',
    judul: 'Rompi Kerja Kanvas Katun Arang',
    deskripsi:
      'Rompi utilitas bahan kanvas tebal dengan empat saku fungsional di bagian depan. Jahitan ganda sangat kuat.',
    harga: 195000,
    kondisi: 8,
    kategori: 'Luaran',
    foto: ['svg:vest'],
    status_produk: 'aktif',
  },
  {
    id: 'prod_11',
    id_penjual: 'user_penjual_01',
    judul: 'Sepatu Penny Loafer Kulit Hitam Klasik',
    deskripsi:
      'Loafer kulit model klasik ukuran EU 40 (insole 25,5 cm). Sol karet masih tebal 85%, sudah dibersihkan dan diberi pelembap kulit.',
    harga: 480000,
    kondisi: 8,
    kategori: 'Alas Kaki',
    foto: ['svg:loafers'],
    status_produk: 'aktif',
  },
  {
    id: 'prod_12',
    id_penjual: 'user_penjual_01',
    judul: 'Syal Sutra Motif Geometris Vintage',
    deskripsi:
      'Syal persegi bahan sutra ringan dengan tepi jahitan tangan (hand-rolled edge). Cocok untuk aksesori leher atau tas.',
    harga: 50000,
    kondisi: 9,
    kategori: 'Aksesori',
    foto: ['svg:scarf'],
    status_produk: 'aktif',
  },
];

// 12 Ukuran Detail dalam CM & Catatan Kondisi untuk masing-masing produk
export const SEED_MEASUREMENTS: ProductMeasurementDoc[] = [
  {
    id_produk: 'prod_01',
    dada_cm: 112,
    panjang_cm: 64,
    bahu_cm: 48,
    catatan: 'Setara ukuran M-L. Ada pudar alami di siku, bebas robek atau noda.',
  },
  {
    id_produk: 'prod_02',
    dada_cm: 108,
    panjang_cm: 74,
    bahu_cm: 45,
    catatan: 'Setara ukuran L ramping. Semua kancing asli lengkap, sudah dry-clean.',
  },
  {
    id_produk: 'prod_03',
    dada_cm: 30,
    panjang_cm: 22,
    bahu_cm: 9,
    catatan: 'Dimensi tas: Lebar 30 cm, Tinggi 22 cm, Tebal 9 cm. Patina kulit halus di bagian tutup.',
  },
  {
    id_produk: 'prod_04',
    dada_cm: 116,
    panjang_cm: 66,
    bahu_cm: 50,
    catatan: 'Potongan agak longgar (relaxed fit). Rajutan rapat, tidak melar.',
  },
  {
    id_produk: 'prod_05',
    dada_cm: 104,
    panjang_cm: 68,
    bahu_cm: 42,
    catatan: 'Setara ukuran M. Ada goresan sangat samar di ujung manset kiri, tidak terlihat saat dipakai.',
  },
  {
    id_produk: 'prod_06',
    dada_cm: 114,
    panjang_cm: 106,
    bahu_cm: 46,
    catatan: 'Panjang selutut. Sabuk pinggang dan gesper lengan lengkap.',
  },
  {
    id_produk: 'prod_07',
    dada_cm: 76,
    panjang_cm: 101,
    bahu_cm: 32,
    catatan: 'Lingkar pinggang 76 cm, panjang 101 cm, lebar paha 32 cm. Lipatan rapi.',
  },
  {
    id_produk: 'prod_08',
    dada_cm: 98,
    panjang_cm: 112,
    bahu_cm: 38,
    catatan: 'Setara ukuran S-M. Tali serut belakang berfungsi normal, kain sejuk.',
  },
  {
    id_produk: 'prod_09',
    dada_cm: 102,
    panjang_cm: 63,
    bahu_cm: 43,
    catatan: 'Setara ukuran M. Tekstur benang masih halus tanpa serat keluar.',
  },
  {
    id_produk: 'prod_10',
    dada_cm: 110,
    panjang_cm: 62,
    bahu_cm: 42,
    catatan: 'Cocok dipakai di atas kaus atau kemeja. Warna arang sedikit pudar merata.',
  },
  {
    id_produk: 'prod_11',
    dada_cm: 25,
    panjang_cm: 27,
    bahu_cm: 10,
    catatan: 'Insole 25,5 cm (EU 40), panjang luar 27 cm, lebar sol 10 cm. Lipatan pemakaian wajar di punggung kaki.',
  },
  {
    id_produk: 'prod_12',
    dada_cm: 65,
    panjang_cm: 65,
    bahu_cm: 0,
    catatan: 'Ukuran persegi 65 x 65 cm. Tepi jahitan tangan utuh, bebas tarikan benang.',
  },
];
