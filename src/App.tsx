/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar, NavTab } from './components/Navbar';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AccountPage } from './pages/AccountPage';
import { AdminCurationPage } from './pages/AdminCurationPage';
import { CartPage } from './pages/CartPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { ExplorePage } from './pages/ExplorePage';
import { HomePage } from './pages/HomePage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { SellWithUsPage } from './pages/SellWithUsPage';
import {
  CartItemWithProduct,
  fetchAndCleanUserCart,
} from './services/cartCheckoutService';
import { testFirestoreConnection } from './services/firebase';
import { ProductWithMeasurement } from './types/database';

function AppShell() {
  const { user, authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>('beranda');
  const [selectedProduct, setSelectedProduct] =
    useState<ProductWithMeasurement | null>(null);
  const [showAdminCuration, setShowAdminCuration] = useState(false);
  const [checkoutItems, setCheckoutItems] = useState<
    CartItemWithProduct[] | null
  >(null);
  const [cartCount, setCartCount] = useState(0);

  const syncCartCount = useCallback(async () => {
    if (!user) {
      setCartCount(0);
      return;
    }
    try {
      const res = await fetchAndCleanUserCart(user.id);
      setCartCount(res.items.length);
    } catch {
      // Abaikan jika gagal sinkronisasi awal
    }
  }, [user]);

  useEffect(() => {
    syncCartCount();
  }, [syncCartCount]);

  useEffect(() => {
    if (!authLoading && user?.peran !== 'admin') {
      setShowAdminCuration(false);
    }
  }, [authLoading, user]);

  const handleSelectTab = (tab: NavTab) => {
    setActiveTab(tab);
    setSelectedProduct(null);
    setShowAdminCuration(false);
    setCheckoutItems(null);
  };

  const handleOpenProduct = (product: ProductWithMeasurement) => {
    setSelectedProduct(product);
    setShowAdminCuration(false);
    setCheckoutItems(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenAdminCuration = () => {
    setShowAdminCuration(true);
    setSelectedProduct(null);
    setCheckoutItems(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderPage = () => {
    if (selectedProduct) {
      return (
        <ProductDetailPage
          product={selectedProduct}
          onBack={() => setSelectedProduct(null)}
          onRequireAuth={() => handleSelectTab('akun')}
          onOpenCart={() => handleSelectTab('keranjang')}
          onCartChanged={syncCartCount}
        />
      );
    }

    if (showAdminCuration && !authLoading && user?.peran === 'admin') {
      return <AdminCurationPage onProductMutated={syncCartCount} />;
    }

    if (checkoutItems) {
      return (
        <CheckoutPage
          items={checkoutItems}
          onBackToCart={() => handleSelectTab('keranjang')}
          onCartUpdated={(nextCount) => setCartCount(nextCount)}
          onNavigateAccount={() => handleSelectTab('akun')}
        />
      );
    }

    if (activeTab === 'beranda') {
      return (
        <HomePage
          onNavigateSell={() => handleSelectTab('sell')}
          onProductMutated={syncCartCount}
        />
      );
    }

    if (activeTab === 'koleksi') {
      return (
        <ExplorePage
          onSelectProduct={handleOpenProduct}
          onProductMutated={syncCartCount}
        />
      );
    }

    if (activeTab === 'sell') {
      return (
        <SellWithUsPage
          onNavigateAccount={() => handleSelectTab('akun')}
          onNavigateHome={() => handleSelectTab('beranda')}
          onSelectProduct={handleOpenProduct}
        />
      );
    }

    if (activeTab === 'keranjang') {
      return (
        <CartPage
          onRequireAuth={() => handleSelectTab('akun')}
          onExplore={() => handleSelectTab('koleksi')}
          onProceedToCheckout={(items) => {
            setCheckoutItems(items);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onCartCountChange={setCartCount}
        />
      );
    }

    return (
      <AccountPage
        onNavigateSell={() => handleSelectTab('sell')}
        onNavigateAdminCuration={handleOpenAdminCuration}
        onProductMutated={syncCartCount}
      />
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F0E6] text-[#2C2623]">
      <Navbar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        cartCount={cartCount}
      />

      {/* Bilah pintasan Admin (hanya muncul setelah peran admin selesai dimuat dari Firestore) */}
      {!authLoading && user?.peran === 'admin' && (
        <div className="border-b border-[#E2D8C8] bg-[#EDE5D7]">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-2 flex items-center justify-between gap-4 text-xs">
            <span className="text-[#2C2623] font-medium">
              Panel Admin Kurator
            </span>
            <button
              type="button"
              onClick={
                showAdminCuration
                  ? () => setShowAdminCuration(false)
                  : handleOpenAdminCuration
              }
              className="px-3 py-1 font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showAdminCuration ? 'Tutup Halaman Kurasi' : 'Buka Halaman Kurasi'}
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">{renderPage()}</main>

      <footer className="border-t border-[#E2D8C8] bg-[#F5F0E6]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[#615751]">
          <p className="font-display text-base text-[#2C2623]">loopstyle</p>
          <p>
            Prototipe akademik marketplace thrifting — seluruh pembayaran, escrow, dan pengiriman bersifat simulasi.
          </p>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  useEffect(() => {
    // Uji koneksi awal ke server Firestore saat aplikasi dibuka
    testFirestoreConnection();
  }, []);

  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
