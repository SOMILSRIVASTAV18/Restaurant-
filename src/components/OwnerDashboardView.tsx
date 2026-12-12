import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BellRing,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FolderPlus,
  ImagePlus,
  MapPin,
  Palette,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Share2,
  Star,
  Trash2,
  Users,
  VolumeX,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { DeliveryLocationMap } from './DeliveryLocationMap';
import { DishImageUploader } from './DishImageUploader';
import { DishVisual } from './DishVisual';
import {
  DiningTable,
  MenuCategoryDoc,
  MenuCustomization,
  MenuItem,
  MenuSizeOption,
  Offer,
  Order,
  OrderStatus,
  RestaurantSettings,
  StaffMember,
  StaffRole,
  TABLE_ZONES,
  TableStatus,
  TableZone,
} from '../types';
import { formatMoney, formatTimestamp, getEffectivePrice } from '../utils/billing';
import { getGoogleMapsPinUrl } from '../utils/deliveryLocation';
import {
  playOrderBuzzer,
  stopOrderBuzzer,
  subscribeBuzzerRinging,
  unlockBuzzerAudio,
} from '../utils/orderBuzzer';
import { shareOrCopyItem } from '../utils/shareItem';
import { generateRandomTableCode } from '../utils/tableCode';
import {
  deleteCategory,
  deleteMenuItem,
  deleteOffer,
  deleteStaffMember,
  deleteTable,
  saveCategory,
  saveMenuItem,
  saveOffer,
  saveStaffMember,
  saveTable,
  toggleMenuItemAvailability,
  toggleMenuItemBestSeller,
  toggleMenuItemVeg,
  toggleOfferActive,
  updateOrderByStaffOrOwner,
  updateTableCode,
} from '../services/firestoreService';

interface OwnerDashboardViewProps {
  settings: RestaurantSettings;
  categories: MenuCategoryDoc[];
  menuItems: MenuItem[];
  offers: Offer[];
  tables: DiningTable[];
  orders: Order[];
  staff: StaffMember[];
  activeTab?: OwnerTab;
  onTabChange?: (tab: OwnerTab) => void;
  onOpenReceipt: (order: Order) => void;
  onPublishStarter: () => Promise<void>;
  isSamplePreview: boolean;
}

export type OwnerTab =
  | 'reports'
  | 'menu'
  | 'availability'
  | 'offers'
  | 'tables'
  | 'orders'
  | 'staff';

const OFFER_BG_PRESETS = [
  '#FF5A1F',
  '#18181B',
  '#16A34A',
  '#2563EB',
  '#9333EA',
  '#E11D48',
  '#D97706',
  '#FFF3ED',
];

function isLightHexColor(hex: string): boolean {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : 'FF5A1F';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.68;
}

