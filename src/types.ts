import { Timestamp } from 'firebase/firestore';

export type WorkspaceView = 'storefront' | 'menu' | 'orders' | 'staff' | 'owner' | 'settings';

export type MenuCategory = string;

export const DEFAULT_CATEGORIES: string[] = [
  'Starters',
  'Mains',
  'Wood-Fired',
  'Sides',
  'Desserts',
  'Beverages',
];

export type TableZone = 'Main Hall' | 'Patio' | 'Chef Counter' | 'Private Booth';
export const TABLE_ZONES: TableZone[] = ['Main Hall', 'Patio', 'Chef Counter', 'Private Booth'];

export type TableStatus = 'available' | 'occupied' | 'reserved' | 'cleaning';

export type OrderStatus =
  | 'placed'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'completed'
  | 'cancelled';

export type PaymentMethod = 'upi' | 'card' | 'counter' | 'table';
export type PaymentStatus = 'pending' | 'awaiting_verification' | 'paid';
export type StaffRole = 'Manager' | 'Chef' | 'Server' | 'Cashier';

// Validation constants synchronized with firebase-blueprint.json & firestore.rules
export const FIELD_LIMITS = {
  restaurantNameMax: 100,
  taglineMax: 160,
  descriptionMax: 600,
  addressMax: 240,
  phoneMax: 40,
  emailMax: 120,
  upiIdMax: 100,
  categoryNameMax: 60,
  itemNameMax: 100,
  itemDescMax: 400,
  offerCodePattern: /^[A-Z0-9_\-]+$/,
  offerCodeMax: 32,
  notesMax: 400,
  deliveryAddressMax: 300,
  maxOrderItems: 30,
  maxCustomizations: 15,
  maxSizes: 10,
  idPattern: /^[a-zA-Z0-9_\-]+$/,
} as const;

export interface RestaurantSettings {
  restaurantName: string;
  tagline: string;
  description: string;
  address: string;
  phone: string;
  email: string;
  upiId: string;
  upiPayeeName: string;
  currencySymbol: string;
  taxRatePercent: number;
  serviceChargePercent: number;
  openingHours: string;
  receiptFooter: string;
  logoUrl?: string;
  pickupEnabled?: boolean;
  deliveryEnabled?: boolean;
  updatedAt?: Timestamp;
}

export interface MenuCategoryDoc {
  id: string;
  name: string;
  sortOrder: number;
  imageKey?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MenuSizeOption {
  id: string;
  name: string;
  price: number;
}

export interface MenuCustomization {
  id: string;
  name: string;
  priceDelta: number;
  group?: string;
}

export interface MenuItem {
  id: string;
  name: string;
  description: string;
  category: MenuCategory;
  price: number;
  discountPercent: number;
  available: boolean;
  isVeg: boolean;
  isChefSpecial: boolean;
  isBestSeller?: boolean;
  prepTimeMinutes: number;
  imageKey: string;
  tags: string[];
  sizes?: MenuSizeOption[];
  customizations: MenuCustomization[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Offer {
  id: string;
  code: string;
  title: string;
  description: string;
  discountType: 'percent' | 'flat';
  discountValue: number;
  minOrderAmount: number;
  active: boolean;
  imageKey?: string;
  bgColor?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DiningTable {
  id: string;
  tableNumber: string;
  tableCode?: string;
  zone: TableZone;
  capacity: number;
  status: TableStatus;
  currentOrderId: string;
  updatedAt?: Timestamp;
}

export interface OrderItemLine {
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  notes?: string;
  customizations?: string[];
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  guestToken: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  orderType: 'dine-in' | 'takeaway' | 'delivery';
  tableId: string;
  tableNumber: string;
  items: OrderItemLine[];
  notes: string;
  offerCode: string;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  serviceChargeAmount: number;
  totalAmount: number;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentRef: string;
  deliveryAddress?: string;
  deliveryLat?: number;
  deliveryLng?: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  phone: string;
  shift: string;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CartItem {
  cartKey: string;
  menuItem: MenuItem;
  quantity: number;
  selectedSize?: MenuSizeOption | null;
  selectedCustomizations: MenuCustomization[];
  notes: string;
}
