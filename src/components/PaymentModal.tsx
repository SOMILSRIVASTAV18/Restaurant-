import React, { useState } from 'react';
import {
  BadgeCheck,
  Check,
  ChevronLeft,
  Clock,
  Copy,
  ExternalLink,
  QrCode,
  ShieldCheck,
  Store,
  Utensils,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Order, PaymentMethod, RestaurantSettings } from '../types';
import { updateOrderPaymentByCustomer } from '../services/firestoreService';
import { buildUpiUri, formatMoney } from '../utils/billing';

interface PaymentModalProps {
  order: Order;
  settings: RestaurantSettings;
  onClose: () => void;
  onOpenReceipt?: (order: Order) => void;
  onSuccess: (message: string) => void;
}

export function PaymentModal({
  order,
  settings,
  onClose,
  onOpenReceipt,
  onSuccess,
}: PaymentModalProps) {
  const [method, setMethod] = useState<PaymentMethod>(
    order.paymentMethod === 'card'
      ? 'upi'
      : order.orderType === 'takeaway' && order.paymentMethod === 'table'
        ? 'upi'
        : order.paymentMethod || 'upi'
  );
  const [copiedId, setCopiedId] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [saving, setSaving] = useState(false);
  const [localConfirmedNonUpi, setLocalConfirmedNonUpi] = useState(false);
  const [changeMethodRequested, setChangeMethodRequested] = useState(false);
  const [error, setError] = useState('');

  const cur = settings.currencySymbol;
  const upiUri = settings.upiId
    ? buildUpiUri({
        upiId: settings.upiId,
        payeeName: settings.upiPayeeName || settings.restaurantName,
        amount: order.totalAmount,
        orderNumber: order.orderNumber,
        orderId: order.id,
      })
    : '';

  const isPaidVerified = order.paymentStatus === 'paid';
  const isUpiAwaitingVerification =
    !changeMethodRequested &&
    order.paymentMethod === 'upi' &&
    order.paymentStatus === 'awaiting_verification';

  const handleCopyUpi = () => {
    if (!settings.upiId) return;
    navigator.clipboard.writeText(settings.upiId);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
  };

  const handleCopyLink = () => {
    if (!upiUri) return;
    navigator.clipboard.writeText(upiUri);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (method === 'upi' && !settings.upiId) {
      setError('Restaurant UPI ID is not configured yet. Choose Pay at Counter or Table.');
      return;
    }

    setSaving(true);
    try {
      const paymentStatus = method === 'upi' ? 'awaiting_verification' : 'pending';
      const ref =
        method === 'upi'
          ? `UPI-${order.orderNumber}`
          : method === 'counter'
            ? 'PAY-AT-COUNTER'
            : 'PAY-AT-TABLE';

      await updateOrderPaymentByCustomer(order.id, method, paymentStatus, ref);
      setChangeMethodRequested(false);
      if (method === 'upi') {
        onSuccess(`Order ${order.orderNumber} placed — UPI verification pending.`);
      } else {
        setLocalConfirmedNonUpi(true);
        onSuccess(`Set to ${method === 'counter' ? 'Pay at Counter' : 'Pay at Table'}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update payment option.');
    } finally {
      setSaving(false);
    }
  };

  const headerTitle = isPaidVerified
    ? 'Payment Verified'
    : isUpiAwaitingVerification
      ? 'Order Placed'
      : localConfirmedNonUpi
        ? 'Order Confirmed'
        : 'Payment Methods';

  return (
    <div
      className="fixed inset-0 z-50 bg-zinc-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Payment Methods for ${order.orderNumber}`}
    >
      <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-md w-full overflow-hidden max-h-[92vh] flex flex-col">
        {/* Top Bar */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-100">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back"
            className="w-10 h-10 rounded-full border border-zinc-200 flex items-center justify-center text-zinc-900 hover:bg-zinc-50 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h3 className="text-base font-bold text-zinc-950">{headerTitle}</h3>
          <span className="w-10" />
        </div>

        {/* SCREEN 1: PAYMENT VERIFIED (Only after Staff/Owner verifies payment -> paymentStatus === 'paid') */}
        {isPaidVerified ? (
          <div className="p-7 text-center space-y-6">
            <div className="w-24 h-24 rounded-full bg-emerald-50 border border-emerald-200 mx-auto flex items-center justify-center">
              <BadgeCheck className="w-14 h-14 text-[#22A447]" />
            </div>

            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-[#22A447] text-[11px] font-bold">
                <ShieldCheck className="w-3.5 h-3.5" />
                Payment Verified
              </span>
              <h4 className="text-xl font-bold text-zinc-950">Payment Verified!</h4>
              <p className="text-xs text-zinc-500">
                Your payment for order{' '}
                <span className="font-mono font-semibold text-zinc-800">{order.orderNumber}</span>{' '}
                ({formatMoney(order.totalAmount, cur)}) has been verified.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[#F5F5F7] text-xs space-y-1.5 text-left">
              <div className="flex justify-between">
                <span className="text-zinc-500">Order ID</span>
                <span className="font-mono font-bold text-zinc-950">{order.orderNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Method</span>
                <span className="font-semibold text-zinc-900 uppercase">
                  {order.paymentMethod}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Amount Paid</span>
                <span className="font-mono font-bold text-[#22A447] tabular-nums">
                  {formatMoney(order.totalAmount, cur)}
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              {onOpenReceipt && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenReceipt(order);
                  }}
                  className="w-full h-12 rounded-full bg-[#FF5A1F] hover:bg-[#E84D14] text-white text-sm font-semibold cursor-pointer"
                >
                  View E-Receipt
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="w-full h-12 rounded-full bg-[#F5F5F7] hover:bg-zinc-200 text-zinc-900 text-sm font-semibold cursor-pointer"
              >
                Track Order
              </button>
            </div>
          </div>
        ) : isUpiAwaitingVerification ? (
          /* SCREEN 2: UPI ORDER SUCCESSFUL + PAYMENT VERIFICATION PENDING */
          <div className="p-7 text-center space-y-6">
            <div className="w-24 h-24 rounded-full bg-orange-50 border border-orange-200 mx-auto flex items-center justify-center">
              <Clock className="w-12 h-12 text-[#FF5A1F]" />
            </div>

            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 border border-orange-200 text-[#FF5A1F] text-[11px] font-bold">
                <Clock className="w-3.5 h-3.5" />
                Payment Verification Pending
              </span>
              <h4 className="text-xl font-bold text-zinc-950">Order Successful!</h4>
              <p className="text-xs text-zinc-500 leading-relaxed max-w-xs mx-auto">
                Order <span className="font-mono font-semibold text-zinc-800">{order.orderNumber}</span>{' '}
                ({formatMoney(order.totalAmount, cur)}) has been sent to the kitchen. This screen updates automatically once our staff verifies your UPI payment.
              </p>
            </div>

            <div className="space-y-2.5">
              {onOpenReceipt && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenReceipt(order);
                  }}
                  className="w-full h-12 rounded-full bg-[#FF5A1F] hover:bg-[#E84D14] text-white text-sm font-semibold cursor-pointer"
                >
                  View E-Receipt
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="w-full h-12 rounded-full bg-[#F5F5F7] hover:bg-zinc-200 text-zinc-900 text-sm font-semibold cursor-pointer"
              >
                Track Order
              </button>
              <button
                type="button"
                onClick={() => setChangeMethodRequested(true)}
                className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 pt-1 cursor-pointer"
              >
                Switch Payment Method
              </button>
            </div>
          </div>
        ) : localConfirmedNonUpi ? (
          /* SCREEN 3: PAY AT TABLE / COUNTER ORDER CONFIRMED */
          <div className="p-7 text-center space-y-6">
            <div className="w-24 h-24 rounded-full bg-orange-50 mx-auto flex items-center justify-center">
              <BadgeCheck className="w-14 h-14 text-[#FF5A1F]" />
            </div>
            <div className="space-y-1.5">
              <h4 className="text-xl font-bold text-zinc-950">Order Confirmed!</h4>
              <p className="text-xs text-zinc-500">
                Order <span className="font-mono font-semibold">{order.orderNumber}</span> ·{' '}
                {formatMoney(order.totalAmount, cur)} (
                {method === 'table' ? 'Pay at Table' : 'Pay at Counter'})
              </p>
            </div>

            <div className="space-y-2.5 pt-1">
              {onOpenReceipt && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenReceipt(order);
                  }}
                  className="w-full h-12 rounded-full bg-[#FF5A1F] hover:bg-[#E84D14] text-white text-sm font-semibold cursor-pointer"
                >
                  View E-Receipt
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="w-full h-12 rounded-full bg-[#F5F5F7] hover:bg-zinc-200 text-zinc-900 text-sm font-semibold cursor-pointer"
              >
                Track Order
              </button>
            </div>
          </div>
        ) : (
          /* SCREEN 4: CHOOSE / COMPLETE PAYMENT */
          <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
            <div className="flex items-center justify-between px-4 py-3 rounded-2xl bg-[#F5F5F7] text-xs">
              <span className="text-zinc-600 font-medium">Order {order.orderNumber}</span>
              <span className="font-mono text-sm font-bold text-zinc-950 tabular-nums">
                {formatMoney(order.totalAmount, cur)}
              </span>
            </div>

            <div className="space-y-2.5">
              {[
                {
                  id: 'upi' as PaymentMethod,
                  label: 'UPI Payment Link / QR',
                  sub: 'Pay directly in any UPI app',
                  icon: QrCode,
                },
                ...(order.orderType === 'dine-in'
                  ? [
                      {
                        id: 'table' as PaymentMethod,
                        label: 'Pay at Table',
                        sub: 'Settle bill at your table',
                        icon: Utensils,
                      },
                    ]
                  : []),
                {
                  id: 'counter' as PaymentMethod,
                  label: 'Pay at Counter',
                  sub: 'Pay at the cashier desk',
                  icon: Store,
                },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = method === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setMethod(opt.id);
                      setError('');
                    }}
                    className={`w-full min-h-[56px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[#FF5A1F] bg-orange-50/40'
                        : 'border-zinc-200/80 bg-white hover:border-zinc-300'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className="w-5 h-5 text-zinc-700 shrink-0" />
                      <div>
                        <p className="text-sm font-semibold text-zinc-950">{opt.label}</p>
                        <p className="text-[11px] text-zinc-500">{opt.sub}</p>
                      </div>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        active ? 'border-[#FF5A1F]' : 'border-zinc-300'
                      }`}
                    >
                      {active && <span className="w-2.5 h-2.5 rounded-full bg-[#FF5A1F]" />}
                    </span>
                  </button>
                );
              })}
            </div>

            {method === 'upi' && (
              <div className="border border-zinc-200/80 rounded-2xl p-4 bg-[#F5F5F7] space-y-3">
                {settings.upiId ? (
                  <div className="flex flex-col items-center gap-3 text-center">
                    <div className="bg-white p-3 rounded-2xl border border-zinc-200">
                      <QRCodeSVG value={upiUri} size={140} level="M" />
                    </div>
                    <p className="text-xs text-zinc-600">
                      Order ID <span className="font-mono font-bold">{order.orderNumber}</span> is
                      linked in this UPI payment.
                    </p>

                    <a
                      href={upiUri}
                      className="w-full h-11 rounded-full inline-flex items-center justify-center gap-2 px-4 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800"
                    >
                      <ExternalLink className="w-4 h-4" />
                      Open UPI App ({formatMoney(order.totalAmount, cur)})
                    </a>

                    <div className="flex items-center justify-center gap-2 flex-wrap">
                      <code className="text-[11px] font-mono bg-white px-3 py-1.5 rounded-full border border-zinc-200 text-zinc-900">
                        {settings.upiId}
                      </code>
                      <button
                        type="button"
                        onClick={handleCopyUpi}
                        className="p-2 text-zinc-600 hover:text-zinc-900 bg-white border border-zinc-200 rounded-full cursor-pointer"
                        title="Copy UPI ID"
                      >
                        {copiedId ? (
                          <Check className="w-3.5 h-3.5 text-[#22A447]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyLink}
                        className="px-3 py-1.5 text-[11px] font-semibold bg-white border border-zinc-200 rounded-full cursor-pointer"
                      >
                        {copiedLink ? 'Link Copied' : 'Copy Link'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-amber-800">
                    UPI ID is not yet configured in Restaurant Settings. Choose Pay at Table or
                    Counter.
                  </p>
                )}
              </div>
            )}

            {(method === 'table' || method === 'counter') && (
              <div className="rounded-2xl p-4 bg-[#F5F5F7] text-xs text-zinc-700 leading-relaxed">
                {method === 'table'
                  ? 'Your server will bring the bill / payment terminal directly to your table.'
                  : 'Please pay at the front counter when picking up your order or leaving.'}
              </div>
            )}

            {error && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-2xl px-3.5 py-2.5">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full h-12 rounded-full text-sm font-semibold text-white bg-[#FF5A1F] hover:bg-[#E84D14] disabled:opacity-50 cursor-pointer"
            >
              {saving
                ? 'Saving...'
                : method === 'upi'
                  ? "I've Paid via UPI"
                  : 'Confirm Payment Option'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
