import { CartItem, MenuCustomization, MenuItem, Offer, RestaurantSettings } from '../types';

export function getEffectivePrice(
  item: Pick<MenuItem, 'price' | 'discountPercent'>,
  selectedCustomizations: MenuCustomization[] = []
): number {
  const discount = Math.max(0, Math.min(90, item.discountPercent || 0));
  const baseDiscounted = item.price * (1 - discount / 100);
  const extras = selectedCustomizations.reduce((s, c) => s + (Number(c.priceDelta) || 0), 0);
  return Math.round((baseDiscounted + extras) * 100) / 100;
}

export function formatMoney(amount: number, currencySymbol: string): string {
  const formatted = amount.toLocaleString('en-IN', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${currencySymbol}${formatted}`;
}

export function calculateBill(
  cart: CartItem[],
  appliedOffer: Offer | null,
  _settings?: RestaurantSettings
) {
  const subtotal = cart.reduce(
    (sum, entry) =>
      sum + getEffectivePrice(entry.menuItem, entry.selectedCustomizations) * entry.quantity,
    0
  );

  let discountAmount = 0;
  if (appliedOffer && appliedOffer.active && subtotal >= appliedOffer.minOrderAmount) {
    if (appliedOffer.discountType === 'percent') {
      discountAmount = (subtotal * appliedOffer.discountValue) / 100;
    } else {
      discountAmount = appliedOffer.discountValue;
    }
    discountAmount = Math.min(subtotal, Math.round(discountAmount * 100) / 100);
  }

  const totalAmount = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100);

  return {
    subtotal: Math.round(subtotal * 100) / 100,
    discountAmount,
    taxAmount: 0,
    serviceChargeAmount: 0,
    totalAmount,
  };
}

export function buildUpiUri(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  orderNumber: string;
  orderId?: string;
}): string {
  const pa = encodeURIComponent(params.upiId.trim());
  const pn = encodeURIComponent(params.payeeName.trim() || 'Restaurant');
  const am = params.amount.toFixed(2);
  const ref = params.orderId ? `${params.orderNumber}` : params.orderNumber;
  const tr = encodeURIComponent(ref);
  const tn = encodeURIComponent(`Order ${params.orderNumber}${params.orderId ? ` (${params.orderId.slice(0, 12)})` : ''}`);
  return `upi://pay?pa=${pa}&pn=${pn}&am=${am}&cu=INR&tr=${tr}&tn=${tn}`;
}

export function formatTimestamp(ts?: { toDate?: () => Date } | null): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Just now';
  return ts.toDate().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
