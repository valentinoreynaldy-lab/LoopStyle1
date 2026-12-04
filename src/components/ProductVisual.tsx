import React, { useState } from 'react';

interface ProductVisualProps {
  foto: string;
  judul: string;
  kategori: string;
  aspectRatio?: '4/3' | 'square' | '3/4';
  loading?: 'lazy' | 'eager';
}

const ASPECT_CLASSES: Record<'4/3' | 'square' | '3/4', string> = {
  '4/3': 'aspect-[4/3]',
  square: 'aspect-square',
  '3/4': 'aspect-[3/4]',
};

/**
 * Menampilkan foto produk dari aset lokal atau ilustrasi garis vintage
 * untuk item tanpa foto agar tidak pernah ada gambar rusak.
 */
export const ProductVisual: React.FC<ProductVisualProps> = ({
  foto,
  judul,
  kategori,
  aspectRatio = '4/3',
  loading = 'lazy',
}) => {
  const [imgError, setImgError] = useState(false);

  const isSvgIllustration = foto.startsWith('svg:') || imgError;
  const variant = foto.replace('svg:', '');
  const aspectClass = ASPECT_CLASSES[aspectRatio];

  if (!isSvgIllustration) {
    return (
      <div className={`${aspectClass} w-full overflow-hidden bg-[#EDE5D7]`}>
        <img
          src={foto}
          alt={judul}
          loading={loading}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  return (
    <div
      className={`${aspectClass} w-full overflow-hidden bg-[#EDE5D7] flex flex-col items-center justify-center p-4 sm:p-6 relative border-b border-[#E2D8C8]`}
    >
      <div className="w-16 h-16 sm:w-24 sm:h-24 text-[#8B1E24]/80 flex items-center justify-center">
        {renderGarmentSvg(variant)}
      </div>
      <span className="mt-2 sm:mt-3 text-[10px] sm:text-xs tracking-wider uppercase text-[#615751] text-center truncate max-w-full">
        {kategori} · Ilustrasi
      </span>
    </div>
  );
};

function renderGarmentSvg(variant: string) {
  switch (variant) {
    case 'trench':
      return (
        <svg viewBox="0 0 80 80" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-full h-full">
          <path d="M26 14 L34 10 L40 16 L46 10 L54 14 L64 32 L57 35 L52 24 L54 68 L26 68 L28 24 L23 35 L16 32 Z" />
          <path d="M28 40 H52" />
          <line x1="40" y1="16" x2="40" y2="68" />
        </svg>
      );
    case 'trousers':
      return (
        <svg viewBox="0 0 80 80" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-full h-full">
          <path d="M26 12 H54 L58 68 H44 L40 34 L36 68 H22 Z" />
          <line x1="26" y1="19" x2="54" y2="19" />
          <line x1="40" y1="12" x2="40" y2="28" />
        </svg>
      );
    case 'dress':
      return (
        <svg viewBox="0 0 80 80" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-full h-full">
          <path d="M30 14 L34 22 H46 L50 14 L54 28 L49 34 L58 68 H22 L31 34 L26 28 Z" />
          <line x1="31" y1="34" x2="49" y2="34" />
        </svg>
      );
    case 'sweater':
      return (
        <svg viewBox="0 0 80 80" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-full h-full">
          <path d="M28 16 Q40 23 52 16 L66 30 L59 38 L52 29 V64 H28 V29 L21 38 L14 30 Z" />
          <line x1="40" y1="20" x2="40" y2="32" />
        </svg>
      );
    case 'vest':
      return (
        <svg viewBox="0 0 80 80" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-full h-full">
          <path d="M28 14 L34 14 L40 26 L46 14 L52 14 L54 64 H26 Z" />
          <line x1="40" y1="26" x2="40" y2="64" />
          <rect x="29" y="42" width="7" height="9" />
          <rect x="44" y="42" width="7" height="9" />
        </svg>
      );
    case 'loafers':
      return (
        <svg viewBox="0 0 80 80" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-full h-full">
          <path d="M16 48 C16 38 24 34 32 34 L42 42 C52 44 64 46 64 54 V58 H16 Z" />
          <path d="M16 58 H64" />
          <path d="M30 39 H42" />
        </svg>
      );
    case 'bag':
      return (
        <svg viewBox="0 0 80 80" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-full h-full">
          <path d="M28 28 V22 C28 15 33 12 40 12 C47 12 52 15 52 22 V28" />
          <rect x="18" y="28" width="44" height="36" />
          <path d="M18 40 H62" />
          <line x1="40" y1="36" x2="40" y2="44" />
        </svg>
      );
    case 'hat':
      return (
        <svg viewBox="0 0 80 80" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-full h-full">
          <path d="M22 46 C22 30 30 22 40 22 C50 22 58 30 58 46" />
          <path d="M14 48 H68 C62 45 50 45 40 46 C28 46 20 46 14 48 Z" />
          <circle cx="40" cy="20" r="2" />
        </svg>
      );
    case 'scarf':
    default:
      return (
        <svg viewBox="0 0 80 80" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-full h-full">
          <rect x="18" y="18" width="44" height="44" />
          <rect x="25" y="25" width="30" height="30" />
          <circle cx="40" cy="40" r="7" />
        </svg>
      );
  }
}
