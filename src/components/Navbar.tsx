import React, { useState } from 'react';
import { Coins, Menu, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export type NavTab = 'beranda' | 'koleksi' | 'sell' | 'keranjang' | 'akun';

interface NavbarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  cartCount?: number;
  accountAlertCount?: number;
  coinBalance?: number;
}

const CENTER_LINKS: { id: NavTab; label: string }[] = [
  { id: 'beranda', label: 'Beranda' },
  { id: 'koleksi', label: 'Koleksi' },
  { id: 'sell', label: 'Sell with Us' },
  { id: 'keranjang', label: 'Keranjang' },
];

/**
 * Navigasi utama responsif (desktop & mobile) dengan kontrak 3 zona.
 */
export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onSelectTab,
  cartCount = 0,
  accountAlertCount = 0,
  coinBalance = 0,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user } = useAuth();

  const baseAccountLabel = user ? user.nama.split(' ')[0] : 'Akun';
  const accountLabel =
    user && accountAlertCount > 0
      ? `${baseAccountLabel} (${accountAlertCount})`
      : baseAccountLabel;

  const handleNavigate = (tab: NavTab) => {
    onSelectTab(tab);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#F5F0E6]/95 backdrop-blur-sm border-b border-[#E2D8C8]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zona 1: Wordmark huruf kecil loopstyle */}
        <button
          type="button"
          onClick={() => handleNavigate('beranda')}
          className="font-display text-2xl tracking-tight text-[#2C2623] hover:text-[#8B1E24] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          loopstyle
        </button>

        {/* Zona 2: Tautan navigasi desktop */}
        <nav
          aria-label="Navigasi utama"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          {CENTER_LINKS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`py-1 border-b transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'border-[#8B1E24] text-[#8B1E24]'
                    : 'border-transparent text-[#615751] hover:text-[#2C2623] hover:border-[#E2D8C8]'
                }`}
              >
                {item.id === 'keranjang' && cartCount > 0
                  ? `${item.label} (${cartCount})`
                  : item.label}
              </button>
            );
          })}
        </nav>

        {/* Zona 3: Saldo Koin + Aksi utama Akun (desktop) + tombol menu (mobile) */}
        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
          {user && (
            <button
              type="button"
              onClick={() => handleNavigate('akun')}
              aria-label={`Saldo koin Anda: ${coinBalance} koin`}
              title="Saldo Koin loopstyle"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-h-[36px] md:min-h-[40px] text-xs font-medium border border-[#E2D8C8] bg-[#FAF6EE] text-[#2C2623] hover:border-[#8B1E24] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Coins className="w-3.5 h-3.5 text-[#8B1E24] shrink-0" />
              <span className="tabular-nums">{coinBalance} Koin</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleNavigate('akun')}
            className={`hidden md:inline-flex items-center justify-center px-4 py-2 text-sm font-medium border transition-colors whitespace-nowrap shrink-0 max-w-[140px] truncate cursor-pointer ${
              activeTab === 'akun'
                ? 'bg-[#8B1E24] text-[#F5F0E6] border-[#8B1E24]'
                : 'bg-transparent text-[#2C2623] border-[#2C2623] hover:bg-[#2C2623] hover:text-[#F5F0E6]'
            }`}
          >
            <span className="truncate">{accountLabel}</span>
          </button>

          <button
            type="button"
            aria-label={mobileOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 text-[#2C2623] hover:text-[#8B1E24] transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Panel navigasi mobile */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[#E2D8C8] bg-[#F5F0E6]">
          <nav
            aria-label="Navigasi seluler"
            className="px-4 py-3 flex flex-col divide-y divide-[#E2D8C8]"
          >
            {[...CENTER_LINKS, { id: 'akun' as NavTab, label: 'Akun' }].map(
              (item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`min-h-[44px] w-full text-left px-2 text-sm font-medium flex items-center justify-between transition-colors cursor-pointer ${
                      isActive ? 'text-[#8B1E24]' : 'text-[#2C2623]'
                    }`}
                  >
                    <span>
                      {item.id === 'keranjang' && cartCount > 0
                        ? `${item.label} (${cartCount})`
                        : item.id === 'akun' && user && accountAlertCount > 0
                          ? `${item.label} (${accountAlertCount})`
                          : item.label}
                    </span>
                    {isActive && (
                      <span className="text-xs text-[#8B1E24]">Aktif</span>
                    )}
                  </button>
                );
              }
            )}
          </nav>
        </div>
      )}
    </header>
  );
};
