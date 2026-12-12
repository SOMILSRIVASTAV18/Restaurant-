import { useMemo, useState } from 'react';
import {
  Check,
  ChefHat,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  ClipboardList,
  CreditCard,
  ExternalLink,
  MapPin,
  PackageCheck,
  Printer,
  Receipt,
  Utensils,
  XCircle,
} from 'lucide-react';
import { Order, OrderStatus, RestaurantSettings } from '../types';
import { formatMoney, formatTimestamp } from '../utils/billing';
import { getGoogleMapsPinUrl } from '../utils/deliveryLocation';
import { cancelOrderByCustomer } from '../services/firestoreService';

interface CustomerOrdersViewProps {
  orders: Order[];
  settings: RestaurantSettings;
  onOpenPayment: (order: Order) => void;
  onOpenReceipt: (order: Order) => void;
  onBackToMenu: () => void;
}

const PROGRESS_STEPS: { key: OrderStatus; label: string; icon: typeof ClipboardList }[] = [
  { key: 'placed', label: 'Order Placed', icon: ClipboardList },
  { key: 'preparing', label: 'Preparing', icon: ChefHat },
  { key: 'ready', label: 'Ready to Serve', icon: PackageCheck },
  { key: 'served', label: 'Served', icon: Utensils },
  { key: 'completed', label: 'Completed', icon: Check },
];

const PAYMENT_LABELS: Record<Order['paymentStatus'], string> = {
  paid: 'Payment Verified',
  awaiting_verification: 'Payment Verification Pending',
  pending: 'Payment Due',
};

