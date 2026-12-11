import { useMemo, useState } from 'react';
import { Check, ChefHat, Printer, RefreshCw, XCircle } from 'lucide-react';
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

const STATUS_FILTERS: { id: 'active' | OrderStatus; label: string }[] = [
  { id: 'active', label: 'Active Queue' },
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
  const [filter, setFilter] = useState<'active' | OrderStatus>('active');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const cur = settings.currencySymbol;

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (filter === 'active') {
        return o.status !== 'completed' && o.status !== 'cancelled';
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
      setError(err instanceof Error ? err.message : 'Unable to confirm payment.');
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
    <div className="space-y-8 pb-24 md:pb-16">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-zinc-950">
            Kitchen &amp; Floor Operations
          </h1>
          <p className="text-xs sm:text-sm text-zinc-500 mt-1">
            Live order queue, table status management, and payment confirmation
          </p>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {STATUS_FILTERS.map((f) => {
            const count =
              f.id === 'active'
                ? orders.filter((o) => o.status !== 'completed' && o.status !== 'cancelled').length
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
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-xs rounded-2xl px-4 py-3">
          {error}
        </div>
      )}

      {filteredOrders.length === 0 ? (
        <div className="bg-[#F5F5F7] rounded-3xl p-12 text-center space-y-2">
          <ChefHat className="w-8 h-8 text-zinc-400 mx-auto" />
          <p className="text-sm font-bold text-zinc-800">No orders in this queue</p>
          <p className="text-xs text-zinc-500">
            New customer orders appear here automatically in real time.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {filteredOrders.map((order) => {
            const transition = NEXT_STATUS[order.status];
            const isBusy = busyId === order.id;

            return (
              <div
                key={order.id}
                className="bg-white border border-zinc-200/80 rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold text-zinc-950">
                          {order.orderNumber}
                        </span>
                        <span className="text-xs text-zinc-400">·</span>
                        <span className="text-xs font-semibold text-zinc-800">
                          {order.orderType === 'dine-in'
                            ? order.tableNumber || 'Table'
                            : 'Takeaway'}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        {order.customerName}
                        {order.customerPhone ? ` · ${order.customerPhone}` : ''} ·{' '}
                        {formatTimestamp(order.createdAt)}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-semibold px-3 py-1 rounded-full capitalize whitespace-nowrap ${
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
                      <span className="text-zinc-500">Bill: </span>
                      <span className="font-mono font-bold text-zinc-950 tabular-nums">
                        {formatMoney(order.totalAmount, cur)}
                      </span>
                    </div>
                    <span
                      className={`font-semibold ${
                        order.paymentStatus === 'paid'
                          ? 'text-[#22A447]'
                          : order.paymentStatus === 'awaiting_verification'
                            ? 'text-[#FF5A1F]'
                            : 'text-zinc-600'
                      }`}
                    >
                      {order.paymentStatus === 'paid'
                        ? `Paid (${order.paymentMethod.toUpperCase()})`
                        : order.paymentStatus === 'awaiting_verification'
                          ? `Verify ${order.paymentMethod.toUpperCase()}`
                          : `Due · ${order.paymentMethod}`}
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
                        className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-[#22A447] bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-full cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Confirm Paid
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

      <section className="space-y-4 pt-6 border-t border-zinc-100">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-zinc-950">Dining Room Tables</h2>
          <span className="text-xs text-zinc-500">Tap table to cycle status</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {tables.map((table) => (
            <button
              key={table.id}
              type="button"
              onClick={() => handleCycleTable(table)}
              className="min-h-[88px] bg-white border border-zinc-200/80 hover:border-[#FF5A1F] rounded-2xl p-4 text-left space-y-1.5 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-sm text-zinc-950">
                  {table.tableNumber}
                </span>
                <RefreshCw className="w-3.5 h-3.5 text-zinc-400" />
              </div>
              <p className="text-xs text-zinc-500">
                {table.zone} · {table.capacity} seats
              </p>
              <p
                className={`text-xs font-bold capitalize ${
                  table.status === 'available'
                    ? 'text-[#22A447]'
                    : table.status === 'occupied'
                      ? 'text-[#FF5A1F]'
                      : table.status === 'reserved'
                        ? 'text-zinc-900'
                        : 'text-zinc-500'
                }`}
              >
                {table.status}
              </p>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
