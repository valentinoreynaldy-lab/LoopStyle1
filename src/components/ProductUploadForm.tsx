import React, { useEffect, useState } from 'react';
import { Upload, X } from 'lucide-react';
import {
  createProductForCuration,
  updateProductBySellerOrAdmin,
} from '../services/productService';
import { ProductWithMeasurement } from '../types/database';
import {
  ALLOWED_CATEGORIES,
  MAX_PHOTO_COUNT,
  validateAndCompressImage,
} from '../utils/sanitize';
import { ProductVisual } from './ProductVisual';

interface ProductUploadFormProps {
  sellerId: string;
  isAdmin?: boolean;
  initialProduct?: ProductWithMeasurement | null;
  onCreated: (created: ProductWithMeasurement) => void;
  onUpdated?: (updated: ProductWithMeasurement) => void;
  onCancelEdit?: () => void;
}

/**
 * Form unggah sekaligus edit produk khusus penjual dengan validasi foto JPG/PNG
 * (maks 2 MB, maks 5 foto, minimal 1 foto tersisa) dan isian tabel ukuran dalam cm.
 */
export const ProductUploadForm: React.FC<ProductUploadFormProps> = ({
  sellerId,
  isAdmin = false,
  initialProduct = null,
  onCreated,
  onUpdated,
  onCancelEdit,
}) => {
  const isEditMode = Boolean(initialProduct);

  const [judul, setJudul] = useState(initialProduct?.judul ?? '');
  const [kategori, setKategori] = useState<string>(
    initialProduct?.kategori ?? ALLOWED_CATEGORIES[0]
  );
  const [harga, setHarga] = useState(
    initialProduct ? String(initialProduct.harga) : ''
  );
  const [kondisi, setKondisi] = useState(
    initialProduct ? String(initialProduct.kondisi) : '8'
  );
  const [deskripsi, setDeskripsi] = useState(initialProduct?.deskripsi ?? '');
  const [dadaCm, setDadaCm] = useState(
    initialProduct?.measurement ? String(initialProduct.measurement.dada_cm) : ''
  );
  const [panjangCm, setPanjangCm] = useState(
    initialProduct?.measurement
      ? String(initialProduct.measurement.panjang_cm)
      : ''
  );
  const [bahuCm, setBahuCm] = useState(
    initialProduct?.measurement ? String(initialProduct.measurement.bahu_cm) : ''
  );
  const [catatanUkuran, setCatatanUkuran] = useState(
    initialProduct?.measurement?.catatan ?? ''
  );
  const [photos, setPhotos] = useState<string[]>(
    initialProduct ? [...initialProduct.foto] : []
  );

  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (initialProduct) {
      setJudul(initialProduct.judul);
      setKategori(initialProduct.kategori);
      setHarga(String(initialProduct.harga));
      setKondisi(String(initialProduct.kondisi));
      setDeskripsi(initialProduct.deskripsi);
      setDadaCm(
        initialProduct.measurement
          ? String(initialProduct.measurement.dada_cm)
          : ''
      );
      setPanjangCm(
        initialProduct.measurement
          ? String(initialProduct.measurement.panjang_cm)
          : ''
      );
      setBahuCm(
        initialProduct.measurement
          ? String(initialProduct.measurement.bahu_cm)
          : ''
      );
      setCatatanUkuran(initialProduct.measurement?.catatan ?? '');
      setPhotos([...initialProduct.foto]);
    } else {
      setJudul('');
      setKategori(ALLOWED_CATEGORIES[0]);
      setHarga('');
      setKondisi('8');
      setDeskripsi('');
      setDadaCm('');
      setPanjangCm('');
      setBahuCm('');
      setCatatanUkuran('');
      setPhotos([]);
    }
  }, [initialProduct]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    setErrorMsg(null);
    setSuccessMsg(null);

    const files = Array.from(fileList);
    if (photos.length + files.length > MAX_PHOTO_COUNT) {
      setErrorMsg(
        `Maksimal ${MAX_PHOTO_COUNT} foto per produk. Hapus sebagian foto terlebih dahulu.`
      );
      e.target.value = '';
      return;
    }

    setProcessingPhoto(true);
    try {
      const nextPhotos: string[] = [];
      for (const file of files) {
        const compressed = await validateAndCompressImage(file);
        nextPhotos.push(compressed);
      }
      setPhotos((prev) => [...prev, ...nextPhotos]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'File foto tidak memenuhi syarat.'
      );
    } finally {
      setProcessingPhoto(false);
      e.target.value = '';
    }
  };

  const removePhoto = (index: number) => {
    setErrorMsg(null);
    if (isEditMode && photos.length <= 1) {
      setErrorMsg(
        'Minimal 1 foto harus tersisa pada produk. Tambahkan foto lain terlebih dahulu jika ingin mengganti foto ini.'
      );
      return;
    }
    setPhotos((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const parsedPrice = Number(harga);
    const parsedCondition = Number(kondisi);
    const parsedChest = Number(dadaCm);
    const parsedLength = Number(panjangCm);
    const parsedShoulder = bahuCm === '' ? 0 : Number(bahuCm);

    setSubmitting(true);
    try {
      if (isEditMode && initialProduct) {
        const updated = await updateProductBySellerOrAdmin({
          actorUid: sellerId,
          isAdmin,
          productId: initialProduct.id,
          judul,
          deskripsi,
          harga: parsedPrice,
          kondisi: parsedCondition,
          kategori,
          foto: photos,
          dada_cm: parsedChest,
          panjang_cm: parsedLength,
          bahu_cm: parsedShoulder,
          catatan: catatanUkuran,
        });
        setSuccessMsg(
          initialProduct.status_produk === 'ditolak'
            ? `Perubahan "${updated.judul}" disimpan dan status kembali menjadi menunggu_kurasi.`
            : `Perubahan produk "${updated.judul}" berhasil disimpan.`
        );
        if (onUpdated) {
          onUpdated(updated);
        }
      } else {
        const created = await createProductForCuration({
          idPenjual: sellerId,
          judul,
          deskripsi,
          harga: parsedPrice,
          kondisi: parsedCondition,
          kategori,
          foto: photos,
          dada_cm: parsedChest,
          panjang_cm: parsedLength,
          bahu_cm: parsedShoulder,
          catatan: catatanUkuran,
        });

        setJudul('');
        setHarga('');
        setKondisi('8');
        setDeskripsi('');
        setDadaCm('');
        setPanjangCm('');
        setBahuCm('');
        setCatatanUkuran('');
        setPhotos([]);
        setSuccessMsg(
          `Produk "${created.judul}" berhasil dikirim dengan status menunggu_kurasi.`
        );
        onCreated(created);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isEditMode
            ? 'Gagal menyimpan perubahan produk.'
            : 'Gagal mengunggah produk.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="border border-[#E2D8C8] bg-[#FAF6EE] p-6 sm:p-8 space-y-6"
    >
      <div className="space-y-1">
        <h2 className="font-display text-2xl text-[#2C2623]">
          {isEditMode ? 'Edit Produk' : 'Upload Produk Baru'}
        </h2>
        <p className="text-sm text-[#615751]">
          {isEditMode && initialProduct ? (
            initialProduct.status_produk === 'ditolak' ? (
              <>
                Produk ini sebelumnya berstatus{' '}
                <span className="font-medium text-[#8B1E24]">ditolak</span>.
                Setelah perubahan disimpan, status otomatis kembali menjadi{' '}
                <span className="font-medium text-[#2C2623]">
                  menunggu_kurasi
                </span>{' '}
                untuk diperiksa ulang kurator.
              </>
            ) : (
              <>
                Perbarui data produk tanpa perlu mengunggah ulang foto lama.
                Status produk tetap{' '}
                <span className="font-medium text-[#2C2623]">
                  {initialProduct.status_produk}
                </span>
                .
              </>
            )
          ) : (
            <>
              Produk yang diunggah otomatis berstatus{' '}
              <span className="font-medium text-[#2C2623]">
                menunggu_kurasi
              </span>{' '}
              dan akan tampil di katalog setelah disetujui Admin.
            </>
          )}
        </p>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="border border-[#8B1E24] bg-[#F5F0E6] p-3.5 text-sm text-[#8B1E24]"
        >
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="border border-[#2C2623] bg-[#F5F0E6] p-3.5 text-sm text-[#2C2623]">
          {successMsg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5 md:col-span-2">
          <label
            htmlFor="up-judul"
            className="block text-xs font-medium text-[#2C2623]"
          >
            Judul Produk
          </label>
          <input
            id="up-judul"
            type="text"
            required
            minLength={3}
            maxLength={120}
            value={judul}
            onChange={(e) => setJudul(e.target.value)}
            placeholder="Contoh: Jaket Korduroi Cokelat Tahun 90-an"
            className="w-full px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="up-kategori"
            className="block text-xs font-medium text-[#2C2623]"
          >
            Kategori
          </label>
          <select
            id="up-kategori"
            value={kategori}
            onChange={(e) => setKategori(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
          >
            {ALLOWED_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label
              htmlFor="up-harga"
              className="block text-xs font-medium text-[#2C2623]"
            >
              Harga (Rp)
            </label>
            <input
              id="up-harga"
              type="number"
              required
              min={1}
              max={50000000}
              step={1}
              value={harga}
              onChange={(e) => setHarga(e.target.value)}
              placeholder="250000"
              className="w-full px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] tabular-nums focus:outline-none focus:border-[#8B1E24]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="up-kondisi"
              className="block text-xs font-medium text-[#2C2623]"
            >
              Kondisi (1–10)
            </label>
            <input
              id="up-kondisi"
              type="number"
              required
              min={1}
              max={10}
              value={kondisi}
              onChange={(e) => setKondisi(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] tabular-nums focus:outline-none focus:border-[#8B1E24]"
            />
          </div>
        </div>

        <div className="space-y-1.5 md:col-span-2">
          <label
            htmlFor="up-deskripsi"
            className="block text-xs font-medium text-[#2C2623]"
          >
            Deskripsi Kondisi & Bahan
          </label>
          <textarea
            id="up-deskripsi"
            required
            minLength={5}
            maxLength={1000}
            rows={3}
            value={deskripsi}
            onChange={(e) => setDeskripsi(e.target.value)}
            placeholder="Jelaskan bahan, detail jahitan, dan kekurangan kecil bila ada."
            className="w-full px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
          />
        </div>
      </div>

      {/* Upload / Kelola Foto JPG/PNG */}
      <div className="border-t border-[#E2D8C8] pt-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#2C2623]">
              Foto Produk ({photos.length}/{MAX_PHOTO_COUNT})
            </h3>
            <p className="text-xs text-[#615751]">
              Format wajib JPG atau PNG, maksimal 2 MB per foto, maksimal 5
              foto, dan minimal 1 foto tersisa.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border border-[#2C2623] text-[#2C2623] hover:bg-[#2C2623] hover:text-[#F5F0E6] transition-colors cursor-pointer whitespace-nowrap shrink-0">
            <Upload className="w-3.5 h-3.5" />
            <span>
              {processingPhoto
                ? 'Memvalidasi...'
                : isEditMode
                  ? 'Tambah Foto JPG/PNG'
                  : 'Pilih Foto JPG/PNG'}
            </span>
            <input
              type="file"
              accept=".jpg,.jpeg,.png,image/jpeg,image/png"
              multiple
              disabled={processingPhoto || photos.length >= MAX_PHOTO_COUNT}
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
        </div>

        {photos.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {photos.map((src, idx) => (
              <div
                key={`${idx}_${src.slice(0, 24)}`}
                className="relative border border-[#E2D8C8] bg-[#EDE5D7] overflow-hidden"
              >
                <ProductVisual
                  foto={src}
                  judul={`Pratinjau foto ${idx + 1}`}
                  kategori={kategori}
                />
                <button
                  type="button"
                  aria-label={`Hapus foto ${idx + 1}`}
                  onClick={() => removePhoto(idx)}
                  className="absolute top-1.5 right-1.5 w-6 h-6 bg-[#2C2623]/80 text-[#F5F0E6] flex items-center justify-center hover:bg-[#8B1E24] transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Tabel Ukuran Aktual (cm) */}
      <div className="border-t border-[#E2D8C8] pt-5 space-y-4">
        <h3 className="text-sm font-semibold text-[#2C2623]">
          Tabel Ukuran Aktual (cm)
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="up-dada"
              className="block text-xs font-medium text-[#2C2623]"
            >
              Dada / Lebar (cm)
            </label>
            <input
              id="up-dada"
              type="number"
              required
              min={1}
              max={300}
              value={dadaCm}
              onChange={(e) => setDadaCm(e.target.value)}
              placeholder="110"
              className="w-full px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] tabular-nums focus:outline-none focus:border-[#8B1E24]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="up-panjang"
              className="block text-xs font-medium text-[#2C2623]"
            >
              Panjang (cm)
            </label>
            <input
              id="up-panjang"
              type="number"
              required
              min={1}
              max={300}
              value={panjangCm}
              onChange={(e) => setPanjangCm(e.target.value)}
              placeholder="66"
              className="w-full px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] tabular-nums focus:outline-none focus:border-[#8B1E24]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="up-bahu"
              className="block text-xs font-medium text-[#2C2623]"
            >
              Bahu / Sisi (cm)
            </label>
            <input
              id="up-bahu"
              type="number"
              min={0}
              max={200}
              value={bahuCm}
              onChange={(e) => setBahuCm(e.target.value)}
              placeholder="46"
              className="w-full px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] tabular-nums focus:outline-none focus:border-[#8B1E24]"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="up-catatan"
            className="block text-xs font-medium text-[#2C2623]"
          >
            Catatan Ukuran & Kondisi Fisik
          </label>
          <input
            id="up-catatan"
            type="text"
            maxLength={400}
            value={catatanUkuran}
            onChange={(e) => setCatatanUkuran(e.target.value)}
            placeholder="Contoh: Setara ukuran L, kancing lengkap, tidak ada noda."
            className="w-full px-3.5 py-2.5 text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
          />
        </div>
      </div>

      <div className="pt-2 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={submitting || processingPhoto}
          className="px-6 py-3 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 transition-colors cursor-pointer"
        >
          {submitting
            ? isEditMode
              ? 'Menyimpan Perubahan...'
              : 'Mengirim ke Kurasi...'
            : isEditMode
              ? 'Simpan Perubahan'
              : 'Kirim Produk untuk Kurasi'}
        </button>

        {isEditMode && onCancelEdit && (
          <button
            type="button"
            disabled={submitting}
            onClick={onCancelEdit}
            className="px-5 py-3 text-sm font-medium border border-[#2C2623] text-[#2C2623] hover:bg-[#2C2623] hover:text-[#F5F0E6] disabled:opacity-60 transition-colors cursor-pointer"
          >
            Batal
          </button>
        )}
      </div>
    </form>
  );
};
