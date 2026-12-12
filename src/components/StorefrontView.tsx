import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Crosshair,
  Flame,
  Loader2,
  MapPin,
  Minus,
  Pizza,
  Plus,
  QrCode,
  Search,
  Share2,
  Store,
  Truck,
  Utensils,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {
  CartItem,
  DiningTable,
  FIELD_LIMITS,
  MenuCategoryDoc,
  MenuCustomization,
  MenuItem,
  MenuSizeOption,
  Offer,
  Order,
  PaymentMethod,
  RestaurantSettings,
} from '../types';
import { DeliveryLocationMap } from './DeliveryLocationMap';
import { DishVisual } from './DishVisual';
import { calculateBill, formatMoney, getEffectivePrice } from '../utils/billing';
import { requestBrowserLocation, reverseGeocodeLocation } from '../utils/deliveryLocation';
import {
  addGuestOrderId,
  createOrder,
  getOrCreateGuestToken,
} from '../services/firestoreService';
import { useFirebase } from '../context/FirebaseContext';

import { shareOrCopyItem } from '../utils/shareItem';

interface StorefrontViewProps {
  activeMode: 'home' | 'menu';
  menuCategoryTarget?: string | null;
  onClearCategoryTarget?: () => void;
  sharedItemId?: string | null;
  onClearSharedItem?: () => void;
  onSwitchToMenu: (categoryName?: string) => void;
  settings: RestaurantSettings;
  categories: MenuCategoryDoc[];
  menuItems: MenuItem[];
  offers: Offer[];
  diningMode: 'table' | 'takeaway' | 'delivery';
  lockedTable: DiningTable | null;
  onChangeDiningMode: () => void;
  isSamplePreview: boolean;
  cart: CartItem[];
  setCart: React.Dispatch<React.SetStateAction<CartItem[]>>;
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  guestName: string;
  guestPhone: string;
  onOrderCreated: (orderId: string, orderObj: Order) => void;
  onPublishStarter?: () => Promise<void>;
  isOwner: boolean;
}

function getCategoryIcon(name: string) {
  const lower = name.toLowerCase();
  if (lower.includes('pizza') || lower.includes('flatbread')) return Pizza;
  if (lower.includes('drink') || lower.includes('beverage') || lower.includes('coffee'))
    return Coffee;
  if (lower.includes('grill') || lower.includes('starter') || lower.includes('tikka'))
    return Flame;
  if (lower.includes('dessert') || lower.includes('sweet')) return UtensilsCrossed;
  return Utensils;
}

function isLightHexColor(hex: string): boolean {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : 'FF5A1F';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.68;
}

