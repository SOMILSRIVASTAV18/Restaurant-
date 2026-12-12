import { useState } from 'react';
import { Check, ChevronLeft, Copy, Download, Printer } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Order, RestaurantSettings } from '../types';
import { buildUpiUri, formatMoney, formatTimestamp } from '../utils/billing';

interface ReceiptModalProps {
  order: Order;
  settings: RestaurantSettings;
  onClose: () => void;
}

const PAYMENT_METHOD_LABELS: Record<Order['paymentMethod'], string> = {
  upi: 'UPI Instant Pay',
  card: 'Card Payment',
  counter: 'Pay at Counter',
  table: 'Pay at Table',
};

const PAYMENT_STATUS_LABELS: Record<Order['paymentStatus'], string> = {
  paid: 'PAID',
  awaiting_verification: 'SUBMITTED (VERIFYING)',
  pending: 'PAYMENT DUE',
};

function BarcodeStrip({ seed }: { seed: string }) {
  const chars = seed.split('');
  const bars: { x: number; w: number }[] = [];
  let cursor = 4;
  for (let i = 0; i < 36; i++) {
    const code = chars[i % chars.length].charCodeAt(0);
    const width = ((code + i) % 3) + 1.5;
    const gap = ((code + i * 2) % 2) + 2;
    bars.push({ x: cursor, w: width });
    cursor += width + gap;
  }

  return (
    <svg
      viewBox={`0 0 ${cursor + 4} 46`}
      className="w-full max-w-[260px] h-11 mx-auto text-zinc-950"
      aria-hidden="true"
    >
      {bars.map((b, idx) => (
        <rect key={idx} x={b.x} y={0} width={b.w} height={46} fill="currentColor" rx={0.5} />
      ))}
    </svg>
  );
}

