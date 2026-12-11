import { useEffect, useMemo, useState } from 'react';
import {
  ChefHat,
  ClipboardList,
  Home,
  LayoutDashboard,
  LogOut,
  Settings,
  ShoppingBag,
  User,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FirebaseProvider, useFirebase } from './context/FirebaseContext';
import { StorefrontView } from './components/StorefrontView';
import { CustomerOrdersView } from './components/CustomerOrdersView';
import { StaffKitchenView } from './components/StaffKitchenView';
import { OwnerDashboardView } from './components/OwnerDashboardView';
import { SettingsView } from './components/SettingsView';
import { PaymentModal } from './components/PaymentModal';
import { ReceiptModal } from './components/ReceiptModal';
import { TableEntryGate } from './components/TableEntryGate';
import { resolveTableByInput } from './utils/tableCode';
import {
  DEFAULT_SETTINGS,
  STARTER_CATEGORIES,
  STARTER_MENU_ITEMS,
  STARTER_OFFERS,
  STARTER_TABLES,
} from './data/seedData';
import {
  getGuestOrderIds,
  getStoredGuestProfile,
  publishStarterRestaurantCatalog,
  subscribeAllOrders,
  subscribeCategories,
  subscribeGuestOrders,
  subscribeMenuItems,
  subscribeMyOrders,
  subscribeOffers,
  subscribeSettings,
  subscribeStaff,
  subscribeTables,
} from './services/firestoreService';
import {
  CartItem,
  DiningTable,
  MenuCategoryDoc,
  MenuItem,
  Offer,
  Order,
  RestaurantSettings,
  StaffMember,
  WorkspaceView,
} from './types';