export function StorefrontView({
  activeMode,
  menuCategoryTarget,
  onClearCategoryTarget,
  sharedItemId,
  onClearSharedItem,
  onSwitchToMenu,
  settings,
  categories,
  menuItems,
  offers,
  diningMode,
  lockedTable,
  onChangeDiningMode,
  isSamplePreview,
  cart,
  setCart,
  cartOpen,
  setCartOpen,
  guestName,
  guestPhone,
  onOrderCreated,
  onPublishStarter,
  isOwner,
}: StorefrontViewProps) {
  const { user } = useFirebase();
  const [selectedMenuCategory, setSelectedMenuCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedItemId, setCopiedItemId] = useState<string | null>(null);
  const [activeOfferSlide, setActiveOfferSlide] = useState(0);
  const [offerPaused, setOfferPaused] = useState(false);
  const offerSwipeStartXRef = useRef<number | null>(null);
  const offerSwipeStartYRef = useRef<number | null>(null);

  // Dish Detail, Size & Customization Sheet
  const [detailItem, setDetailItem] = useState<MenuItem | null>(null);
  const [detailQty, setDetailQty] = useState(1);
  const [selectedSize, setSelectedSize] = useState<MenuSizeOption | null>(null);
  const [selectedCustoms, setSelectedCustoms] = useState<MenuCustomization[]>([]);

  // Remove confirmation sheet inside Cart (matching attached image_d752fffe)
  const [confirmRemoveItem, setConfirmRemoveItem] = useState<CartItem | null>(null);

  // Checkout states (Cart ONLY shows Order Details + Payment Options)
  const orderType: 'dine-in' | 'takeaway' | 'delivery' =
    diningMode === 'table' ? 'dine-in' : diningMode === 'delivery' ? 'delivery' : 'takeaway';
  const [appliedOffer, setAppliedOffer] = useState<Offer | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryLat, setDeliveryLat] = useState<number | null>(null);
  const [deliveryLng, setDeliveryLng] = useState<number | null>(null);
  const [locatingDelivery, setLocatingDelivery] = useState(false);
  const [deliveryLocError, setDeliveryLocError] = useState('');
  const deliveryAddressEditedRef = useRef(false);
  const autoLocatedRef = useRef(false);
  const [placing, setPlacing] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [publishingStarter, setPublishingStarter] = useState(false);

  const cur = settings.currencySymbol;
  const activeOffers = useMemo(() => offers.filter((o) => o.active), [offers]);

  // Auto-scroll Exclusive Offers banner on Home screen
  useEffect(() => {
    if (activeMode !== 'home' || activeOffers.length <= 1 || offerPaused) return;
    const timer = window.setInterval(() => {
      setActiveOfferSlide((prev) => (prev + 1) % activeOffers.length);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [activeMode, activeOffers.length, offerPaused]);

  // Pay at Table is only valid when dining at a table
  useEffect(() => {
    if (diningMode !== 'table' && paymentMethod === 'table') {
      setPaymentMethod('upi');
    }
  }, [diningMode, paymentMethod]);

  const handleDetectDeliveryLocation = async (silent = false) => {
    setLocatingDelivery(true);
    if (!silent) {
      setDeliveryLocError('');
      setCheckoutError('');
    }
    try {
      const loc = await requestBrowserLocation();
      setDeliveryLat(loc.lat);
      setDeliveryLng(loc.lng);
      setDeliveryLocError('');
      const resolvedAddr = await reverseGeocodeLocation(loc.lat, loc.lng);
      if (resolvedAddr && (!deliveryAddressEditedRef.current || !deliveryAddress.trim())) {
        setDeliveryAddress(resolvedAddr);
      }
    } catch (err) {
      if (!silent) {
        setDeliveryLocError(
          err instanceof Error
            ? err.message
            : 'Unable to detect GPS location. Tap the map to drop your pin.'
        );
      }
    } finally {
      setLocatingDelivery(false);
    }
  };

  const handleMapPinChange = async (lat: number, lng: number) => {
    setDeliveryLat(lat);
    setDeliveryLng(lng);
    setDeliveryLocError('');
    setCheckoutError('');
    const resolvedAddr = await reverseGeocodeLocation(lat, lng);
    if (resolvedAddr && (!deliveryAddressEditedRef.current || !deliveryAddress.trim())) {
      setDeliveryAddress(resolvedAddr);
    }
  };

  // Automatically request current GPS location once when opening Cart in Delivery mode
  useEffect(() => {
    if (cartOpen && diningMode === 'delivery' && deliveryLat === null && !autoLocatedRef.current) {
      autoLocatedRef.current = true;
      void handleDetectDeliveryLocation(true);
    }
  }, [cartOpen, diningMode, deliveryLat]);

  // Keep cart item prices, sizes & availability synced with live Firestore menu updates
  useEffect(() => {
    setCart((prev) => {
      if (prev.length === 0) return prev;
      const byId = new Map(menuItems.map((m) => [m.id, m]));
      let changed = false;
      const next = prev.map((entry) => {
        const latest = byId.get(entry.menuItem.id);
        if (!latest) return entry;
        const matchedSize = entry.selectedSize
          ? latest.sizes?.find((s) => s.id === entry.selectedSize?.id || s.name === entry.selectedSize?.name) ||
            entry.selectedSize
          : null;
        const sizeChanged =
          Boolean(matchedSize) !== Boolean(entry.selectedSize) ||
          matchedSize?.price !== entry.selectedSize?.price;
        if (
          latest.available !== entry.menuItem.available ||
          latest.price !== entry.menuItem.price ||
          latest.discountPercent !== entry.menuItem.discountPercent ||
          latest.name !== entry.menuItem.name ||
          sizeChanged
        ) {
          changed = true;
          return { ...entry, menuItem: latest, selectedSize: matchedSize };
        }
        return entry;
      });
      return changed ? next : prev;
    });
  }, [menuItems, setCart]);

  // Keep appliedOffer synced if paused/deleted
  useEffect(() => {
    if (!appliedOffer) return;
    const latest = activeOffers.find((o) => o.id === appliedOffer.id) || null;
    if (!latest) {
      setAppliedOffer(null);
    } else if (
      latest.discountValue !== appliedOffer.discountValue ||
      latest.minOrderAmount !== appliedOffer.minOrderAmount ||
      latest.discountType !== appliedOffer.discountType
    ) {
      setAppliedOffer(latest);
    }
  }, [activeOffers, appliedOffer]);

  const categoryNames = useMemo(() => {
    const fromDocs = categories.map((c) => c.name);
    const fromItems = menuItems.map((m) => m.category);
    return Array.from(new Set([...fromDocs, ...fromItems])).filter(Boolean);
  }, [categories, menuItems]);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.name, c])),
    [categories]
  );

  // Scroll to requested category when entering Menu view from a category chip
  useEffect(() => {
    if (activeMode !== 'menu' || !menuCategoryTarget) return;
    setSelectedMenuCategory(menuCategoryTarget);
    const id = `menu-cat-${menuCategoryTarget.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    const timer = window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      onClearCategoryTarget?.();
    }, 80);
    return () => window.clearTimeout(timer);
  }, [activeMode, menuCategoryTarget, onClearCategoryTarget]);

  const activeTable = diningMode === 'table' ? lockedTable : null;

  // Open dish detail automatically when arriving via a shareable ?item= link
  useEffect(() => {
    if (!sharedItemId || menuItems.length === 0) return;
    const matched = menuItems.find((m) => m.id === sharedItemId);
    if (matched) {
      setDetailItem(matched);
      setDetailQty(1);
      setSelectedSize(matched.sizes && matched.sizes.length > 0 ? matched.sizes[0] : null);
      setSelectedCustoms([]);
    }
    onClearSharedItem?.();
  }, [sharedItemId, menuItems, onClearSharedItem]);

  const handleShareItem = async (item: MenuItem) => {
    const result = await shareOrCopyItem(item, settings.restaurantName);
    if (result === 'copied' || result === 'shared') {
      setCopiedItemId(item.id);
      window.setTimeout(() => {
        setCopiedItemId((prev) => (prev === item.id ? null : prev));
      }, 2200);
    }
  };

  const filteredMenu = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.description.toLowerCase().includes(q) &&
        !item.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [menuItems, searchQuery]);

  // Admin-decided Best Sellers for Home Screen (falls back to Chef Specials / top items if none selected yet)
  const homeBestSellerItems = useMemo(() => {
    const explicit = menuItems.filter((item) => item.isBestSeller);
    const basePool =
      explicit.length > 0
        ? explicit
        : menuItems.filter((item) => item.isChefSpecial).length > 0
          ? menuItems.filter((item) => item.isChefSpecial)
          : menuItems.slice(0, 4);

    const q = searchQuery.trim().toLowerCase();
    return basePool.filter((item) => {
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.description.toLowerCase().includes(q) &&
        !item.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [menuItems, searchQuery]);

  // Menu grouped by categories (for Menu screen)
  const groupedMenuByCategory = useMemo(() => {
    const groups: { category: string; items: MenuItem[] }[] = [];
    for (const cat of categoryNames) {
      const catItems = filteredMenu.filter((m) => m.category === cat);
      if (catItems.length > 0) {
        groups.push({ category: cat, items: catItems });
      }
    }
    return groups;
  }, [categoryNames, filteredMenu]);

  // Group customizations cleanly in Dish Detail modal
  const groupedDetailCustomizations = useMemo(() => {
    if (!detailItem || !detailItem.customizations?.length) return [];
    const groups = new Map<string, MenuCustomization[]>();
    for (const opt of detailItem.customizations) {
      const gName = opt.group?.trim() || 'Options';
      const arr = groups.get(gName) || [];
      arr.push(opt);
      groups.set(gName, arr);
    }
    return Array.from(groups.entries());
  }, [detailItem]);

  const getCartQuantityForDish = (menuItemId: string) =>
    cart
      .filter((c) => c.menuItem.id === menuItemId)
      .reduce((s, c) => s + c.quantity, 0);

  const addDishToCart = (
    item: MenuItem,
    customs: MenuCustomization[] = [],
    qtyDelta = 1,
    size: MenuSizeOption | null = null
  ) => {
    if (!item.available) return;
    const resolvedSize = size || (item.sizes && item.sizes.length > 0 ? item.sizes[0] : null);
    const customIds = customs
      .map((c) => c.id)
      .sort()
      .join('|');
    const cartKey = `${item.id}__${resolvedSize?.id || resolvedSize?.name || ''}__${customIds}`;

    setCart((prev) => {
      const existing = prev.find((c) => c.cartKey === cartKey);
      if (existing) {
        return prev.map((c) =>
          c.cartKey === cartKey
            ? { ...c, quantity: Math.min(20, c.quantity + qtyDelta) }
            : c
        );
      }
      return [
        ...prev,
        {
          cartKey,
          menuItem: item,
          quantity: Math.min(20, Math.max(1, qtyDelta)),
          selectedSize: resolvedSize,
          selectedCustomizations: customs,
          notes: '',
        },
      ];
    });
  };

  const openDishDetail = (item: MenuItem) => {
    setDetailItem(item);
    setDetailQty(1);
    setSelectedSize(item.sizes && item.sizes.length > 0 ? item.sizes[0] : null);
    setSelectedCustoms([]);
  };

  const handleQuickAddTap = (item: MenuItem) => {
    if (!item.available) return;
    const hasSizes = Boolean(item.sizes && item.sizes.length > 0);
    const hasCustoms = Boolean(item.customizations && item.customizations.length > 0);
    if (hasSizes || hasCustoms) {
      openDishDetail(item);
    } else {
      addDishToCart(item, [], 1, null);
    }
  };

  const updateCartKeyQty = (entry: CartItem, delta: number, askConfirmOnZero = true) => {
    if (delta < 0 && askConfirmOnZero) {
      const latestEntry = cart.find((c) => c.cartKey === entry.cartKey) || entry;
      if (latestEntry.quantity <= 1) {
        setConfirmRemoveItem(latestEntry);
        return;
      }
    }
    setCart((prev) =>
      prev
        .map((c) =>
          c.cartKey === entry.cartKey ? { ...c, quantity: Math.min(20, c.quantity + delta) } : c
        )
        .filter((c) => c.quantity > 0)
    );
  };

  const decrementDish = (menuItemId: string) => {
    setCart((prev) => {
      let targetIdx = -1;
      for (let i = prev.length - 1; i >= 0; i -= 1) {
        if (prev[i].menuItem.id === menuItemId) {
          targetIdx = i;
          break;
        }
      }
      if (targetIdx === -1) return prev;
      const target = prev[targetIdx];
      if (target.quantity <= 1) {
        return prev.filter((_, idx) => idx !== targetIdx);
      }
      return prev.map((entry, idx) =>
        idx === targetIdx ? { ...entry, quantity: entry.quantity - 1 } : entry
      );
    });
  };

  const bill = useMemo(
    () => calculateBill(cart, appliedOffer, settings),
    [cart, appliedOffer, settings]
  );

  const hasUnavailableInCart = useMemo(
    () => cart.some((c) => !c.menuItem.available),
    [cart]
  );

  const handlePlaceOrder = async () => {
    setCheckoutError('');
    if (cart.length === 0) return;

    if (hasUnavailableInCart) {
      setCheckoutError('Please remove unavailable items from your cart before ordering.');
      return;
    }

    const chosenTable = orderType === 'dine-in' ? activeTable : null;
    if (orderType === 'dine-in' && !chosenTable) {
      setCheckoutError('Select a table or switch to Takeaway.');
      return;
    }

    if (
      orderType === 'delivery' &&
      (deliveryLat === null || deliveryLng === null) &&
      !deliveryAddress.trim()
    ) {
      setCheckoutError(
        'Please share your map location or enter your delivery address before placing the order.'
      );
      return;
    }

    setPlacing(true);
    try {
      const guestToken = getOrCreateGuestToken();
      const customerId = user ? user.uid : `guest_${guestToken}`;
      const orderNumber = `ORD-${Math.floor(1000 + Math.random() * 9000)}`;
      const loggedInName =
        user?.displayName?.trim() || (user?.email ? user.email.split('@')[0] : '');
      const resolvedName =
        loggedInName ||
        guestName.trim() ||
        (chosenTable ? `Guest (${chosenTable.tableNumber})` : 'Guest');

      const orderItems = cart.map((c) => {
        const unitPrice = getEffectivePrice(c.menuItem, c.selectedCustomizations, c.selectedSize);
        const customizationLabels = [
          ...(c.selectedSize ? [`Size: ${c.selectedSize.name}`] : []),
          ...c.selectedCustomizations.map((opt) =>
            opt.priceDelta > 0
              ? `${opt.name} (+${formatMoney(opt.priceDelta, cur)})`
              : opt.name
          ),
        ];
        return {
          menuItemId: c.menuItem.id,
          name: c.menuItem.name,
          unitPrice,
          quantity: c.quantity,
          lineTotal: Math.round(unitPrice * c.quantity * 100) / 100,
          notes: c.notes,
          customizations: customizationLabels,
        };
      });

      const effectiveOfferCode =
        appliedOffer && bill.discountAmount > 0 ? appliedOffer.code : '';

      const payload: Omit<Order, 'id' | 'createdAt' | 'updatedAt'> = {
        orderNumber,
        customerId,
        guestToken,
        customerName: resolvedName,
        customerEmail: user?.email || '',
        customerPhone: guestPhone.trim(),
        orderType,
        tableId: chosenTable ? chosenTable.id : '',
        tableNumber: chosenTable ? chosenTable.tableNumber : '',
        items: orderItems,
        notes: '',
        offerCode: effectiveOfferCode,
        subtotal: bill.subtotal,
        discountAmount: bill.discountAmount,
        taxAmount: bill.taxAmount,
        serviceChargeAmount: bill.serviceChargeAmount,
        totalAmount: bill.totalAmount,
        status: 'placed',
        paymentMethod,
        paymentStatus: 'pending',
        paymentRef:
          paymentMethod === 'counter'
            ? orderType === 'delivery'
              ? 'PAY-ON-DELIVERY'
              : 'PAY-AT-COUNTER'
            : paymentMethod === 'table'
              ? 'PAY-AT-TABLE'
              : '',
        ...(orderType === 'delivery'
          ? {
              deliveryAddress: deliveryAddress.trim().slice(0, FIELD_LIMITS.deliveryAddressMax),
              ...(deliveryLat !== null && deliveryLng !== null
                ? { deliveryLat, deliveryLng }
                : {}),
            }
          : {}),
      };

      const orderId = await createOrder(payload);
      addGuestOrderId(orderId);
      setCart([]);
      setAppliedOffer(null);
      setCartOpen(false);

      onOrderCreated(orderId, {
        id: orderId,
        ...payload,
      });
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Unable to place order.');
    } finally {
      setPlacing(false);
    }
  };

  const currentOffer =
    activeOffers.length > 0 ? activeOffers[activeOfferSlide % activeOffers.length] : null;
  const promoDish = menuItems.find((m) => m.available) || menuItems[0] || null;

  return (
    <div className="space-y-6 pb-24 md:pb-12">
      {/* Owner starter publish prompt (only shown when DB empty & signed in as owner) */}
      {isSamplePreview && isOwner && onPublishStarter && (
        <div className="bg-orange-50 border border-orange-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-950">
              Publish starter menu, tables &amp; categories
            </h3>
            <p className="text-xs text-zinc-600 mt-0.5">
              Save sample dishes, categories, tables, and settings to your live database in one tap.
            </p>
          </div>
          <button
            onClick={async () => {
              setPublishingStarter(true);
              try {
                await onPublishStarter();
              } finally {
                setPublishingStarter(false);
              }
            }}
            disabled={publishingStarter}
            className="min-h-[44px] px-5 py-2 text-xs font-semibold text-white bg-[#FF5A1F] hover:bg-[#E84D14] rounded-full whitespace-nowrap shrink-0 cursor-pointer"
          >
            {publishingStarter ? 'Publishing...' : 'Publish Starter Data'}
          </button>
        </div>
      )}

      {/* Live Search */}
      <section>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (activeMode === 'home') {
              onSwitchToMenu();
            } else {
              document.getElementById('menu-catalog')?.scrollIntoView({ behavior: 'smooth' });
            }
          }}
          className="flex items-center gap-2"
        >
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search dish..."
              className="w-full h-11 sm:h-12 pl-10 pr-8 text-sm bg-[#F5F5F7] border border-transparent focus:bg-white focus:border-[#FF5A1F] rounded-2xl focus:outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-700 hover:bg-zinc-200/60 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </form>
      </section>

      {activeMode === 'home' ? (
        <>
          {/* Exclusive Offers Banner */}
          {currentOffer && (() => {
            const offerBgHex =
              currentOffer.bgColor && /^#[0-9a-fA-F]{6}$/.test(currentOffer.bgColor)
                ? currentOffer.bgColor
                : '#FF5A1F';
            const offerLightBg = isLightHexColor(offerBgHex);
            const offerVisualKey = currentOffer.imageKey || promoDish?.imageKey || '';

            return (
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base sm:text-lg font-bold text-zinc-950">Exclusive Offers</h2>
                  <div className="flex items-center gap-2">
                    {appliedOffer && (
                      <button
                        type="button"
                        onClick={() => setAppliedOffer(null)}
                        className="text-xs font-semibold text-[#FF5A1F] hover:underline cursor-pointer"
                      >
                        Clear ({appliedOffer.code})
                      </button>
                    )}
                    {activeOffers.length > 1 && (
                      <div className="hidden md:inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setActiveOfferSlide(
                              (prev) => (prev - 1 + activeOffers.length) % activeOffers.length
                            )
                          }
                          aria-label="Previous offer"
                          className="w-8 h-8 rounded-full border border-zinc-200 bg-white hover:bg-zinc-50 flex items-center justify-center text-zinc-700 cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setActiveOfferSlide((prev) => (prev + 1) % activeOffers.length)
                          }
                          aria-label="Next offer"
                          className="w-8 h-8 rounded-full border border-zinc-200 bg-white hover:bg-zinc-50 flex items-center justify-center text-zinc-700 cursor-pointer"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div
                  style={{ backgroundColor: offerBgHex }}
                  onMouseEnter={() => setOfferPaused(true)}
                  onMouseLeave={() => {
                    setOfferPaused(false);
                    offerSwipeStartXRef.current = null;
                    offerSwipeStartYRef.current = null;
                  }}
                  onTouchStart={(e) => {
                    setOfferPaused(true);
                    const t = e.touches[0];
                    if (t) {
                      offerSwipeStartXRef.current = t.clientX;
                      offerSwipeStartYRef.current = t.clientY;
                    }
                  }}
                  onTouchEnd={(e) => {
                    const t = e.changedTouches[0];
                    const startX = offerSwipeStartXRef.current;
                    const startY = offerSwipeStartYRef.current;
                    offerSwipeStartXRef.current = null;
                    offerSwipeStartYRef.current = null;
                    setOfferPaused(false);
                    if (!t || startX === null || startY === null || activeOffers.length <= 1) return;
                    const dx = t.clientX - startX;
                    const dy = t.clientY - startY;
                    if (Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy)) {
                      setActiveOfferSlide((prev) =>
                        dx < 0
                          ? (prev + 1) % activeOffers.length
                          : (prev - 1 + activeOffers.length) % activeOffers.length
                      );
                    }
                  }}
                  onPointerDown={(e) => {
                    if (e.pointerType === 'touch') return;
                    if ((e.target as HTMLElement).closest('button')) return;
                    setOfferPaused(true);
                    offerSwipeStartXRef.current = e.clientX;
                    offerSwipeStartYRef.current = e.clientY;
                  }}
                  onPointerUp={(e) => {
                    if (e.pointerType === 'touch') return;
                    const startX = offerSwipeStartXRef.current;
                    const startY = offerSwipeStartYRef.current;
                    offerSwipeStartXRef.current = null;
                    offerSwipeStartYRef.current = null;
                    setOfferPaused(false);
                    if (startX === null || startY === null || activeOffers.length <= 1) return;
                    const dx = e.clientX - startX;
                    const dy = e.clientY - startY;
                    if (Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy)) {
                      setActiveOfferSlide((prev) =>
                        dx < 0
                          ? (prev + 1) % activeOffers.length
                          : (prev - 1 + activeOffers.length) % activeOffers.length
                      );
                    }
                  }}
                  className={`relative overflow-hidden rounded-3xl p-5 sm:p-7 min-h-[172px] sm:min-h-[192px] flex items-center justify-between shadow-sm transition-colors duration-300 touch-pan-y select-none ${
                    activeOffers.length > 1 ? 'cursor-grab active:cursor-grabbing' : ''
                  } ${
                    offerLightBg ? 'text-zinc-950 border border-zinc-200/80' : 'text-white'
                  }`}
                >
                  {offerVisualKey && (() => {
                    const isPngGraphic = offerVisualKey.startsWith('data:image/png;base64,');
                    return (
                      <div className="pointer-events-none absolute inset-y-0 right-0 w-[58%] sm:w-[52%] overflow-hidden flex items-center justify-end">
                        <DishVisual
                          imageKey={offerVisualKey}
                          name={
                            currentOffer.imageKey
                              ? currentOffer.title
                              : promoDish?.name || 'Special Offer'
                          }
                          category={
                            currentOffer.imageKey ? 'Offer' : promoDish?.category || 'Offer'
                          }
                          className={isPngGraphic ? '!object-contain object-right p-2 sm:p-4' : ''}
                        />
                        <div
                          className="absolute inset-0"
                          style={{
                            background: isPngGraphic
                              ? `linear-gradient(90deg, ${offerBgHex} 0%, ${offerBgHex}66 20%, transparent 48%)`
                              : `linear-gradient(90deg, ${offerBgHex} 0%, ${offerBgHex}E0 32%, ${offerBgHex}40 68%, transparent 100%)`,
                          }}
                        />
                      </div>
                    );
                  })()}

                  <div className="relative z-10 space-y-2 min-w-0 max-w-[68%] sm:max-w-[60%]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          offerLightBg ? 'bg-zinc-950/10 text-zinc-900' : 'bg-white/20 text-white'
                        }`}
                      >
                        {currentOffer.code}
                      </span>
                      {currentOffer.minOrderAmount > 0 && (
                        <span
                          className={`text-[11px] font-medium ${
                            offerLightBg ? 'text-zinc-700' : 'text-white/90'
                          }`}
                        >
                          Min {formatMoney(currentOffer.minOrderAmount, cur)}
                        </span>
                      )}
                    </div>
                    <h3 className="text-lg sm:text-xl font-bold leading-snug">
                      {currentOffer.title}
                    </h3>
                    <p className="text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums">
                      {currentOffer.discountType === 'percent'
                        ? `Up to ${currentOffer.discountValue}%`
                        : `Flat ${formatMoney(currentOffer.discountValue, cur)}`}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedOffer(currentOffer);
                        setCartOpen(true);
                      }}
                      className="min-h-[38px] px-5 py-1.5 bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-semibold rounded-full transition-colors cursor-pointer"
                    >
                      {appliedOffer?.id === currentOffer.id ? 'Applied' : 'Apply Offer'}
                    </button>
                  </div>
                </div>

                {activeOffers.length > 1 && (
                  <div className="flex items-center justify-center gap-1.5">
                    {activeOffers.map((of, idx) => (
                      <button
                        key={of.id}
                        type="button"
                        onClick={() => setActiveOfferSlide(idx)}
                        aria-label={`View offer ${of.title}`}
                        className={`h-2 rounded-full transition-all cursor-pointer ${
                          idx === activeOfferSlide % activeOffers.length
                            ? 'w-5 bg-[#FF5A1F]'
                            : 'w-2 bg-zinc-300'
                        }`}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })()}

          {/* Explore Categories (Jumps straight into categorized Menu) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base sm:text-lg font-bold text-zinc-950">Explore Categories</h2>
              <button
                type="button"
                onClick={() => onSwitchToMenu()}
                className="text-xs font-semibold text-[#FF5A1F] cursor-pointer"
              >
                See All
              </button>
            </div>

            <div className="flex items-center gap-2.5 overflow-x-auto pb-1 no-scrollbar">
              {categoryNames.map((cat) => {
                const Icon = getCategoryIcon(cat);
                const catDoc = categoryMap.get(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => onSwitchToMenu(cat)}
                    className="min-h-[44px] inline-flex items-center gap-2 pl-2 pr-4 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-[#F5F5F7] text-zinc-800 hover:bg-orange-50 hover:text-[#FF5A1F]"
                  >
                    <span className="w-8 h-8 rounded-full overflow-hidden flex items-center justify-center shrink-0 bg-white text-[#FF5A1F] border border-zinc-100">
                      {catDoc?.imageKey ? (
                        <img
                          src={catDoc.imageKey}
                          alt={cat}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Icon className="w-4 h-4" />
                      )}
                    </span>
                    <span>{cat}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Best Sellers Section (Admin-selected items) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base sm:text-lg font-bold text-zinc-950">Best Sellers</h2>
              <button
                type="button"
                onClick={() => onSwitchToMenu()}
                className="text-xs font-semibold text-[#FF5A1F] hover:underline cursor-pointer"
              >
                View Full Menu
              </button>
            </div>

            {homeBestSellerItems.length === 0 ? (
              <div className="bg-[#F5F5F7] rounded-3xl p-8 text-center space-y-3">
                <p className="text-sm font-semibold text-zinc-800">No best sellers match your filter.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                  }}
                  className="min-h-[44px] px-5 py-2 text-xs font-semibold bg-[#FF5A1F] text-white rounded-full cursor-pointer"
                >
                  Reset Search
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5">
                {homeBestSellerItems.map((item) => {
                  const qty = getCartQuantityForDish(item.id);
                  const defaultSize = item.sizes && item.sizes.length > 0 ? item.sizes[0] : null;
                  const baseEffective = getEffectivePrice(item, [], defaultSize);
                  const rawBasePrice = defaultSize ? defaultSize.price : item.price;

                  return (
                    <article
                      key={item.id}
                      className={`bg-white border border-zinc-200/80 rounded-2xl overflow-hidden flex flex-col justify-between shadow-2xs md:hover:shadow-md md:hover:border-zinc-300 transition-all ${
                        !item.available ? 'opacity-65' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => openDishDetail(item)}
                        className="relative w-full aspect-[4/3] bg-zinc-100 overflow-hidden text-left cursor-pointer block"
                      >
                        <DishVisual
                          imageKey={item.imageKey}
                          name={item.name}
                          category={item.category}
                        />
                        {item.discountPercent > 0 && (
                          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-[#22A447] text-white text-[10px] font-bold tracking-tight">
                            {item.discountPercent}% OFF
                          </span>
                        )}
                        <span
                          title={item.isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
                          className="absolute top-2.5 right-2.5 w-5 h-5 rounded-md bg-white/95 flex items-center justify-center shadow-xs"
                        >
                          <span
                            className={`w-2.5 h-2.5 rounded-full ${
                              item.isVeg ? 'bg-emerald-600' : 'bg-red-600'
                            }`}
                          />
                        </span>
                        {!item.available && (
                          <div className="absolute inset-0 bg-zinc-950/60 flex items-center justify-center p-2">
                            <span className="px-2.5 py-1 bg-white text-zinc-900 text-[11px] font-semibold rounded-full">
                              Unavailable
                            </span>
                          </div>
                        )}
                      </button>

                      <div className="p-3 sm:p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                        <button
                          type="button"
                          onClick={() => openDishDetail(item)}
                          className="text-left space-y-1 cursor-pointer block w-full"
                        >
                          <h3 className="text-sm font-bold text-zinc-950 leading-snug line-clamp-1">
                            {item.name}
                          </h3>
                          <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                            <Clock className="w-3 h-3 shrink-0" />
                            <span className="tabular-nums">{item.prepTimeMinutes}m</span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{item.category}</span>
                          </div>
                        </button>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <div className="flex items-baseline gap-1 font-mono min-w-0">
                            <span className="text-sm font-bold text-zinc-950 tabular-nums">
                              {formatMoney(baseEffective, cur)}
                            </span>
                            {item.discountPercent > 0 && (
                              <span className="text-[10px] text-zinc-400 line-through tabular-nums truncate">
                                {formatMoney(rawBasePrice, cur)}
                              </span>
                            )}
                          </div>

                          {!item.available ? (
                            <span className="text-[11px] font-semibold text-zinc-400">Sold Out</span>
                          ) : qty === 0 ? (
                            <button
                              type="button"
                              onClick={() => handleQuickAddTap(item)}
                              className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#FF5A1F] hover:bg-[#E84D14] rounded-full whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Add
                            </button>
                          ) : (
                            <div className="inline-flex items-center gap-1 bg-[#F5F5F7] rounded-full p-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => decrementDish(item.id)}
                                className="w-7 h-7 flex items-center justify-center bg-white text-zinc-800 rounded-full shadow-2xs cursor-pointer"
                                aria-label="Decrease quantity"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="text-xs font-mono font-bold w-4 text-center tabular-nums">
                                {qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleQuickAddTap(item)}
                                className="w-7 h-7 flex items-center justify-center bg-[#FF5A1F] text-white rounded-full cursor-pointer"
                                aria-label="Increase quantity"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            <div className="pt-2 flex justify-center">
              <button
                type="button"
                onClick={() => onSwitchToMenu()}
                className="min-h-[44px] px-7 py-2.5 rounded-full bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-semibold cursor-pointer"
              >
                Explore Full Menu ({menuItems.length})
              </button>
            </div>
          </section>
        </>
      ) : (
        /* MENU VIEW: All items grouped by categories + Category quick-jump chips (mobile) / Sticky sidebar (desktop) */
        <section id="menu-catalog" className="space-y-6 lg:space-y-0 lg:flex lg:items-start lg:gap-8">
          <div className="flex lg:hidden items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {['All', ...categoryNames].map((cat) => {
              const active = selectedMenuCategory === cat;
              const Icon = cat === 'All' ? Utensils : getCategoryIcon(cat);
              const catDoc = cat !== 'All' ? categoryMap.get(cat) : undefined;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setSelectedMenuCategory(cat);
                    if (cat !== 'All') {
                      const anchorId = `menu-cat-${cat.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
                      document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    } else {
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  }}
                  className={`min-h-[40px] inline-flex items-center gap-2 pl-2 pr-4 py-1 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#FF5A1F] text-white shadow-xs'
                      : 'bg-[#F5F5F7] text-zinc-800 hover:bg-zinc-200/70'
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-full overflow-hidden flex items-center justify-center shrink-0 ${
                      active ? 'bg-white text-[#FF5A1F]' : 'bg-white text-zinc-700'
                    }`}
                  >
                    {catDoc?.imageKey ? (
                      <img
                        src={catDoc.imageKey}
                        alt={cat}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Icon className="w-3 h-3" />
                    )}
                  </span>
                  <span>{cat}</span>
                </button>
              );
            })}
          </div>

          <aside
            aria-label="Menu categories"
            className="hidden lg:block w-60 shrink-0 sticky top-24 bg-white border border-zinc-200/80 rounded-3xl p-3 space-y-1"
          >
            <p className="px-3 py-1.5 text-xs font-bold text-zinc-500">Categories</p>
            {['All', ...categoryNames].map((cat) => {
              const active = selectedMenuCategory === cat;
              const Icon = cat === 'All' ? Utensils : getCategoryIcon(cat);
              const catDoc = cat !== 'All' ? categoryMap.get(cat) : undefined;
              const count =
                cat === 'All'
                  ? filteredMenu.length
                  : filteredMenu.filter((m) => m.category === cat).length;

              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setSelectedMenuCategory(cat);
                    if (cat !== 'All') {
                      const anchorId = `menu-cat-${cat.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
                      document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    } else {
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  }}
                  className={`w-full min-h-[42px] px-2.5 py-1.5 rounded-2xl flex items-center justify-between gap-2 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#FF5A1F] text-white'
                      : 'text-zinc-800 hover:bg-[#F5F5F7]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-full overflow-hidden flex items-center justify-center shrink-0 ${
                        active ? 'bg-white text-[#FF5A1F]' : 'bg-[#F5F5F7] text-zinc-700'
                      }`}
                    >
                      {catDoc?.imageKey ? (
                        <img
                          src={catDoc.imageKey}
                          alt={cat}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Icon className="w-3.5 h-3.5" />
                      )}
                    </span>
                    <span className="truncate">{cat}</span>
                  </span>
                  <span
                    className={`text-[11px] font-mono tabular-nums shrink-0 ${
                      active ? 'text-white/90' : 'text-zinc-400'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </aside>

          <div className="flex-1 min-w-0">
          {groupedMenuByCategory.length === 0 ? (
            <div className="bg-[#F5F5F7] rounded-3xl p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-zinc-800">No dishes match your search.</p>
              <button
                type="button"
                onClick={() => {
                  setSelectedMenuCategory('All');
                  setSearchQuery('');
                }}
                className="min-h-[44px] px-5 py-2 text-xs font-semibold bg-[#FF5A1F] text-white rounded-full cursor-pointer"
              >
                Show All Menu Items
              </button>
            </div>
          ) : (
            <div className="space-y-8">
              {groupedMenuByCategory.map(({ category, items: catItems }) => {
                const anchorId = `menu-cat-${category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
                const catDoc = categoryMap.get(category);
                return (
                  <div key={category} id={anchorId} className="space-y-3 scroll-mt-24">
                    <div className="flex items-center justify-between border-b border-zinc-100 pb-2">
                      <div className="flex items-center gap-2">
                        {catDoc?.imageKey && (
                          <img
                            src={catDoc.imageKey}
                            alt={category}
                            className="w-7 h-7 rounded-full object-cover border border-zinc-200 bg-white"
                          />
                        )}
                        <h2 className="text-base sm:text-lg font-bold text-zinc-950">{category}</h2>
                      </div>
                      <span className="text-xs font-medium text-zinc-500 tabular-nums">
                        {catItems.length} {catItems.length === 1 ? 'dish' : 'dishes'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-5">
                      {catItems.map((item) => {
                        const qty = getCartQuantityForDish(item.id);
                        const defaultSize = item.sizes && item.sizes.length > 0 ? item.sizes[0] : null;
                        const baseEffective = getEffectivePrice(item, [], defaultSize);
                        const rawBasePrice = defaultSize ? defaultSize.price : item.price;

                        return (
                          <article
                            key={item.id}
                            className={`bg-white border border-zinc-200/80 rounded-2xl overflow-hidden flex flex-col justify-between shadow-2xs md:hover:shadow-md md:hover:border-zinc-300 transition-all ${
                              !item.available ? 'opacity-65' : ''
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => openDishDetail(item)}
                              className="relative w-full aspect-[4/3] bg-zinc-100 overflow-hidden text-left cursor-pointer block"
                            >
                              <DishVisual
                                imageKey={item.imageKey}
                                name={item.name}
                                category={item.category}
                              />
                              {item.discountPercent > 0 && (
                                <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-[#22A447] text-white text-[10px] font-bold tracking-tight">
                                  {item.discountPercent}% OFF
                                </span>
                              )}
                              <span
                                title={item.isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
                                className="absolute top-2.5 right-2.5 w-5 h-5 rounded-md bg-white/95 flex items-center justify-center shadow-xs"
                              >
                                <span
                                  className={`w-2.5 h-2.5 rounded-full ${
                                    item.isVeg ? 'bg-emerald-600' : 'bg-red-600'
                                  }`}
                                />
                              </span>
                              {!item.available && (
                                <div className="absolute inset-0 bg-zinc-950/60 flex items-center justify-center p-2">
                                  <span className="px-2.5 py-1 bg-white text-zinc-900 text-[11px] font-semibold rounded-full">
                                    Unavailable
                                  </span>
                                </div>
                              )}
                            </button>

                            <div className="p-3 sm:p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                              <button
                                type="button"
                                onClick={() => openDishDetail(item)}
                                className="text-left space-y-1 cursor-pointer block w-full"
                              >
                                <h3 className="text-sm font-bold text-zinc-950 leading-snug line-clamp-1">
                                  {item.name}
                                </h3>
                                <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                                  <Clock className="w-3 h-3 shrink-0" />
                                  <span className="tabular-nums">{item.prepTimeMinutes}m</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate">{item.category}</span>
                                </div>
                              </button>

                              <div className="flex items-center justify-between gap-2 pt-1">
                                <div className="flex items-baseline gap-1 font-mono min-w-0">
                                  <span className="text-sm font-bold text-zinc-950 tabular-nums">
                                    {formatMoney(baseEffective, cur)}
                                  </span>
                                  {item.discountPercent > 0 && (
                                    <span className="text-[10px] text-zinc-400 line-through tabular-nums truncate">
                                      {formatMoney(rawBasePrice, cur)}
                                    </span>
                                  )}
                                </div>

                                {!item.available ? (
                                  <span className="text-[11px] font-semibold text-zinc-400">
                                    Sold Out
                                  </span>
                                ) : qty === 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => handleQuickAddTap(item)}
                                    className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#FF5A1F] hover:bg-[#E84D14] rounded-full whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    Add
                                  </button>
                                ) : (
                                  <div className="inline-flex items-center gap-1 bg-[#F5F5F7] rounded-full p-0.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => decrementDish(item.id)}
                                      className="w-7 h-7 flex items-center justify-center bg-white text-zinc-800 rounded-full shadow-2xs cursor-pointer"
                                      aria-label="Decrease quantity"
                                    >
                                      <Minus className="w-3 h-3" />
                                    </button>
                                    <span className="text-xs font-mono font-bold w-4 text-center tabular-nums">
                                      {qty}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleQuickAddTap(item)}
                                      className="w-7 h-7 flex items-center justify-center bg-[#FF5A1F] text-white rounded-full cursor-pointer"
                                      aria-label="Increase quantity"
                                    >
                                      <Plus className="w-3 h-3" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          </div>
        </section>
      )}

      {/* Dish Detail & Customization Sheet (Bottom sheet mobile, 2-col modal desktop) */}
      {detailItem && (
        <div
          className="fixed inset-0 z-50 bg-zinc-950/60 backdrop-blur-xs flex items-end md:items-center justify-center md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={detailItem.name}
        >
          <div className="bg-white w-full md:max-w-3xl rounded-t-3xl md:rounded-3xl overflow-hidden max-h-[92vh] md:max-h-[84vh] flex flex-col md:grid md:grid-cols-12">
            <div className="relative h-56 md:h-auto md:min-h-[380px] md:col-span-5 bg-zinc-100 shrink-0">
              <DishVisual
                imageKey={detailItem.imageKey}
                name={detailItem.name}
                category={detailItem.category}
              />
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="md:hidden absolute top-4 left-4 w-10 h-10 rounded-full bg-white shadow-md flex items-center justify-center text-zinc-900 cursor-pointer"
                aria-label="Back to menu"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => handleShareItem(detailItem)}
                className="absolute top-4 right-4 md:right-auto md:left-4 h-10 px-3.5 rounded-full bg-white shadow-md inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900 hover:bg-zinc-50 cursor-pointer"
                aria-label={`Share ${detailItem.name}`}
              >
                {copiedItemId === detailItem.id ? (
                  <>
                    <Check className="w-4 h-4 text-[#22A447]" />
                    <span className="text-[#22A447]">Link Copied</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-4 h-4 text-[#FF5A1F]" />
                    <span>Share</span>
                  </>
                )}
              </button>
            </div>

            <div className="md:col-span-7 flex flex-col min-h-0 flex-1 overflow-hidden">
            <div className="hidden md:flex items-center justify-end px-5 pt-4 shrink-0">
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="w-9 h-9 rounded-full bg-[#F5F5F7] hover:bg-zinc-200 flex items-center justify-center text-zinc-700 cursor-pointer"
                aria-label="Close dish details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 md:pt-2 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5">
                  {detailItem.discountPercent > 0 && (
                    <span className="inline-block px-2.5 py-0.5 rounded-md bg-[#22A447] text-white text-[11px] font-bold">
                      {detailItem.discountPercent}% OFF
                    </span>
                  )}
                  <h3 className="text-xl font-bold text-zinc-950 leading-tight">
                    {detailItem.name}
                  </h3>
                  <p className="text-xs text-zinc-500 leading-relaxed">
                    {detailItem.description}
                  </p>
                </div>
                <span className="w-6 h-6 rounded-md border border-zinc-200 flex items-center justify-center shrink-0 mt-1">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      detailItem.isVeg ? 'bg-emerald-600' : 'bg-red-600'
                    }`}
                  />
                </span>
              </div>

              {/* Restaurant Location Card */}
              <div className="flex items-center gap-3 p-3 bg-[#F5F5F7] rounded-2xl">
                {settings.logoUrl ? (
                  <img
                    src={settings.logoUrl}
                    alt={settings.restaurantName}
                    className="h-9 w-auto max-w-[84px] object-contain shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center shrink-0 overflow-hidden p-1">
                    <Store className="w-5 h-5 text-[#FF5A1F]" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-bold text-zinc-950 truncate">
                    {settings.restaurantName}
                  </p>
                  <p className="text-[11px] text-zinc-500 truncate">{settings.address}</p>
                </div>
              </div>

              {/* Cooking Time & Category Split */}
              <div className="grid grid-cols-2 divide-x divide-zinc-200 py-2 border-y border-zinc-100">
                <div className="flex items-center gap-2.5 pr-3">
                  <div className="w-9 h-9 rounded-full bg-[#F5F5F7] flex items-center justify-center shrink-0">
                    <Clock className="w-4 h-4 text-zinc-700" />
                  </div>
                  <div>
                    <p className="text-[11px] text-zinc-500">Cooking Time</p>
                    <p className="text-xs font-bold text-zinc-950 tabular-nums">
                      {detailItem.prepTimeMinutes} min
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 pl-4">
                  <div className="w-9 h-9 rounded-full bg-orange-50 flex items-center justify-center shrink-0">
                    <Utensils className="w-4 h-4 text-[#FF5A1F]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] text-zinc-500">Category</p>
                    <p className="text-xs font-bold text-zinc-950 truncate">
                      {detailItem.category}
                    </p>
                  </div>
                </div>
              </div>

              {/* Size Selector (Admin-configured sizes/portions) */}
              {detailItem.sizes && detailItem.sizes.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-zinc-950">
                    Select Size :{' '}
                    <span className="font-semibold text-[#FF5A1F]">
                      {selectedSize?.name || detailItem.sizes[0].name}
                    </span>
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {detailItem.sizes.map((sz) => {
                      const active = selectedSize?.id === sz.id;
                      const sizeEffectivePrice = getEffectivePrice(detailItem, [], sz);
                      return (
                        <button
                          key={sz.id}
                          type="button"
                          onClick={() => setSelectedSize(sz)}
                          className={`min-h-[54px] px-3 py-2 rounded-2xl text-left transition-colors cursor-pointer border ${
                            active
                              ? 'bg-[#FF5A1F] border-[#FF5A1F] text-white'
                              : 'bg-[#F5F5F7] border-transparent text-zinc-900 hover:bg-zinc-200/70'
                          }`}
                        >
                          <p className="text-xs font-semibold truncate">{sz.name}</p>
                          <p
                            className={`text-xs font-mono font-bold tabular-nums mt-0.5 ${
                              active ? 'text-white' : 'text-zinc-950'
                            }`}
                          >
                            {formatMoney(sizeEffectivePrice, cur)}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Customizations Grouped Cleanly */}
              {groupedDetailCustomizations.length > 0 && (
                <div className="space-y-3">
                  {groupedDetailCustomizations.map(([groupName, options]) => (
                    <div key={groupName} className="space-y-2">
                      <p className="text-xs font-bold text-zinc-950">{groupName}</p>
                      <div className="grid grid-cols-2 gap-2">
                        {options.map((opt) => {
                          const checked = selectedCustoms.some((s) => s.id === opt.id);
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                setSelectedCustoms((prev) =>
                                  checked ? prev.filter((s) => s.id !== opt.id) : [...prev, opt]
                                )
                              }
                              className={`min-h-[50px] px-3 py-2 rounded-2xl text-left transition-colors cursor-pointer border ${
                                checked
                                  ? 'bg-[#FF5A1F] border-[#FF5A1F] text-white'
                                  : 'bg-[#F5F5F7] border-transparent text-zinc-900 hover:bg-zinc-200/70'
                              }`}
                            >
                              <p className="text-xs font-semibold truncate">{opt.name}</p>
                              <p
                                className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                                  checked ? 'text-white/90' : 'text-zinc-500'
                                }`}
                              >
                                {opt.priceDelta > 0
                                  ? `+${formatMoney(opt.priceDelta, cur)}`
                                  : 'Included'}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Bottom Action Bar */}
            <div className="p-4 border-t border-zinc-100 bg-white flex items-center gap-3">
              <div className="inline-flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setDetailQty((q) => Math.max(1, q - 1))}
                  className="w-10 h-10 rounded-full bg-[#F5F5F7] flex items-center justify-center text-zinc-800 cursor-pointer"
                  aria-label="Decrease quantity"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="text-sm font-mono font-bold w-5 text-center tabular-nums">
                  {detailQty}
                </span>
                <button
                  type="button"
                  onClick={() => setDetailQty((q) => Math.min(20, q + 1))}
                  className="w-10 h-10 rounded-full bg-[#FF5A1F] text-white flex items-center justify-center cursor-pointer"
                  aria-label="Increase quantity"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                disabled={!detailItem.available}
                onClick={() => {
                  addDishToCart(detailItem, selectedCustoms, detailQty, selectedSize);
                  setDetailItem(null);
                }}
                className="flex-1 h-12 rounded-full bg-[#FF5A1F] hover:bg-[#E84D14] disabled:bg-zinc-300 text-white text-sm font-semibold px-4 cursor-pointer"
              >
                {detailItem.available
                  ? `Add item · ${formatMoney(
                      getEffectivePrice(detailItem, selectedCustoms, selectedSize) * detailQty,
                      cur
                    )}`
                  : 'Currently Unavailable'}
              </button>
            </div>
            </div>
          </div>
        </div>
      )}

      {/* My Cart Drawer (ONLY Order Details & Payment Options) */}
      {cartOpen && (
        <div
          className="fixed inset-0 z-50 bg-zinc-950/50 backdrop-blur-xs flex items-end sm:items-stretch sm:justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="My Cart"
        >
          <div className="bg-white w-full sm:max-w-md max-h-[94vh] sm:max-h-full sm:h-full rounded-t-3xl sm:rounded-none flex flex-col overflow-hidden">
            {/* Cart Header */}
            <div className="px-5 py-4 border-b border-zinc-100 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="w-10 h-10 rounded-full border border-zinc-200 flex items-center justify-center text-zinc-900 hover:bg-zinc-50 cursor-pointer"
                aria-label="Close cart"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <h3 className="text-base font-bold text-zinc-950">My Cart</h3>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-700 cursor-pointer"
                aria-label="Dismiss"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {cart.length === 0 ? (
                <div className="text-center py-14 space-y-3">
                  <p className="text-sm font-bold text-zinc-800">Your cart is empty</p>
                  <p className="text-xs text-zinc-500">Tap Add on any dish to begin your order.</p>
                  <button
                    type="button"
                    onClick={() => setCartOpen(false)}
                    className="min-h-[42px] px-5 py-2 rounded-full bg-[#FF5A1F] text-white text-xs font-semibold cursor-pointer"
                  >
                    Browse Menu
                  </button>
                </div>
              ) : (
                <>
                  {/* Item Cards */}
                  <div className="space-y-3">
                    {cart.map((entry) => {
                      const unit = getEffectivePrice(
                        entry.menuItem,
                        entry.selectedCustomizations,
                        entry.selectedSize
                      );
                      const unavailable = !entry.menuItem.available;
                      return (
                        <div
                          key={entry.cartKey}
                          className={`p-3.5 bg-white border rounded-2xl flex items-start gap-3.5 ${
                            unavailable ? 'border-red-300 bg-red-50/40' : 'border-zinc-200/80'
                          }`}
                        >
                          <div className="w-20 h-20 rounded-xl bg-zinc-100 overflow-hidden shrink-0">
                            <DishVisual
                              imageKey={entry.menuItem.imageKey}
                              name={entry.menuItem.name}
                              category={entry.menuItem.category}
                            />
                          </div>

                          <div className="flex-1 min-w-0 space-y-1">
                            <p className="text-sm font-bold text-zinc-950 truncate">
                              {entry.menuItem.name}
                            </p>
                            <p className="text-[11px] text-zinc-500">
                              {entry.menuItem.category}
                              {entry.selectedSize ? ` · ${entry.selectedSize.name}` : ''}
                              {unavailable ? ' · Currently Unavailable' : ''}
                            </p>
                            <p className="text-sm font-mono font-bold text-zinc-950 tabular-nums">
                              {formatMoney(unit * entry.quantity, cur)}
                            </p>

                            {entry.selectedCustomizations.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {entry.selectedCustomizations.map((c) => (
                                  <span
                                    key={c.id}
                                    className="px-2 py-0.5 rounded-full bg-[#F5F5F7] text-[10px] font-medium text-zinc-700"
                                  >
                                    {c.name}
                                  </span>
                                ))}
                              </div>
                            )}

                            <div className="flex items-center gap-2 pt-1.5">
                              {unavailable ? (
                                <button
                                  type="button"
                                  onClick={() => setConfirmRemoveItem(entry)}
                                  className="px-3 py-1 rounded-full bg-red-600 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  Remove Item
                                </button>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => updateCartKeyQty(entry, -1, true)}
                                    className="w-7 h-7 rounded-full bg-[#F5F5F7] flex items-center justify-center text-zinc-800 cursor-pointer"
                                    aria-label="Decrease quantity"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <span className="text-xs font-mono font-bold w-4 text-center tabular-nums">
                                    {entry.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => updateCartKeyQty(entry, 1, true)}
                                    className="w-7 h-7 rounded-full bg-[#FF5A1F] text-white flex items-center justify-center cursor-pointer"
                                    aria-label="Increase quantity"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Locked Order Type Card */}
                  <div className="space-y-2">
                    <p className="text-sm font-bold text-zinc-950">Order Type</p>
                    <div className="p-3.5 border border-zinc-200/80 rounded-2xl flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-[#F5F5F7] flex items-center justify-center shrink-0">
                          {orderType === 'dine-in' ? (
                            <Utensils className="w-4 h-4 text-[#FF5A1F]" />
                          ) : orderType === 'delivery' ? (
                            <Truck className="w-4 h-4 text-[#FF5A1F]" />
                          ) : (
                            <Store className="w-4 h-4 text-[#FF5A1F]" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-zinc-950">
                            {orderType === 'dine-in'
                              ? 'Dine-In (This Table Only)'
                              : orderType === 'delivery'
                                ? 'Delivery'
                                : 'Pickup / Takeaway'}
                          </p>
                          <p className="text-[11px] text-zinc-500 truncate">
                            {orderType === 'dine-in'
                              ? activeTable
                                ? `Table ${activeTable.tableNumber} · ${activeTable.zone}`
                                : 'No table active'
                              : orderType === 'delivery'
                                ? 'Delivery Order'
                                : 'Pickup at Front Counter'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={onChangeDiningMode}
                        className="px-3 py-1.5 rounded-full border border-zinc-200 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer shrink-0"
                      >
                        SWITCH
                      </button>
                    </div>
                  </div>

                  {/* Delivery Map Location & Address (Only when orderType is delivery) */}
                  {orderType === 'delivery' && (
                    <div className="space-y-2.5 p-3.5 rounded-2xl border border-zinc-200/80 bg-[#FAFAFA]">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <MapPin className="w-4 h-4 text-[#FF5A1F] shrink-0" />
                          <p className="text-sm font-bold text-zinc-950">Delivery Location</p>
                        </div>
                        <button
                          type="button"
                          disabled={locatingDelivery}
                          onClick={() => void handleDetectDeliveryLocation(false)}
                          className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-950 hover:bg-zinc-800 disabled:opacity-60 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                        >
                          {locatingDelivery ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Crosshair className="w-3.5 h-3.5" />
                          )}
                          {locatingDelivery
                            ? 'Locating...'
                            : deliveryLat !== null
                              ? 'Refresh GPS'
                              : 'Use Current Location'}
                        </button>
                      </div>

                      <DeliveryLocationMap
                        lat={deliveryLat}
                        lng={deliveryLng}
                        interactive={true}
                        onLocationChange={(lat, lng) => void handleMapPinChange(lat, lng)}
                        heightClass="h-44"
                      />

                      {deliveryLat !== null && deliveryLng !== null && (
                        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-600">
                          <span className="font-mono truncate">
                            Pin: {deliveryLat.toFixed(5)}, {deliveryLng.toFixed(5)}
                          </span>
                          <span className="text-zinc-500 shrink-0">Tap or drag pin</span>
                        </div>
                      )}

                      {deliveryLocError && (
                        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                          {deliveryLocError}
                        </p>
                      )}

                      <div className="space-y-1">
                        <label
                          htmlFor="delivery-address-input"
                          className="block text-[11px] font-semibold text-zinc-700"
                        >
                          Address / House No. &amp; Landmark
                        </label>
                        <textarea
                          id="delivery-address-input"
                          rows={2}
                          value={deliveryAddress}
                          maxLength={FIELD_LIMITS.deliveryAddressMax}
                          onChange={(e) => {
                            deliveryAddressEditedRef.current = e.target.value.trim().length > 0;
                            setDeliveryAddress(e.target.value);
                            setCheckoutError('');
                          }}
                          placeholder="Flat / House number, street, nearby landmark..."
                          className="w-full px-3 py-2 text-xs bg-white border border-zinc-200 focus:border-[#FF5A1F] rounded-xl focus:outline-none resize-none"
                        />
                      </div>
                    </div>
                  )}

                  {/* Quick Offer Strip */}
                  {activeOffers.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                        {activeOffers.map((offer) => {
                          const eligible = bill.subtotal >= offer.minOrderAmount;
                          const active = appliedOffer?.id === offer.id;
                          return (
                            <button
                              key={offer.id}
                              type="button"
                              disabled={!eligible && !active}
                              onClick={() => setAppliedOffer(active ? null : offer)}
                              className={`px-3.5 py-2 rounded-full border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                                active
                                  ? 'bg-[#FF5A1F] text-white border-[#FF5A1F]'
                                  : 'bg-[#F5F5F7] text-zinc-800 border-transparent'
                              }`}
                            >
                              {active
                                ? `Selected ${offer.code}`
                                : eligible
                                  ? `Apply ${offer.code}`
                                  : `${offer.code} (Min ${formatMoney(offer.minOrderAmount, cur)})`}
                            </button>
                          );
                        })}
                      </div>
                      {appliedOffer && bill.subtotal < appliedOffer.minOrderAmount && (
                        <p className="text-[11px] text-amber-700 font-medium">
                          Add {formatMoney(appliedOffer.minOrderAmount - bill.subtotal, cur)} more
                          to unlock {appliedOffer.code}.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Payment Options */}
                  <div className="space-y-2">
                    <p className="text-sm font-bold text-zinc-950">Payment Methods</p>
                    <div className="space-y-2">
                      {[
                        {
                          id: 'upi' as PaymentMethod,
                          label: 'UPI Payment Link / QR',
                          sub: 'Instant UPI link mapped with Order ID',
                          icon: QrCode,
                        },
                        ...(diningMode === 'table'
                          ? [
                              {
                                id: 'table' as PaymentMethod,
                                label: 'Pay at Table',
                                sub: 'Settle bill with your server',
                                icon: Utensils,
                              },
                            ]
                          : []),
                        {
                          id: 'counter' as PaymentMethod,
                          label: orderType === 'delivery' ? 'Pay on Delivery' : 'Pay at Counter',
                          sub:
                            orderType === 'delivery'
                              ? 'Pay cash or UPI when order arrives'
                              : 'Pay at the cashier desk',
                          icon: orderType === 'delivery' ? Truck : Store,
                        },
                      ].map((opt) => {
                        const Icon = opt.icon;
                        const selected = paymentMethod === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setPaymentMethod(opt.id)}
                            className={`w-full min-h-[54px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                              selected
                                ? 'border-[#FF5A1F] bg-orange-50/40'
                                : 'border-zinc-200/80 bg-white hover:border-zinc-300'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <Icon className="w-4 h-4 text-zinc-700 shrink-0" />
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-zinc-950">{opt.label}</p>
                                <p className="text-[11px] text-zinc-500 truncate">{opt.sub}</p>
                              </div>
                            </div>
                            <span
                              className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                                selected ? 'border-[#FF5A1F]' : 'border-zinc-300'
                              }`}
                            >
                              {selected && (
                                <span className="w-2.5 h-2.5 rounded-full bg-[#FF5A1F]" />
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Tax-Inclusive Bill Summary */}
                  <div className="p-4 rounded-2xl bg-[#F5F5F7] space-y-1.5 text-xs">
                    <div className="flex justify-between text-zinc-600">
                      <span>Subtotal</span>
                      <span className="font-mono tabular-nums">{formatMoney(bill.subtotal, cur)}</span>
                    </div>
                    {bill.discountAmount > 0 && (
                      <div className="flex justify-between text-[#22A447] font-semibold">
                        <span>Offer ({appliedOffer?.code})</span>
                        <span className="font-mono tabular-nums">
                          -{formatMoney(bill.discountAmount, cur)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-base font-bold text-zinc-950 pt-2 border-t border-zinc-200">
                      <span>Total</span>
                      <span className="font-mono tabular-nums">{formatMoney(bill.totalAmount, cur)}</span>
                    </div>
                    <p className="text-[11px] text-zinc-500 pt-0.5">
                      All menu prices include taxes. No additional tax added.
                    </p>
                  </div>

                  {checkoutError && (
                    <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-2xl px-3.5 py-2.5">
                      {checkoutError}
                    </p>
                  )}
                </>
              )}
            </div>

            {cart.length > 0 && (
              <div className="p-4 border-t border-zinc-100 bg-white">
                <button
                  type="button"
                  disabled={placing || hasUnavailableInCart}
                  onClick={handlePlaceOrder}
                  className="w-full h-12 rounded-full bg-[#FF5A1F] hover:bg-[#E84D14] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {placing
                    ? 'Placing Order...'
                    : hasUnavailableInCart
                      ? 'Remove Unavailable Items'
                      : `Place Order · ${formatMoney(bill.totalAmount, cur)}`}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Remove from Cart Confirmation Bottom Sheet */}
      {confirmRemoveItem && (
        <div
          className="fixed inset-0 z-[60] bg-zinc-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Remove from Cart"
        >
          <div className="bg-white w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl p-5 space-y-5">
            <h4 className="text-center text-base font-bold text-zinc-950">Remove from Cart?</h4>

            <div className="p-3 border border-zinc-200 rounded-2xl flex items-center gap-3">
              <div className="w-16 h-16 rounded-xl bg-zinc-100 overflow-hidden shrink-0">
                <DishVisual
                  imageKey={confirmRemoveItem.menuItem.imageKey}
                  name={confirmRemoveItem.menuItem.name}
                  category={confirmRemoveItem.menuItem.category}
                />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-zinc-950 truncate">
                  {confirmRemoveItem.menuItem.name}
                </p>
                <p className="text-xs text-zinc-500">
                  {confirmRemoveItem.menuItem.category}
                  {confirmRemoveItem.selectedSize ? ` · ${confirmRemoveItem.selectedSize.name}` : ''}
                </p>
                <p className="text-sm font-mono font-bold text-zinc-950 mt-0.5 tabular-nums">
                  {formatMoney(
                    getEffectivePrice(
                      confirmRemoveItem.menuItem,
                      confirmRemoveItem.selectedCustomizations,
                      confirmRemoveItem.selectedSize
                    ),
                    cur
                  )}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setConfirmRemoveItem(null)}
                className="h-11 rounded-full bg-[#F5F5F7] text-zinc-800 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setCart((prev) => prev.filter((c) => c.cartKey !== confirmRemoveItem.cartKey));
                  setConfirmRemoveItem(null);
                }}
                className="h-11 rounded-full bg-[#FF5A1F] hover:bg-[#E84D14] text-white text-xs font-semibold cursor-pointer"
              >
                Yes, Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