export function ReceiptModal({ order, settings, onClose }: ReceiptModalProps) {
  const [copiedOrder, setCopiedOrder] = useState(false);
  const cur = settings.currencySymbol;
  const showQr =
    Boolean(settings.upiId) && order.paymentStatus !== 'paid' && order.status !== 'cancelled';
  const upiUri = settings.upiId
    ? buildUpiUri({
        upiId: settings.upiId,
        payeeName: settings.upiPayeeName || settings.restaurantName,
        amount: order.totalAmount,
        orderNumber: order.orderNumber,
        orderId: order.id,
      })
    : '';

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadTxt = () => {
    const lines = [
      '========================================',
      settings.restaurantName.toUpperCase(),
      settings.address,
      `Tel: ${settings.phone}`,
      '----------------------------------------',
      `Order: ${order.orderNumber}`,
      `Date : ${formatTimestamp(order.createdAt)}`,
      `Type : ${order.orderType === 'dine-in' ? `Dine-In (${order.tableNumber || 'Table'})` : 'Takeaway'}`,
      `Guest: ${order.customerName}`,
      '----------------------------------------',
      ...order.items.flatMap((it) => [
        `${it.quantity}x ${it.name.padEnd(22, ' ').slice(0, 22)} ${formatMoney(it.lineTotal, cur)}`,
        ...(it.customizations && it.customizations.length > 0
          ? [`   + ${it.customizations.join(', ')}`]
          : []),
      ]),
      '----------------------------------------',
      `Subtotal      : ${formatMoney(order.subtotal, cur)}`,
      ...(order.discountAmount > 0
        ? [`Discount (${order.offerCode || 'Promo'}): -${formatMoney(order.discountAmount, cur)}`]
        : []),
      `GRAND TOTAL   : ${formatMoney(order.totalAmount, cur)} (Tax Incl.)`,
      '----------------------------------------',
      `Method : ${PAYMENT_METHOD_LABELS[order.paymentMethod]}`,
      `Status : ${PAYMENT_STATUS_LABELS[order.paymentStatus]}`,
      ...(order.paymentRef ? [`Ref ID : ${order.paymentRef}`] : []),
      ...(settings.upiId ? [`UPI ID : ${settings.upiId}`] : []),
      '========================================',
      settings.receiptFooter || 'Thank you for dining with us.',
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `receipt-${order.orderNumber}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-zinc-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`E-Receipt for ${order.orderNumber}`}
    >
      <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-md w-full overflow-hidden my-auto max-h-[94vh] flex flex-col">
        {/* Top Bar matching image_027a9dc1 */}
        <div className="no-print flex items-center justify-between px-5 py-4 border-b border-zinc-100">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back"
            className="w-10 h-10 rounded-full border border-zinc-200 flex items-center justify-center text-zinc-900 hover:bg-zinc-50 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="text-base font-bold text-zinc-950">E-Receipt</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleDownloadTxt}
              aria-label="Download TXT receipt"
              className="w-10 h-10 rounded-full border border-zinc-200 flex items-center justify-center text-zinc-800 hover:bg-zinc-50 cursor-pointer"
            >
              <Download className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handlePrint}
              aria-label="Print receipt"
              className="w-10 h-10 rounded-full bg-[#FF5A1F] text-white flex items-center justify-center hover:bg-[#E84D14] cursor-pointer"
            >
              <Printer className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div id="printable-receipt" className="p-5 overflow-y-auto space-y-4 bg-white text-zinc-900">
          {/* Barcode & Logo Header */}
          <div className="text-center space-y-1 pb-2">
            {settings.logoUrl && (
              <div className="w-12 h-12 mx-auto mb-2 rounded-xl overflow-hidden bg-white border border-zinc-200 p-1 flex items-center justify-center">
                <img
                  src={settings.logoUrl}
                  alt={settings.restaurantName}
                  className="w-full h-full object-contain"
                />
              </div>
            )}
            <BarcodeStrip seed={order.orderNumber} />
            <p className="text-sm font-bold text-zinc-950 pt-1">{settings.restaurantName}</p>
            <p className="text-[11px] text-zinc-500">
              {settings.address} · {settings.phone}
            </p>
          </div>

          {/* Itemized Cards matching image_027a9dc1 */}
          <div className="space-y-2.5">
            {order.items.map((item, idx) => (
              <div
                key={`${item.menuItemId}_${idx}`}
                className="p-3.5 rounded-2xl border border-zinc-200/80 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-zinc-950">{item.name}</p>
                    <p className="text-[11px] text-zinc-500 tabular-nums">
                      Qty: {item.quantity} · {formatMoney(item.unitPrice, cur)} each
                    </p>
                  </div>
                  <p className="text-sm font-mono font-bold text-zinc-950 tabular-nums">
                    {formatMoney(item.lineTotal, cur)}
                  </p>
                </div>
                {item.customizations && item.customizations.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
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
              </div>
            ))}
          </div>

          {/* Order Details 2-col card matching image_027a9dc1 */}
          <div className="space-y-2">
            <h4 className="text-sm font-bold text-zinc-950">Order Details</h4>
            <div className="p-4 rounded-2xl border border-zinc-200/80 grid grid-cols-2 gap-y-3 gap-x-4 text-xs">
              <div>
                <p className="text-[11px] text-zinc-500">Order ID</p>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="font-mono font-bold text-zinc-950">#{order.orderNumber}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(order.orderNumber);
                      setCopiedOrder(true);
                      setTimeout(() => setCopiedOrder(false), 1500);
                    }}
                    className="no-print text-zinc-400 hover:text-zinc-800 cursor-pointer"
                    aria-label="Copy Order ID"
                  >
                    {copiedOrder ? (
                      <Check className="w-3 h-3 text-[#22A447]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <p className="text-[11px] text-zinc-500">Customer Name</p>
                <p className="font-semibold text-zinc-950 mt-0.5 truncate">{order.customerName}</p>
              </div>

              <div>
                <p className="text-[11px] text-zinc-500">Service</p>
                <p className="font-semibold text-zinc-950 mt-0.5">
                  {order.orderType === 'dine-in'
                    ? `Table ${order.tableNumber || ''}`
                    : 'Takeaway'}
                </p>
              </div>

              <div>
                <p className="text-[11px] text-zinc-500">Date</p>
                <p className="font-medium text-zinc-900 mt-0.5">
                  {formatTimestamp(order.createdAt)}
                </p>
              </div>

              <div>
                <p className="text-[11px] text-zinc-500">Payment Method</p>
                <p className="font-semibold text-zinc-950 mt-0.5">
                  {PAYMENT_METHOD_LABELS[order.paymentMethod]}
                </p>
              </div>

              <div>
                <p className="text-[11px] text-zinc-500">Payment Status</p>
                <p className="font-bold text-zinc-950 mt-0.5">
                  {PAYMENT_STATUS_LABELS[order.paymentStatus]}
                </p>
              </div>
            </div>
          </div>

          {/* Totals */}
          <div className="p-4 rounded-2xl bg-[#F5F5F7] space-y-1.5 text-xs">
            <div className="flex justify-between text-zinc-600">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums">{formatMoney(order.subtotal, cur)}</span>
            </div>
            {order.discountAmount > 0 && (
              <div className="flex justify-between text-[#22A447] font-semibold">
                <span>Promo ({order.offerCode || 'Discount'})</span>
                <span className="font-mono tabular-nums">
                  -{formatMoney(order.discountAmount, cur)}
                </span>
              </div>
            )}
            <div className="flex justify-between text-sm font-bold text-zinc-950 pt-2 border-t border-zinc-200">
              <span>Total (Tax Incl.)</span>
              <span className="font-mono tabular-nums">{formatMoney(order.totalAmount, cur)}</span>
            </div>
          </div>

          {showQr && upiUri && (
            <div className="pt-2 flex flex-col items-center text-center">
              <QRCodeSVG value={upiUri} size={108} level="M" />
              <p className="text-[10px] text-zinc-500 mt-1.5">
                Scan to Pay · Order {order.orderNumber}
              </p>
            </div>
          )}

          <p className="text-center text-[11px] text-zinc-500 pt-2">
            {settings.receiptFooter || 'Thank you for dining with us.'}
          </p>
        </div>
      </div>
    </div>
  );
}
