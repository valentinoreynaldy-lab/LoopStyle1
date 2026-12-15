import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { MISI_ITEMS, VISI_TEXT } from '../data/visionMissionData';

interface VisionMissionPageProps {
  onBackHome: () => void;
}

/**
 * Halaman Visi & Misi loopstyle: menampilkan kartu Visi lengkap bernuansa burgundy
 * serta lima kartu Misi bernomor dengan judul dan deskripsi lengkap.
 */
export const VisionMissionPage: React.FC<VisionMissionPageProps> = ({
  onBackHome,
}) => {
  return (
    <section className="max-w-[1200px] mx-auto px-3 sm:px-6 py-8 sm:py-14 space-y-8 sm:space-y-10">
      <div className="space-y-4 border-b border-[#E2D8C8] pb-6">
        <button
          type="button"
          onClick={onBackHome}
          className="min-h-[44px] inline-flex items-center gap-2 text-sm font-medium text-[#615751] hover:text-[#2C2623] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B1E24] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke Beranda</span>
        </button>

        <div className="space-y-1.5">
          <p className="text-xs tracking-wider uppercase text-[#615751]">
            Tentang loopstyle
          </p>
          <h1 className="font-display text-3xl sm:text-4xl text-[#2C2623]">
            Visi &amp; Misi
          </h1>
        </div>
      </div>

      {/* Kartu Visi Lengkap */}
      <article className="border border-[#8B1E24] bg-[#8B1E24] text-[#F5F0E6] p-6 sm:p-10 space-y-3">
        <p className="text-xs tracking-wider uppercase text-[#F5F0E6]/80">
          Visi
        </p>
        <p className="font-display text-xl sm:text-3xl leading-snug text-balance">
          {VISI_TEXT}
        </p>
      </article>

      {/* Lima Kartu Misi Lengkap */}
      <div className="space-y-4 sm:space-y-5">
        <h2 className="font-display text-2xl sm:text-3xl text-[#2C2623]">
          Misi Kami
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {MISI_ITEMS.map((item) => (
            <article
              key={item.number}
              className="border border-[#E2D8C8] bg-[#FAF6EE] p-5 sm:p-6 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-[#8B1E24] tabular-nums">
                  {String(item.number).padStart(2, '0')}
                </p>
                <h3 className="font-display text-xl text-[#2C2623] leading-snug">
                  {item.title}
                </h3>
                <p className="text-sm text-[#615751] leading-relaxed">
                  {item.description}
                </p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
};
