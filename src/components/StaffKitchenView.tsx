import { useMemo, useState } from 'react';
import {
  Check,
  ChefHat,
  Clock,
  Printer,
  RefreshCw,
  ShieldAlert,
  Utensils,
  XCircle,
} from 'lucide-react';
import {
  DiningTable,
  Order,
  OrderStatus,
  RestaurantSettings,
  TableStatus,
} from '../types';
import { formatMoney, formatTimestamp } from '../utils/billing';
import { updateOrderByStaffOrOwner, updateTableStatus } from '../services/firestoreService';

interface StaffKitchenViewProps {
  orders: Order[];
  tables: DiningTable[];
  settings: RestaurantSettings;
  onOpenReceipt: (order: Order) => void;
}

const NEXT_STATUS: Partial<Record<OrderStatus, { next: OrderStatus; label: string }>> = {
  placed: { next: 'preparing', label: 'Accept & Start Preparing' },
  preparing: { next: 'ready', label: 'Mark Ready to Serve' },
  ready: { next: 'served', label: 'Mark Served' },
  served: { next: 'completed', label: 'Complete Order' },
};

type QueueFilter = 'active' | 'verify_upi' | OrderStatus;

const STATUS_FILTERS: { id: QueueFilter; label: string }[] = [
  { id: 'active', label: 'Active Queue' },
  { id: 'verify_upi', label: 'Verify UPI' },
  { id: 'placed', label: 'Placed' },
  { id: 'preparing', label: 'Preparing' },
  { id: 'ready', label: 'Ready' },
  { id: 'served', label: 'Served' },
  { id: 'completed', label: 'Completed' },
];

