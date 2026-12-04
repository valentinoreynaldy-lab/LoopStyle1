import React from 'react';
import { Star, Store, Trash2, User } from 'lucide-react';
import { formatRupiah } from '../services/catalogService';
import { SellerCardMeta } from '../services/storeProfileService';
import { ProductWithMeasurement } from '../types/database';
import { ProductVisual } from './ProductVisual';

interface ProductCardProps {
  product: ProductWithMeasurement;
  sellerMeta?: SellerCardMeta;
  onSelect: (product: ProductWithMeasurement) => void;
  isAdmin?: boolean;
  inTransaction?: boolean;
  onAdminDelete?: (product: ProductWithMeasurement) => void;
}

/**
 * Kartu produk ringkas untuk grid responsif (2 kolom HP, 3 kolom tablet, 4 kolom desktop).
 * Menampilkan foto 1:1, judul maks 2 baris, harga burgundy, kondisi·kategori,
 * serta nama toko/user + bintang ringkas penjual.
 */
export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  sellerMeta,
  onSelect,
  isAdmin = false,
  inTransaction = false,
  onAdminDelete,
}) => {
  const statusLabel =
    product.status_produk === 'direservasi'
      ? 'Sedang dalam transaksi'
      : product.status_produk === 'terjual'
        ? 'Terjual'
        : null;

  return (
    <article className="group border border-[#E2D8C8] bg-[#FAF6EE] flex flex-col justify-between transition-transform duration-200 ease-out hover:-translate-y-0.5 min-w-0">
      <button
        type="button"
        onClick={() => onSelect(product)}
        className="w-full text-left flex flex-col flex-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B1E24] min-h-[44px]"
      >
        {/* Foto Rasio 1:1 + Label Status Opsional di Pojok Foto */}
        <div className="relative w-full overflow-hidden">
          <ProductVisual
            foto={product.foto[0] || 'svg:scarf'}
            judul={product.judul}
            kategori={product.kategori}
            aspectRatio="square"
            loading="lazy"
          />
          {statusLabel && (
            <span
              className={`absolute top-1.5 left-1.5 px-2 py-0.5 text-[10px] sm:text-xs font-medium leading-tight border ${
                product.status_produk === 'terjual'
                  ? 'bg-[#2C2623] text-[#F5F0E6] border-[#2C2623]'
                  : 'bg-[#8B1E24] text-[#F5F0E6] border-[#8B1E24]'
              }`}
            >
              {statusLabel}
            </span>
          )}
        </div>

        {/* Konten Ringkas: Judul (maks 2 baris), Harga Burgundy, Kondisi · Kategori, Toko · Bintang */}
        <div className="p-2.5 sm:p-4 flex flex-col justify-between flex-1 gap-1.5 min-w-0">
          <h3 className="font-display text-sm sm:text-base text-[#2C2623] leading-snug line-clamp-2 min-h-[2.4rem] sm:min-h-[2.75rem] group-hover:text-[#8B1E24] transition-colors">
            {product.judul}
          </h3>

          <div className="space-y-1 pt-0.5 min-w-0">
            <p className="text-sm sm:text-base font-bold text-[#8B1E24] tabular-nums truncate">
              {formatRupiah(product.harga)}
            </p>
            <p className="text-[11px] sm:text-xs text-[#615751] truncate">
              Kondisi {product.kondisi}/10 · {product.kategori}
            </p>
            {sellerMeta && (
              <p className="text-[11px] text-[#615751] flex items-center gap-1 min-w-0">
                {sellerMeta.count > 0 ? (
                  <>
                    <Star className="w-3 h-3 text-[#8B1E24] fill-[#8B1E24] shrink-0" />
                    <span className="font-semibold text-[#2C2623] tabular-nums shrink-0">
                      {sellerMeta.average.toFixed(1)}
                    </span>
                    <span aria-hidden="true" className="shrink-0">
                      ·
                    </span>
                    <span className="truncate">{sellerMeta.displayName}</span>
                  </>
                ) : (
                  <>
                    {sellerMeta.tipeAkun === 'thrift_store' ? (
                      <Store className="w-3 h-3 text-[#8B1E24] shrink-0" />
                    ) : (
                      <User className="w-3 h-3 text-[#615751] shrink-0" />
                    )}
                    <span className="truncate">{sellerMeta.displayName}</span>
                  </>
                )}
              </p>
            )}
          </div>
        </div>
      </button>

      {/* Tombol Hapus Khusus Admin (di luar tombol utama kartu agar tidak nested button) */}
      {isAdmin && onAdminDelete && (
        <div className="px-2.5 pb-2.5 sm:px-4 sm:pb-3.5 pt-1 border-t border-[#E2D8C8]/70 space-y-1">
          <button
            type="button"
            disabled={inTransaction}
            onClick={() => onAdminDelete(product)}
            className="w-full min-h-[44px] py-2 inline-flex items-center justify-center gap-1.5 text-xs font-medium border border-[#8B1E24] text-[#8B1E24] hover:bg-[#8B1E24] hover:text-[#F5F0E6] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
            <span>Hapus Produk</span>
          </button>
          {inTransaction && (
            <p className="text-[10px] sm:text-[11px] text-[#8B1E24] text-center">
              Produk sedang dalam transaksi
            </p>
          )}
        </div>
      )}
    </article>
  );
};
