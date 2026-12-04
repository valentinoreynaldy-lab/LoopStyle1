import React from 'react';
import { Award, MapPin, Star, Store, User, X } from 'lucide-react';
import { formatRupiah } from '../services/catalogService';
import { SellerFullProfile } from '../services/storeProfileService';
import { ProductWithMeasurement } from '../types/database';
import { ProductVisual } from './ProductVisual';

interface SellerProfileModalProps {
  profile: SellerFullProfile | null;
  loading: boolean;
  currentProductId?: string;
  onClose: () => void;
  onSelectProduct?: (product: ProductWithMeasurement) => void;
}

/**
 * Modal Profil & Akreditasi Penjual:
 * menampilkan nama toko/pribadi, status Thrift Store vs Pengguna Pribadi,
 * tingkat akreditasi, ringkasan bintang, daftar ulasan pembeli terverifikasi,
 * serta produk aktif lain dari penjual yang sama.
 */
export const SellerProfileModal: React.FC<SellerProfileModalProps> = ({
  profile,
  loading,
  currentProductId,
  onClose,
  onSelectProduct,
}) => {
  const otherProducts =
    profile?.activeProducts.filter((p) => p.id !== currentProductId) || [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Profil dan akreditasi penjual"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C2623]/60 p-3 sm:p-4"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto border border-[#E2D8C8] bg-[#FAF6EE] p-5 sm:p-7 space-y-6">
        <div className="flex items-start justify-between gap-4 border-b border-[#E2D8C8] pb-4">
          <div className="space-y-1.5 min-w-0">
            <p className="text-xs tracking-wider uppercase text-[#615751]">
              Profil & Akreditasi Penjual
            </p>
            {loading || !profile ? (
              <div className="h-7 w-48 bg-[#EDE5D7] animate-pulse" />
            ) : (
              <>
                <h2 className="font-display text-2xl sm:text-3xl text-[#2C2623] break-words">
                  {profile.displayName}
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#615751]">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#E2D8C8] bg-[#F5F0E6] text-[#2C2623] font-medium">
                    {profile.tipeAkun === 'thrift_store' ? (
                      <Store className="w-3.5 h-3.5 text-[#8B1E24] shrink-0" />
                    ) : (
                      <User className="w-3.5 h-3.5 text-[#8B1E24] shrink-0" />
                    )}
                    <span>
                      {profile.tipeAkun === 'thrift_store'
                        ? 'Thrift Store / Toko'
                        : 'Penjual Pribadi'}
                    </span>
                  </span>
                  {profile.kota && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[#8B1E24] shrink-0" />
                      <span>{profile.kota}</span>
                    </span>
                  )}
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup profil penjual"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center border border-[#E2D8C8] text-[#2C2623] hover:border-[#2C2623] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading || !profile ? (
          <div className="space-y-4 animate-pulse">
            <div className="h-24 bg-[#EDE5D7]" />
            <div className="h-32 bg-[#EDE5D7]" />
          </div>
        ) : (
          <>
            {profile.bioSingkat && (
              <p className="text-sm text-[#2C2623] leading-relaxed bg-[#F5F0E6] border border-[#E2D8C8] p-3.5">
                {profile.bioSingkat}
              </p>
            )}

            {/* Kartu Akreditasi & Skor Bintang */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-[#615751]">
                  <Award className="w-4 h-4 text-[#8B1E24] shrink-0" />
                  <span>Tingkat Akreditasi</span>
                </div>
                <p className="font-display text-xl text-[#8B1E24]">
                  {profile.accreditation.label}
                </p>
                <p className="text-xs text-[#615751] leading-relaxed">
                  {profile.accreditation.description}
                </p>
              </div>

              <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-[#615751]">
                  <Star className="w-4 h-4 text-[#8B1E24] fill-[#8B1E24] shrink-0" />
                  <span>Penilaian Pembeli</span>
                </div>
                {profile.count > 0 ? (
                  <>
                    <div className="flex items-baseline gap-2">
                      <span className="font-display text-2xl text-[#2C2623] tabular-nums">
                        {profile.average.toFixed(1)}
                      </span>
                      <span className="text-xs text-[#615751]">
                        / 5 dari {profile.count} ulasan selesai
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star
                          key={star}
                          className={`w-4 h-4 ${
                            star <= Math.round(profile.average)
                              ? 'text-[#8B1E24] fill-[#8B1E24]'
                              : 'text-[#E2D8C8]'
                          }`}
                        />
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    <p className="font-display text-lg text-[#2C2623]">
                      Belum ada ulasan
                    </p>
                    <p className="text-xs text-[#615751] leading-relaxed">
                      Pembeli hanya dapat memberi bintang setelah pesanan berstatus selesai.
                    </p>
                  </>
                )}
              </div>
            </div>

            {/* Daftar Ulasan Pembeli Terverifikasi */}
            <div className="space-y-3">
              <h3 className="font-display text-lg text-[#2C2623]">
                Ulasan Pembeli Terverifikasi ({profile.reviews.length})
              </h3>
              {profile.reviews.length === 0 ? (
                <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-4 text-xs text-[#615751]">
                  Belum ada ulasan tertulis untuk penjual ini.
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {profile.reviews.map((rev) => (
                    <li
                      key={rev.id_order}
                      className="border border-[#E2D8C8] bg-[#F5F0E6] p-3.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#2C2623]">
                          Pembeli Terverifikasi
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#8B1E24] font-semibold tabular-nums">
                          <Star className="w-3.5 h-3.5 fill-[#8B1E24] text-[#8B1E24]" />
                          <span>{rev.skor} / 5</span>
                        </span>
                      </div>
                      {rev.komentar ? (
                        <p className="text-xs text-[#615751] leading-relaxed">
                          &ldquo;{rev.komentar}&rdquo;
                        </p>
                      ) : (
                        <p className="text-[11px] text-[#615751] italic">
                          Pembeli memberikan penilaian bintang tanpa komentar tertulis.
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Produk Aktif Lain dari Toko / Penjual Ini */}
            {otherProducts.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-[#E2D8C8]">
                <h3 className="font-display text-lg text-[#2C2623]">
                  Koleksi Aktif Lain dari {profile.displayName} ({otherProducts.length})
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {otherProducts.slice(0, 6).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelectProduct?.(item);
                      }}
                      className="text-left border border-[#E2D8C8] bg-[#F5F0E6] hover:border-[#8B1E24] transition-colors cursor-pointer min-h-[44px] flex flex-col"
                    >
                      <ProductVisual
                        foto={item.foto[0] || 'svg:scarf'}
                        judul={item.judul}
                        kategori={item.kategori}
                        aspectRatio="square"
                        loading="lazy"
                      />
                      <div className="p-2 space-y-1 min-w-0">
                        <p className="text-xs font-medium text-[#2C2623] line-clamp-1">
                          {item.judul}
                        </p>
                        <p className="text-xs font-bold text-[#8B1E24] tabular-nums">
                          {formatRupiah(item.harga)}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
