import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { formatRupiah } from '../services/catalogService';
import { ProductWithMeasurement } from '../types/database';
import {
  getMeasurementSpec,
  getVisibleMeasurementRows,
} from '../utils/measurementSpec';
import { ProductVisual } from './ProductVisual';

interface ProductDetailModalProps {
  product: ProductWithMeasurement | null;
  onClose: () => void;
}

/**
 * Modal detail produk untuk melihat ukuran lengkap (cm) dan catatan kondisi.
 */
export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  onClose,
}) => {
  useEffect(() => {
    if (!product) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const measurement = product.measurement;
  const measurementSpec = getMeasurementSpec(product.kategori);
  const visibleRows = measurement
    ? getVisibleMeasurementRows(product.kategori, measurement)
    : [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-produk-judul"
      className="fixed inset-0 z-50 bg-[#2C2623]/60 flex items-center justify-center p-4 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[#F5F0E6] border border-[#E2D8C8] overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2D8C8]">
          <span className="text-xs tracking-wider uppercase text-[#615751]">
            Detail Produk · {product.id}
          </span>
          <button
            type="button"
            aria-label="Tutup detail produk"
            onClick={onClose}
            className="w-9 h-9 inline-flex items-center justify-center text-[#2C2623] hover:text-[#8B1E24] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-start">
            <div className="border border-[#E2D8C8] overflow-hidden">
              <ProductVisual
                foto={product.foto[0] || 'svg:scarf'}
                judul={product.judul}
                kategori={product.kategori}
              />
            </div>

            <div className="space-y-3">
              <div className="text-xs text-[#615751] flex items-center gap-2">
                <span>{product.kategori}</span>
                <span aria-hidden="true">·</span>
                <span>Kondisi {product.kondisi}/10</span>
                <span aria-hidden="true">·</span>
                <span>{product.status_produk}</span>
              </div>

              <h2
                id="detail-produk-judul"
                className="font-display text-2xl text-[#2C2623] leading-snug"
              >
                {product.judul}
              </h2>

              <p className="text-xl font-semibold text-[#8B1E24] tabular-nums">
                {formatRupiah(product.harga)}
              </p>

              <p className="text-sm text-[#615751] leading-relaxed">
                {product.deskripsi}
              </p>
            </div>
          </div>

          {measurement && visibleRows.length > 0 && (
            <div className="border-t border-[#E2D8C8] pt-5 space-y-3">
              <h3 className="font-display text-lg text-[#2C2623]">
                {measurementSpec.heading}
              </h3>
              <div
                className={`grid gap-4 border border-[#E2D8C8] bg-[#FAF6EE] p-4 ${
                  visibleRows.length === 1
                    ? 'grid-cols-1'
                    : visibleRows.length === 2
                      ? 'grid-cols-2'
                      : 'grid-cols-1 sm:grid-cols-3'
                }`}
              >
                {visibleRows.map((row) => (
                  <div key={row.key}>
                    <p className="text-xs text-[#615751]">{row.label}</p>
                    <p className="text-base font-semibold text-[#2C2623] tabular-nums mt-0.5">
                      {row.formattedValue}
                    </p>
                  </div>
                ))}
              </div>
              <p className="text-sm text-[#615751] leading-relaxed">
                Catatan: {measurement.catatan}
              </p>
            </div>
          )}

          <div className="border-t border-[#E2D8C8] pt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <p className="text-xs text-[#615751]">
              Perlindungan simulasi escrow: dana ditahan platform sampai barang diterima pembeli.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 text-sm font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
