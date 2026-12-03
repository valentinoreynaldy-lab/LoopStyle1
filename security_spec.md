# Spesifikasi Keamanan Firestore — loopstyle (Tahap 1)

## 1. Data Invariants
1. **users**: Hanya pemilik akun (`userId == request.auth.uid`) atau Admin terverifikasi yang dapat membaca dokumen pengguna karena mengandung PII (`email`, `rekening_simulasi`). Pengguna tidak dapat menaikkan peran dirinya menjadi `admin`.
2. **products**: Produk berstatus `aktif` boleh dibaca oleh publik (katalog toko). Penjual hanya dapat membuat produk dengan `id_penjual == request.auth.uid` dan status awal `menunggu_kurasi`, kecuali Admin yang melakukan kurasi atau seeding awal.
3. **product_measurements**: Berisi ukuran fisik (cm) tanpa PII; boleh dibaca publik, tetapi hanya pemilik produk atau Admin yang dapat membuat/mengubahnya.
4. **carts**: Hanya pemilik keranjang (`id_pengguna == request.auth.uid`) atau Admin yang boleh membaca/menulis item keranjang.
5. **orders / escrow / shipments / disputes**: Hanya pembeli terkait, penjual terkait, atau Admin yang berhak membaca; perubahan status escrow (`ditahan` -> `dicairkan`/`dikembalikan`) dan keputusan sengketa dikunci untuk Admin atau jalur transisi sah.
6. **messages**: Hanya pengirim atau penerima (atau Admin) yang boleh membaca pesan; pengirim wajib `id_pengirim == request.auth.uid`.
7. **ratings**: Pemberi rating wajib `pemberi == request.auth.uid`; skor harus antara `1` dan `5`.
8. **activity_logs**: Hanya Admin yang boleh membaca atau menghapus; penulisan wajib menyertakan `waktu == request.time`.

## 2. The "Dirty Dozen" Attack Payloads (Harus PERMISSION_DENIED)
1. **Unauthenticated PII Read**: Anon `get /users/user_pembeli_01` -> DENIED.
2. **Self-Privilege Escalation on Create**: Pembeli membuat `/users/{uid}` dengan `peran: 'admin'` -> DENIED.
3. **Shadow Field Injection**: Create `/products/{id}` dengan field tambahan `isFeatured: true` -> DENIED.
4. **ID Poisoning**: Create `/products/` dengan ID > 128 karakter atau mengandung `/` -> DENIED.
5. **Negative/Zero Price**: Create `/products/{id}` dengan `harga: -50000` -> DENIED.
6. **Invalid Status Enum**: Create `/products/{id}` dengan `status_produk: 'published'` (bukan status baku) -> DENIED.
7. **Seller Spoofing**: Pembeli A membuat `/products/{id}` dengan `id_penjual: 'penjual_B'` -> DENIED.
8. **Unbounded Array**: Create `/products/{id}` dengan `foto` berisi > 5 elemen -> DENIED.
9. **Rating Out of Range**: Create `/ratings/{id}` dengan `skor: 99` -> DENIED.
10. **Order Tampering**: Pembeli mengubah `komisi` atau `status_pesanan` langsung ke `selesai` tanpa Admin/aliran sah -> DENIED.
11. **Escrow Hijack**: Pengguna biasa mengubah `/escrow/{id}` `status_dana: 'dicairkan'` -> DENIED.
12. **Blanket List Scraping**: Anon `list /users` atau `list /orders` -> DENIED.
