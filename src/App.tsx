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
import { VisionMissionPage } from './pages/VisionMissionPage';
import {
  CartItemWithProduct,
  fetchAndCleanUserCart,
  reserveProductForDirectCheckout,
  reserveProductInCart,
} from './services/cartCheckoutService';
import { fetchUserCoinBalance } from './services/coinService';
import { testFirestoreConnection } from './services/firebase';
import { fetchPendingAttentionCountForUser } from './services/orderLifecycleService';
import { ProductWithMeasurement, UserDoc } from './types/database';

type PendingAuthIntent =
  | { type: 'buy_now'; product: ProductWithMeasurement }
  | { type: 'add_to_cart'; product: ProductWithMeasurement }
  | { type: 'chat'; product: ProductWithMeasurement }
  | { type: 'checkout' }
  | null;

function AppShell() {
  const { user, authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>('beranda');
  const [selectedProduct, setSelectedProduct] =
    useState<ProductWithMeasurement | null>(null);
  const [detailFeedback, setDetailFeedback] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [showAdminCuration, setShowAdminCuration] = useState(false);
  const [showVisionMission, setShowVisionMission] = useState(false);
  const [checkoutItems, setCheckoutItems] = useState<
    CartItemWithProduct[] | null
  >(null);
  const [checkoutMode, setCheckoutMode] = useState<'cart' | 'direct'>('cart');
  const [directCheckoutProduct, setDirectCheckoutProduct] =
    useState<ProductWithMeasurement | null>(null);

  const [pendingIntent, setPendingIntent] = useState<PendingAuthIntent>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [cartCount, setCartCount] = useState(0);
  const [accountAlertCount, setAccountAlertCount] = useState(0);
  const [coinBalance, setCoinBalance] = useState(0);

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

  const syncAccountAlerts = useCallback(async () => {
    if (!user) {
      setAccountAlertCount(0);
      return;
    }
    try {
      const count = await fetchPendingAttentionCountForUser(user);
      setAccountAlertCount(count);
    } catch {
      // Abaikan jika gagal sinkronisasi penanda akun
    }
  }, [user]);

  const syncCoinBalance = useCallback(async () => {
    if (!user) {
      setCoinBalance(0);
      return;
    }
    try {
      const bal = await fetchUserCoinBalance(user.id);
      setCoinBalance(bal);
    } catch {
      // Abaikan jika gagal sinkronisasi saldo koin
    }
  }, [user]);

  const syncTopNavCounts = useCallback(async () => {
    await Promise.all([syncCartCount(), syncAccountAlerts(), syncCoinBalance()]);
  }, [syncCartCount, syncAccountAlerts, syncCoinBalance]);

  useEffect(() => {
    syncTopNavCounts();
  }, [syncTopNavCounts]);

  useEffect(() => {
    if (!authLoading && user?.peran !== 'admin') {
      setShowAdminCuration(false);
    }
  }, [authLoading, user]);

  const handleSelectTab = (tab: NavTab) => {
    setActiveTab(tab);
    setSelectedProduct(null);
    setDetailFeedback(null);
    setDetailError(null);
    setShowAdminCuration(false);
    setShowVisionMission(false);
    setCheckoutItems(null);
    setDirectCheckoutProduct(null);
    setPendingIntent(null);
    setAuthNotice(null);
    void syncTopNavCounts();
  };

  const handleOpenProduct = (product: ProductWithMeasurement) => {
    setSelectedProduct(product);
    setDetailFeedback(null);
    setDetailError(null);
    setShowAdminCuration(false);
    setShowVisionMission(false);
    setCheckoutItems(null);
    setDirectCheckoutProduct(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenAdminCuration = () => {
    setShowAdminCuration(true);
    setShowVisionMission(false);
    setSelectedProduct(null);
    setCheckoutItems(null);
    setDirectCheckoutProduct(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenVisionMission = () => {
    setShowVisionMission(true);
    setShowAdminCuration(false);
    setSelectedProduct(null);
    setDetailFeedback(null);
    setDetailError(null);
    setCheckoutItems(null);
    setDirectCheckoutProduct(null);
    setPendingIntent(null);
    setAuthNotice(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRequireAuthFromProduct = (
    product: ProductWithMeasurement,
    intentType: 'buy_now' | 'add_to_cart' | 'chat'
  ) => {
    setPendingIntent({ type: intentType, product });
    setAuthNotice(
      intentType === 'chat'
        ? 'Masuk dulu untuk mengirim pesan kepada penjual.'
        : 'Masuk dulu untuk melanjutkan pembelian.'
    );
    setSelectedProduct(null);
    setDetailFeedback(null);
    setDetailError(null);
    setShowAdminCuration(false);
    setShowVisionMission(false);
    setCheckoutItems(null);
    setDirectCheckoutProduct(null);
    setActiveTab('akun');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRequireAuthFromCart = () => {
    setPendingIntent({ type: 'checkout' });
    setAuthNotice('Masuk dulu untuk melanjutkan pembelian.');
    setSelectedProduct(null);
    setShowAdminCuration(false);
    setShowVisionMission(false);
    setCheckoutItems(null);
    setDirectCheckoutProduct(null);
    setActiveTab('akun');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleProceedDirectCheckout = (
    product: ProductWithMeasurement,
    item: CartItemWithProduct
  ) => {
    setDirectCheckoutProduct(product);
    setCheckoutMode('direct');
    setCheckoutItems([item]);
    setSelectedProduct(null);
    setDetailFeedback(null);
    setDetailError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAuthSuccess = async (loggedInUser: UserDoc) => {
    setAuthNotice(null);
    const intent = pendingIntent;
    if (!intent) return;
    setPendingIntent(null);

    if (intent.type === 'buy_now') {
      try {
        const reservedItem = await reserveProductForDirectCheckout(
          loggedInUser.id,
          intent.product.id
        );
        handleProceedDirectCheckout(intent.product, reservedItem);
      } catch (err) {
        setSelectedProduct(intent.product);
        setDetailFeedback(null);
        setDetailError(
          err instanceof Error
            ? err.message
            : 'Gagal melanjutkan pembelian produk ini.'
        );
      }
      return;
    }

    if (intent.type === 'add_to_cart') {
      try {
        await reserveProductInCart(loggedInUser.id, intent.product.id);
        await syncCartCount();
        setSelectedProduct(intent.product);
        setDetailFeedback(
          'Produk berhasil direservasi selama 15 menit dan ditambahkan ke keranjang.'
        );
        setDetailError(null);
      } catch (err) {
        setSelectedProduct(intent.product);
        setDetailFeedback(null);
        setDetailError(
          err instanceof Error
            ? err.message
            : 'Gagal menambahkan produk ke keranjang.'
        );
      }
      return;
    }

    if (intent.type === 'chat') {
      setSelectedProduct(intent.product);
      setDetailFeedback(null);
      setDetailError(null);
      return;
    }

    if (intent.type === 'checkout') {
      try {
        const res = await fetchAndCleanUserCart(loggedInUser.id);
        setCartCount(res.items.length);
        if (res.items.length > 0) {
          setCheckoutMode('cart');
          setDirectCheckoutProduct(null);
          setCheckoutItems(res.items);
          return;
        }
      } catch {
        // Arahkan tetap ke halaman keranjang
      }
      setActiveTab('keranjang');
    }
  };

  const renderPage = () => {
    if (selectedProduct) {
      return (
        <ProductDetailPage
          key={selectedProduct.id}
          product={selectedProduct}
          initialFeedback={detailFeedback}
          initialError={detailError}
          onBack={() => {
            setSelectedProduct(null);
            setDetailFeedback(null);
            setDetailError(null);
          }}
          onSelectProduct={handleOpenProduct}
          onRequireAuth={(intent) =>
            handleRequireAuthFromProduct(selectedProduct, intent)
          }
          onOpenCart={() => handleSelectTab('keranjang')}
          onProceedDirectCheckout={(item) =>
            handleProceedDirectCheckout(selectedProduct, item)
          }
          onCartChanged={syncCartCount}
        />
      );
    }

    if (showAdminCuration && !authLoading && user?.peran === 'admin') {
      return <AdminCurationPage onProductMutated={syncTopNavCounts} />;
    }

    if (checkoutItems) {
      return (
        <CheckoutPage
          items={checkoutItems}
          checkoutMode={checkoutMode}
          onBackToCart={() => handleSelectTab('keranjang')}
          onBackFromDirect={() => {
            const returnProd = directCheckoutProduct;
            setCheckoutItems(null);
            setDirectCheckoutProduct(null);
            if (returnProd) {
              setSelectedProduct(returnProd);
              setDetailFeedback(null);
              setDetailError(null);
            }
          }}
          onCartUpdated={syncTopNavCounts}
          onNavigateAccount={() => handleSelectTab('akun')}
        />
      );
    }

    if (showVisionMission) {
      return (
        <VisionMissionPage onBackHome={() => handleSelectTab('beranda')} />
      );
    }

    if (activeTab === 'beranda') {
      return (
        <HomePage
          onNavigateSell={() => handleSelectTab('sell')}
          onNavigateVisionMission={handleOpenVisionMission}
          onSelectProduct={handleOpenProduct}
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
          onRequireAuth={handleRequireAuthFromCart}
          onExplore={() => handleSelectTab('koleksi')}
          onProceedToCheckout={(items) => {
            setCheckoutMode('cart');
            setDirectCheckoutProduct(null);
            setCheckoutItems(items);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onCartCountChange={setCartCount}
        />
      );
    }

    return (
      <AccountPage
        authNotice={authNotice}
        onAuthSuccess={handleAuthSuccess}
        onNavigateSell={() => handleSelectTab('sell')}
        onNavigateAdminCuration={handleOpenAdminCuration}
        onProductMutated={syncTopNavCounts}
      />
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F0E6] text-[#2C2623]">
      <Navbar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        cartCount={cartCount}
        accountAlertCount={accountAlertCount}
        coinBalance={coinBalance}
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
          <div className="flex flex-wrap items-center gap-4">
            <p className="font-display text-base text-[#2C2623]">loopstyle</p>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={handleOpenVisionMission}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center font-medium text-[#2C2623] hover:text-[#8B1E24] underline underline-offset-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B1E24] cursor-pointer"
            >
              Visi &amp; Misi
            </button>
          </div>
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