export function StaffKitchenView({
  orders,
  tables,
  settings,
  onOpenReceipt,
}: StaffKitchenViewProps) {
  const [section, setSection] = useState<'orders' | 'tables'>('orders');
  const [filter, setFilter] = useState<QueueFilter>('active');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const cur = settings.currencySymbol;

  const stats = useMemo(() => {
    return {
      placed: orders.filter((o) => o.status === 'placed').length,
      preparing: orders.filter((o) => o.status === 'preparing').length,
      ready: orders.filter((o) => o.status === 'ready').length,
      verifyUpi: orders.filter(
        (o) => o.paymentStatus === 'awaiting_verification' && o.status !== 'cancelled'
      ).length,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (filter === 'active') {
        return o.status !== 'completed' && o.status !== 'cancelled';
      }
      if (filter === 'verify_upi') {
        return o.paymentStatus === 'awaiting_verification' && o.status !== 'cancelled';
      }
      return o.status === filter;
    });
  }, [orders, filter]);

  const handleStatusUpdate = async (order: Order, nextStatus: OrderStatus) => {
    setError('');
    setBusyId(order.id);
    try {
      await updateOrderByStaffOrOwner(order.id, { status: nextStatus });
      if (order.orderType === 'dine-in' && order.tableId) {
        const tableExists = tables.some((t) => t.id === order.tableId);
        if (tableExists) {
          try {
            if (nextStatus === 'preparing') {
              await updateTableStatus(order.tableId, 'occupied', order.id);
            } else if (nextStatus === 'completed' || nextStatus === 'cancelled') {
              await updateTableStatus(order.tableId, 'cleaning', '');
            }
          } catch {
            // Keep order transition successful even if table record changed concurrently
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update order.');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkPaid = async (order: Order) => {
    setError('');
    setBusyId(order.id);
    try {
      await updateOrderByStaffOrOwner(order.id, {
        paymentStatus: 'paid',
        paymentRef: order.paymentRef || `SETTLED-${order.paymentMethod.toUpperCase()}`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify payment.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCycleTable = async (table: DiningTable) => {
    setError('');
    const nextStatus: Record<TableStatus, TableStatus> = {
      available: 'occupied',
      occupied: 'cleaning',
      cleaning: 'available',
      reserved: 'occupied',
    };
    try {
      await updateTableStatus(table.id, nextStatus[table.status], '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update table status.');
    }
  };

  return (
    <div className="space-y-6 pb-24 md:pb-16">
      {/* Header & Section Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF5A1F]">
            Staff Operations
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-zinc-950 tracking-tight mt-0.5">
            Kitchen &amp; Floor Desk
          </h1>
        </div>

        <div className="inline-flex p-1 rounded-full bg-[#F5F5F7] self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSection('orders')}
            className={`min-h-[40px] px-4 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              section === 'orders'
                ? 'bg-[#FF5A1F] text-white shadow-2xs'
                : 'text-zinc-700 hover:text-zinc-950'
            }`}
          >
            <ChefHat className="w-3.5 h-3.5" />
            Orders ({orders.filter((o) => o.status !== 'completed' && o.status !== 'cancelled').length})
          </button>
          <button
            type="button"
            onClick={() => setSection('tables')}
            className={`min-h-[40px] px-4 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              section === 'tables'
                ? 'bg-[#FF5A1F] text-white shadow-2xs'
                : 'text-zinc-700 hover:text-zinc-950'
            }`}
          >
            <Utensils className="w-3.5 h-3.5" />
            Tables ({tables.length})
          </button>
        </div>
      </div>

      {/* Live Quick Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          {
            label: 'New Placed',
            value: stats.placed,
            filterId: 'placed' as QueueFilter,
            accent: 'text-[#FF5A1F]',
            bg: 'bg-orange-50 border-orange-200/70',
          },
          {
            label: 'Preparing',
            value: stats.preparing,
            filterId: 'preparing' as QueueFilter,
            accent: 'text-zinc-950',
            bg: 'bg-[#F5F5F7] border-transparent',
          },
          {
            label: 'Ready to Serve',
            value: stats.ready,
            filterId: 'ready' as QueueFilter,
            accent: 'text-[#22A447]',
            bg: 'bg-emerald-50 border-emerald-200/70',
          },
          {
            label: 'Verify UPI',
            value: stats.verifyUpi,
            filterId: 'verify_upi' as QueueFilter,
            accent: stats.verifyUpi > 0 ? 'text-[#FF5A1F]' : 'text-zinc-700',
            bg:
              stats.verifyUpi > 0
                ? 'bg-orange-50 border-[#FF5A1F]/40'
                : 'bg-[#F5F5F7] border-transparent',
          },
        ].map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => {
              setSection('orders');
              setFilter(card.filterId);
            }}
            className={`p-4 rounded-2xl border text-left transition-all cursor-pointer hover:border-[#FF5A1F]/60 ${card.bg}`}
          >
            <p className="text-[11px] font-semibold text-zinc-500">{card.label}</p>
            <p className={`text-2xl font-mono font-bold tabular-nums mt-1 ${card.accent}`}>
              {card.value}
            </p>
          </button>
        ))}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-xs rounded-2xl px-4 py-3">
          {error}
        </div>
      )}

      {section === 'orders' ? (
        <div className="space-y-5">
          {/* Status Filters */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {STATUS_FILTERS.map((f) => {
              const count =
                f.id === 'active'
                  ? orders.filter((o) => o.status !== 'completed' && o.status !== 'cancelled').length
                  : f.id === 'verify_upi'
                    ? stats.verifyUpi
                    : orders.filter((o) => o.status === f.id).length;
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`min-h-[40px] px-4 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#FF5A1F] text-white'
                      : 'bg-[#F5F5F7] text-zinc-700 hover:bg-zinc-200/70'
                  }`}
                >
                  {f.label} ({count})
                </button>
              );
            })}
          </div>

          {filteredOrders.length === 0 ? (
            <div className="bg-[#F5F5F7] rounded-3xl p-12 text-center space-y-2">
              <ChefHat className="w-9 h-9 text-zinc-400 mx-auto" />
              <p className="text-sm font-bold text-zinc-900">No orders in this queue</p>
              <p className="text-xs text-zinc-500">
                Incoming customer orders and UPI verification requests appear here live.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {filteredOrders.map((order) => {
                const transition = NEXT_STATUS[order.status];
                const isBusy = busyId === order.id;
                const needsUpiVerification =
                  order.paymentStatus === 'awaiting_verification' && order.status !== 'cancelled';

                return (
                  <div
                    key={order.id}
                    className={`bg-white border rounded-3xl p-5 flex flex-col justify-between gap-4 shadow-2xs ${
                      needsUpiVerification ? 'border-[#FF5A1F]/60' : 'border-zinc-200/80'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-bold text-zinc-950">
                              {order.orderNumber}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-[#F5F5F7] text-[11px] font-semibold text-zinc-800">
                              {order.orderType === 'dine-in'
                                ? `Table ${order.tableNumber || ''}`
                                : 'Pickup'}
                            </span>
                          </div>
                          <p className="text-xs text-zinc-500 mt-1">
                            {order.customerName}
                            {order.customerPhone ? ` · ${order.customerPhone}` : ''} ·{' '}
                            {formatTimestamp(order.createdAt)}
                          </p>
                        </div>
                        <span
                          className={`text-[11px] font-bold px-3 py-1 rounded-full capitalize whitespace-nowrap ${
                            order.status === 'placed'
                              ? 'bg-orange-50 text-[#FF5A1F] border border-orange-200'
                              : order.status === 'preparing'
                                ? 'bg-zinc-950 text-white'
                                : order.status === 'ready'
                                  ? 'bg-[#22A447] text-white'
                                  : 'bg-[#F5F5F7] text-zinc-700'
                          }`}
                        >
                          {order.status}
                        </span>
                      </div>

                      {needsUpiVerification && (
                        <div className="px-3.5 py-2 rounded-2xl bg-orange-50 border border-orange-200 flex items-center gap-2 text-xs font-semibold text-[#FF5A1F]">
                          <ShieldAlert className="w-4 h-4 shrink-0" />
                          <span>Customer submitted UPI — verify &amp; confirm payment</span>
                        </div>
                      )}

                      <div className="border-y border-zinc-100 py-3 space-y-2">
                        {order.items.map((item, idx) => (
                          <div key={`${item.menuItemId}_${idx}`} className="flex justify-between text-xs">
                            <div>
                              <span className="text-zinc-900 font-semibold">
                                <span className="font-mono font-bold mr-1.5">{item.quantity}×</span>
                                {item.name}
                              </span>
                              {item.customizations && item.customizations.length > 0 && (
                                <div className="text-[11px] text-[#FF5A1F] pl-5">
                                  {item.customizations.join(', ')}
                                </div>
                              )}
                            </div>
                            <span className="font-mono text-zinc-700 tabular-nums shrink-0">
                              {formatMoney(item.lineTotal, cur)}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="flex items-center justify-between text-xs">
                        <div>
                          <span className="text-zinc-500">Total: </span>
                          <span className="font-mono font-bold text-zinc-950 tabular-nums">
                            {formatMoney(order.totalAmount, cur)}
                          </span>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            order.paymentStatus === 'paid'
                              ? 'text-[#22A447]'
                              : needsUpiVerification
                                ? 'text-[#FF5A1F]'
                                : 'text-zinc-600'
                          }`}
                        >
                          {needsUpiVerification && <Clock className="w-3.5 h-3.5" />}
                          {order.paymentStatus === 'paid'
                            ? `Verified (${order.paymentMethod.toUpperCase()})`
                            : needsUpiVerification
                              ? 'UPI Verification Pending'
                              : `Due · ${order.paymentMethod.toUpperCase()}`}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-zinc-100">
                      {transition && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStatusUpdate(order, transition.next)}
                          className="w-full min-h-[44px] py-2 px-4 text-xs font-semibold text-white bg-[#FF5A1F] hover:bg-[#E84D14] disabled:opacity-50 rounded-full transition-colors cursor-pointer"
                        >
                          {isBusy ? 'Updating...' : transition.label}
                        </button>
                      )}

                      <div className="flex items-center gap-2">
                        {order.paymentStatus !== 'paid' && order.status !== 'cancelled' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleMarkPaid(order)}
                            className={`flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-full cursor-pointer ${
                              needsUpiVerification
                                ? 'bg-[#22A447] hover:bg-emerald-700 text-white'
                                : 'text-[#22A447] bg-emerald-50 hover:bg-emerald-100 border border-emerald-200'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            {needsUpiVerification ? 'Verify UPI Paid' : 'Confirm Paid'}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onOpenReceipt(order)}
                          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 py-2 px-4 text-xs font-semibold text-zinc-800 bg-[#F5F5F7] hover:bg-zinc-200 rounded-full cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Receipt
                        </button>

                        {order.status === 'placed' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleStatusUpdate(order, 'cancelled')}
                            title="Cancel Order"
                            className="min-h-[42px] min-w-[42px] flex items-center justify-center text-red-600 bg-red-50 hover:bg-red-100 rounded-full cursor-pointer"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Floor Tables Section */
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-zinc-950">Dining Room Tables</h2>
            <span className="text-xs text-zinc-500">Tap any table to cycle status</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
            {tables.map((table) => (
              <button
                key={table.id}
                type="button"
                onClick={() => handleCycleTable(table)}
                className={`min-h-[96px] border rounded-2xl p-4 text-left space-y-2 transition-colors cursor-pointer ${
                  table.status === 'available'
                    ? 'bg-emerald-50/40 border-emerald-200 hover:border-[#22A447]'
                    : table.status === 'occupied'
                      ? 'bg-orange-50/50 border-orange-200 hover:border-[#FF5A1F]'
                      : 'bg-white border-zinc-200/80 hover:border-zinc-400'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-base text-zinc-950">
                    {table.tableNumber}
                  </span>
                  <RefreshCw className="w-3.5 h-3.5 text-zinc-400" />
                </div>
                <p className="text-xs text-zinc-500">
                  {table.zone} · {table.capacity} seats
                </p>
                <span
                  className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                    table.status === 'available'
                      ? 'bg-[#22A447] text-white'
                      : table.status === 'occupied'
                        ? 'bg-[#FF5A1F] text-white'
                        : table.status === 'reserved'
                          ? 'bg-zinc-900 text-white'
                          : 'bg-zinc-200 text-zinc-700'
                  }`}
                >
                  {table.status}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