export function OwnerDashboardView({
  settings,
  categories,
  menuItems,
  offers,
  tables,
  orders,
  staff,
  activeTab,
  onTabChange,
  onOpenReceipt,
  onPublishStarter,
  isSamplePreview,
}: OwnerDashboardViewProps) {
  const [internalTab, setInternalTab] = useState<OwnerTab>('reports');
  const tab = activeTab ?? internalTab;
  const setTab = (next: OwnerTab) => {
    setInternalTab(next);
    onTabChange?.(next);
  };
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [showCompletedOrders, setShowCompletedOrders] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [buzzerRinging, setBuzzerRinging] = useState(false);

  useEffect(() => subscribeBuzzerRinging(setBuzzerRinging), []);

  // Category creation & image/icon editor state
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryImage, setNewCategoryImage] = useState('');
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [editingCategory, setEditingCategory] = useState<MenuCategoryDoc | null>(null);
  const [catFormName, setCatFormName] = useState('');
  const [catFormImage, setCatFormImage] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);

  // Menu & Availability search/filter & busy locks
  const [menuVegFilter, setMenuVegFilter] = useState<'all' | 'veg' | 'nonveg'>('all');
  const [availSearch, setAvailSearch] = useState('');
  const [availCategory, setAvailCategory] = useState('All');
  const [togglingAvailId, setTogglingAvailId] = useState<string | null>(null);
  const [togglingBestSellerId, setTogglingBestSellerId] = useState<string | null>(null);
  const [togglingVegId, setTogglingVegId] = useState<string | null>(null);
  const [copiedShareItemId, setCopiedShareItemId] = useState<string | null>(null);

  // Menu form state (with sizes, best seller, & customizations)
  const [editingMenu, setEditingMenu] = useState<MenuItem | null>(null);
  const [showMenuForm, setShowMenuForm] = useState(false);
  const [mName, setMName] = useState('');
  const [mDesc, setMDesc] = useState('');
  const [mCat, setMCat] = useState('Mains');
  const [mPrice, setMPrice] = useState('450');
  const [mDiscount, setMDiscount] = useState('0');
  const [mPrep, setMPrep] = useState('15');
  const [mVeg, setMVeg] = useState(true);
  const [mSpecial, setMSpecial] = useState(false);
  const [mBestSeller, setMBestSeller] = useState(false);
  const [mAvailable, setMAvailable] = useState(true);
  const [mImageKey, setMImageKey] = useState('truffle_pasta');
  const [mSizes, setMSizes] = useState<MenuSizeOption[]>([]);
  const [newSizeName, setNewSizeName] = useState('');
  const [newSizePrice, setNewSizePrice] = useState('');
  const [mCustomizations, setMCustomizations] = useState<MenuCustomization[]>([]);
  const [newOptName, setNewOptName] = useState('');
  const [newOptPrice, setNewOptPrice] = useState('0');
  const [newOptGroup, setNewOptGroup] = useState('Add-ons');

  // Offer form state
  const [editingOffer, setEditingOffer] = useState<Offer | null>(null);
  const [showOfferForm, setShowOfferForm] = useState(false);
  const [oCode, setOCode] = useState('');
  const [oTitle, setOTitle] = useState('');
  const [oDesc, setODesc] = useState('');
  const [oType, setOType] = useState<'percent' | 'flat'>('percent');
  const [oVal, setOVal] = useState('10');
  const [oMin, setOMin] = useState('500');
  const [oActive, setOActive] = useState(true);
  const [oImageKey, setOImageKey] = useState('');
  const [oBgColor, setOBgColor] = useState('#FF5A1F');

  // Table form & QR state
  const [tNumber, setTNumber] = useState('');
  const [tZone, setTZone] = useState<TableZone>('Main Hall');
  const [tCap, setTCap] = useState('4');
  const [copiedTableId, setCopiedTableId] = useState<string | null>(null);

  // Staff form state
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [sName, setSName] = useState('');
  const [sEmail, setSEmail] = useState('');
  const [sRole, setSRole] = useState<StaffRole>('Chef');
  const [sPhone, setSPhone] = useState('');
  const [sShift, setSShift] = useState('Evening (4 PM – 11 PM)');
  const [sActive, setSActive] = useState(true);

  const cur = settings.currencySymbol;

  const showToast = (msg: string) => {
    setError('');
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3000);
  };

  const allCategoryNames = useMemo(() => {
    const names = new Set<string>();
    categories.forEach((c) => names.add(c.name));
    menuItems.forEach((m) => names.add(m.category));
    return Array.from(names).filter(Boolean);
  }, [categories, menuItems]);

  // =========================================================================
  // Real-Time Sales Analytics
  // =========================================================================
  const analytics = useMemo(() => {
    const validOrders = orders.filter((o) => o.status !== 'cancelled');
    const totalRevenue = validOrders.reduce((s, o) => s + o.totalAmount, 0);
    const paidRevenue = validOrders
      .filter((o) => o.paymentStatus === 'paid')
      .reduce((s, o) => s + o.totalAmount, 0);
    const pendingRevenue = totalRevenue - paidRevenue;
    const avgOrder = validOrders.length > 0 ? totalRevenue / validOrders.length : 0;
    const activeOrdersCount = orders.filter(
      (o) => o.status !== 'completed' && o.status !== 'cancelled'
    ).length;

    const dishMap = new Map<string, { name: string; qty: number; revenue: number }>();
    const paymentBreakdown: Record<string, { count: number; total: number }> = {
      upi: { count: 0, total: 0 },
      card: { count: 0, total: 0 },
      counter: { count: 0, total: 0 },
      table: { count: 0, total: 0 },
    };
    const dailyMap = new Map<string, number>();

    for (const o of validOrders) {
      if (paymentBreakdown[o.paymentMethod]) {
        paymentBreakdown[o.paymentMethod].count += 1;
        paymentBreakdown[o.paymentMethod].total += o.totalAmount;
      }

      const dayLabel = o.createdAt?.toDate
        ? o.createdAt.toDate().toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
        : 'Today';
      dailyMap.set(dayLabel, (dailyMap.get(dayLabel) || 0) + o.totalAmount);

      for (const it of o.items) {
        const prev = dishMap.get(it.name) || { name: it.name, qty: 0, revenue: 0 };
        dishMap.set(it.name, {
          name: it.name,
          qty: prev.qty + it.quantity,
          revenue: prev.revenue + it.lineTotal,
        });
      }
    }

    const topDishes = Array.from(dishMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);

    const dailySeries = Array.from(dailyMap.entries())
      .map(([day, revenue]) => ({ day, revenue }))
      .slice(0, 7)
      .reverse();

    const maxDaily = Math.max(1, ...dailySeries.map((d) => d.revenue));

    return {
      totalRevenue,
      paidRevenue,
      pendingRevenue,
      avgOrder,
      orderCount: validOrders.length,
      activeOrdersCount,
      topDishes,
      paymentBreakdown,
      dailySeries,
      maxDaily,
    };
  }, [orders]);

  const handleExportCsv = () => {
    const rows = [
      ['OrderNumber', 'Date', 'Type', 'Table', 'Guest', 'Status', 'PaymentMethod', 'PaymentStatus', 'Total'],
      ...orders.map((o) => [
        o.orderNumber,
        formatTimestamp(o.createdAt),
        o.orderType,
        o.tableNumber || '-',
        o.customerName,
        o.status,
        o.paymentMethod,
        o.paymentStatus,
        o.totalAmount.toFixed(2),
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sales-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const ensureLiveCatalog = async () => {
    if (isSamplePreview) {
      await onPublishStarter();
    }
  };

  // Category Handlers
  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!newCategoryName.trim()) return;
    try {
      await ensureLiveCatalog();
      await saveCategory(newCategoryName.trim(), categories.length + 1, newCategoryImage);
      setNewCategoryName('');
      setNewCategoryImage('');
      showToast(`Category "${newCategoryName.trim()}" created.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create category.');
    }
  };

  const openCategoryModal = (cat?: MenuCategoryDoc) => {
    if (cat) {
      setEditingCategory(cat);
      setCatFormName(cat.name);
      setCatFormImage(cat.imageKey || '');
    } else {
      setEditingCategory(null);
      setCatFormName(newCategoryName.trim());
      setCatFormImage(newCategoryImage);
    }
    setShowCategoryModal(true);
  };

  const submitCategoryModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const clean = catFormName.trim();
    if (!clean) return;
    setSavingCategory(true);
    try {
      await ensureLiveCatalog();
      await saveCategory(
        clean,
        editingCategory ? editingCategory.sortOrder : categories.length + 1,
        catFormImage,
        editingCategory?.id
      );
      if (!editingCategory) {
        setNewCategoryName('');
        setNewCategoryImage('');
      }
      setShowCategoryModal(false);
      showToast(editingCategory ? `Category "${clean}" updated.` : `Category "${clean}" created.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save category.');
    } finally {
      setSavingCategory(false);
    }
  };

  // Menu Handlers
  const openNewMenuForm = (defaultCategory?: string) => {
    setEditingMenu(null);
    setMName('');
    setMDesc('');
    setMCat(defaultCategory || allCategoryNames[0] || 'Mains');
    setMPrice('450');
    setMDiscount('0');
    setMPrep('15');
    setMVeg(true);
    setMSpecial(false);
    setMBestSeller(false);
    setMAvailable(true);
    setMImageKey('truffle_pasta');
    setMSizes([]);
    setNewSizeName('');
    setNewSizePrice('');
    setMCustomizations([]);
    setNewOptName('');
    setNewOptPrice('0');
    setNewOptGroup('Add-ons');
    setShowMenuForm(true);
  };

  const openEditMenuForm = (item: MenuItem) => {
    setEditingMenu(item);
    setMName(item.name);
    setMDesc(item.description);
    setMCat(item.category);
    setMPrice(String(item.price));
    setMDiscount(String(item.discountPercent));
    setMPrep(String(item.prepTimeMinutes));
    setMVeg(item.isVeg);
    setMSpecial(item.isChefSpecial);
    setMBestSeller(Boolean(item.isBestSeller));
    setMAvailable(item.available);
    setMImageKey(item.imageKey || 'svg_sides');
    setMSizes(Array.isArray(item.sizes) ? item.sizes : []);
    setNewSizeName('');
    setNewSizePrice('');
    setMCustomizations(Array.isArray(item.customizations) ? item.customizations : []);
    setNewOptName('');
    setNewOptPrice('0');
    setNewOptGroup('Add-ons');
    setShowMenuForm(true);
  };

  const addSizeOption = () => {
    if (!newSizeName.trim()) return;
    const price = Math.max(0, Number(newSizePrice) || Number(mPrice) || 0);
    setMSizes((prev) => [
      ...prev,
      {
        id: `sz_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: newSizeName.trim(),
        price,
      },
    ]);
    setNewSizeName('');
    setNewSizePrice('');
  };

  const addCustomizationOption = () => {
    if (!newOptName.trim()) return;
    setMCustomizations((prev) => [
      ...prev,
      {
        id: `opt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: newOptName.trim(),
        priceDelta: Math.max(0, Number(newOptPrice) || 0),
        group: newOptGroup.trim() || 'Add-ons',
      },
    ]);
    setNewOptName('');
    setNewOptPrice('0');
  };

  const submitMenuForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await ensureLiveCatalog();
      const finalSizes = newSizeName.trim()
        ? [
            ...mSizes,
            {
              id: `sz_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              name: newSizeName.trim(),
              price: Math.max(0, Number(newSizePrice) || Number(mPrice) || 0),
            },
          ]
        : mSizes;

      // Include any pending typed customization option automatically so users never lose unsaved typing
      const finalCustomizations = newOptName.trim()
        ? [
            ...mCustomizations,
            {
              id: `opt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              name: newOptName.trim(),
              priceDelta: Math.max(0, Number(newOptPrice) || 0),
              group: newOptGroup.trim() || 'Add-ons',
            },
          ]
        : mCustomizations;

      await saveMenuItem(
        {
          name: mName,
          description: mDesc,
          category: mCat,
          price: finalSizes.length > 0 ? finalSizes[0].price : Number(mPrice),
          discountPercent: Number(mDiscount),
          available: mAvailable,
          isVeg: mVeg,
          isChefSpecial: mSpecial,
          isBestSeller: mBestSeller,
          prepTimeMinutes: Number(mPrep),
          imageKey: mImageKey,
          tags: [mVeg ? 'Veg' : 'Non-Veg'],
          sizes: finalSizes,
          customizations: finalCustomizations,
        },
        editingMenu?.id,
        editingMenu?.createdAt
      );
      setShowMenuForm(false);
      showToast(editingMenu ? 'Dish updated.' : `Dish added to ${mCat}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save dish.');
    }
  };

  const handleToggleAvailability = async (item: MenuItem) => {
    setError('');
    setTogglingAvailId(item.id);
    try {
      await ensureLiveCatalog();
      await toggleMenuItemAvailability(item);
      showToast(`${item.name} marked ${!item.available ? 'Available' : 'Unavailable'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update availability.');
    } finally {
      setTogglingAvailId(null);
    }
  };

  const handleToggleBestSeller = async (item: MenuItem) => {
    setError('');
    setTogglingBestSellerId(item.id);
    try {
      await ensureLiveCatalog();
      await toggleMenuItemBestSeller(item);
      showToast(
        `${item.name} ${!item.isBestSeller ? 'added to' : 'removed from'} Home Best Sellers.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update Best Seller status.');
    } finally {
      setTogglingBestSellerId(null);
    }
  };

  const handleToggleVeg = async (item: MenuItem) => {
    setError('');
    setTogglingVegId(item.id);
    try {
      await ensureLiveCatalog();
      await toggleMenuItemVeg(item);
      showToast(`${item.name} categorized as ${!item.isVeg ? 'Veg' : 'Non-Veg'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update Veg / Non-Veg status.');
    } finally {
      setTogglingVegId(null);
    }
  };

  // Offer Handlers
  const openNewOfferForm = () => {
    setEditingOffer(null);
    setOCode('');
    setOTitle('');
    setODesc('');
    setOType('percent');
    setOVal('15');
    setOMin('500');
    setOActive(true);
    setOImageKey('');
    setOBgColor('#FF5A1F');
    setShowOfferForm(true);
  };

  const openEditOfferForm = (offer: Offer) => {
    setEditingOffer(offer);
    setOCode(offer.code);
    setOTitle(offer.title);
    setODesc(offer.description);
    setOType(offer.discountType);
    setOVal(String(offer.discountValue));
    setOMin(String(offer.minOrderAmount));
    setOActive(offer.active);
    setOImageKey(offer.imageKey || '');
    setOBgColor(
      offer.bgColor && /^#[0-9a-fA-F]{6}$/.test(offer.bgColor) ? offer.bgColor.toUpperCase() : '#FF5A1F'
    );
    setShowOfferForm(true);
  };

  const submitOfferForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await ensureLiveCatalog();
      await saveOffer(
        {
          code: oCode,
          title: oTitle,
          description: oDesc,
          discountType: oType,
          discountValue: Number(oVal),
          minOrderAmount: Number(oMin),
          active: oActive,
          imageKey: oImageKey,
          bgColor: oBgColor,
        },
        editingOffer?.id,
        editingOffer?.createdAt
      );
      setShowOfferForm(false);
      showToast(editingOffer ? 'Offer updated.' : 'Offer saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save offer.');
    }
  };

  // Table Handler
  const submitTableForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!tNumber.trim()) return;
    try {
      await ensureLiveCatalog();
      const newCode = generateRandomTableCode(tables);
      await saveTable({
        tableNumber: tNumber.trim(),
        tableCode: newCode,
        zone: tZone,
        capacity: Number(tCap) || 4,
        status: 'available',
        currentOrderId: '',
      });
      setTNumber('');
      showToast(`Table added with code ${newCode}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save table.');
    }
  };

  const getTableUrl = (table: DiningTable) => {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}/?table=${encodeURIComponent(table.id)}`;
  };

  const downloadTableQrSvg = (table: DiningTable) => {
    const el = document.getElementById(`qr-svg-${table.id}`);
    if (!el) return;
    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(el);
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `table-${table.tableNumber}-qr.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Staff Handler
  const submitStaffForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!sName.trim() || !sEmail.trim()) return;
    try {
      await saveStaffMember(
        {
          name: sName.trim(),
          email: sEmail.trim().toLowerCase(),
          role: sRole,
          phone: sPhone.trim(),
          shift: sShift.trim(),
          active: sActive,
        },
        editingStaff || undefined
      );
      setEditingStaff(null);
      setSName('');
      setSEmail('');
      setSPhone('');
      showToast('Staff member saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save staff member.');
    }
  };

  const availabilityList = useMemo(() => {
    const q = availSearch.trim().toLowerCase();
    return menuItems.filter((m) => {
      if (availCategory !== 'All' && m.category !== availCategory) return false;
      if (q && !m.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [menuItems, availSearch, availCategory]);

  const selectedOrder = useMemo(
    () => (selectedOrderId ? orders.find((o) => o.id === selectedOrderId) || null : null),
    [orders, selectedOrderId]
  );

  const newOrders = useMemo(
    () => orders.filter((o) => o.status === 'placed'),
    [orders]
  );

  const processingOrders = useMemo(
    () =>
      orders.filter(
        (o) => o.status === 'preparing' || o.status === 'ready' || o.status === 'served'
      ),
    [orders]
  );

  const completedOrders = useMemo(
    () => orders.filter((o) => o.status === 'completed' || o.status === 'cancelled'),
    [orders]
  );

  const handleOrderStatusChange = async (order: Order, nextStatus: OrderStatus) => {
    setError('');
    setUpdatingOrderId(order.id);
    try {
      await updateOrderByStaffOrOwner(order.id, { status: nextStatus });
      if (order.orderType === 'dine-in' && order.tableId) {
        const targetTable = tables.find((t) => t.id === order.tableId);
        if (targetTable) {
          if (nextStatus === 'preparing') {
            await saveTable(
              {
                tableNumber: targetTable.tableNumber,
                tableCode: targetTable.tableCode,
                zone: targetTable.zone,
                capacity: targetTable.capacity,
                status: 'occupied',
                currentOrderId: order.id,
              },
              targetTable.id
            );
          } else if (nextStatus === 'completed' || nextStatus === 'cancelled') {
            await saveTable(
              {
                tableNumber: targetTable.tableNumber,
                tableCode: targetTable.tableCode,
                zone: targetTable.zone,
                capacity: targetTable.capacity,
                status: 'cleaning',
                currentOrderId: '',
              },
              targetTable.id
            );
          }
        }
      }
      showToast(`${order.orderNumber} marked ${nextStatus}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update order.');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleConfirmOrderPayment = async (order: Order) => {
    setError('');
    setUpdatingOrderId(order.id);
    try {
      await updateOrderByStaffOrOwner(order.id, {
        paymentStatus: 'paid',
        paymentRef: order.paymentRef || `OWNER-${order.paymentMethod.toUpperCase()}`,
      });
      showToast(`${order.orderNumber} marked paid.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to confirm payment.');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const isDedicatedSection = tab === 'orders' || tab === 'availability';

  return (
    <div className="space-y-4 sm:space-y-6 pb-24 md:pb-14">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-3xl font-bold text-zinc-950 tracking-tight">
            {tab === 'orders'
              ? `Orders (${orders.length})`
              : tab === 'availability'
                ? 'Availability'
                : 'Owner Portal'}
          </h1>
          <p className="text-xs sm:text-sm text-zinc-500 mt-0.5">
            {tab === 'orders'
              ? 'Tap an order to view items, update status, or verify payment'
              : tab === 'availability'
                ? 'Tap any item to switch Available or Sold Out'
                : 'Sales, menu, tables, offers, and staff'}
          </p>
        </div>

        {tab === 'orders' && (
          <button
            type="button"
            onClick={async () => {
              if (buzzerRinging) {
                stopOrderBuzzer();
                return;
              }
              await unlockBuzzerAudio();
              await playOrderBuzzer({ force: true });
            }}
            className={`self-start lg:self-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
              buzzerRinging
                ? 'bg-[#FF5A1F] text-white hover:bg-[#E84D14]'
                : 'bg-orange-50 hover:bg-orange-100 text-[#FF5A1F]'
            }`}
          >
            {buzzerRinging ? (
              <>
                <VolumeX className="w-3.5 h-3.5" />
                <span>Stop Buzzer</span>
              </>
            ) : (
              <>
                <BellRing className="w-3.5 h-3.5" />
                <span>Test Buzzer</span>
              </>
            )}
          </button>
        )}

        {!isDedicatedSection && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 no-scrollbar">
            {[
              { id: 'reports' as OwnerTab, label: 'Sales' },
              { id: 'menu' as OwnerTab, label: `Menu (${menuItems.length})` },
              { id: 'tables' as OwnerTab, label: `Tables (${tables.length})` },
              { id: 'offers' as OwnerTab, label: `Offers (${offers.length})` },
              { id: 'staff' as OwnerTab, label: `Staff (${staff.length})` },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  tab === item.id
                    ? 'bg-[#FF5A1F] text-white'
                    : 'bg-[#F5F5F7] text-zinc-700 hover:bg-zinc-200/70'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {isSamplePreview && (
        <div className="bg-orange-50 border border-orange-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-zinc-800">
            Your database currently shows starter preview items. Publish them to save live changes or edit directly.
          </p>
          <button
            type="button"
            onClick={onPublishStarter}
            className="min-h-[40px] px-5 py-2 text-xs font-semibold bg-[#FF5A1F] hover:bg-[#E84D14] text-white rounded-full whitespace-nowrap shrink-0 cursor-pointer"
          >
            Publish Starter Data
          </button>
        </div>
      )}

      {feedback && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium rounded-2xl px-4 py-2.5">
          {feedback}
        </div>
      )}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-xs font-medium rounded-2xl px-4 py-2.5">
          {error}
        </div>
      )}

      {/* TAB 1: REAL-TIME SALES REPORTS */}
      {tab === 'reports' && (
        <div className="space-y-5 sm:space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {[
              {
                label: 'Gross Sales Revenue',
                value: formatMoney(analytics.totalRevenue, cur),
                sub: `${analytics.orderCount} valid orders`,
              },
              {
                label: 'Settled / Paid',
                value: formatMoney(analytics.paidRevenue, cur),
                sub: `${formatMoney(analytics.pendingRevenue, cur)} pending`,
              },
              {
                label: 'Average Order Value',
                value: formatMoney(analytics.avgOrder, cur),
                sub: 'Tax-inclusive prices',
              },
              {
                label: 'Active Kitchen Queue',
                value: String(analytics.activeOrdersCount),
                sub: `${tables.filter((t) => t.status === 'occupied').length} occupied tables`,
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="bg-white border border-zinc-200/80 rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 shadow-2xs"
              >
                <p className="text-[11px] sm:text-xs text-zinc-500 font-medium">{kpi.label}</p>
                <p className="text-lg sm:text-2xl font-mono font-bold text-zinc-950 mt-1 sm:mt-1.5 tabular-nums truncate">
                  {kpi.value}
                </p>
                <p className="text-[11px] sm:text-xs text-zinc-500 mt-1 truncate">{kpi.sub}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white border border-zinc-200 rounded-2xl p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-zinc-700" />
                  <h2 className="text-base font-semibold text-zinc-900">Revenue Trend</h2>
                </div>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#F5F5F7] hover:bg-zinc-200 text-zinc-800 rounded-full cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              </div>

              {analytics.dailySeries.length === 0 ? (
                <p className="text-xs text-zinc-500 py-8 text-center">
                  Sales bars appear automatically as orders come in.
                </p>
              ) : (
                <div className="space-y-3">
                  {analytics.dailySeries.map((d) => {
                    const pct = Math.max(4, Math.round((d.revenue / analytics.maxDaily) * 100));
                    return (
                      <div key={d.day} className="grid grid-cols-12 items-center gap-3 text-xs">
                        <span className="col-span-3 font-mono text-zinc-600">{d.day}</span>
                        <div className="col-span-6 h-3 bg-zinc-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#FF5A1F] rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="col-span-3 text-right font-mono font-semibold text-zinc-900 tabular-nums">
                          {formatMoney(d.revenue, cur)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="pt-4 border-t border-zinc-200">
                <h3 className="text-xs font-semibold text-zinc-700 mb-3">Payment Channels</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {Object.entries(analytics.paymentBreakdown).map(([method, stat]) => (
                    <div key={method} className="bg-zinc-50 border border-zinc-200 rounded-xl p-3">
                      <p className="text-[11px] uppercase font-medium text-zinc-500">{method}</p>
                      <p className="text-sm font-mono font-semibold text-zinc-950 mt-0.5 tabular-nums">
                        {formatMoney(stat.total, cur)}
                      </p>
                      <p className="text-[11px] text-zinc-500">{stat.count} orders</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-zinc-200 rounded-2xl p-6 space-y-4">
              <h2 className="text-base font-semibold text-zinc-900">Top Selling Dishes</h2>
              {analytics.topDishes.length === 0 ? (
                <p className="text-xs text-zinc-500 py-8 text-center">No dish sales recorded yet.</p>
              ) : (
                <div className="divide-y divide-zinc-100">
                  {analytics.topDishes.map((dish) => (
                    <div key={dish.name} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-zinc-900 truncate">{dish.name}</p>
                        <p className="text-zinc-500">{dish.qty} portions sold</p>
                      </div>
                      <span className="font-mono font-semibold text-zinc-950 shrink-0 tabular-nums">
                        {formatMoney(dish.revenue, cur)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CATEGORIES, MENU & CUSTOMIZATIONS */}
      {tab === 'menu' && (
        <div className="space-y-6">
          {/* Category Manager Bar */}
          <div className="bg-white border border-zinc-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-zinc-950">Menu Categories &amp; Icons</h2>
                <p className="text-xs text-zinc-500">
                  Create categories, upload category icons, and add dishes inside any category
                </p>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
                <form onSubmit={handleCreateCategory} className="flex items-center gap-2 w-full sm:w-auto">
                  <input
                    type="text"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="New category name"
                    maxLength={60}
                    className="min-h-[40px] px-3 text-xs border border-zinc-300 rounded-xl flex-1 min-w-0 sm:w-48"
                  />
                  <button
                    type="submit"
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-zinc-900 hover:bg-zinc-800 rounded-xl cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </form>
                <button
                  type="button"
                  onClick={() => openCategoryModal()}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#FF5A1F] bg-orange-50 hover:bg-orange-100 rounded-xl cursor-pointer whitespace-nowrap"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  Add + Icon
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 bg-zinc-50 border border-zinc-200 rounded-xl text-xs"
                >
                  <button
                    type="button"
                    onClick={() => openCategoryModal(cat)}
                    title={cat.imageKey ? 'Change category icon/image' : 'Upload category icon/image'}
                    className="w-6 h-6 rounded-full overflow-hidden bg-white border border-zinc-200 flex items-center justify-center shrink-0 hover:border-[#FF5A1F] cursor-pointer"
                  >
                    {cat.imageKey ? (
                      <img
                        src={cat.imageKey}
                        alt={cat.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImagePlus className="w-3 h-3 text-zinc-400" />
                    )}
                  </button>
                  <span className="font-medium text-zinc-800">{cat.name}</span>
                  <button
                    type="button"
                    onClick={() => openCategoryModal(cat)}
                    className="text-zinc-500 hover:text-zinc-900 cursor-pointer"
                    title="Edit category name & icon"
                  >
                    <Edit3 className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openNewMenuForm(cat.name)}
                    className="text-[#FF5A1F] font-semibold hover:underline cursor-pointer"
                  >
                    + Item
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setError('');
                      try {
                        await ensureLiveCatalog();
                        await deleteCategory(cat.id);
                        showToast(`Category "${cat.name}" removed.`);
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Unable to delete category.');
                      }
                    }}
                    className="text-zinc-400 hover:text-red-700 cursor-pointer"
                    title="Delete category"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Category Image / Icon Editor Modal */}
          {showCategoryModal && (
            <div
              className="fixed inset-0 z-50 bg-zinc-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
              role="dialog"
              aria-modal="true"
              aria-label={editingCategory ? `Edit ${editingCategory.name}` : 'Create Category'}
            >
              <form
                onSubmit={submitCategoryModal}
                className="bg-white border border-zinc-200 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-5 w-full sm:max-w-lg"
              >
                <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
                  <h3 className="text-base font-bold text-zinc-950">
                    {editingCategory ? `Edit Category · ${editingCategory.name}` : 'New Category & Icon'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowCategoryModal(false)}
                    className="px-3 py-1.5 rounded-full bg-[#F5F5F7] text-xs font-semibold text-zinc-700 cursor-pointer"
                  >
                    Close
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">
                    Category Name
                  </label>
                  <input
                    required
                    type="text"
                    value={catFormName}
                    onChange={(e) => setCatFormName(e.target.value)}
                    placeholder="e.g. Pizza, Burgers, Drinks"
                    maxLength={60}
                    className="w-full min-h-[42px] px-3 text-sm border border-zinc-300 rounded-xl"
                  />
                </div>

                <DishImageUploader
                  imageKey={catFormImage}
                  dishName={catFormName || 'Category'}
                  category={catFormName || 'Category'}
                  label="Category Icon or Image (PNG transparent icons supported)"
                  hidePresets
                  allowClear
                  preservePng
                  previewShape="square"
                  onChange={setCatFormImage}
                />

                <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100">
                  <button
                    type="button"
                    onClick={() => setShowCategoryModal(false)}
                    className="min-h-[42px] px-4 py-2 text-xs font-semibold text-zinc-600 rounded-full hover:bg-zinc-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingCategory}
                    className="min-h-[42px] px-6 py-2 text-xs font-semibold text-white bg-[#FF5A1F] hover:bg-[#E84D14] rounded-full cursor-pointer disabled:opacity-60"
                  >
                    {savingCategory ? 'Saving...' : 'Save Category'}
                  </button>
                </div>
              </form>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-zinc-900">
                Dishes, Veg/Non-Veg, Sizes &amp; Home Best Sellers
              </h2>
              <p className="text-xs text-zinc-500">
                {menuItems.filter((m) => m.isVeg).length} Veg ·{' '}
                {menuItems.filter((m) => !m.isVeg).length} Non-Veg ·{' '}
                {menuItems.filter((m) => m.isBestSeller).length} Best Sellers
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center bg-[#F5F5F7] p-1 rounded-full">
                {[
                  { id: 'all' as const, label: 'All' },
                  { id: 'veg' as const, label: 'Veg Only' },
                  { id: 'nonveg' as const, label: 'Non-Veg Only' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMenuVegFilter(f.id)}
                    className={`min-h-[34px] px-3.5 py-1 text-xs font-semibold rounded-full transition-colors cursor-pointer ${
                      menuVegFilter === f.id
                        ? 'bg-white text-zinc-950 shadow-2xs'
                        : 'text-zinc-600 hover:text-zinc-950'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => openNewMenuForm()}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#FF5A1F] hover:bg-[#E84D14] rounded-full cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Dish
              </button>
            </div>
          </div>

          {/* Add/Edit Dish, Sizes & Customization Modal */}
          {showMenuForm && (
            <div
              className="fixed inset-0 z-50 bg-zinc-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
              role="dialog"
              aria-modal="true"
              aria-label={editingMenu ? `Edit ${editingMenu.name}` : 'New Menu Item'}
            >
              <form
                onSubmit={submitMenuForm}
                className="bg-white border border-zinc-200 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-5 w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto"
              >
                <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
                  <h3 className="text-base font-bold text-zinc-950">
                    {editingMenu ? `Edit Dish · ${editingMenu.name}` : 'New Menu Item'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowMenuForm(false)}
                    className="px-3 py-1.5 rounded-full bg-[#F5F5F7] text-xs font-semibold text-zinc-700 cursor-pointer"
                  >
                    Close
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">Dish Name</label>
                    <input
                      required
                      type="text"
                      value={mName}
                      onChange={(e) => setMName(e.target.value)}
                      maxLength={100}
                      className="w-full min-h-[42px] px-3 text-sm border border-zinc-300 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">Category</label>
                    <select
                      value={mCat}
                      onChange={(e) => setMCat(e.target.value)}
                      className="w-full min-h-[42px] px-3 text-sm border border-zinc-300 rounded-xl bg-white"
                    >
                      {allCategoryNames.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <DishImageUploader
                  imageKey={mImageKey}
                  dishName={mName}
                  category={mCat}
                  onChange={setMImageKey}
                />

                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Description</label>
                  <input
                    required
                    type="text"
                    value={mDesc}
                    onChange={(e) => setMDesc(e.target.value)}
                    maxLength={400}
                    className="w-full min-h-[42px] px-3 text-sm border border-zinc-300 rounded-xl"
                  />
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">
                      Base Price ({cur})
                    </label>
                    <input
                      required={mSizes.length === 0}
                      type="number"
                      min="0"
                      step="0.01"
                      value={mSizes.length > 0 ? String(mSizes[0].price) : mPrice}
                      disabled={mSizes.length > 0}
                      onChange={(e) => setMPrice(e.target.value)}
                      className="w-full min-h-[42px] px-3 text-sm font-mono border border-zinc-300 rounded-xl disabled:bg-zinc-100 disabled:text-zinc-500"
                    />
                    {mSizes.length > 0 && (
                      <p className="text-[10px] text-zinc-500 mt-1">Uses first size price</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">
                      Discount (%)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="90"
                      value={mDiscount}
                      onChange={(e) => setMDiscount(e.target.value)}
                      className="w-full min-h-[42px] px-3 text-sm font-mono border border-zinc-300 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">
                      Prep Time (min)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="240"
                      value={mPrep}
                      onChange={(e) => setMPrep(e.target.value)}
                      className="w-full min-h-[42px] px-3 text-sm font-mono border border-zinc-300 rounded-xl"
                    />
                  </div>
                  <div className="flex flex-col justify-end gap-2 text-xs">
                    <div>
                      <span className="block text-[11px] font-medium text-zinc-700 mb-1">
                        Dietary Category
                      </span>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setMVeg(true)}
                          className={`min-h-[36px] inline-flex items-center justify-center gap-1.5 px-2.5 rounded-xl border font-semibold cursor-pointer ${
                            mVeg
                              ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                              : 'bg-white border-zinc-200 text-zinc-600'
                          }`}
                        >
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                          Veg
                        </button>
                        <button
                          type="button"
                          onClick={() => setMVeg(false)}
                          className={`min-h-[36px] inline-flex items-center justify-center gap-1.5 px-2.5 rounded-xl border font-semibold cursor-pointer ${
                            !mVeg
                              ? 'bg-red-50 border-red-500 text-red-800'
                              : 'bg-white border-zinc-200 text-zinc-600'
                          }`}
                        >
                          <span className="w-2.5 h-2.5 rounded-full bg-red-600" />
                          Non-Veg
                        </button>
                      </div>
                    </div>
                    <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-[#FF5A1F]">
                      <input
                        type="checkbox"
                        checked={mBestSeller}
                        onChange={(e) => setMBestSeller(e.target.checked)}
                      />
                      Best Seller
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={mSpecial}
                        onChange={(e) => setMSpecial(e.target.checked)}
                      />
                      Chef Special
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={mAvailable}
                        onChange={(e) => setMAvailable(e.target.checked)}
                      />
                      Available Now
                    </label>
                  </div>
                </div>

                {/* Dish Sizes / Portions Builder */}
                <div className="border-t border-zinc-200 pt-4 space-y-3">
                  <div>
                    <h4 className="text-xs font-semibold text-zinc-900">
                      Sizes / Portions (Optional)
                    </h4>
                    <p className="text-[11px] text-zinc-500">
                      Add size choices with their own prices (e.g., Small {cur}250, Medium {cur}420, Large {cur}590).
                    </p>
                  </div>

                  {mSizes.length > 0 && (
                    <div className="space-y-1.5">
                      {mSizes.map((sz) => (
                        <div
                          key={sz.id}
                          className="flex items-center justify-between gap-3 px-3 py-2 bg-orange-50/50 border border-orange-200/70 rounded-xl text-xs"
                        >
                          <span className="font-semibold text-zinc-900">{sz.name}</span>
                          <div className="flex items-center gap-3">
                            <span className="font-mono font-bold text-[#FF5A1F]">
                              {formatMoney(sz.price, cur)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setMSizes((prev) => prev.filter((itemSz) => itemSz.id !== sz.id))
                              }
                              className="text-zinc-400 hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={newSizeName}
                      onChange={(e) => setNewSizeName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addSizeOption();
                        }
                      }}
                      placeholder='Size name (e.g. "8 inch - Small" or "Half")'
                      maxLength={60}
                      className="sm:col-span-6 min-h-[40px] px-3 text-xs border border-zinc-300 rounded-xl"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={newSizePrice}
                      onChange={(e) => setNewSizePrice(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addSizeOption();
                        }
                      }}
                      placeholder={`Size Price (${cur})`}
                      className="sm:col-span-4 min-h-[40px] px-3 text-xs font-mono border border-zinc-300 rounded-xl"
                    />
                    <button
                      type="button"
                      onClick={addSizeOption}
                      className="sm:col-span-2 min-h-[40px] px-3 py-2 text-xs font-semibold bg-[#F5F5F7] hover:bg-zinc-200 text-zinc-900 rounded-xl cursor-pointer whitespace-nowrap"
                    >
                      + Size
                    </button>
                  </div>
                </div>

                {/* Dish Customizations Builder */}
                <div className="border-t border-zinc-200 pt-4 space-y-3">
                  <div>
                    <h4 className="text-xs font-semibold text-zinc-900">
                      Customizations &amp; Add-ons (Optional)
                    </h4>
                    <p className="text-[11px] text-zinc-500">
                      Customers can pick add-ons, toppings, or spice levels before adding the dish to their cart.
                    </p>
                  </div>

                  {mCustomizations.length > 0 && (
                    <div className="space-y-1.5">
                      {mCustomizations.map((opt) => (
                        <div
                          key={opt.id}
                          className="flex items-center justify-between gap-3 px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs"
                        >
                          <div>
                            <span className="font-medium text-zinc-900">{opt.name}</span>
                            {opt.group && <span className="text-zinc-500"> · {opt.group}</span>}
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-mono font-semibold text-[#FF5A1F]">
                              {opt.priceDelta > 0 ? `+${formatMoney(opt.priceDelta, cur)}` : 'Free'}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setMCustomizations((prev) => prev.filter((c) => c.id !== opt.id))
                              }
                              className="text-zinc-400 hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={newOptName}
                      onChange={(e) => setNewOptName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomizationOption();
                        }
                      }}
                      placeholder="Option (e.g. Extra Cheese)"
                      maxLength={60}
                      className="sm:col-span-5 min-h-[40px] px-3 text-xs border border-zinc-300 rounded-xl"
                    />
                    <input
                      type="text"
                      value={newOptGroup}
                      onChange={(e) => setNewOptGroup(e.target.value)}
                      placeholder="Group (e.g. Add-ons)"
                      maxLength={32}
                      className="sm:col-span-3 min-h-[40px] px-3 text-xs border border-zinc-300 rounded-xl"
                    />
                    <input
                      type="number"
                      min="0"
                      value={newOptPrice}
                      onChange={(e) => setNewOptPrice(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomizationOption();
                        }
                      }}
                      placeholder={`+${cur}`}
                      className="sm:col-span-2 min-h-[40px] px-3 text-xs font-mono border border-zinc-300 rounded-xl"
                    />
                    <button
                      type="button"
                      onClick={addCustomizationOption}
                      className="sm:col-span-2 min-h-[40px] px-3 py-2 text-xs font-semibold bg-[#F5F5F7] hover:bg-zinc-200 text-zinc-900 rounded-xl cursor-pointer whitespace-nowrap"
                    >
                      + Option
                    </button>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100">
                  <button
                    type="button"
                    onClick={() => setShowMenuForm(false)}
                    className="min-h-[44px] px-4 py-2 text-xs font-semibold text-zinc-600 rounded-full hover:bg-zinc-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="min-h-[44px] px-6 py-2 text-xs font-semibold text-white bg-[#FF5A1F] hover:bg-[#E84D14] rounded-full cursor-pointer"
                  >
                    Save Dish
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Items Grouped by Category */}
          <div className="space-y-5">
            {allCategoryNames.map((catName) => {
              const catDoc = categories.find((c) => c.name === catName);
              const catItems = menuItems.filter((m) => {
                if (m.category !== catName) return false;
                if (menuVegFilter === 'veg' && !m.isVeg) return false;
                if (menuVegFilter === 'nonveg' && m.isVeg) return false;
                return true;
              });
              return (
                <div key={catName} className="bg-white border border-zinc-200 rounded-2xl overflow-hidden">
                  <div className="px-5 py-3.5 bg-zinc-50 border-b border-zinc-200 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      {catDoc?.imageKey && (
                        <img
                          src={catDoc.imageKey}
                          alt={catName}
                          className="w-7 h-7 rounded-full object-cover border border-zinc-200 bg-white"
                        />
                      )}
                      <h3 className="text-sm font-semibold text-zinc-950">{catName}</h3>
                      <span className="text-xs text-zinc-500">({catItems.length})</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openNewMenuForm(catName)}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold text-[#FF5A1F] bg-orange-50 hover:bg-orange-100 rounded-full cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add to {catName}
                    </button>
                  </div>

                  {catItems.length === 0 ? (
                    <p className="p-5 text-xs text-zinc-500">
                      No matching dishes in {catName}.
                    </p>
                  ) : (
                    <div className="divide-y divide-zinc-100">
                      {catItems.map((item) => (
                        <div
                          key={item.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-zinc-50/70"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                title={item.isVeg ? 'Veg' : 'Non-Veg'}
                                className="w-4 h-4 rounded-sm border border-zinc-300 bg-white flex items-center justify-center shrink-0"
                              >
                                <span
                                  className={`w-2 h-2 rounded-full ${
                                    item.isVeg ? 'bg-emerald-600' : 'bg-red-600'
                                  }`}
                                />
                              </span>
                              <span className="text-sm font-medium text-zinc-950">{item.name}</span>
                              {item.isBestSeller && (
                                <span className="px-2 py-0.5 rounded-full bg-orange-50 text-[#FF5A1F] text-[10px] font-bold">
                                  Best Seller
                                </span>
                              )}
                              {!item.available && (
                                <span className="text-[11px] font-semibold text-red-700">
                                  Unavailable
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-zinc-500 mt-0.5">
                              {formatMoney(getEffectivePrice(item, [], item.sizes?.[0]), cur)}
                              {item.sizes?.length ? ` · ${item.sizes.length} sizes` : ''}
                              {item.customizations?.length
                                ? ` · ${item.customizations.length} add-ons`
                                : ''}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={togglingVegId === item.id}
                              onClick={() => handleToggleVeg(item)}
                              title="Click to switch between Veg and Non-Veg"
                              className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-full border cursor-pointer transition-colors disabled:opacity-60 ${
                                item.isVeg
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                  : 'bg-red-50 text-red-800 border-red-200 hover:bg-red-100'
                              }`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  item.isVeg ? 'bg-emerald-600' : 'bg-red-600'
                                }`}
                              />
                              {togglingVegId === item.id
                                ? 'Saving...'
                                : item.isVeg
                                  ? 'Veg'
                                  : 'Non-Veg'}
                            </button>
                            <button
                              type="button"
                              disabled={togglingBestSellerId === item.id}
                              onClick={() => handleToggleBestSeller(item)}
                              className={`min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-full border cursor-pointer transition-colors disabled:opacity-60 ${
                                item.isBestSeller
                                  ? 'bg-[#FF5A1F] text-white border-[#FF5A1F]'
                                  : 'bg-white text-zinc-600 border-zinc-200 hover:border-orange-300'
                              }`}
                            >
                              <Star className="w-3.5 h-3.5" />
                              {togglingBestSellerId === item.id
                                ? 'Saving...'
                                : item.isBestSeller
                                  ? 'Best Seller'
                                  : 'Make Best Seller'}
                            </button>
                            <button
                              type="button"
                              disabled={togglingAvailId === item.id}
                              onClick={() => handleToggleAvailability(item)}
                              className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-full border cursor-pointer transition-colors disabled:opacity-60 ${
                                item.available
                                  ? 'bg-emerald-50 text-[#22A447] border-emerald-200 hover:bg-emerald-100'
                                  : 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                              }`}
                            >
                              {togglingAvailId === item.id
                                ? 'Updating...'
                                : item.available
                                  ? 'Available'
                                  : 'Unavailable'}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await shareOrCopyItem(item, settings.restaurantName);
                                if (res === 'copied' || res === 'shared') {
                                  setCopiedShareItemId(item.id);
                                  showToast(`Share link copied for ${item.name}.`);
                                  window.setTimeout(() => {
                                    setCopiedShareItemId((prev) => (prev === item.id ? null : prev));
                                  }, 2200);
                                }
                              }}
                              className={`min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-full border cursor-pointer transition-colors ${
                                copiedShareItemId === item.id
                                  ? 'bg-emerald-50 text-[#22A447] border-emerald-200'
                                  : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                              }`}
                              title="Copy shareable item link"
                            >
                              {copiedShareItemId === item.id ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Share2 className="w-3.5 h-3.5" />
                                  Share
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditMenuForm(item)}
                              className="min-h-[38px] inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold bg-[#F5F5F7] hover:bg-zinc-200 rounded-full cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Edit / Sizes
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                setError('');
                                try {
                                  await ensureLiveCatalog();
                                  await deleteMenuItem(item.id);
                                  showToast('Dish deleted.');
                                } catch (err) {
                                  setError(err instanceof Error ? err.message : 'Unable to delete dish.');
                                }
                              }}
                              className="min-h-[38px] p-2 text-zinc-500 hover:text-red-700 rounded-full hover:bg-red-50 cursor-pointer"
                              title="Delete dish"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: DEDICATED AVAILABILITY SECTION */}
      {tab === 'availability' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="relative sm:col-span-8">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={availSearch}
                onChange={(e) => setAvailSearch(e.target.value)}
                placeholder="Search item..."
                className="min-h-[44px] pl-10 pr-4 text-sm bg-white border border-zinc-200 rounded-2xl w-full focus:outline-none focus:border-[#FF5A1F]"
              />
            </div>
            <select
              value={availCategory}
              onChange={(e) => setAvailCategory(e.target.value)}
              className="sm:col-span-4 min-h-[44px] px-3.5 text-sm bg-white border border-zinc-200 rounded-2xl w-full focus:outline-none focus:border-[#FF5A1F]"
            >
              <option value="All">All Categories</option>
              {allCategoryNames.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {availabilityList.length === 0 ? (
            <div className="bg-white border border-zinc-200 rounded-2xl p-8 text-center">
              <p className="text-sm font-medium text-zinc-700">No items match your filter</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {availabilityList.map((item) => (
                <div
                  key={item.id}
                  className="bg-white border border-zinc-200 rounded-2xl p-3.5 sm:p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-zinc-950 truncate">{item.name}</p>
                    <p className="text-xs text-zinc-500 truncate">
                      {item.category} · {formatMoney(getEffectivePrice(item, [], item.sizes?.[0]), cur)}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={togglingAvailId === item.id}
                    onClick={() => handleToggleAvailability(item)}
                    className={`min-h-[42px] px-4 py-1.5 text-xs font-semibold rounded-full border whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-60 ${
                      item.available
                        ? 'bg-[#22A447] text-white border-[#22A447] hover:bg-emerald-700'
                        : 'bg-red-50 text-red-800 border-red-200 hover:bg-red-100'
                    }`}
                  >
                    {togglingAvailId === item.id
                      ? 'Updating...'
                      : item.available
                        ? 'Available'
                        : 'Sold Out'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: TABLES & TABLE QR CODE GENERATOR */}
      {tab === 'tables' && (
        <div className="space-y-6">
          <form
            onSubmit={submitTableForm}
            className="bg-white border border-zinc-200 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">Table Number</label>
              <input
                required
                type="text"
                value={tNumber}
                onChange={(e) => setTNumber(e.target.value)}
                placeholder="T-07"
                maxLength={24}
                className="w-full min-h-[42px] px-3 text-sm font-mono border border-zinc-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">Zone</label>
              <select
                value={tZone}
                onChange={(e) => setTZone(e.target.value as TableZone)}
                className="w-full min-h-[42px] px-3 text-sm border border-zinc-300 rounded-xl bg-white"
              >
                {TABLE_ZONES.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">Capacity</label>
              <input
                required
                type="number"
                min="1"
                max="30"
                value={tCap}
                onChange={(e) => setTCap(e.target.value)}
                className="w-full min-h-[42px] px-3 text-sm font-mono border border-zinc-300 rounded-xl"
              />
            </div>
            <button
              type="submit"
              className="min-h-[42px] py-2 px-4 text-xs font-semibold text-white bg-zinc-900 hover:bg-zinc-800 rounded-xl cursor-pointer"
            >
              Add Table &amp; Generate QR
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {tables.map((table) => {
              const tableUrl = getTableUrl(table);
              const isCopied = copiedTableId === table.id;
              return (
                <div
                  key={table.id}
                  className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <QrCode className="w-4 h-4 text-[#FF5A1F]" />
                        <p className="font-mono font-bold text-base text-zinc-950">
                          Table {table.tableNumber}
                        </p>
                      </div>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        {table.zone} · {table.capacity} seats
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={table.status}
                        onChange={async (e) => {
                          setError('');
                          try {
                            await ensureLiveCatalog();
                            await saveTable(
                              {
                                tableNumber: table.tableNumber,
                                tableCode: table.tableCode,
                                zone: table.zone,
                                capacity: table.capacity,
                                status: e.target.value as TableStatus,
                                currentOrderId: '',
                              },
                              table.id
                            );
                            showToast(`Table ${table.tableNumber} updated.`);
                          } catch (err) {
                            setError(
                              err instanceof Error ? err.message : 'Unable to update table status.'
                            );
                          }
                        }}
                        className="px-2 py-1 text-xs border border-zinc-300 rounded-lg bg-white"
                      >
                        <option value="available">Available</option>
                        <option value="occupied">Occupied</option>
                        <option value="reserved">Reserved</option>
                        <option value="cleaning">Cleaning</option>
                      </select>
                      <button
                        type="button"
                        onClick={async () => {
                          setError('');
                          try {
                            await ensureLiveCatalog();
                            await deleteTable(table.id);
                            showToast(`Table ${table.tableNumber} deleted.`);
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Unable to delete table.');
                          }
                        }}
                        className="p-1.5 text-zinc-400 hover:text-red-700 cursor-pointer"
                        title="Delete table"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Table Scannable QR Code & Random 6-Char Code */}
                  <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4 flex flex-col items-center text-center gap-2">
                    <div className="bg-white p-2.5 rounded-xl border border-zinc-200">
                      <QRCodeSVG
                        id={`qr-svg-${table.id}`}
                        value={tableUrl || table.tableCode || table.tableNumber}
                        size={132}
                        level="M"
                      />
                    </div>
                    <p className="text-[11px] font-medium text-zinc-600">
                      Scan to order at Table {table.tableNumber}
                    </p>
                    <div className="inline-flex items-center gap-1.5">
                      <span className="text-xs font-mono font-bold tracking-widest text-[#FF5A1F] bg-orange-50 px-3 py-1 rounded-full">
                        Code: {table.tableCode || table.tableNumber}
                      </span>
                      <button
                        type="button"
                        title="Generate new 6-character random table code"
                        onClick={async () => {
                          setError('');
                          try {
                            await ensureLiveCatalog();
                            const nextCode = generateRandomTableCode(tables);
                            await updateTableCode(table, nextCode);
                            showToast(`Table ${table.tableNumber} code updated to ${nextCode}.`);
                          } catch (err) {
                            setError(
                              err instanceof Error ? err.message : 'Unable to update table code.'
                            );
                          }
                        }}
                        className="w-7 h-7 rounded-full bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-600 flex items-center justify-center cursor-pointer"
                        aria-label={`Regenerate table code for ${table.tableNumber}`}
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(tableUrl);
                        setCopiedTableId(table.id);
                        setTimeout(() => setCopiedTableId(null), 1800);
                      }}
                      className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2 text-xs font-medium bg-zinc-100 hover:bg-zinc-200 rounded-full cursor-pointer"
                    >
                      {isCopied ? <Check className="w-3.5 h-3.5 text-[#22A447]" /> : <Copy className="w-3.5 h-3.5" />}
                      {isCopied ? 'Copied' : 'Link'}
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadTableQrSvg(table)}
                      className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2 text-xs font-medium bg-zinc-100 hover:bg-zinc-200 rounded-full cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      QR SVG
                    </button>
                    <a
                      href={tableUrl}
                      className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2 text-xs font-semibold text-white bg-[#FF5A1F] hover:bg-[#E84D14] rounded-full"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Test
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 5: OFFERS */}
      {tab === 'offers' && (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-zinc-900">Promotional Offers &amp; Coupons</h2>
            <button
              type="button"
              onClick={openNewOfferForm}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-zinc-900 hover:bg-zinc-800 rounded-xl cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create Offer
            </button>
          </div>

          {showOfferForm && (
            <form
              onSubmit={submitOfferForm}
              className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-4"
            >
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Promo Code</label>
                  <input
                    required
                    type="text"
                    value={oCode}
                    onChange={(e) => setOCode(e.target.value.toUpperCase())}
                    placeholder="FESTIVE20"
                    maxLength={32}
                    className="w-full min-h-[42px] px-3 text-sm font-mono border border-zinc-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Offer Title</label>
                  <input
                    required
                    type="text"
                    value={oTitle}
                    onChange={(e) => setOTitle(e.target.value)}
                    maxLength={100}
                    className="w-full min-h-[42px] px-3 text-sm border border-zinc-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Type</label>
                  <select
                    value={oType}
                    onChange={(e) => setOType(e.target.value as 'percent' | 'flat')}
                    className="w-full min-h-[42px] px-3 text-sm border border-zinc-300 rounded-xl bg-white"
                  >
                    <option value="percent">Percentage (%)</option>
                    <option value="flat">Flat Amount ({cur})</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Discount Value</label>
                  <input
                    required
                    type="number"
                    min="1"
                    value={oVal}
                    onChange={(e) => setOVal(e.target.value)}
                    className="w-full min-h-[42px] px-3 text-sm font-mono border border-zinc-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">
                    Min Order ({cur})
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={oMin}
                    onChange={(e) => setOMin(e.target.value)}
                    className="w-full min-h-[42px] px-3 text-sm font-mono border border-zinc-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Description</label>
                  <input
                    required
                    type="text"
                    value={oDesc}
                    onChange={(e) => setODesc(e.target.value)}
                    maxLength={240}
                    className="w-full min-h-[42px] px-3 text-sm border border-zinc-300 rounded-xl"
                  />
                </div>
              </div>
              <DishImageUploader
                imageKey={oImageKey}
                dishName={oTitle || oCode || 'Exclusive Offer'}
                category="Offer"
                label="Exclusive Offer Image (Displayed over background — PNG or photo)"
                allowClear
                preservePng
                onChange={setOImageKey}
              />

              {/* Banner Background Color Picker + Live Offer Preview */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1 border-t border-zinc-100">
                <div className="lg:col-span-5 space-y-2.5">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700">
                    <Palette className="w-3.5 h-3.5 text-[#FF5A1F]" />
                    Offer Card Background Color
                  </label>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="color"
                      aria-label="Pick offer background color"
                      value={/^#[0-9a-fA-F]{6}$/.test(oBgColor) ? oBgColor : '#FF5A1F'}
                      onChange={(e) => setOBgColor(e.target.value.toUpperCase())}
                      className="w-11 h-10 p-0.5 rounded-xl border border-zinc-300 bg-white cursor-pointer shrink-0"
                    />
                    <input
                      type="text"
                      value={oBgColor}
                      onChange={(e) => setOBgColor(e.target.value.toUpperCase())}
                      placeholder="#FF5A1F"
                      maxLength={7}
                      className="w-28 min-h-[40px] px-3 text-xs font-mono border border-zinc-300 rounded-xl uppercase"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {OFFER_BG_PRESETS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setOBgColor(hex)}
                        title={hex}
                        aria-label={`Use background color ${hex}`}
                        style={{ backgroundColor: hex }}
                        className={`w-6 h-6 rounded-full border cursor-pointer transition-transform ${
                          oBgColor.toUpperCase() === hex
                            ? 'border-zinc-950 scale-110 ring-2 ring-zinc-950/20'
                            : 'border-zinc-300'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-7 space-y-1.5">
                  <span className="block text-xs font-semibold text-zinc-700">
                    Live Banner Preview
                  </span>
                  {(() => {
                    const previewHex = /^#[0-9a-fA-F]{6}$/.test(oBgColor) ? oBgColor : '#FF5A1F';
                    const lightBg = isLightHexColor(previewHex);
                    return (
                      <div
                        style={{ backgroundColor: previewHex }}
                        className={`relative overflow-hidden rounded-2xl p-4 min-h-[126px] flex items-center border border-zinc-200/40 ${
                          lightBg ? 'text-zinc-950' : 'text-white'
                        }`}
                      >
                        {oImageKey && (() => {
                          const isPngGraphic = oImageKey.startsWith('data:image/png;base64,');
                          return (
                            <div className="pointer-events-none absolute inset-y-0 right-0 w-[56%] sm:w-[50%] overflow-hidden flex items-center justify-end">
                              <DishVisual
                                imageKey={oImageKey}
                                name={oTitle || 'Offer Preview'}
                                category="Offer"
                                className={isPngGraphic ? '!object-contain object-right p-2' : ''}
                              />
                              <div
                                className="absolute inset-0"
                                style={{
                                  background: isPngGraphic
                                    ? `linear-gradient(90deg, ${previewHex} 0%, ${previewHex}66 20%, transparent 48%)`
                                    : `linear-gradient(90deg, ${previewHex} 0%, ${previewHex}CC 34%, transparent 100%)`,
                                }}
                              />
                            </div>
                          );
                        })()}
                        <div className="relative z-10 space-y-1 max-w-[66%]">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              lightBg ? 'bg-zinc-950/10 text-zinc-900' : 'bg-white/20 text-white'
                            }`}
                          >
                            {oCode || 'PROMO20'}
                          </span>
                          <p className="text-sm font-bold leading-tight truncate">
                            {oTitle || 'Special Offer Title'}
                          </p>
                          <p className="text-lg font-extrabold leading-none">
                            {oType === 'percent'
                              ? `Up to ${oVal || 0}%`
                              : `Flat ${formatMoney(Number(oVal) || 0, cur)}`}
                          </p>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowOfferForm(false)}
                  className="px-4 py-2 text-xs text-zinc-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-5 py-2 text-xs font-semibold text-white bg-[#FF5A1F] hover:bg-[#E84D14] rounded-full cursor-pointer"
                >
                  {editingOffer ? 'Update Offer' : 'Save Offer'}
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {offers.map((offer) => (
              <div
                key={offer.id}
                className="bg-white border border-zinc-200 rounded-2xl p-5 flex items-start justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  {offer.imageKey && (
                    <div
                      style={{
                        backgroundColor: /^#[0-9a-fA-F]{6}$/.test(offer.bgColor || '')
                          ? offer.bgColor
                          : '#FF5A1F',
                      }}
                      className="w-14 h-14 rounded-2xl overflow-hidden border border-zinc-200 shrink-0"
                    >
                      <DishVisual
                        imageKey={offer.imageKey}
                        name={offer.title}
                        category="Offer"
                      />
                    </div>
                  )}
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span
                        className="w-3 h-3 rounded-full border border-zinc-300 shrink-0"
                        style={{
                          backgroundColor: /^#[0-9a-fA-F]{6}$/.test(offer.bgColor || '')
                            ? offer.bgColor
                            : '#FF5A1F',
                        }}
                        title={`Background ${offer.bgColor || '#FF5A1F'}`}
                      />
                      <span className="font-mono font-bold text-[#FF5A1F]">{offer.code}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-zinc-500">
                        {offer.discountType === 'percent'
                          ? `${offer.discountValue}% off`
                          : `${formatMoney(offer.discountValue, cur)} off`}{' '}
                        (Min {formatMoney(offer.minOrderAmount, cur)})
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-zinc-900">{offer.title}</p>
                    <p className="text-xs text-zinc-600">{offer.description}</p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      setError('');
                      try {
                        await ensureLiveCatalog();
                        await toggleOfferActive(offer);
                        showToast(`Offer ${offer.code} ${!offer.active ? 'activated' : 'paused'}.`);
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Unable to update offer.');
                      }
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-full cursor-pointer ${
                      offer.active
                        ? 'bg-emerald-50 text-[#22A447] border border-emerald-200'
                        : 'bg-zinc-100 text-zinc-600'
                    }`}
                  >
                    {offer.active ? 'Active' : 'Paused'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditOfferForm(offer)}
                    className="p-1.5 text-zinc-500 hover:text-zinc-900 cursor-pointer"
                    title="Edit offer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setError('');
                      try {
                        await ensureLiveCatalog();
                        await deleteOffer(offer.id);
                        showToast(`Offer ${offer.code} deleted.`);
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Unable to delete offer.');
                      }
                    }}
                    className="p-1.5 text-zinc-400 hover:text-red-700 cursor-pointer"
                    title="Delete offer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 6: ORDERS LEDGER (Compact Order ID, Payment, Total -> Mobile bottom sheet, Desktop master-detail split) */}
      {tab === 'orders' && (
        <div className="space-y-3">
          {orders.length === 0 ? (
            <div className="bg-white border border-zinc-200 rounded-2xl p-10 text-center space-y-1.5">
              <p className="text-sm font-semibold text-zinc-900">No orders yet</p>
              <p className="text-xs text-zinc-500">
                Customer orders appear here in real time as soon as they are placed.
              </p>
            </div>
          ) : (
            <div className="lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
              <div className="lg:col-span-5 space-y-4">
                {(
                  [
                    {
                      key: 'new',
                      title: 'New Orders',
                      list: newOrders,
                      emptyText: 'No new orders waiting',
                      badgeClass: 'bg-orange-50 text-[#FF5A1F]',
                      collapsible: false,
                      expanded: true,
                      onToggle: undefined,
                    },
                    {
                      key: 'processing',
                      title: 'Processing Orders',
                      list: processingOrders,
                      emptyText: 'No orders currently processing',
                      badgeClass: 'bg-zinc-900 text-white',
                      collapsible: false,
                      expanded: true,
                      onToggle: undefined,
                    },
                    {
                      key: 'completed',
                      title: 'Completed Orders',
                      list: completedOrders,
                      emptyText: 'No completed orders yet',
                      badgeClass: 'bg-emerald-50 text-[#22A447]',
                      collapsible: true,
                      expanded: showCompletedOrders,
                      onToggle: () => setShowCompletedOrders((prev) => !prev),
                    },
                  ] as const
                ).map((group) => (
                  <div
                    key={group.key}
                    className="bg-white border border-zinc-200 rounded-2xl overflow-hidden"
                  >
                    {group.collapsible ? (
                      <button
                        type="button"
                        onClick={group.onToggle}
                        aria-expanded={group.expanded}
                        className="w-full px-4 py-3 flex items-center justify-between gap-2 bg-zinc-50/70 hover:bg-zinc-100/70 transition-colors cursor-pointer text-left"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-xs sm:text-sm font-bold text-zinc-950">
                            {group.title}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${group.badgeClass}`}
                          >
                            {group.list.length}
                          </span>
                        </div>
                        <ChevronDown
                          className={`w-4 h-4 text-zinc-500 transition-transform ${
                            group.expanded ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    ) : (
                      <div className="px-4 py-3 flex items-center justify-between gap-2 bg-zinc-50/70 border-b border-zinc-100">
                        <span className="text-xs sm:text-sm font-bold text-zinc-950">
                          {group.title}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${group.badgeClass}`}
                        >
                          {group.list.length}
                        </span>
                      </div>
                    )}

                    {group.expanded && (
                      <div className="divide-y divide-zinc-100">
                        {group.list.length === 0 ? (
                          <p className="px-4 py-4 text-xs text-zinc-500 text-center">
                            {group.emptyText}
                          </p>
                        ) : (
                          <>
                            <div className="grid grid-cols-12 items-center gap-2 px-4 py-2 bg-zinc-50/40 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                              <span className="col-span-4">Order ID</span>
                              <span className="col-span-4">Payment</span>
                              <span className="col-span-4 text-right">Total</span>
                            </div>

                            {group.list.map((order) => {
                              const paymentBadge =
                                order.paymentStatus === 'paid'
                                  ? 'Paid'
                                  : order.paymentStatus === 'awaiting_verification'
                                    ? 'Verify'
                                    : 'Due';
                              const isSelected = selectedOrder?.id === order.id;

                              return (
                                <button
                                  key={order.id}
                                  type="button"
                                  onClick={() => setSelectedOrderId(order.id)}
                                  className={`w-full grid grid-cols-12 items-center gap-2 px-4 py-3.5 text-left hover:bg-zinc-50 active:bg-zinc-100/70 transition-colors cursor-pointer ${
                                    isSelected ? 'lg:bg-orange-50/70' : ''
                                  }`}
                                >
                                  <div className="col-span-4 min-w-0">
                                    <span className="font-mono text-xs sm:text-sm font-bold text-zinc-950 truncate block">
                                      #{order.orderNumber}
                                    </span>
                                  </div>

                                  <div className="col-span-4 min-w-0 flex items-center gap-1.5">
                                    <span
                                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                                        order.paymentStatus === 'paid'
                                          ? 'bg-emerald-50 text-[#22A447]'
                                          : order.paymentStatus === 'awaiting_verification'
                                            ? 'bg-orange-50 text-[#FF5A1F]'
                                            : 'bg-[#F5F5F7] text-zinc-700'
                                      }`}
                                    >
                                      {paymentBadge}
                                    </span>
                                  </div>

                                  <div className="col-span-4 flex items-center justify-end gap-1.5">
                                    <span className="font-mono text-xs sm:text-sm font-bold text-zinc-950 tabular-nums">
                                      {formatMoney(order.totalAmount, cur)}
                                    </span>
                                    <ChevronRight
                                      className={`w-4 h-4 shrink-0 ${
                                        isSelected ? 'text-[#FF5A1F]' : 'text-zinc-400'
                                      }`}
                                    />
                                  </div>
                                </button>
                              );
                            })}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Desktop Sticky Order Details Panel */}
              <div className="hidden lg:block lg:col-span-7 lg:sticky lg:top-24">
                {selectedOrder ? (
                  <div className="bg-white border border-zinc-200 rounded-3xl overflow-hidden shadow-2xs">
                    <div className="px-6 py-4 border-b border-zinc-100 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-zinc-500">
                          {formatTimestamp(selectedOrder.createdAt)}
                        </p>
                        <h2 className="text-lg font-bold font-mono text-zinc-950 truncate">
                          Order #{selectedOrder.orderNumber}
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(selectedOrder)}
                        className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-full bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-semibold cursor-pointer shrink-0"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        View / Print E-Receipt
                      </button>
                    </div>

                    <div className="p-6 space-y-5 max-h-[calc(100vh-11rem)] overflow-y-auto">
                      <div className="p-4 rounded-2xl bg-[#F5F5F7] flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-zinc-950 truncate">
                            {selectedOrder.customerName}
                          </p>
                          <p className="text-xs text-zinc-600 truncate">
                            {selectedOrder.orderType === 'dine-in'
                              ? `Dine-In · Table ${selectedOrder.tableNumber || ''}`
                              : selectedOrder.orderType === 'delivery'
                                ? 'Delivery'
                                : 'Pickup / Takeaway'}
                            {selectedOrder.customerPhone ? ` · ${selectedOrder.customerPhone}` : ''}
                          </p>
                        </div>
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-bold capitalize shrink-0 ${
                            selectedOrder.status === 'completed'
                              ? 'bg-emerald-100 text-[#22A447]'
                              : selectedOrder.status === 'cancelled'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-white text-zinc-900'
                          }`}
                        >
                          {selectedOrder.status}
                        </span>
                      </div>

                      {selectedOrder.orderType === 'delivery' && (
                        <div className="p-4 rounded-2xl border border-orange-200/80 bg-orange-50/40 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <MapPin className="w-4 h-4 text-[#FF5A1F] shrink-0" />
                              <p className="text-xs font-bold text-zinc-950">Delivery Location</p>
                            </div>
                            {typeof selectedOrder.deliveryLat === 'number' &&
                              typeof selectedOrder.deliveryLng === 'number' && (
                                <a
                                  href={getGoogleMapsPinUrl(
                                    selectedOrder.deliveryLat,
                                    selectedOrder.deliveryLng
                                  )}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-zinc-950 hover:bg-zinc-800 text-white text-[11px] font-semibold shrink-0"
                                >
                                  Open in Maps
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                          </div>

                          {selectedOrder.deliveryAddress && (
                            <p className="text-xs text-zinc-800 leading-relaxed">
                              {selectedOrder.deliveryAddress}
                            </p>
                          )}

                          {typeof selectedOrder.deliveryLat === 'number' &&
                          typeof selectedOrder.deliveryLng === 'number' ? (
                            <div className="space-y-1.5">
                              <DeliveryLocationMap
                                lat={selectedOrder.deliveryLat}
                                lng={selectedOrder.deliveryLng}
                                interactive={false}
                                heightClass="h-44"
                              />
                              <p className="text-[11px] font-mono text-zinc-500">
                                GPS: {selectedOrder.deliveryLat.toFixed(6)},{' '}
                                {selectedOrder.deliveryLng.toFixed(6)}
                              </p>
                            </div>
                          ) : (
                            !selectedOrder.deliveryAddress && (
                              <p className="text-xs text-zinc-500">
                                No map pin or address was attached to this delivery order.
                              </p>
                            )
                          )}
                        </div>
                      )}

                      <div className="space-y-2">
                        <p className="text-xs font-bold text-zinc-500">
                          Items ({selectedOrder.items.reduce((s, it) => s + it.quantity, 0)})
                        </p>
                        <div className="border border-zinc-200/80 rounded-2xl divide-y divide-zinc-100">
                          {selectedOrder.items.map((item, idx) => (
                            <div
                              key={`${item.menuItemId}_${idx}`}
                              className="p-3.5 flex items-start justify-between gap-3 text-xs"
                            >
                              <div className="min-w-0 space-y-1">
                                <p className="text-sm font-bold text-zinc-950">
                                  <span className="font-mono text-[#FF5A1F] mr-1.5">
                                    {item.quantity}×
                                  </span>
                                  {item.name}
                                </p>
                                {item.customizations && item.customizations.length > 0 && (
                                  <div className="flex flex-wrap gap-1">
                                    {item.customizations.map((c, cIdx) => (
                                      <span
                                        key={cIdx}
                                        className="px-2 py-0.5 rounded-full bg-[#F5F5F7] text-[10px] font-medium text-zinc-700"
                                      >
                                        {c}
                                      </span>
                                    ))}
                                  </div>
                                )}
                                {item.notes && (
                                  <p className="text-[11px] text-zinc-500">Note: {item.notes}</p>
                                )}
                              </div>
                              <span className="font-mono text-sm font-bold text-zinc-950 tabular-nums shrink-0">
                                {formatMoney(item.lineTotal, cur)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="p-4 rounded-2xl bg-[#F5F5F7] space-y-1 text-xs">
                        <div className="flex justify-between text-zinc-600">
                          <span>Subtotal</span>
                          <span className="font-mono tabular-nums">
                            {formatMoney(selectedOrder.subtotal, cur)}
                          </span>
                        </div>
                        {selectedOrder.discountAmount > 0 && (
                          <div className="flex justify-between text-[#22A447] font-semibold">
                            <span>
                              Discount {selectedOrder.offerCode ? `(${selectedOrder.offerCode})` : ''}
                            </span>
                            <span className="font-mono tabular-nums">
                              -{formatMoney(selectedOrder.discountAmount, cur)}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between text-sm font-bold text-zinc-950 pt-1.5 border-t border-zinc-200">
                          <span>Total Amount</span>
                          <span className="font-mono tabular-nums">
                            {formatMoney(selectedOrder.totalAmount, cur)}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                        <div className="xl:col-span-7 space-y-2">
                          <p className="text-xs font-bold text-zinc-500">Update Order Status</p>
                          <div className="grid grid-cols-3 gap-2">
                            {(
                              [
                                { id: 'placed', label: 'Placed' },
                                { id: 'preparing', label: 'Preparing' },
                                { id: 'ready', label: 'Ready' },
                                { id: 'served', label: 'Served' },
                                { id: 'completed', label: 'Completed' },
                                { id: 'cancelled', label: 'Cancelled' },
                              ] as { id: OrderStatus; label: string }[]
                            ).map((st) => {
                              const active = selectedOrder.status === st.id;
                              return (
                                <button
                                  key={st.id}
                                  type="button"
                                  disabled={updatingOrderId === selectedOrder.id}
                                  onClick={() => handleOrderStatusChange(selectedOrder, st.id)}
                                  className={`min-h-[40px] px-2.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-60 ${
                                    active
                                      ? st.id === 'cancelled'
                                        ? 'bg-red-600 text-white border-red-600'
                                        : st.id === 'completed'
                                          ? 'bg-[#22A447] text-white border-[#22A447]'
                                          : 'bg-[#FF5A1F] text-white border-[#FF5A1F]'
                                      : 'bg-white text-zinc-800 border-zinc-200 hover:bg-zinc-50'
                                  }`}
                                >
                                  {st.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="xl:col-span-5 p-4 rounded-2xl border border-zinc-200 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="text-xs font-bold text-zinc-950 capitalize">
                                {selectedOrder.paymentMethod === 'upi'
                                  ? 'UPI Payment'
                                  : selectedOrder.paymentMethod === 'table'
                                    ? 'Pay at Table'
                                    : selectedOrder.paymentMethod === 'counter'
                                      ? selectedOrder.orderType === 'delivery'
                                        ? 'Pay on Delivery'
                                        : 'Pay at Counter'
                                      : selectedOrder.paymentMethod}
                              </p>
                              {selectedOrder.paymentRef && (
                                <p className="text-[11px] font-mono text-zinc-500 mt-0.5">
                                  Ref: {selectedOrder.paymentRef}
                                </p>
                              )}
                            </div>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                                selectedOrder.paymentStatus === 'paid'
                                  ? 'bg-emerald-50 text-[#22A447]'
                                  : selectedOrder.paymentStatus === 'awaiting_verification'
                                    ? 'bg-orange-50 text-[#FF5A1F]'
                                    : 'bg-[#F5F5F7] text-zinc-700'
                              }`}
                            >
                              {selectedOrder.paymentStatus === 'paid'
                                ? 'Paid'
                                : selectedOrder.paymentStatus === 'awaiting_verification'
                                  ? 'Pending'
                                  : 'Due'}
                            </span>
                          </div>

                          {selectedOrder.paymentStatus !== 'paid' && (
                            <button
                              type="button"
                              disabled={updatingOrderId === selectedOrder.id}
                              onClick={() => handleConfirmOrderPayment(selectedOrder)}
                              className="w-full min-h-[42px] rounded-full text-xs font-semibold text-white bg-[#22A447] hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                            >
                              {selectedOrder.paymentStatus === 'awaiting_verification'
                                ? 'Verify UPI Paid'
                                : 'Mark Payment Paid'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="bg-white border border-zinc-200 rounded-3xl p-12 text-center space-y-1.5">
                    <p className="text-sm font-semibold text-zinc-900">Select an order</p>
                    <p className="text-xs text-zinc-500">
                      Click any order on the left to view full item details, update kitchen status, or verify payment.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Order Details Mobile Bottom Sheet */}
      {selectedOrder && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-zinc-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Order ${selectedOrder.orderNumber}`}
        >
          <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-100 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-zinc-500">
                  {formatTimestamp(selectedOrder.createdAt)}
                </p>
                <h2 className="text-base sm:text-lg font-bold font-mono text-zinc-950 truncate">
                  Order #{selectedOrder.orderNumber}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrderId(null)}
                className="w-9 h-9 rounded-full bg-[#F5F5F7] hover:bg-zinc-200 flex items-center justify-center text-zinc-700 cursor-pointer shrink-0"
                aria-label="Close order details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Guest & Channel */}
              <div className="p-3.5 rounded-2xl bg-[#F5F5F7] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-zinc-950 truncate">
                    {selectedOrder.customerName}
                  </p>
                  <p className="text-xs text-zinc-600 truncate">
                    {selectedOrder.orderType === 'dine-in'
                      ? `Dine-In · Table ${selectedOrder.tableNumber || ''}`
                      : selectedOrder.orderType === 'delivery'
                        ? 'Delivery'
                        : 'Pickup / Takeaway'}
                    {selectedOrder.customerPhone ? ` · ${selectedOrder.customerPhone}` : ''}
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold capitalize shrink-0 ${
                    selectedOrder.status === 'completed'
                      ? 'bg-emerald-100 text-[#22A447]'
                      : selectedOrder.status === 'cancelled'
                        ? 'bg-red-100 text-red-700'
                        : 'bg-white text-zinc-900'
                  }`}
                >
                  {selectedOrder.status}
                </span>
              </div>

              {/* Delivery Location (Map Pin & Address) */}
              {selectedOrder.orderType === 'delivery' && (
                <div className="p-3.5 rounded-2xl border border-orange-200/80 bg-orange-50/40 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <MapPin className="w-4 h-4 text-[#FF5A1F] shrink-0" />
                      <p className="text-xs font-bold text-zinc-950">Delivery Location</p>
                    </div>
                    {typeof selectedOrder.deliveryLat === 'number' &&
                      typeof selectedOrder.deliveryLng === 'number' && (
                        <a
                          href={getGoogleMapsPinUrl(
                            selectedOrder.deliveryLat,
                            selectedOrder.deliveryLng
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-zinc-950 hover:bg-zinc-800 text-white text-[11px] font-semibold shrink-0"
                        >
                          Open in Maps
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                  </div>

                  {selectedOrder.deliveryAddress && (
                    <p className="text-xs text-zinc-800 leading-relaxed">
                      {selectedOrder.deliveryAddress}
                    </p>
                  )}

                  {typeof selectedOrder.deliveryLat === 'number' &&
                  typeof selectedOrder.deliveryLng === 'number' ? (
                    <div className="space-y-1">
                      <DeliveryLocationMap
                        lat={selectedOrder.deliveryLat}
                        lng={selectedOrder.deliveryLng}
                        interactive={false}
                        heightClass="h-40"
                      />
                      <p className="text-[11px] font-mono text-zinc-500">
                        GPS: {selectedOrder.deliveryLat.toFixed(6)},{' '}
                        {selectedOrder.deliveryLng.toFixed(6)}
                      </p>
                    </div>
                  ) : (
                    !selectedOrder.deliveryAddress && (
                      <p className="text-xs text-zinc-500">
                        No map pin or address attached to this order.
                      </p>
                    )
                  )}
                </div>
              )}

              {/* Full Item Details */}
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Items ({selectedOrder.items.reduce((s, it) => s + it.quantity, 0)})
                </p>
                <div className="border border-zinc-200/80 rounded-2xl divide-y divide-zinc-100">
                  {selectedOrder.items.map((item, idx) => (
                    <div
                      key={`${item.menuItemId}_${idx}`}
                      className="p-3.5 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-bold text-zinc-950">
                          <span className="font-mono text-[#FF5A1F] mr-1.5">
                            {item.quantity}×
                          </span>
                          {item.name}
                        </p>
                        {item.customizations && item.customizations.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {item.customizations.map((c, cIdx) => (
                              <span
                                key={cIdx}
                                className="px-2 py-0.5 rounded-full bg-[#F5F5F7] text-[10px] font-medium text-zinc-700"
                              >
                                {c}
                              </span>
                            ))}
                          </div>
                        )}
                        {item.notes && (
                          <p className="text-[11px] text-zinc-500">Note: {item.notes}</p>
                        )}
                      </div>
                      <span className="font-mono text-sm font-bold text-zinc-950 tabular-nums shrink-0">
                        {formatMoney(item.lineTotal, cur)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Totals Summary */}
              <div className="p-3.5 rounded-2xl bg-[#F5F5F7] space-y-1 text-xs">
                <div className="flex justify-between text-zinc-600">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(selectedOrder.subtotal, cur)}
                  </span>
                </div>
                {selectedOrder.discountAmount > 0 && (
                  <div className="flex justify-between text-[#22A447] font-semibold">
                    <span>
                      Discount {selectedOrder.offerCode ? `(${selectedOrder.offerCode})` : ''}
                    </span>
                    <span className="font-mono tabular-nums">
                      -{formatMoney(selectedOrder.discountAmount, cur)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-bold text-zinc-950 pt-1.5 border-t border-zinc-200">
                  <span>Total Amount</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(selectedOrder.totalAmount, cur)}
                  </span>
                </div>
              </div>

              {/* Update Order Status */}
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Update Order Status
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'placed', label: 'Placed' },
                      { id: 'preparing', label: 'Preparing' },
                      { id: 'ready', label: 'Ready' },
                      { id: 'served', label: 'Served' },
                      { id: 'completed', label: 'Completed' },
                      { id: 'cancelled', label: 'Cancelled' },
                    ] as { id: OrderStatus; label: string }[]
                  ).map((st) => {
                    const active = selectedOrder.status === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        disabled={updatingOrderId === selectedOrder.id}
                        onClick={() => handleOrderStatusChange(selectedOrder, st.id)}
                        className={`min-h-[40px] px-2.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-60 ${
                          active
                            ? st.id === 'cancelled'
                              ? 'bg-red-600 text-white border-red-600'
                              : st.id === 'completed'
                                ? 'bg-[#22A447] text-white border-[#22A447]'
                                : 'bg-[#FF5A1F] text-white border-[#FF5A1F]'
                            : 'bg-white text-zinc-800 border-zinc-200 hover:bg-zinc-50'
                        }`}
                      >
                        {st.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Payment Status & Verification */}
              <div className="p-4 rounded-2xl border border-zinc-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-zinc-950 capitalize">
                      {selectedOrder.paymentMethod === 'upi'
                        ? 'UPI Payment'
                        : selectedOrder.paymentMethod === 'table'
                          ? 'Pay at Table'
                          : selectedOrder.paymentMethod === 'counter'
                            ? selectedOrder.orderType === 'delivery'
                              ? 'Pay on Delivery'
                              : 'Pay at Counter'
                            : selectedOrder.paymentMethod}
                    </p>
                    {selectedOrder.paymentRef && (
                      <p className="text-[11px] font-mono text-zinc-500 mt-0.5">
                        Ref: {selectedOrder.paymentRef}
                      </p>
                    )}
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold ${
                      selectedOrder.paymentStatus === 'paid'
                        ? 'bg-emerald-50 text-[#22A447]'
                        : selectedOrder.paymentStatus === 'awaiting_verification'
                          ? 'bg-orange-50 text-[#FF5A1F]'
                          : 'bg-[#F5F5F7] text-zinc-700'
                    }`}
                  >
                    {selectedOrder.paymentStatus === 'paid'
                      ? 'Verified Paid'
                      : selectedOrder.paymentStatus === 'awaiting_verification'
                        ? 'Verification Pending'
                        : 'Pending'}
                  </span>
                </div>

                {selectedOrder.paymentStatus !== 'paid' && (
                  <button
                    type="button"
                    disabled={updatingOrderId === selectedOrder.id}
                    onClick={() => handleConfirmOrderPayment(selectedOrder)}
                    className="w-full min-h-[44px] rounded-full text-xs font-semibold text-white bg-[#22A447] hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                  >
                    {selectedOrder.paymentStatus === 'awaiting_verification'
                      ? 'Verify UPI Paid'
                      : 'Mark Payment Paid'}
                  </button>
                )}
              </div>
            </div>

            <div className="p-4 border-t border-zinc-100 bg-white flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onOpenReceipt(selectedOrder)}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-full bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                View / Print E-Receipt
              </button>
              <button
                type="button"
                onClick={() => setSelectedOrderId(null)}
                className="min-h-[44px] px-5 rounded-full bg-[#F5F5F7] text-zinc-800 text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: STAFF ROSTER */}
      {tab === 'staff' && (
        <div className="space-y-6">
          <form
            onSubmit={submitStaffForm}
            className="bg-white border border-zinc-200 rounded-2xl p-4 sm:p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-zinc-700" />
              <h2 className="text-sm font-semibold text-zinc-900">
                {editingStaff ? `Edit Staff · ${editingStaff.name}` : 'Add Staff Member'}
              </h2>
            </div>
            <p className="text-xs text-zinc-500">
              Staff members signing in with their listed Google email automatically unlock the Kitchen Board.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                required
                type="text"
                value={sName}
                onChange={(e) => setSName(e.target.value)}
                placeholder="Full Name"
                maxLength={100}
                className="min-h-[42px] px-3 text-sm border border-zinc-300 rounded-xl"
              />
              <input
                required
                disabled={Boolean(editingStaff)}
                type="email"
                value={sEmail}
                onChange={(e) => setSEmail(e.target.value)}
                placeholder="staff@restaurant.com"
                maxLength={120}
                className="min-h-[42px] px-3 text-sm border border-zinc-300 rounded-xl disabled:bg-zinc-100"
              />
              <select
                value={sRole}
                onChange={(e) => setSRole(e.target.value as StaffRole)}
                className="min-h-[42px] px-3 text-sm border border-zinc-300 rounded-xl bg-white"
              >
                <option value="Manager">Manager</option>
                <option value="Chef">Chef</option>
                <option value="Server">Server</option>
                <option value="Cashier">Cashier</option>
              </select>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
              <input
                type="text"
                value={sPhone}
                onChange={(e) => setSPhone(e.target.value)}
                placeholder="Phone number"
                maxLength={40}
                className="min-h-[42px] px-3 text-sm border border-zinc-300 rounded-xl"
              />
              <input
                type="text"
                value={sShift}
                onChange={(e) => setSShift(e.target.value)}
                placeholder="Shift hours"
                maxLength={60}
                className="min-h-[42px] px-3 text-sm border border-zinc-300 rounded-xl"
              />
              <div className="flex items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sActive}
                    onChange={(e) => setSActive(e.target.checked)}
                  />
                  Active Access
                </label>
                <div className="flex gap-2">
                  {editingStaff && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingStaff(null);
                        setSName('');
                        setSEmail('');
                        setSPhone('');
                      }}
                      className="px-3 py-2 text-xs text-zinc-600 cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    className="min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-zinc-900 hover:bg-zinc-800 rounded-xl cursor-pointer"
                  >
                    {editingStaff ? 'Update Staff' : 'Add Staff'}
                  </button>
                </div>
              </div>
            </div>
          </form>

          {/* Mobile Staff Cards */}
          <div className="md:hidden space-y-3">
            {staff.length === 0 ? (
              <div className="bg-white border border-zinc-200 rounded-2xl p-8 text-center text-xs text-zinc-500">
                No staff members added yet.
              </div>
            ) : (
              staff.map((m) => (
                <div
                  key={m.id}
                  className="bg-white border border-zinc-200 rounded-2xl p-4 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-zinc-950 truncate">{m.name}</p>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          m.active
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-zinc-100 text-zinc-600'
                        }`}
                      >
                        {m.active ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-zinc-600 truncate">{m.email}</p>
                    <p className="text-[11px] text-zinc-500">
                      {m.role} · {m.shift}
                      {m.phone ? ` · ${m.phone}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingStaff(m);
                        setSName(m.name);
                        setSEmail(m.email);
                        setSRole(m.role);
                        setSPhone(m.phone);
                        setSShift(m.shift);
                        setSActive(m.active);
                      }}
                      className="w-8 h-8 rounded-full bg-[#F5F5F7] flex items-center justify-center text-zinc-700 cursor-pointer"
                      aria-label={`Edit ${m.name}`}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setError('');
                        try {
                          await deleteStaffMember(m.id);
                          showToast(`${m.name} removed.`);
                        } catch (err) {
                          setError(
                            err instanceof Error ? err.message : 'Unable to remove staff member.'
                          );
                        }
                      }}
                      className="w-8 h-8 rounded-full bg-red-50 flex items-center justify-center text-red-600 cursor-pointer"
                      aria-label={`Remove ${m.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desktop Staff Table */}
          <div className="hidden md:block bg-white border border-zinc-200 rounded-2xl overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-500">
                <tr>
                  <th className="py-3 px-4 font-medium">Name</th>
                  <th className="py-3 px-4 font-medium">Email</th>
                  <th className="py-3 px-4 font-medium">Role</th>
                  <th className="py-3 px-4 font-medium">Shift</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {staff.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-zinc-500">
                      No staff members added yet.
                    </td>
                  </tr>
                ) : (
                  staff.map((m) => (
                    <tr key={m.id} className="hover:bg-zinc-50/70">
                      <td className="py-3 px-4 font-medium text-zinc-900">
                        {m.name}
                        {m.phone && <div className="text-[11px] text-zinc-500">{m.phone}</div>}
                      </td>
                      <td className="py-3 px-4 font-mono text-zinc-600">{m.email}</td>
                      <td className="py-3 px-4 text-zinc-800">{m.role}</td>
                      <td className="py-3 px-4 text-zinc-600">{m.shift}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-medium ${
                            m.active ? 'text-emerald-700' : 'text-zinc-500'
                          }`}
                        >
                          {m.active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingStaff(m);
                              setSName(m.name);
                              setSEmail(m.email);
                              setSRole(m.role);
                              setSPhone(m.phone);
                              setSShift(m.shift);
                              setSActive(m.active);
                            }}
                            className="p-1.5 text-zinc-600 hover:text-zinc-900 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              setError('');
                              try {
                                await deleteStaffMember(m.id);
                                showToast(`${m.name} removed.`);
                              } catch (err) {
                                setError(
                                  err instanceof Error ? err.message : 'Unable to remove staff member.'
                                );
                              }
                            }}
                            className="p-1.5 text-zinc-500 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