function RestaurantWorkspace() {
  const { user, authReady, isOwner, isStaff, staffProfile, signInWithGoogle, logout, authError } =
    useFirebase();

  const [view, setView] = useState<WorkspaceView>('storefront');
  const [liveSettings, setLiveSettings] = useState<RestaurantSettings | null>(null);
  const [liveCategories, setLiveCategories] = useState<MenuCategoryDoc[]>([]);
  const [liveMenu, setLiveMenu] = useState<MenuItem[]>([]);
  const [liveOffers, setLiveOffers] = useState<Offer[]>([]);
  const [liveTables, setLiveTables] = useState<DiningTable[]>([]);
  const [tablesLoaded, setTablesLoaded] = useState(false);
  const [signedInOrders, setSignedInOrders] = useState<Order[]>([]);
  const [guestOrders, setGuestOrders] = useState<Order[]>([]);
  const [guestOrderIds, setGuestOrderIds] = useState<string[]>(() => getGuestOrderIds());
  const [allOrders, setAllOrders] = useState<Order[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);

  const initialGuestProfile = useMemo(() => getStoredGuestProfile(), []);
  const [guestName, setGuestName] = useState(initialGuestProfile.name);
  const [guestPhone, setGuestPhone] = useState(initialGuestProfile.phone);

  const [pendingUrlTableParam, setPendingUrlTableParam] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    return (params.get('table') || params.get('code') || '').trim();
  });
  const [entryMode, setEntryMode] = useState<'pending' | 'table' | 'takeaway'>('pending');
  const [lockedTableId, setLockedTableId] = useState<string>('');
  const [entryError, setEntryError] = useState<string>('');
  const [redirectToStaffAfterLogin, setRedirectToStaffAfterLogin] = useState(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [paymentOrder, setPaymentOrder] = useState<Order | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [bannerMsg, setBannerMsg] = useState('');

  // Public storefront subscriptions
  useEffect(() => {
    const u1 = subscribeSettings(setLiveSettings);
    const u2 = subscribeCategories(setLiveCategories);
    const u3 = subscribeMenuItems(setLiveMenu);
    const u4 = subscribeOffers(setLiveOffers);
    const u5 = subscribeTables((list) => {
      setLiveTables(list);
      setTablesLoaded(true);
    });
    return () => {
      u1();
      u2();
      u3();
      u4();
      u5();
    };
  }, []);

  // Guest orders subscription (no login required)
  useEffect(() => {
    return subscribeGuestOrders(guestOrderIds, setGuestOrders);
  }, [guestOrderIds]);

  // Authenticated user's orders (in addition to guest orders)
  useEffect(() => {
    if (!authReady || !user) {
      setSignedInOrders([]);
      return;
    }
    return subscribeMyOrders(user.uid, setSignedInOrders);
  }, [authReady, user]);

  // Staff / Owner subscriptions
  useEffect(() => {
    if (!authReady || !user || !isStaff) {
      setAllOrders([]);
      return;
    }
    return subscribeAllOrders(setAllOrders);
  }, [authReady, user, isStaff]);

  useEffect(() => {
    if (!authReady || !user || !isOwner) {
      setStaff([]);
      return;
    }
    return subscribeStaff(setStaff);
  }, [authReady, user, isOwner]);

  // Route Staff & Owner strictly to their own portal on login or load
  useEffect(() => {
    if (!authReady || !isStaff) return;
    if (redirectToStaffAfterLogin) {
      setRedirectToStaffAfterLogin(false);
    }
    if (isOwner) {
      setView((prev) => (prev === 'storefront' || prev === 'orders' ? 'owner' : prev));
    } else {
      setView('staff');
    }
  }, [redirectToStaffAfterLogin, authReady, isStaff, isOwner]);

  const settings = liveSettings || DEFAULT_SETTINGS;
  const isSamplePreview = liveMenu.length === 0;
  const categories: MenuCategoryDoc[] = useMemo(
    () => (liveCategories.length > 0 ? liveCategories : STARTER_CATEGORIES),
    [liveCategories]
  );
  const menuItems: MenuItem[] = useMemo(
    () => (liveMenu.length > 0 ? liveMenu : STARTER_MENU_ITEMS),
    [liveMenu]
  );
  const offers: Offer[] = useMemo(
    () => (liveOffers.length > 0 ? liveOffers : STARTER_OFFERS),
    [liveOffers]
  );
  const tables: DiningTable[] = useMemo(
    () => (liveTables.length > 0 ? liveTables : STARTER_TABLES),
    [liveTables]
  );

  // Resolve scanned QR ?table= / ?code= URL param once live tables load
  useEffect(() => {
    if (!tablesLoaded || !pendingUrlTableParam) return;
    const matched = resolveTableByInput(pendingUrlTableParam, tables);
    if (matched) {
      setLockedTableId(matched.id);
      setEntryMode('table');
      setEntryError('');
    } else {
      setLockedTableId('');
      setEntryMode('pending');
      setEntryError(
        `Table "${pendingUrlTableParam}" was not found. Scan a valid table QR or choose Pickup / Takeaway.`
      );
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.delete('table');
        url.searchParams.delete('code');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    }
    setPendingUrlTableParam('');
  }, [tablesLoaded, pendingUrlTableParam, tables]);

  const lockedTable = useMemo(
    () => (entryMode === 'table' ? tables.find((t) => t.id === lockedTableId) || null : null),
    [entryMode, tables, lockedTableId]
  );

  // If an already-entered table is deleted live by owner, safely return to gate
  useEffect(() => {
    if (tablesLoaded && entryMode === 'table' && lockedTableId && !lockedTable) {
      setEntryMode('pending');
      setLockedTableId('');
      setEntryError('This table is no longer available. Scan another table QR or choose Pickup / Takeaway.');
    }
  }, [tablesLoaded, entryMode, lockedTableId, lockedTable]);

  // Merge guest orders & signed-in orders deduplicated by ID
  const customerOrders = useMemo(() => {
    const map = new Map<string, Order>();
    for (const o of guestOrders) map.set(o.id, o);
    for (const o of signedInOrders) map.set(o.id, o);
    return Array.from(map.values()).sort(
      (a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
    );
  }, [guestOrders, signedInOrders]);

  // Sync open modals with real-time updates
  const activePaymentOrder = useMemo(() => {
    if (!paymentOrder) return null;
    return (
      customerOrders.find((o) => o.id === paymentOrder.id) ||
      allOrders.find((o) => o.id === paymentOrder.id) ||
      paymentOrder
    );
  }, [paymentOrder, customerOrders, allOrders]);

  const activeReceiptOrder = useMemo(() => {
    if (!receiptOrder) return null;
    return (
      customerOrders.find((o) => o.id === receiptOrder.id) ||
      allOrders.find((o) => o.id === receiptOrder.id) ||
      receiptOrder
    );
  }, [receiptOrder, customerOrders, allOrders]);

  const cartCount = cart.reduce((sum, entry) => sum + entry.quantity, 0);

  const exitToEntryGate = () => {
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('table');
      url.searchParams.delete('code');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
    setCartOpen(false);
    setLockedTableId('');
    setEntryMode('pending');
    setEntryError('');
    setView('storefront');
  };

  const navItems: { id: WorkspaceView; label: string }[] = isOwner
    ? [
        { id: 'owner', label: 'Owner' },
        { id: 'staff', label: 'Kitchen' },
        { id: 'settings', label: 'Settings' },
      ]
    : isStaff
      ? [{ id: 'staff', label: 'Kitchen & Floor' }]
      : [
          { id: 'storefront', label: 'Menu' },
          {
            id: 'orders',
            label: `Orders${customerOrders.length > 0 ? ` (${customerOrders.length})` : ''}`,
          },
        ];

  const activeView: WorkspaceView = isOwner
    ? view === 'owner' || view === 'staff' || view === 'settings'
      ? view
      : 'owner'
    : isStaff
      ? 'staff'
      : view === 'orders'
        ? 'orders'
        : 'storefront';

  // Loading state while resolving a scanned QR ?table= link from Firestore (customers only)
  if (!isStaff && pendingUrlTableParam && !tablesLoaded) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center p-6 text-center space-y-3">
        <div className="w-12 h-12 rounded-full border-4 border-zinc-200 border-t-[#FF5A1F] animate-spin" />
        <p className="text-sm font-semibold text-zinc-900">Opening table menu...</p>
      </div>
    );
  }

  // Require table QR scan, table code entry, or Pickup/Takeaway before entering customer app
  if (!isStaff && entryMode === 'pending') {
    return (
      <TableEntryGate
        settings={settings}
        tables={tables}
        initialError={entryError}
        onSelectTable={(table) => {
          setLockedTableId(table.id);
          setEntryMode('table');
          setEntryError('');
          setView('storefront');
        }}
        onSelectTakeaway={() => {
          setLockedTableId('');
          setEntryMode('takeaway');
          setEntryError('');
          setView('storefront');
        }}
        onStaffLogin={() => {
          setRedirectToStaffAfterLogin(true);
          signInWithGoogle();
        }}
        isStaffSignedIn={isStaff}
        onOpenStaffView={() => setView(isOwner ? 'owner' : 'staff')}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-white text-zinc-900">
      {/* Top Bar */}
      <header className="no-print bg-white border-b border-zinc-100 md:sticky md:top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
          <button
            type="button"
            onClick={() => setView(isOwner ? 'owner' : isStaff ? 'staff' : 'storefront')}
            className="text-lg sm:text-xl font-bold tracking-tight text-zinc-950 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {settings.restaurantName}
          </button>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-600"
          >
            {navItems.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                    active
                      ? 'text-[#FF5A1F] border-[#FF5A1F] font-semibold'
                      : 'border-transparent hover:text-zinc-950 hover:border-zinc-300'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            {!user && (
              <button
                type="button"
                onClick={() => signInWithGoogle()}
                className="py-1 whitespace-nowrap shrink-0 text-zinc-500 hover:text-zinc-900 cursor-pointer"
              >
                Staff Login
              </button>
            )}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {isStaff ? (
              <>
                <span className="hidden sm:inline-flex items-center px-3 py-1 rounded-full bg-orange-50 text-[#FF5A1F] text-xs font-semibold">
                  {isOwner ? 'Owner' : staffProfile?.role || 'Staff'}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    exitToEntryGate();
                  }}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-zinc-800 bg-[#F5F5F7] hover:bg-zinc-200 rounded-full whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setView('storefront');
                  setCartOpen(true);
                }}
                className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#FF5A1F] hover:bg-[#E84D14] rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Cart ({cartCount})</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-7">
        {authError && (
          <div className="mb-5 bg-red-50 border border-red-200 text-red-800 text-xs rounded-2xl px-4 py-3">
            {authError}
          </div>
        )}

        {bannerMsg && (
          <div className="mb-5 bg-orange-50 border border-orange-200 text-zinc-900 text-xs font-semibold rounded-2xl px-4 py-3">
            {bannerMsg}
          </div>
        )}

        {!isStaff && activeView === 'storefront' && (
          <StorefrontView
            settings={settings}
            categories={categories}
            menuItems={menuItems}
            offers={offers}
            diningMode={entryMode === 'takeaway' ? 'takeaway' : 'table'}
            lockedTable={lockedTable}
            onChangeDiningMode={exitToEntryGate}
            isSamplePreview={isSamplePreview}
            cart={cart}
            setCart={setCart}
            cartOpen={cartOpen}
            setCartOpen={setCartOpen}
            guestName={guestName}
            setGuestName={setGuestName}
            guestPhone={guestPhone}
            setGuestPhone={setGuestPhone}
            isOwner={isOwner}
            onPublishStarter={async () => {
              await publishStarterRestaurantCatalog();
              setBannerMsg('Starter menu, categories, offers, tables, and settings published.');
              setTimeout(() => setBannerMsg(''), 4000);
            }}
            onOrderCreated={(orderId, orderObj) => {
              setGuestOrderIds((prev) => [orderId, ...prev.filter((id) => id !== orderId)]);
              setView('orders');
              if (orderObj.paymentMethod === 'upi') {
                setPaymentOrder(orderObj);
              } else {
                setReceiptOrder(orderObj);
              }
            }}
          />
        )}

        {!isStaff && activeView === 'orders' && (
          <CustomerOrdersView
            orders={customerOrders}
            settings={settings}
            onOpenPayment={(order) => setPaymentOrder(order)}
            onOpenReceipt={(order) => setReceiptOrder(order)}
            onBackToMenu={() => setView('storefront')}
          />
        )}

        {activeView === 'staff' && isStaff && (
          <StaffKitchenView
            orders={allOrders}
            tables={tables}
            settings={settings}
            onOpenReceipt={(order) => setReceiptOrder(order)}
          />
        )}

        {activeView === 'owner' && isOwner && (
          <OwnerDashboardView
            settings={settings}
            categories={categories}
            menuItems={menuItems}
            offers={offers}
            tables={tables}
            orders={allOrders}
            staff={staff}
            isSamplePreview={isSamplePreview}
            onPublishStarter={async () => {
              await publishStarterRestaurantCatalog();
              setBannerMsg('Starter menu, categories, offers, tables, and settings published.');
              setTimeout(() => setBannerMsg(''), 4000);
            }}
            onOpenReceipt={(order) => setReceiptOrder(order)}
          />
        )}

        {activeView === 'settings' && isOwner && <SettingsView settings={settings} />}
      </main>

      {/* Mobile Fixed Bottom Navigation Bar */}
      {isOwner ? (
        <nav
          aria-label="Owner mobile navigation"
          className="no-print md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-zinc-200 h-16 grid grid-cols-4 items-center px-2"
        >
          <button
            type="button"
            onClick={() => setView('owner')}
            className={`flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer ${
              activeView === 'owner' ? 'text-[#FF5A1F]' : 'text-zinc-500'
            }`}
          >
            <LayoutDashboard className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Owner</span>
          </button>

          <button
            type="button"
            onClick={() => setView('staff')}
            className={`flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer ${
              activeView === 'staff' ? 'text-[#FF5A1F]' : 'text-zinc-500'
            }`}
          >
            <ChefHat className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Kitchen</span>
          </button>

          <button
            type="button"
            onClick={() => setView('settings')}
            className={`flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer ${
              activeView === 'settings' ? 'text-[#FF5A1F]' : 'text-zinc-500'
            }`}
          >
            <Settings className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Settings</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              await logout();
              exitToEntryGate();
            }}
            className="flex flex-col items-center justify-center gap-0.5 h-full text-zinc-500 cursor-pointer"
          >
            <LogOut className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Sign Out</span>
          </button>
        </nav>
      ) : !isStaff ? (
        <nav
          aria-label="Mobile navigation"
          className="no-print md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-zinc-200 h-16 grid grid-cols-4 items-center px-2"
        >
          <button
            type="button"
            onClick={() => {
              setCartOpen(false);
              setView('storefront');
            }}
            className={`flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer ${
              activeView === 'storefront' && !cartOpen ? 'text-[#FF5A1F]' : 'text-zinc-500'
            }`}
          >
            <Home className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Home</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setCartOpen(false);
              setView('orders');
            }}
            className={`flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer ${
              activeView === 'orders' && !cartOpen ? 'text-[#FF5A1F]' : 'text-zinc-500'
            }`}
          >
            <ClipboardList className="w-5 h-5" />
            <span className="text-[10px] font-semibold">
              Orders{customerOrders.length > 0 ? ` (${customerOrders.length})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setView('storefront');
              setCartOpen(true);
            }}
            className={`relative flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer ${
              cartOpen ? 'text-[#FF5A1F]' : 'text-zinc-500'
            }`}
          >
            <div className="relative">
              <ShoppingBag className="w-5 h-5" />
              {cartCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#FF5A1F] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {cartCount}
                </span>
              )}
            </div>
            <span className="text-[10px] font-semibold">Cart</span>
          </button>

          <button
            type="button"
            onClick={() => signInWithGoogle()}
            className="flex flex-col items-center justify-center gap-0.5 h-full text-zinc-500 cursor-pointer"
          >
            <User className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Staff</span>
          </button>
        </nav>
      ) : null}

      <footer className="no-print border-t border-zinc-100 bg-white mt-auto pb-16 md:pb-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-zinc-500">
          <div>
            <p className="font-semibold text-zinc-900">{settings.restaurantName}</p>
            <p>
              {settings.address} · {settings.phone}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {user ? (
              <>
                <span className="text-zinc-600">
                  {user.email} ({isOwner ? 'Owner' : staffProfile ? staffProfile.role : 'Signed In'})
                </span>
                <button
                  type="button"
                  onClick={() => logout()}
                  className="inline-flex items-center gap-1.5 text-zinc-700 hover:text-zinc-950 font-medium cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </>
            ) : (
              <span>{settings.openingHours}</span>
            )}
          </div>
        </div>
      </footer>

      {activePaymentOrder && (
        <PaymentModal
          order={activePaymentOrder}
          settings={settings}
          onClose={() => setPaymentOrder(null)}
          onOpenReceipt={(ord) => setReceiptOrder(ord)}
          onSuccess={(msg) => {
            setBannerMsg(msg);
            setTimeout(() => setBannerMsg(''), 4000);
          }}
        />
      )}

      {activeReceiptOrder && (
        <ReceiptModal
          order={activeReceiptOrder}
          settings={settings}
          onClose={() => setReceiptOrder(null)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FirebaseProvider>
        <RestaurantWorkspace />
      </FirebaseProvider>
    </ErrorBoundary>
  );
}
