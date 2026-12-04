import React from 'react';

interface CategoryFilterBarProps {
  categories: string[];
  selectedCategory: string;
  onSelectCategory: (category: string) => void;
}

/**
 * Deretan tombol filter kategori yang dapat digeser horizontal di HP
 * dan menempel (sticky) tepat di bawah header saat pengguna menggulir daftar produk.
 */
export const CategoryFilterBar: React.FC<CategoryFilterBarProps> = ({
  categories,
  selectedCategory,
  onSelectCategory,
}) => {
  if (categories.length === 0) return null;

  return (
    <div className="sticky top-16 z-30 -mx-3 px-3 sm:mx-0 sm:px-0 py-2 bg-[#F5F0E6]/95 backdrop-blur-sm border-b border-[#E2D8C8]">
      <div
        role="tablist"
        aria-label="Filter kategori produk"
        className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5"
      >
        {categories.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelectCategory(cat)}
              className={`min-h-[44px] px-3.5 py-2 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B1E24] ${
                active
                  ? 'bg-[#8B1E24] text-[#F5F0E6] border-[#8B1E24]'
                  : 'bg-[#FAF6EE] text-[#615751] border-[#E2D8C8] hover:text-[#2C2623] hover:border-[#2C2623]'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>
    </div>
  );
};
