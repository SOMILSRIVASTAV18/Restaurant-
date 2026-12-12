import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  ChefHat,
  ChevronLeft,
  ClipboardList,
  Home,
  LayoutDashboard,
  LogOut,
  Settings,
  ShoppingBag,
  User,
  UtensilsCrossed,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FirebaseProvider, useFirebase } from './context/FirebaseContext';
import { StorefrontView } from './components/StorefrontView';
import { CustomerOrdersView } from './components/CustomerOrdersView';
import { StaffKitchenView } from './components/StaffKitchenView';
import { OwnerDashboardView, OwnerTab } from './components/OwnerDashboardView';
import { SettingsView } from './components/SettingsView';
import { PaymentModal } from './components/PaymentModal';
import { ReceiptModal } from './components/ReceiptModal';
import { TableEntryGate } from './components/TableEntryGate';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { formatMoney } from './utils/billing';
import {
  hasOrderAlreadyBuzzed,
  isBuzzerMuted,
  markOrdersAsBuzzed,
  playOrderBuzzer,
  registerBuzzerGestureUnlock,
  setBuzzerMuted as persistBuzzerMuted,
  stopOrderBuzzer,
  subscribeBuzzerRinging,
  unlockBuzzerAudio,
} from './utils/orderBuzzer';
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
  saveStoredGuestProfile,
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
  const [ownerTab, setOwnerTab] = useState<OwnerTab>('reports');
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
  const [pendingSharedItemId, setPendingSharedItemId] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    return (params.get('item') || '').trim();
  });
  const [entryMode, setEntryMode] = useState<'pending' | 'table' | 'takeaway' | 'delivery'>('pending');
  const [lockedTableId, setLockedTableId] = useState<string>('');
  const [entryError, setEntryError] = useState<string>('');
  const [redirectToStaffAfterLogin, setRedirectToStaffAfterLogin] = useState(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [menuCategoryTarget, setMenuCategoryTarget] = useState<string | null>(null);
  const [paymentOrder, setPaymentOrder] = useState<Order | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [bannerMsg, setBannerMsg] = useState('');
  const [allOrdersLoaded, setAllOrdersLoaded] = useState(false);
  const [buzzerMuted, setBuzzerMuted] = useState(() => isBuzzerMuted());
  const [buzzerBlocked, setBuzzerBlocked] = useState(false);
  const [buzzerRinging, setBuzzerRinging] = useState(false);
  const [incomingOrderAlert, setIncomingOrderAlert] = useState<{
    orderNumber: string;
    channelLabel: string;
    totalAmount: number;
  } | null>(null);
  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const ordersBaselineReadyRef = useRef(false);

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

  const staffUid = user?.uid || '';

  // Staff / Owner subscriptions
  useEffect(() => {
    if (!authReady || !staffUid || !isStaff) {
      setAllOrders([]);
      setAllOrdersLoaded(false);
      knownOrderIdsRef.current.clear();
      ordersBaselineReadyRef.current = false;
      setIncomingOrderAlert(null);
      return;
    }
    return subscribeAllOrders((list) => {
      setAllOrders(list);
      setAllOrdersLoaded(true);
    });
  }, [authReady, staffUid, isStaff]);

  // Unlock browser Web Audio on any staff/owner interaction for reliable order buzzers
  useEffect(() => {
    if (!authReady || !staffUid || !isStaff) {
      stopOrderBuzzer();
      return;
    }
    const unsubRinging = subscribeBuzzerRinging(setBuzzerRinging);
    const unsubGesture = registerBuzzerGestureUnlock();
    return () => {
      unsubRinging();
      unsubGesture();
      stopOrderBuzzer();
    };
  }, [authReady, staffUid, isStaff]);

  // Trigger buzzer sound & live alert banner strictly once when a brand-new order arrives
  useEffect(() => {
    if (!authReady || !staffUid || !isStaff || !allOrdersLoaded) return;

    if (!ordersBaselineReadyRef.current) {
      const initialIds = allOrders.map((o) => o.id);
      knownOrderIdsRef.current = new Set(initialIds);
      markOrdersAsBuzzed(initialIds);
      ordersBaselineReadyRef.current = true;
      return;
    }

    const newlyArrived = allOrders.filter(
      (o) => !knownOrderIdsRef.current.has(o.id) && !hasOrderAlreadyBuzzed(o.id)
    );
    allOrders.forEach((o) => knownOrderIdsRef.current.add(o.id));
    if (newlyArrived.length === 0) return;

    markOrdersAsBuzzed(newlyArrived.map((o) => o.id));

    const freshPlacedOrders = newlyArrived.filter((o) => o.status === 'placed');
    if (freshPlacedOrders.length === 0) return;

    const latestOrder = freshPlacedOrders[0];
    const channelLabel =
      latestOrder.orderType === 'dine-in'
        ? `Table ${latestOrder.tableNumber || ''}`.trim()
        : latestOrder.orderType === 'delivery'
          ? 'Delivery'
          : 'Pickup';

    setIncomingOrderAlert({
      orderNumber: latestOrder.orderNumber,
      channelLabel,
      totalAmount: latestOrder.totalAmount,
    });

    void playOrderBuzzer().then((res) => {
      if (res === 'blocked') {
        setBuzzerBlocked(true);
      } else if (res === 'played') {
        setBuzzerBlocked(false);
      }
    });
  }, [allOrders, allOrdersLoaded, authReady, staffUid, isStaff]);

  useEffect(() => {
    if (!incomingOrderAlert || buzzerBlocked) return;
    const timer = window.setTimeout(() => setIncomingOrderAlert(null), 6500);
    return () => window.clearTimeout(timer);
  }, [incomingOrderAlert, buzzerBlocked]);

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
      setView((prev) =>
        prev === 'storefront' || prev === 'menu' || prev === 'orders' ? 'owner' : prev
      );
    } else {
      setView('staff');
    }
  }, [redirectToStaffAfterLogin, authReady, isStaff, isOwner]);

  const settings = liveSettings || DEFAULT_SETTINGS;
  const isSamplePreview = liveMenu.length === 0 || liveTables.length === 0;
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

  const sharedPreviewItem = useMemo(
    () => (pendingSharedItemId ? menuItems.find((m) => m.id === pendingSharedItemId) || null : null),
    [pendingSharedItemId, menuItems]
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
        liveSettings?.pickupEnabled !== false || liveSettings?.deliveryEnabled !== false
          ? `Table "${pendingUrlTableParam}" was not found. Scan a valid table QR or choose an available order channel.`
          : `Table "${pendingUrlTableParam}" was not found. Scan a valid table QR or enter a valid table code.`
      );
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.delete('table');
        url.searchParams.delete('code');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    }
    setPendingUrlTableParam('');
  }, [tablesLoaded, pendingUrlTableParam, tables, liveSettings]);

  const lockedTable = useMemo(
    () => (entryMode === 'table' ? tables.find((t) => t.id === lockedTableId) || null : null),
    [entryMode, tables, lockedTableId]
  );

  // If an already-entered table is deleted live by owner, safely return to gate
  useEffect(() => {
    if (tablesLoaded && entryMode === 'table' && lockedTableId && !lockedTable) {
      setEntryMode('pending');
      setLockedTableId('');
      setEntryError('This table is no longer available. Scan another table QR or enter a valid code.');
    }
  }, [tablesLoaded, entryMode, lockedTableId, lockedTable]);

  // If admin disables pickup or delivery live while a customer is in that mode, return to gate
  useEffect(() => {
    if (!liveSettings) return;
    if (liveSettings.pickupEnabled === false && entryMode === 'takeaway') {
      setCartOpen(false);
      setLockedTableId('');
      setEntryMode('pending');
      setEntryError('Pickup ordering is currently disabled. Please choose another available channel.');
    } else if (liveSettings.deliveryEnabled === false && entryMode === 'delivery') {
      setCartOpen(false);
      setLockedTableId('');
      setEntryMode('pending');
      setEntryError('Delivery ordering is currently disabled. Please choose another available channel.');
    }
  }, [liveSettings, entryMode]);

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

  const clearSharedItemParam = () => {
    setPendingSharedItemId('');
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('item')) {
        url.searchParams.delete('item');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    }
  };

  const exitToEntryGate = () => {
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('table');
      url.searchParams.delete('code');
      url.searchParams.delete('item');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
    setPendingSharedItemId('');
    setCartOpen(false);
    setLockedTableId('');
    setEntryMode('pending');
    setEntryError('');
    setView('storefront');
  };

  const navItems: { id: WorkspaceView; label: string; tab?: OwnerTab }[] = isOwner
    ? [
        { id: 'owner', label: 'Owner', tab: 'reports' },
        { id: 'owner', label: `Orders${allOrders.length > 0 ? ` (${allOrders.length})` : ''}`, tab: 'orders' },
        { id: 'staff', label: 'Kitchen' },
        { id: 'owner', label: 'Availability', tab: 'availability' },
        { id: 'settings', label: 'Settings' },
      ]
    : isStaff
      ? [{ id: 'staff', label: 'Kitchen' }]
      : [
          { id: 'storefront', label: 'Home' },
          { id: 'menu', label: 'Menu' },
          { id: 'orders', label: `Orders${customerOrders.length > 0 ? ` (${customerOrders.length})` : ''}` },
        ];

  const activeView: WorkspaceView = isOwner
    ? view === 'owner' || view === 'staff' || view === 'settings'
      ? view
      : 'owner'
    : isStaff
      ? 'staff'
      : view === 'orders' || view === 'menu'
        ? view
        : 'storefront';

  const pendingOwnerOrdersCount = useMemo(
    () =>
      allOrders.filter(
        (o) => o.status !== 'completed' && o.status !== 'cancelled'
      ).length,
    [allOrders]
  );

  const loggedInDisplayName =
    user?.displayName?.trim() || (user?.email ? user.email.split('@')[0] : '');
  const headerProfileLabel = user
    ? loggedInDisplayName || 'Account'
    : guestName.trim() || 'Profile';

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
        sharedItem={sharedPreviewItem}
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
        onSelectDelivery={() => {
          setLockedTableId('');
          setEntryMode('delivery');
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
            className="inline-flex items-center gap-2.5 text-lg sm:text-xl font-bold tracking-tight text-zinc-950 whitespace-nowrap shrink-0 cursor-pointer min-w-0"
          >
            {settings.logoUrl && (
              <img
                src={settings.logoUrl}
                alt={settings.restaurantName}
                className="h-8 w-auto max-w-[120px] object-contain shrink-0"
              />
            )}
            <span className="truncate">{settings.restaurantName}</span>
          </button>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-600"
          >
            {navItems.map((item) => {
              const active =
                item.tab !== undefined
                  ? activeView === 'owner' &&
                    (item.tab === 'reports'
                      ? ownerTab !== 'orders' && ownerTab !== 'availability'
                      : ownerTab === item.tab)
                  : activeView === item.id && !cartOpen;
              return (
                <button
                  key={`${item.id}_${item.tab || item.label}`}
                  type="button"
                  onClick={() => {
                    setCartOpen(false);
                    if (item.id === 'menu') setMenuCategoryTarget(null);
                    if (item.tab !== undefined) {
                      if (item.tab === 'reports') {
                        if (ownerTab === 'orders' || ownerTab === 'availability') {
                          setOwnerTab('reports');
                        }
                      } else {
                        setOwnerTab(item.tab);
                      }
                    }
                    setView(item.id);
                  }}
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
            {!isStaff && (
              <button
                type="button"
                onClick={() => {
                  if (activeView === 'orders') setView('storefront');
                  setCartOpen(true);
                }}
                className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 inline-flex items-center gap-1.5 ${
                  cartOpen
                    ? 'text-[#FF5A1F] border-[#FF5A1F] font-semibold'
                    : 'border-transparent hover:text-zinc-950 hover:border-zinc-300'
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Cart ({cartCount})</span>
              </button>
            )}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton restaurantName={settings.restaurantName} />
            {isStaff ? (
              <>
                <button
                  type="button"
                  onClick={async () => {
                    const nextMuted = !buzzerMuted;
                    setBuzzerMuted(nextMuted);
                    persistBuzzerMuted(nextMuted);
                    if (nextMuted) {
                      stopOrderBuzzer();
                    } else {
                      await unlockBuzzerAudio();
                      setBuzzerBlocked(false);
                    }
                  }}
                  aria-label={buzzerMuted ? 'Unmute order buzzer' : 'Mute order buzzer'}
                  title={buzzerMuted ? 'Order Buzzer Muted (tap to enable)' : 'Order Buzzer On (tap to mute)'}
                  className={`relative w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                    buzzerMuted
                      ? 'bg-[#F5F5F7] text-zinc-500 hover:bg-zinc-200'
                      : 'bg-orange-50 text-[#FF5A1F] hover:bg-orange-100'
                  }`}
                >
                  {buzzerMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  {!buzzerMuted && (buzzerRinging || incomingOrderAlert) && (
                    <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#FF5A1F] animate-ping" />
                  )}
                </button>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => setView('settings')}
                    aria-label="Restaurant Settings"
                    title="Settings"
                    className={`md:hidden w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                      activeView === 'settings'
                        ? 'bg-[#FF5A1F] text-white'
                        : 'bg-[#F5F5F7] text-zinc-700 hover:bg-zinc-200'
                    }`}
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                )}
                <span className="hidden sm:inline-flex items-center px-3 py-1 rounded-full bg-orange-50 text-[#FF5A1F] text-xs font-semibold">
                  {isOwner ? 'Owner' : staffProfile?.role || 'Staff'}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    exitToEntryGate();
                  }}
                  className="min-h-[36px] sm:min-h-[38px] inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-zinc-800 bg-[#F5F5F7] hover:bg-zinc-200 rounded-full whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setShowProfileModal(true)}
                className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-zinc-900 bg-[#F5F5F7] hover:bg-zinc-200/80 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <User className="w-4 h-4 text-[#FF5A1F] shrink-0" />
                <span className="truncate max-w-[140px]">{headerProfileLabel}</span>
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

        {isStaff && incomingOrderAlert && (
          <div className="mb-5 bg-[#FF5A1F] text-white rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
            <div className="flex items-center gap-2.5 min-w-0">
              <BellRing className="w-4 h-4 shrink-0 animate-bounce" />
              <p className="text-xs sm:text-sm font-semibold truncate">
                New Order #{incomingOrderAlert.orderNumber} · {incomingOrderAlert.channelLabel} ·{' '}
                {formatMoney(incomingOrderAlert.totalAmount, settings.currencySymbol)}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {buzzerBlocked && (
                <button
                  type="button"
                  onClick={async () => {
                    await unlockBuzzerAudio();
                    const res = await playOrderBuzzer({ force: true });
                    setBuzzerBlocked(res === 'blocked');
                  }}
                  className="px-3 py-1.5 rounded-full bg-white text-[#FF5A1F] text-xs font-bold cursor-pointer"
                >
                  Enable Sound
                </button>
              )}
              {buzzerRinging && (
                <button
                  type="button"
                  onClick={() => stopOrderBuzzer()}
                  className="px-3 py-1.5 rounded-full bg-white text-[#FF5A1F] text-xs font-bold cursor-pointer"
                >
                  Stop Buzzer
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  stopOrderBuzzer();
                  if (isOwner) {
                    setOwnerTab('orders');
                    setView('owner');
                  } else {
                    setView('staff');
                  }
                  setIncomingOrderAlert(null);
                }}
                className="px-3 py-1.5 rounded-full bg-zinc-950/20 hover:bg-zinc-950/30 text-white text-xs font-semibold cursor-pointer"
              >
                View
              </button>
              <button
                type="button"
                onClick={() => {
                  stopOrderBuzzer();
                  setIncomingOrderAlert(null);
                  setBuzzerBlocked(false);
                }}
                className="px-2 py-1 text-xs text-white/85 hover:text-white cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {!isStaff && (activeView === 'storefront' || activeView === 'menu') && (
          <StorefrontView
            activeMode={activeView === 'menu' ? 'menu' : 'home'}
            menuCategoryTarget={menuCategoryTarget}
            onClearCategoryTarget={() => setMenuCategoryTarget(null)}
            sharedItemId={pendingSharedItemId || null}
            onClearSharedItem={clearSharedItemParam}
            onSwitchToMenu={(categoryName) => {
              setMenuCategoryTarget(categoryName || null);
              setView('menu');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            settings={settings}
            categories={categories}
            menuItems={menuItems}
            offers={offers}
            diningMode={
              entryMode === 'delivery'
                ? 'delivery'
                : entryMode === 'takeaway'
                  ? 'takeaway'
                  : 'table'
            }
            lockedTable={lockedTable}
            onChangeDiningMode={exitToEntryGate}
            isSamplePreview={isSamplePreview}
            cart={cart}
            setCart={setCart}
            cartOpen={cartOpen}
            setCartOpen={setCartOpen}
            guestName={guestName}
            guestPhone={guestPhone}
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
            onBackToMenu={() => setView('menu')}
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
            activeTab={ownerTab}
            onTabChange={setOwnerTab}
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
          className="no-print md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-zinc-200 h-16 grid grid-cols-4 items-center px-1"
        >
          <button
            type="button"
            onClick={() => {
              if (ownerTab === 'orders' || ownerTab === 'availability') {
                setOwnerTab('reports');
              }
              setView('owner');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer ${
              activeView === 'owner' && ownerTab !== 'orders' && ownerTab !== 'availability'
                ? 'text-[#FF5A1F]'
                : 'text-zinc-500'
            }`}
          >
            <LayoutDashboard className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Owner</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOwnerTab('orders');
              setView('owner');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`relative flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer ${
              activeView === 'owner' && ownerTab === 'orders'
                ? 'text-[#FF5A1F]'
                : 'text-zinc-500'
            }`}
          >
            <span className="relative">
              <ClipboardList className="w-5 h-5" />
              {pendingOwnerOrdersCount > 0 && (
                <span className="absolute -top-1 -right-2 min-w-[15px] h-[15px] px-1 rounded-full bg-[#FF5A1F] text-white text-[9px] font-bold flex items-center justify-center">
                  {pendingOwnerOrdersCount}
                </span>
              )}
            </span>
            <span className="text-[10px] font-semibold">Orders</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setView('staff');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer ${
              activeView === 'staff' ? 'text-[#FF5A1F]' : 'text-zinc-500'
            }`}
          >
            <ChefHat className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Kitchen</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOwnerTab('availability');
              setView('owner');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer ${
              activeView === 'owner' && ownerTab === 'availability'
                ? 'text-[#FF5A1F]'
                : 'text-zinc-500'
            }`}
          >
            <CheckCircle2 className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Availability</span>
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
              window.scrollTo({ top: 0, behavior: 'smooth' });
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
              setMenuCategoryTarget(null);
              setView('menu');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer ${
              activeView === 'menu' && !cartOpen ? 'text-[#FF5A1F]' : 'text-zinc-500'
            }`}
          >
            <UtensilsCrossed className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Menu</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (activeView === 'orders') setView('storefront');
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
            onClick={() => {
              setCartOpen(false);
              setView('orders');
            }}
            className={`flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer ${
              activeView === 'orders' && !cartOpen ? 'text-[#FF5A1F]' : 'text-zinc-500'
            }`}
          >
            <div className="relative">
              <ClipboardList className="w-5 h-5" />
              {customerOrders.length > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-zinc-900 text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {customerOrders.length}
                </span>
              )}
            </div>
            <span className="text-[10px] font-semibold">Orders</span>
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
              <>
                <span>{settings.openingHours}</span>
                <button
                  type="button"
                  onClick={() => {
                    setRedirectToStaffAfterLogin(true);
                    signInWithGoogle();
                  }}
                  className="text-[11px] text-zinc-400 hover:text-zinc-700 underline underline-offset-2 cursor-pointer"
                >
                  Team Sign In
                </button>
              </>
            )}
          </div>
        </div>
      </footer>

      {showProfileModal && (
        <div
          className="fixed inset-0 z-50 bg-zinc-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Profile Details"
        >
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="w-10 h-10 rounded-full border border-zinc-200 flex items-center justify-center text-zinc-800 hover:bg-zinc-100 cursor-pointer"
                aria-label="Back"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <span className="text-base font-bold text-zinc-950">Profile</span>
              <span className="w-10" />
            </div>

            <div className="text-center space-y-1">
              <div className="w-16 h-16 rounded-full bg-[#F5F5F7] mx-auto flex items-center justify-center">
                <User className="w-7 h-7 text-[#FF5A1F]" />
              </div>
              {user ? (
                <div className="pt-1 space-y-0.5">
                  <p className="text-sm font-bold text-zinc-950">{loggedInDisplayName}</p>
                  {user.email && <p className="text-xs text-zinc-500">{user.email}</p>}
                  <p className="text-[11px] text-[#FF5A1F] font-medium pt-0.5">
                    Orders use your signed-in account name automatically
                  </p>
                </div>
              ) : (
                <p className="text-xs text-zinc-500 pt-1">
                  Optional details for your order — no login required.
                </p>
              )}
            </div>

            <div className="space-y-4">
              {!user && (
                <div>
                  <label className="block text-xs font-semibold text-zinc-800 mb-1.5">Name</label>
                  <input
                    type="text"
                    value={guestName}
                    onChange={(e) => {
                      setGuestName(e.target.value);
                      saveStoredGuestProfile(e.target.value, guestPhone);
                    }}
                    placeholder="Enter your name"
                    maxLength={100}
                    className="w-full h-12 px-4 text-sm bg-[#F5F5F7] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#FF5A1F]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-zinc-800 mb-1.5">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={guestPhone}
                  onChange={(e) => {
                    setGuestPhone(e.target.value);
                    saveStoredGuestProfile(guestName, e.target.value);
                  }}
                  placeholder="Enter phone number"
                  maxLength={40}
                  className="w-full h-12 px-4 text-sm font-mono bg-[#F5F5F7] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#FF5A1F]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="w-full h-12 rounded-full bg-[#FF5A1F] hover:bg-[#E84D14] text-white text-sm font-semibold cursor-pointer"
              >
                Done
              </button>
              {user && (
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    setShowProfileModal(false);
                  }}
                  className="w-full h-11 rounded-full bg-[#F5F5F7] hover:bg-zinc-200 text-zinc-800 text-xs font-semibold cursor-pointer"
                >
                  Sign Out
                </button>
              )}
            </div>
          </div>
        </div>
      )}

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

      <OfflineIndicator />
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
