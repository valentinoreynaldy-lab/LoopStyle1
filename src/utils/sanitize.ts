/**
 * Utilitas validasi input, sanitasi teks, dan validasi/kompresi file foto JPG/PNG.
 */

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_PHOTO_COUNT = 5;

export const ALLOWED_CATEGORIES = [
  'Luaran',
  'Atasan',
  'Bawahan',
  'Rajutan',
  'Gaun',
  'Sepatu',
  'Tas',
  'Topi',
  'Aksesori',
] as const;

/**
 * Membersihkan tag HTML, karakter kontrol berbahaya, dan spasi berlebih pada teks input.
 */
export function sanitizeText(raw: string, maxLength: number): string {
  const withoutTags = raw.replace(/<[^>]*>/g, '');
  const withoutControls = withoutTags.replace(
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g,
    ''
  );
  return withoutControls.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

/**
 * Memastikan sumber gambar hanya berasal dari aset internal, ilustrasi SVG bawaan,
 * atau data URL JPG/PNG yang valid (memblokir javascript: maupun SVG skrip).
 */
export function isSafeImageSrc(src: string): boolean {
  if (src.startsWith('/src/assets/images/')) return true;
  if (src.startsWith('svg:')) return true;
  return /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(src);
}

/**
 * Mengecek header byte asli file agar file non-gambar yang diganti ekstensinya tetap ditolak.
 */
async function hasValidJpgOrPngHeader(file: File): Promise<boolean> {
  const buffer = await file.slice(0, 4).arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 4) return false;

  // JPEG: FF D8 FF
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  // PNG: 89 50 4E 47
  const isPng =
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47;

  return isJpeg || isPng;
}

/**
 * Memvalidasi file JPG/PNG (maksimal 2 MB) dan mengompresi agar aman disimpan ke Firestore.
 */
export async function validateAndCompressImage(file: File): Promise<string> {
  const allowedMime = file.type === 'image/jpeg' || file.type === 'image/png';
  const allowedExt = /\.(jpe?g|png)$/i.test(file.name);

  if (!allowedMime && !allowedExt) {
    throw new Error(
      `File "${file.name}" ditolak. Hanya format JPG atau PNG yang diperbolehkan.`
    );
  }

  if (file.size > MAX_PHOTO_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
    throw new Error(
      `Ukuran file "${file.name}" (${sizeMb} MB) melebihi batas maksimal 2 MB.`
    );
  }

  const validHeader = await hasValidJpgOrPngHeader(file);
  if (!validHeader) {
    throw new Error(
      `Isi file "${file.name}" bukan gambar JPG/PNG yang valid.`
    );
  }

  return compressImageToDataUrl(file);
}

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () =>
        reject(new Error('File gambar tidak dapat diproses.'));
      img.onload = () => {
        const maxDim = 760;
        let targetWidth = img.width;
        let targetHeight = img.height;

        if (targetWidth > maxDim || targetHeight > maxDim) {
          if (targetWidth >= targetHeight) {
            targetHeight = Math.round((targetHeight * maxDim) / targetWidth);
            targetWidth = maxDim;
          } else {
            targetWidth = Math.round((targetWidth * maxDim) / targetHeight);
            targetHeight = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Kanvas gambar tidak tersedia di browser.'));
          return;
        }

        ctx.fillStyle = '#F5F0E6';
        ctx.fillRect(0, 0, targetWidth, targetHeight);
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        if (dataUrl.length > 220000) {
          resolve(canvas.toDataURL('image/jpeg', 0.52));
        } else {
          resolve(dataUrl);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
