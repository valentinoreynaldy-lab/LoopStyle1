import React from 'react';
import { ArrowLeft } from 'lucide-react';

interface PlaceholderPageProps {
  title: string;
  description: string;
  onBackHome: () => void;
}

/**
 * Halaman sementara bertuliskan "Segera hadir" untuk menu yang belum dibangun di Tahap 1.
 */
export const PlaceholderPage: React.FC<PlaceholderPageProps> = ({
  title,
  description,
  onBackHome,
}) => {
  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-16 sm:py-24">
      <div className="max-w-xl border border-[#E2D8C8] bg-[#FAF6EE] p-8 sm:p-12 space-y-5">
        <p className="text-xs tracking-wider uppercase text-[#615751]">
          {title}
        </p>
        <h1 className="font-display text-3xl sm:text-4xl text-[#2C2623]">
          Segera hadir
        </h1>
        <p className="text-sm sm:text-base text-[#615751] leading-relaxed">
          {description}
        </p>
        <div className="pt-2">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali ke Beranda</span>
          </button>
        </div>
      </div>
    </section>
  );
};
