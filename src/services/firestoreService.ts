import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import { db, emailToKey, handleFirestoreError, OperationType } from '../firebase';
import {
  DEFAULT_SETTINGS,
  STARTER_CATEGORIES,
  STARTER_MENU_ITEMS,
  STARTER_OFFERS,
  STARTER_TABLES,
} from '../data/seedData';
import {
  DiningTable,
  FIELD_LIMITS,
  MenuCategoryDoc,
  MenuCustomization,
  MenuItem,
  MenuSizeOption,
  Offer,
  Order,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  RestaurantSettings,
  StaffMember,
  TableStatus,
} from '../types';

const GUEST_TOKEN_KEY = 'ss_guest_token';
const GUEST_ORDER_IDS_KEY = 'ss_guest_order_ids';
const GUEST_PROFILE_KEY = 'ss_guest_profile';

function clampStr(val: string, max: number): string {
  return (val || '').trim().slice(0, max);
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  const r1 = Math.random().toString(36).slice(2, 12);
  const r2 = Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${r1}${r2}`;
}

export function getOrCreateGuestToken(): string {
  try {
    let tok = localStorage.getItem(GUEST_TOKEN_KEY) || '';
    if (tok.length < 16 || !FIELD_LIMITS.idPattern.test(tok)) {
      tok = generateId('gt').slice(0, 36);
      localStorage.setItem(GUEST_TOKEN_KEY, tok);
    }
    return tok;
  } catch {
    return generateId('gt').slice(0, 36);
  }
}

export function getStoredGuestProfile(): { name: string; phone: string } {
  try {
    const raw = localStorage.getItem(GUEST_PROFILE_KEY);
    if (!raw) return { name: '', phone: '' };
    const parsed = JSON.parse(raw);
    return {
      name: typeof parsed?.name === 'string' ? parsed.name : '',
      phone: typeof parsed?.phone === 'string' ? parsed.phone : '',
    };
  } catch {
    return { name: '', phone: '' };
  }
}

export function saveStoredGuestProfile(name: string, phone: string): void {
  try {
    localStorage.setItem(
      GUEST_PROFILE_KEY,
      JSON.stringify({ name: clampStr(name, 100), phone: clampStr(phone, 40) })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function getGuestOrderIds(): string[] {
  try {
    const raw = localStorage.getItem(GUEST_ORDER_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string' && id.length >= 20).slice(0, 20)
      : [];
  } catch {
    return [];
  }
}

export function addGuestOrderId(orderId: string): string[] {
  const existing = getGuestOrderIds().filter((id) => id !== orderId);
  const next = [orderId, ...existing].slice(0, 20);
  try {
    localStorage.setItem(GUEST_ORDER_IDS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

// =========================================================================
// Subscriptions
// =========================================================================

export function subscribeSettings(
  onData: (settings: RestaurantSettings | null) => void
): Unsubscribe {
  const path = 'settings/restaurant';
  return onSnapshot(
    doc(db, 'settings', 'restaurant'),
    (snap) => {
      onData(snap.exists() ? (snap.data() as RestaurantSettings) : null);
    },
    (error) => handleFirestoreError(error, OperationType.GET, path)
  );
}

export function subscribeCategories(
  onData: (categories: MenuCategoryDoc[]) => void
): Unsubscribe {
  const path = 'categories';
  const q = query(collection(db, path), orderBy('sortOrder', 'asc'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MenuCategoryDoc, 'id'>),
        }))
      );
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeMenuItems(onData: (items: MenuItem[]) => void): Unsubscribe {
  const path = 'menuItems';
  const q = query(collection(db, path), orderBy('category', 'asc'), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      const items: MenuItem[] = snap.docs.map((d) => {
        const data = d.data() as Omit<MenuItem, 'id'>;
        return {
          id: d.id,
          ...data,
          sizes: Array.isArray(data.sizes) ? data.sizes : [],
          customizations: Array.isArray(data.customizations) ? data.customizations : [],
        };
      });
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeOffers(onData: (offers: Offer[]) => void): Unsubscribe {
  const path = 'offers';
  const q = query(collection(db, path), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Offer, 'id'>),
        }))
      );
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeTables(onData: (tables: DiningTable[]) => void): Unsubscribe {
  const path = 'tables';
  const q = query(collection(db, path), orderBy('tableNumber', 'asc'), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DiningTable, 'id'>),
        }))
      );
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeMyOrders(
  customerId: string,
  onData: (orders: Order[]) => void
): Unsubscribe {
  const path = 'orders';
  const q = query(
    collection(db, path),
    where('customerId', '==', customerId),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: Order[] = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Order, 'id'>),
        }))
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeGuestOrders(
  orderIds: string[],
  onData: (orders: Order[]) => void
): Unsubscribe {
  if (orderIds.length === 0) {
    onData([]);
    return () => {};
  }
  const map = new Map<string, Order>();
  const unsubs = orderIds.slice(0, 12).map((oid) =>
    onSnapshot(
      doc(db, 'orders', oid),
      (snap) => {
        if (snap.exists()) {
          map.set(oid, { id: snap.id, ...(snap.data() as Omit<Order, 'id'>) });
        } else {
          map.delete(oid);
        }
        const sorted = Array.from(map.values()).sort(
          (a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
        );
        onData(sorted);
      },
      () => {
        // Ignore single missing/unauthorized guest order ID
      }
    )
  );
  return () => unsubs.forEach((u) => u());
}

export function subscribeAllOrders(onData: (orders: Order[]) => void): Unsubscribe {
  const path = 'orders';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Order, 'id'>),
        }))
      );
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeStaff(onData: (staff: StaffMember[]) => void): Unsubscribe {
  const path = 'staff';
  const q = query(collection(db, path), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<StaffMember, 'id'>),
        }))
      );
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

// =========================================================================
// Writes
// =========================================================================

export async function saveSettings(input: RestaurantSettings): Promise<void> {
  const path = 'settings/restaurant';
  try {
    await setDoc(doc(db, 'settings', 'restaurant'), {
      restaurantName: clampStr(input.restaurantName, FIELD_LIMITS.restaurantNameMax) || 'Restaurant',
      tagline: clampStr(input.tagline, FIELD_LIMITS.taglineMax),
      description: clampStr(input.description, FIELD_LIMITS.descriptionMax),
      address: clampStr(input.address, FIELD_LIMITS.addressMax) || 'Address not set',
      phone: clampStr(input.phone, FIELD_LIMITS.phoneMax) || '000',
      email: clampStr(input.email, FIELD_LIMITS.emailMax),
      upiId: clampStr(input.upiId, FIELD_LIMITS.upiIdMax),
      upiPayeeName: clampStr(input.upiPayeeName, FIELD_LIMITS.restaurantNameMax),
      currencySymbol: clampStr(input.currencySymbol, 6) || '₹',
      taxRatePercent: Math.min(50, Math.max(0, Number(input.taxRatePercent) || 0)),
      serviceChargePercent: Math.min(30, Math.max(0, Number(input.serviceChargePercent) || 0)),
      openingHours: clampStr(input.openingHours, 120),
      receiptFooter: clampStr(input.receiptFooter, 240),
      logoUrl: clampStr(input.logoUrl || '', 250000),
      pickupEnabled: input.pickupEnabled !== false,
      deliveryEnabled: input.deliveryEnabled !== false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCategory(
  name: string,
  sortOrder = 10,
  imageKey = '',
  existingId?: string
): Promise<void> {
  const cleanName = clampStr(name, FIELD_LIMITS.categoryNameMax);
  if (!cleanName) throw new Error('Category name is required.');
  const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const id = existingId || `cat_${slug || Date.now()}`;
  const path = `categories/${id}`;
  const ref = doc(db, 'categories', id);
  const cleanImageKey = clampStr(imageKey || '', 250000);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        name: cleanName,
        sortOrder: Math.max(0, Math.min(1000, Number(sortOrder) || 10)),
        imageKey: cleanImageKey,
        createdAt: snap.data()?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        name: cleanName,
        sortOrder: Math.max(0, Math.min(1000, Number(sortOrder) || 10)),
        imageKey: cleanImageKey,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteCategory(id: string): Promise<void> {
  const path = `categories/${id}`;
  try {
    await deleteDoc(doc(db, 'categories', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveMenuItem(
  item: Omit<MenuItem, 'id' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
  existingCreatedAt?: MenuItem['createdAt']
): Promise<void> {
  const id = existingId || generateId('item');
  const path = `menuItems/${id}`;
  const cleanTags = (item.tags || [])
    .map((t) => clampStr(t, 40))
    .filter(Boolean)
    .slice(0, 6);

  const cleanCustomizations: MenuCustomization[] = (item.customizations || [])
    .filter((c) => c.name.trim().length > 0)
    .slice(0, FIELD_LIMITS.maxCustomizations)
    .map((c, idx) => ({
      id: clampStr(c.id || `opt_${idx + 1}`, 40),
      name: clampStr(c.name, 60),
      priceDelta: Math.max(0, Math.min(50000, Number(c.priceDelta) || 0)),
      group: clampStr(c.group || 'Add-on', 32),
    }));

  const cleanSizes: MenuSizeOption[] = (item.sizes || [])
    .filter((s) => s.name.trim().length > 0)
    .slice(0, FIELD_LIMITS.maxSizes)
    .map((s, idx) => ({
      id: clampStr(s.id || `sz_${idx + 1}`, 40),
      name: clampStr(s.name, 50),
      price: Math.max(0, Math.min(100000, Number(s.price) || 0)),
    }));

  const cleanName = clampStr(item.name, FIELD_LIMITS.itemNameMax);
  if (!cleanName) {
    throw new Error('Dish name is required.');
  }

  const basePrice =
    cleanSizes.length > 0
      ? cleanSizes[0].price
      : Math.max(0, Math.min(100000, Number(item.price) || 0));

  const payload = {
    name: cleanName,
    description: clampStr(item.description, FIELD_LIMITS.itemDescMax),
    category: clampStr(item.category, FIELD_LIMITS.categoryNameMax) || 'Mains',
    price: basePrice,
    discountPercent: Math.max(0, Math.min(90, Number(item.discountPercent) || 0)),
    available: Boolean(item.available),
    isVeg: Boolean(item.isVeg),
    isChefSpecial: Boolean(item.isChefSpecial),
    isBestSeller: Boolean(item.isBestSeller),
    prepTimeMinutes: Math.max(1, Math.min(240, Number(item.prepTimeMinutes) || 15)),
    imageKey: clampStr(item.imageKey, 250000),
    tags: cleanTags,
    sizes: cleanSizes,
    customizations: cleanCustomizations,
  };

  try {
    const ref = doc(db, 'menuItems', id);
    if (existingId) {
      const createdAtToUse =
        existingCreatedAt || (await getDoc(ref)).data()?.createdAt || serverTimestamp();
      await updateDoc(ref, {
        ...payload,
        createdAt: createdAtToUse,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function toggleMenuItemAvailability(item: MenuItem): Promise<void> {
  const path = `menuItems/${item.id}`;
  const ref = doc(db, 'menuItems', item.id);
  const nextAvailable = !item.available;
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await saveMenuItem(
        {
          name: item.name,
          description: item.description,
          category: item.category,
          price: item.price,
          discountPercent: item.discountPercent,
          available: nextAvailable,
          isVeg: item.isVeg,
          isChefSpecial: item.isChefSpecial,
          isBestSeller: Boolean(item.isBestSeller),
          prepTimeMinutes: item.prepTimeMinutes,
          imageKey: item.imageKey || '',
          tags: item.tags || [],
          sizes: item.sizes || [],
          customizations: item.customizations || [],
        },
        item.id
      );
      return;
    }

    const existingData = snap.data() as Partial<MenuItem>;
    const cleanTags = (existingData.tags ?? item.tags ?? [])
      .map((t) => clampStr(String(t), 40))
      .filter(Boolean)
      .slice(0, 6);
    const cleanCustomizations: MenuCustomization[] = (
      Array.isArray(existingData.customizations)
        ? existingData.customizations
        : item.customizations || []
    )
      .filter((c) => typeof c?.name === 'string' && c.name.trim().length > 0)
      .slice(0, FIELD_LIMITS.maxCustomizations)
      .map((c, idx) => ({
        id: clampStr(c.id || `opt_${idx + 1}`, 40),
        name: clampStr(c.name, 60),
        priceDelta: Math.max(0, Math.min(50000, Number(c.priceDelta) || 0)),
        group: clampStr(c.group || 'Add-on', 32),
      }));
    const cleanSizes: MenuSizeOption[] = (
      Array.isArray(existingData.sizes) ? existingData.sizes : item.sizes || []
    )
      .filter((s) => typeof s?.name === 'string' && s.name.trim().length > 0)
      .slice(0, FIELD_LIMITS.maxSizes)
      .map((s, idx) => ({
        id: clampStr(s.id || `sz_${idx + 1}`, 40),
        name: clampStr(s.name, 50),
        price: Math.max(0, Math.min(100000, Number(s.price) || 0)),
      }));

    await updateDoc(ref, {
      name: clampStr(existingData.name || item.name, FIELD_LIMITS.itemNameMax) || 'Dish',
      description: clampStr(existingData.description ?? item.description ?? '', FIELD_LIMITS.itemDescMax),
      category: clampStr(existingData.category || item.category, FIELD_LIMITS.categoryNameMax) || 'Mains',
      price: Math.max(0, Math.min(100000, Number(existingData.price ?? item.price) || 0)),
      discountPercent: Math.max(0, Math.min(90, Number(existingData.discountPercent ?? item.discountPercent) || 0)),
      available: nextAvailable,
      isVeg: Boolean(existingData.isVeg ?? item.isVeg),
      isChefSpecial: Boolean(existingData.isChefSpecial ?? item.isChefSpecial),
      isBestSeller: Boolean(existingData.isBestSeller ?? item.isBestSeller),
      prepTimeMinutes: Math.max(1, Math.min(240, Number(existingData.prepTimeMinutes ?? item.prepTimeMinutes) || 15)),
      imageKey: clampStr(existingData.imageKey ?? item.imageKey ?? '', 250000),
      tags: cleanTags,
      sizes: cleanSizes,
      customizations: cleanCustomizations,
      createdAt: existingData.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleMenuItemBestSeller(item: MenuItem): Promise<void> {
  const path = `menuItems/${item.id}`;
  const nextBestSeller = !item.isBestSeller;
  try {
    await saveMenuItem(
      {
        name: item.name,
        description: item.description,
        category: item.category,
        price: item.price,
        discountPercent: item.discountPercent,
        available: item.available,
        isVeg: item.isVeg,
        isChefSpecial: item.isChefSpecial,
        isBestSeller: nextBestSeller,
        prepTimeMinutes: item.prepTimeMinutes,
        imageKey: item.imageKey || '',
        tags: item.tags || [],
        sizes: item.sizes || [],
        customizations: item.customizations || [],
      },
      item.id,
      item.createdAt
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleMenuItemVeg(item: MenuItem): Promise<void> {
  const path = `menuItems/${item.id}`;
  const nextIsVeg = !item.isVeg;
  const filteredTags = (item.tags || []).filter(
    (t) => t.toLowerCase() !== 'veg' && t.toLowerCase() !== 'non-veg'
  );
  try {
    await saveMenuItem(
      {
        name: item.name,
        description: item.description,
        category: item.category,
        price: item.price,
        discountPercent: item.discountPercent,
        available: item.available,
        isVeg: nextIsVeg,
        isChefSpecial: item.isChefSpecial,
        isBestSeller: Boolean(item.isBestSeller),
        prepTimeMinutes: item.prepTimeMinutes,
        imageKey: item.imageKey || '',
        tags: [nextIsVeg ? 'Veg' : 'Non-Veg', ...filteredTags].slice(0, 6),
        sizes: item.sizes || [],
        customizations: item.customizations || [],
      },
      item.id,
      item.createdAt
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMenuItem(id: string): Promise<void> {
  const path = `menuItems/${id}`;
  try {
    await deleteDoc(doc(db, 'menuItems', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveOffer(
  offer: Omit<Offer, 'id' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
  existingCreatedAt?: Offer['createdAt']
): Promise<void> {
  const id = existingId || generateId('ofr');
  const path = `offers/${id}`;
  const cleanCode = offer.code
    .toUpperCase()
    .replace(/[^A-Z0-9_\-]/g, '')
    .slice(0, FIELD_LIMITS.offerCodeMax);
  if (cleanCode.length < 2) {
    throw new Error('Offer code must contain at least 2 uppercase letters or numbers.');
  }

  const rawBg = clampStr(offer.bgColor || '', 16);
  const cleanBgColor = /^#[0-9a-fA-F]{6}$/.test(rawBg) ? rawBg.toUpperCase() : '#FF5A1F';

  const basePayload = {
    code: cleanCode,
    title: clampStr(offer.title, 100),
    description: clampStr(offer.description, 240),
    discountType: offer.discountType,
    discountValue: Math.max(1, Math.min(50000, Number(offer.discountValue) || 1)),
    minOrderAmount: Math.max(0, Math.min(100000, Number(offer.minOrderAmount) || 0)),
    active: Boolean(offer.active),
    imageKey: clampStr(offer.imageKey || '', 250000),
    bgColor: cleanBgColor,
  };

  try {
    const ref = doc(db, 'offers', id);
    if (existingId) {
      const createdAtToUse =
        existingCreatedAt || (await getDoc(ref)).data()?.createdAt || serverTimestamp();
      await updateDoc(ref, {
        ...basePayload,
        createdAt: createdAtToUse,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...basePayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function toggleOfferActive(offer: Offer): Promise<void> {
  const path = `offers/${offer.id}`;
  try {
    await updateDoc(doc(db, 'offers', offer.id), {
      active: !offer.active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteOffer(id: string): Promise<void> {
  const path = `offers/${id}`;
  try {
    await deleteDoc(doc(db, 'offers', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveTable(
  table: Omit<DiningTable, 'id' | 'updatedAt'>,
  existingId?: string
): Promise<void> {
  const id = existingId || generateId('tbl').slice(0, 24);
  const path = `tables/${id}`;
  const cleanCode = clampStr((table.tableCode || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), 12);
  const validZones = ['Main Hall', 'Patio', 'Chef Counter', 'Private Booth'] as const;
  const validStatuses = ['available', 'occupied', 'reserved', 'cleaning'] as const;
  const zone = validZones.includes(table.zone) ? table.zone : 'Main Hall';
  const status = validStatuses.includes(table.status) ? table.status : 'available';

  try {
    await setDoc(doc(db, 'tables', id), {
      tableNumber: clampStr(table.tableNumber, 24) || 'T-01',
      ...(cleanCode ? { tableCode: cleanCode } : {}),
      zone,
      capacity: Math.max(1, Math.min(30, Number(table.capacity) || 2)),
      status,
      currentOrderId: clampStr(table.currentOrderId || '', 128),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function updateTableCode(table: DiningTable, tableCode: string): Promise<void> {
  const cleanCode = clampStr(tableCode.toUpperCase().replace(/[^A-Z0-9]/g, ''), 12);
  await saveTable(
    {
      tableNumber: table.tableNumber,
      tableCode: cleanCode,
      zone: table.zone,
      capacity: table.capacity,
      status: table.status,
      currentOrderId: table.currentOrderId || '',
    },
    table.id
  );
}

export async function updateTableStatus(
  tableId: string,
  status: TableStatus,
  currentOrderId = ''
): Promise<void> {
  if (!tableId) return;
  const path = `tables/${tableId}`;
  try {
    const ref = doc(db, 'tables', tableId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    await updateDoc(ref, {
      status,
      currentOrderId: clampStr(currentOrderId, 128),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTable(id: string): Promise<void> {
  const path = `tables/${id}`;
  try {
    await deleteDoc(doc(db, 'tables', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createOrder(
  payload: Omit<Order, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateId('ord');
  const path = `orders/${id}`;
  const boundedItems = payload.items.slice(0, FIELD_LIMITS.maxOrderItems).map((item) => ({
    menuItemId: clampStr(item.menuItemId, 128),
    name: clampStr(item.name, 100),
    unitPrice: Math.max(0, Number(item.unitPrice) || 0),
    quantity: Math.max(1, Math.min(99, Number(item.quantity) || 1)),
    lineTotal: Math.max(0, Number(item.lineTotal) || 0),
    notes: clampStr(item.notes || '', 160),
    customizations: (item.customizations || []).slice(0, 15).map((c) => clampStr(c, 60)),
  }));

  if (boundedItems.length === 0) {
    throw new Error('Cannot place an empty order.');
  }

  const trimmedDeliveryAddress = clampStr(
    payload.deliveryAddress || '',
    FIELD_LIMITS.deliveryAddressMax
  );
  const hasValidCoords =
    typeof payload.deliveryLat === 'number' &&
    typeof payload.deliveryLng === 'number' &&
    Number.isFinite(payload.deliveryLat) &&
    Number.isFinite(payload.deliveryLng) &&
    payload.deliveryLat >= -90 &&
    payload.deliveryLat <= 90 &&
    payload.deliveryLng >= -180 &&
    payload.deliveryLng <= 180;

  try {
    await setDoc(doc(db, 'orders', id), {
      orderNumber: clampStr(payload.orderNumber, 32),
      customerId: clampStr(payload.customerId, 128),
      guestToken: clampStr(payload.guestToken, 128),
      customerName: clampStr(payload.customerName, 100) || 'Guest',
      customerEmail: clampStr(payload.customerEmail, 120),
      customerPhone: clampStr(payload.customerPhone, 40),
      orderType: payload.orderType,
      tableId: clampStr(payload.tableId, 128),
      tableNumber: clampStr(payload.tableNumber, 24),
      items: boundedItems,
      notes: clampStr(payload.notes, FIELD_LIMITS.notesMax),
      offerCode: clampStr(payload.offerCode, 32),
      subtotal: Math.max(0, Number(payload.subtotal.toFixed(2))),
      discountAmount: Math.max(0, Number(payload.discountAmount.toFixed(2))),
      taxAmount: Math.max(0, Number(payload.taxAmount.toFixed(2))),
      serviceChargeAmount: Math.max(0, Number(payload.serviceChargeAmount.toFixed(2))),
      totalAmount: Math.max(0, Number(payload.totalAmount.toFixed(2))),
      status: 'placed',
      paymentMethod: payload.paymentMethod,
      paymentStatus:
        payload.paymentMethod === 'upi' || payload.paymentMethod === 'card'
          ? payload.paymentStatus === 'awaiting_verification'
            ? 'awaiting_verification'
            : 'pending'
          : 'pending',
      paymentRef: clampStr(payload.paymentRef, 120),
      ...(trimmedDeliveryAddress ? { deliveryAddress: trimmedDeliveryAddress } : {}),
      ...(hasValidCoords
        ? {
            deliveryLat: Number(payload.deliveryLat!.toFixed(6)),
            deliveryLng: Number(payload.deliveryLng!.toFixed(6)),
          }
        : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateOrderPaymentByCustomer(
  orderId: string,
  paymentMethod: PaymentMethod,
  paymentStatus: 'pending' | 'awaiting_verification',
  paymentRef: string
): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      paymentMethod,
      paymentStatus,
      paymentRef: clampStr(paymentRef, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cancelOrderByCustomer(orderId: string): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateOrderByStaffOrOwner(
  orderId: string,
  updates: {
    status?: OrderStatus;
    paymentStatus?: PaymentStatus;
    paymentRef?: string;
  }
): Promise<void> {
  const path = `orders/${orderId}`;
  const cleanUpdates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.status !== undefined) cleanUpdates.status = updates.status;
  if (updates.paymentStatus !== undefined) cleanUpdates.paymentStatus = updates.paymentStatus;
  if (updates.paymentRef !== undefined) cleanUpdates.paymentRef = clampStr(updates.paymentRef, 120);

  try {
    await updateDoc(doc(db, 'orders', orderId), cleanUpdates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveStaffMember(
  member: Omit<StaffMember, 'id' | 'createdAt' | 'updatedAt'>,
  existingMember?: StaffMember
): Promise<void> {
  const cleanEmail = clampStr(member.email, 120).toLowerCase();
  const id = existingMember?.id || emailToKey(cleanEmail);
  const path = `staff/${id}`;
  try {
    if (existingMember) {
      await updateDoc(doc(db, 'staff', id), {
        name: clampStr(member.name, 100),
        email: existingMember.email,
        role: member.role,
        phone: clampStr(member.phone, 40),
        shift: clampStr(member.shift, 60),
        active: Boolean(member.active),
        createdAt: existingMember.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'staff', id), {
        name: clampStr(member.name, 100),
        email: cleanEmail,
        role: member.role,
        phone: clampStr(member.phone, 40),
        shift: clampStr(member.shift, 60),
        active: Boolean(member.active),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      existingMember ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function deleteStaffMember(id: string): Promise<void> {
  const path = `staff/${id}`;
  try {
    await deleteDoc(doc(db, 'staff', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function publishStarterRestaurantCatalog(): Promise<void> {
  const path = 'batch/seed';
  try {
    const [settingsSnap, catsSnap, itemsSnap, offersSnap, tablesSnap] = await Promise.all([
      getDoc(doc(db, 'settings', 'restaurant')),
      getDocs(collection(db, 'categories')),
      getDocs(collection(db, 'menuItems')),
      getDocs(collection(db, 'offers')),
      getDocs(collection(db, 'tables')),
    ]);

    const existingCatIds = new Set(catsSnap.docs.map((d) => d.id));
    const existingItemIds = new Set(itemsSnap.docs.map((d) => d.id));
    const existingOfferIds = new Set(offersSnap.docs.map((d) => d.id));
    const existingTableIds = new Set(tablesSnap.docs.map((d) => d.id));

    const batch = writeBatch(db);
    let writeCount = 0;

    if (!settingsSnap.exists()) {
      batch.set(doc(db, 'settings', 'restaurant'), {
        ...DEFAULT_SETTINGS,
        updatedAt: serverTimestamp(),
      });
      writeCount += 1;
    }

    for (const cat of STARTER_CATEGORIES) {
      const { id, ...rest } = cat;
      if (!existingCatIds.has(id)) {
        batch.set(doc(db, 'categories', id), {
          ...rest,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        writeCount += 1;
      }
    }

    for (const item of STARTER_MENU_ITEMS) {
      const { id, ...rest } = item;
      if (!existingItemIds.has(id)) {
        batch.set(doc(db, 'menuItems', id), {
          ...rest,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        writeCount += 1;
      }
    }

    for (const offer of STARTER_OFFERS) {
      const { id, ...rest } = offer;
      if (!existingOfferIds.has(id)) {
        batch.set(doc(db, 'offers', id), {
          ...rest,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        writeCount += 1;
      }
    }

    for (const table of STARTER_TABLES) {
      const { id, ...rest } = table;
      if (!existingTableIds.has(id)) {
        batch.set(doc(db, 'tables', id), {
          ...rest,
          updatedAt: serverTimestamp(),
        });
        writeCount += 1;
      }
    }

    if (writeCount > 0) {
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