export function CustomerOrdersView({
  orders,
  settings,
  onOpenPayment,
  onOpenReceipt,
  onBackToMenu,
}: CustomerOrdersViewProps) {
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  // Previous orders remain collapsed by default; users click any order row to expand
  const [expandedPreviousIds, setExpandedPreviousIds] = useState<Record<string, boolean>>({});
  const cur = settings.currencySymbol;

  const { currentOrders, previousOrders } = useMemo(() => {
    const current: Order[] = [];
    const previous: Order[] = [];
    for (const order of orders) {
      if (order.status === 'completed' || order.status === 'cancelled') {
        previous.push(order);
      } else {
        current.push(order);
      }
    }
    return { currentOrders: current, previousOrders: previous };
  }, [orders]);

  const togglePreviousExpanded = (orderId: string) => {
    setExpandedPreviousIds((prev) => ({
      ...prev,
      [orderId]: !prev[orderId],
    }));
  };

  const renderFullOrderBlock = (order: Order, isCollapsible = false) => {
    const activeIndex = PROGRESS_STEPS.findIndex((s) => s.key === order.status);
    const isCancelled = order.status === 'cancelled';
    const canOpenPaymentScreen =
      !isCancelled && (order.status !== 'completed' || order.paymentStatus === 'paid');

    return (
      <div
        className={`space-y-4 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start ${
          isCollapsible ? 'pt-3 border-t border-zinc-100' : 'pb-6 border-b border-zinc-100 last:border-0'
        }`}
      >
        <div className="space-y-4 lg:col-span-7">
        {/* Order Summary Card */}
        <div className="p-4 rounded-2xl border border-zinc-200/80 bg-white space-y-2.5">
          {order.items.map((item, idx) => (
            <div
              key={`${item.menuItemId}_${idx}`}
              className="flex items-start justify-between gap-2 text-xs pb-2 border-b border-zinc-100 last:border-0 last:pb-0"
            >
              <div className="space-y-1">
                <p className="text-sm font-bold text-zinc-950">
                  {item.name}
                  <span className="font-mono text-xs text-zinc-500 ml-1.5">
                    ×{item.quantity}
                  </span>
                </p>
                {item.customizations && item.customizations.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {item.customizations.map((c, cIdx) => (
                      <span
                        key={cIdx}
                        className="px-2 py-0.5 rounded-full bg-[#F5F5F7] text-[10px] font-medium text-zinc-600"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <span className="font-mono text-sm font-bold text-zinc-950 tabular-nums shrink-0">
                {formatMoney(item.lineTotal, cur)}
              </span>
            </div>
          ))}
          <div className="flex items-center justify-between pt-2 border-t border-zinc-100 text-sm font-bold text-zinc-950">
            <span>Total Bill</span>
            <span className="font-mono tabular-nums">{formatMoney(order.totalAmount, cur)}</span>
          </div>
        </div>

        {/* Order Details Card */}
        <div className="space-y-2">
          <p className="text-sm font-bold text-zinc-950">Order Details</p>
          <div className="p-4 rounded-2xl border border-zinc-200/80 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-full bg-[#F5F5F7] flex items-center justify-center shrink-0">
                <ClipboardList className="w-5 h-5 text-zinc-800" />
              </div>
              <div>
                <p className="text-xs font-bold text-zinc-950 font-mono">#{order.orderNumber}</p>
                <p className="text-[11px] text-zinc-500">
                  {order.orderType === 'dine-in'
                    ? `Table ${order.tableNumber || ''}`
                    : order.orderType === 'delivery'
                      ? 'Delivery'
                      : 'Pickup'}{' '}
                  ·{' '}
                  <span
                    className={`font-semibold ${
                      order.paymentStatus === 'paid'
                        ? 'text-[#22A447]'
                        : order.paymentStatus === 'awaiting_verification'
                          ? 'text-[#FF5A1F]'
                          : 'text-zinc-600'
                    }`}
                  >
                    {PAYMENT_LABELS[order.paymentStatus]}
                  </span>
                </p>
                {order.orderType === 'delivery' &&
                  (order.deliveryAddress ||
                    (typeof order.deliveryLat === 'number' &&
                      typeof order.deliveryLng === 'number')) && (
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-600">
                      <MapPin className="w-3 h-3 text-[#FF5A1F] shrink-0" />
                      {order.deliveryAddress && (
                        <span className="line-clamp-1">{order.deliveryAddress}</span>
                      )}
                      {typeof order.deliveryLat === 'number' &&
                        typeof order.deliveryLng === 'number' && (
                          <a
                            href={getGoogleMapsPinUrl(order.deliveryLat, order.deliveryLng)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 font-semibold text-[#FF5A1F] hover:underline shrink-0"
                          >
                            View Pin
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                    </div>
                  )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canOpenPaymentScreen && (
                <button
                  type="button"
                  onClick={() => onOpenPayment(order)}
                  className={`min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-full cursor-pointer ${
                    order.paymentStatus === 'paid'
                      ? 'text-[#22A447] bg-emerald-50 border border-emerald-200 hover:bg-emerald-100'
                      : order.paymentStatus === 'awaiting_verification'
                        ? 'text-[#FF5A1F] bg-orange-50 border border-orange-200 hover:bg-orange-100'
                        : 'text-white bg-[#FF5A1F] hover:bg-[#E84D14]'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  {order.paymentStatus === 'paid'
                    ? 'Payment Verified'
                    : order.paymentStatus === 'awaiting_verification'
                      ? 'Verification Pending'
                      : 'Pay'}
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenReceipt(order)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-zinc-800 bg-[#F5F5F7] hover:bg-zinc-200 rounded-full cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                E-Receipt
              </button>
              {order.status === 'placed' && (
                <button
                  type="button"
                  disabled={cancellingId === order.id}
                  onClick={async () => {
                    setCancellingId(order.id);
                    try {
                      await cancelOrderByCustomer(order.id);
                    } catch {
                      // Order might have just moved to preparing
                    } finally {
                      setCancellingId(null);
                    }
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-full cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  {cancellingId === order.id ? 'Cancelling...' : 'Cancel'}
                </button>
              )}
            </div>
          </div>
        </div>
        </div>

        {/* Vertical Order Status Timeline */}
        <div className="space-y-2 lg:col-span-5">
          <p className="text-sm font-bold text-zinc-950">Order Status</p>

          {isCancelled ? (
            <div className="bg-red-50 border border-red-200 rounded-2xl px-4 py-3 text-xs font-semibold text-red-800 flex items-center gap-2">
              <XCircle className="w-4 h-4 shrink-0" />
              Order Cancelled
            </div>
          ) : (
            <div className="p-4 rounded-2xl border border-zinc-200/80 bg-white space-y-5">
              {PROGRESS_STEPS.map((step, idx) => {
                const reached = idx <= activeIndex;
                const isLast = idx === PROGRESS_STEPS.length - 1;
                const Icon = step.icon;

                return (
                  <div key={step.key} className="relative flex items-center justify-between gap-3">
                    {!isLast && (
                      <span
                        className={`absolute left-3.5 top-8 w-0.5 h-7 -translate-x-1/2 ${
                          idx < activeIndex ? 'bg-[#FF5A1F]' : 'bg-zinc-200'
                        }`}
                      />
                    )}

                    <div className="flex items-center gap-3.5">
                      <span
                        className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                          reached ? 'bg-[#FF5A1F] text-white' : 'bg-[#F5F5F7] text-zinc-400'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </span>
                      <div>
                        <p
                          className={`text-sm font-semibold ${
                            reached ? 'text-zinc-950' : 'text-zinc-400'
                          }`}
                        >
                          {step.label}
                        </p>
                        {idx === 0 && (
                          <p className="text-[11px] text-zinc-500">
                            {formatTimestamp(order.createdAt)}
                          </p>
                        )}
                      </div>
                    </div>

                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                        reached
                          ? 'bg-orange-50 text-[#FF5A1F]'
                          : 'bg-[#F5F5F7] text-zinc-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 pb-24 md:pb-14">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToMenu}
          className="w-10 h-10 rounded-full border border-zinc-200 flex items-center justify-center text-zinc-900 hover:bg-zinc-50 cursor-pointer shrink-0"
          aria-label="Back to Menu"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <h1 className="text-lg font-bold text-zinc-950">Track Order</h1>
        <span className="w-10" />
      </div>

      {orders.length === 0 ? (
        <div className="bg-[#F5F5F7] rounded-3xl p-10 text-center space-y-3">
          <Receipt className="w-9 h-9 text-zinc-400 mx-auto" />
          <p className="text-sm font-bold text-zinc-900">No active orders on this device yet</p>
          <p className="text-xs text-zinc-500">
            Order from the menu without logging in to track your food live.
          </p>
          <button
            type="button"
            onClick={onBackToMenu}
            className="min-h-[44px] px-6 py-2 text-xs font-semibold text-white bg-[#FF5A1F] hover:bg-[#E84D14] rounded-full cursor-pointer"
          >
            Browse Menu
          </button>
        </div>
      ) : (
        <div className="space-y-8 max-w-2xl lg:max-w-none mx-auto">
          {/* Current Orders */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-zinc-950">Current Order</h2>
              <span className="px-2.5 py-0.5 rounded-full bg-orange-50 text-[#FF5A1F] text-xs font-semibold tabular-nums">
                {currentOrders.length}
              </span>
            </div>

            {currentOrders.length === 0 ? (
              <div className="bg-[#F5F5F7] rounded-2xl p-6 text-center space-y-2.5">
                <p className="text-sm font-semibold text-zinc-800">No current active orders</p>
                <p className="text-xs text-zinc-500">
                  Start a new order from the menu or view your previous orders below.
                </p>
                <button
                  type="button"
                  onClick={onBackToMenu}
                  className="min-h-[40px] px-5 py-2 text-xs font-semibold text-white bg-[#FF5A1F] hover:bg-[#E84D14] rounded-full cursor-pointer"
                >
                  Browse Menu
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                {currentOrders.map((order) => (
                  <div key={order.id}>{renderFullOrderBlock(order, false)}</div>
                ))}
              </div>
            )}
          </section>

          {/* Previous Orders (Collapsed by default, click to expand) */}
          {previousOrders.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-zinc-950">Previous Orders</h2>
                <span className="px-2.5 py-0.5 rounded-full bg-[#F5F5F7] text-zinc-700 text-xs font-semibold tabular-nums">
                  {previousOrders.length}
                </span>
              </div>

              <div className="space-y-3">
                {previousOrders.map((order) => {
                  const isExpanded = Boolean(expandedPreviousIds[order.id]);
                  const isCancelled = order.status === 'cancelled';
                  const itemCount = order.items.reduce((s, it) => s + it.quantity, 0);

                  return (
                    <div
                      key={order.id}
                      className="rounded-2xl border border-zinc-200/80 bg-white overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => togglePreviousExpanded(order.id)}
                        aria-expanded={isExpanded}
                        className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-zinc-50/80 transition-colors cursor-pointer"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold font-mono text-zinc-950">
                              #{order.orderNumber}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                isCancelled
                                  ? 'bg-red-50 text-red-700'
                                  : 'bg-emerald-50 text-[#22A447]'
                              }`}
                            >
                              {isCancelled ? 'Cancelled' : 'Completed'}
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-500 truncate">
                            {formatTimestamp(order.createdAt)} ·{' '}
                            {order.orderType === 'dine-in'
                              ? `Table ${order.tableNumber || ''}`
                              : order.orderType === 'delivery'
                                ? 'Delivery'
                                : 'Pickup'}{' '}
                            · {itemCount} {itemCount === 1 ? 'item' : 'items'}
                          </p>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="text-sm font-mono font-bold text-zinc-950 tabular-nums">
                            {formatMoney(order.totalAmount, cur)}
                          </span>
                          <span className="w-8 h-8 rounded-full bg-[#F5F5F7] flex items-center justify-center text-zinc-700">
                            {isExpanded ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </span>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="px-4 pb-4">{renderFullOrderBlock(order, true)}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
