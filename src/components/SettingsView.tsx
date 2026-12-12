import React, { useEffect, useState } from 'react';
import { Check, QrCode, Save, Store, Truck, Utensils } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { FIELD_LIMITS, RestaurantSettings } from '../types';
import { saveSettings } from '../services/firestoreService';
import { buildUpiUri } from '../utils/billing';
import { DishImageUploader } from './DishImageUploader';

interface SettingsViewProps {
  settings: RestaurantSettings;
}

export function SettingsView({ settings }: SettingsViewProps) {
  const [form, setForm] = useState<RestaurantSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaved(false);

    if (!form.restaurantName.trim() || !form.address.trim() || !form.phone.trim()) {
      setError('Restaurant name, address, and contact phone are required.');
      return;
    }

    setSaving(true);
    try {
      await saveSettings(form);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save restaurant settings.');
    } finally {
      setSaving(false);
    }
  };

  const previewUpiUri = form.upiId
    ? buildUpiUri({
        upiId: form.upiId,
        payeeName: form.upiPayeeName || form.restaurantName,
        amount: 500,
        orderNumber: 'PREVIEW',
      })
    : '';

  const inputClass =
    'w-full h-11 px-3.5 text-sm bg-[#F5F5F7] border border-transparent focus:bg-white focus:border-[#FF5A1F] rounded-2xl focus:outline-none transition-colors';

  return (
    <div className="space-y-6 pb-24 md:pb-16">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF5A1F]">
          Owner Configuration
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold text-zinc-950 tracking-tight mt-0.5">
          Restaurant Settings &amp; UPI
        </h1>
        <p className="text-xs sm:text-sm text-zinc-500 mt-1">
          Changes here sync live across menus, printed receipts, and customer UPI payment codes
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-8 bg-white border border-zinc-200/80 rounded-3xl p-5 sm:p-7 space-y-6 shadow-2xs"
        >
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-zinc-950 border-b border-zinc-100 pb-2.5">
              Brand &amp; Details
            </h2>

            <DishImageUploader
              imageKey={form.logoUrl || ''}
              dishName={form.restaurantName || 'Restaurant Logo'}
              category="Logo"
              label="Restaurant Logo (Upload or Camera Capture)"
              hidePresets
              allowClear
              preservePng
              previewShape="square"
              onChange={(nextLogo) => setForm({ ...form, logoUrl: nextLogo })}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Restaurant Name
                </label>
                <input
                  required
                  type="text"
                  value={form.restaurantName}
                  onChange={(e) => setForm({ ...form, restaurantName: e.target.value })}
                  maxLength={FIELD_LIMITS.restaurantNameMax}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">Tagline</label>
                <input
                  type="text"
                  value={form.tagline}
                  onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                  maxLength={FIELD_LIMITS.taglineMax}
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                About / Description
              </label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                maxLength={FIELD_LIMITS.descriptionMax}
                className="w-full p-3.5 text-sm bg-[#F5F5F7] border border-transparent focus:bg-white focus:border-[#FF5A1F] rounded-2xl focus:outline-none transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                Opening Hours
              </label>
              <input
                type="text"
                value={form.openingHours}
                onChange={(e) => setForm({ ...form, openingHours: e.target.value })}
                maxLength={120}
                className={inputClass}
              />
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-sm font-bold text-zinc-950 border-b border-zinc-100 pb-2.5">
              Address &amp; Contact
            </h2>
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                Street Address
              </label>
              <input
                required
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                maxLength={FIELD_LIMITS.addressMax}
                className={inputClass}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Contact Phone
                </label>
                <input
                  required
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  maxLength={FIELD_LIMITS.phoneMax}
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Contact Email
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  maxLength={FIELD_LIMITS.emailMax}
                  className={inputClass}
                />
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-2.5">
              <h2 className="text-sm font-bold text-zinc-950">Order Channels &amp; Delivery</h2>
              <span className="text-[11px] font-medium text-zinc-500">
                Active:{' '}
                {[
                  'Dine-In',
                  form.pickupEnabled !== false ? 'Pickup' : null,
                  form.deliveryEnabled !== false ? 'Delivery' : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-[#F5F5F7]">
              <div className="flex items-start gap-3">
                <span className="w-9 h-9 rounded-full bg-white flex items-center justify-center shrink-0 mt-0.5">
                  <Utensils className="w-4 h-4 text-[#FF5A1F]" />
                </span>
                <div className="space-y-0.5">
                  <p className="text-sm font-bold text-zinc-950">Dine-In (Table QR &amp; Code)</p>
                  <p className="text-xs text-zinc-500">
                    Customers scan a table QR or enter a table code to order at their table.
                  </p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-emerald-50 text-[#22A447] text-[11px] font-bold shrink-0">
                Always On
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label
                className={`flex items-start justify-between gap-3 p-4 rounded-2xl border transition-colors cursor-pointer ${
                  form.pickupEnabled !== false
                    ? 'bg-orange-50/40 border-[#FF5A1F]/40'
                    : 'bg-[#F5F5F7] border-transparent hover:bg-zinc-200/60'
                }`}
              >
                <div className="flex items-start gap-3">
                  <span className="w-9 h-9 rounded-full bg-white flex items-center justify-center shrink-0 mt-0.5">
                    <Store className="w-4 h-4 text-[#FF5A1F]" />
                  </span>
                  <div className="space-y-0.5">
                    <p className="text-sm font-bold text-zinc-950">Pickup / Takeaway</p>
                    <p className="text-xs text-zinc-500">
                      Order ahead and collect from the front counter.
                    </p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={form.pickupEnabled !== false}
                  onChange={(e) => setForm({ ...form, pickupEnabled: e.target.checked })}
                  className="mt-1 w-5 h-5 accent-[#FF5A1F] rounded cursor-pointer shrink-0"
                />
              </label>

              <label
                className={`flex items-start justify-between gap-3 p-4 rounded-2xl border transition-colors cursor-pointer ${
                  form.deliveryEnabled !== false
                    ? 'bg-orange-50/40 border-[#FF5A1F]/40'
                    : 'bg-[#F5F5F7] border-transparent hover:bg-zinc-200/60'
                }`}
              >
                <div className="flex items-start gap-3">
                  <span className="w-9 h-9 rounded-full bg-white flex items-center justify-center shrink-0 mt-0.5">
                    <Truck className="w-4 h-4 text-[#FF5A1F]" />
                  </span>
                  <div className="space-y-0.5">
                    <p className="text-sm font-bold text-zinc-950">Delivery</p>
                    <p className="text-xs text-zinc-500">
                      Allow customers to place delivery orders.
                    </p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={form.deliveryEnabled !== false}
                  onChange={(e) => setForm({ ...form, deliveryEnabled: e.target.checked })}
                  className="mt-1 w-5 h-5 accent-[#FF5A1F] rounded cursor-pointer shrink-0"
                />
              </label>
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-sm font-bold text-zinc-950 border-b border-zinc-100 pb-2.5">
              UPI Payment &amp; Billing
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Merchant UPI ID (VPA)
                </label>
                <input
                  type="text"
                  value={form.upiId}
                  onChange={(e) => setForm({ ...form, upiId: e.target.value })}
                  placeholder="merchant@okaxis"
                  maxLength={FIELD_LIMITS.upiIdMax}
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  UPI Payee Name
                </label>
                <input
                  type="text"
                  value={form.upiPayeeName}
                  onChange={(e) => setForm({ ...form, upiPayeeName: e.target.value })}
                  maxLength={FIELD_LIMITS.restaurantNameMax}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Currency
                </label>
                <select
                  value={form.currencySymbol}
                  onChange={(e) => setForm({ ...form, currencySymbol: e.target.value })}
                  className={inputClass}
                >
                  <option value="₹">INR (₹)</option>
                  <option value="$">USD ($)</option>
                  <option value="€">EUR (€)</option>
                  <option value="£">GBP (£)</option>
                </select>
              </div>
              <div className="px-4 py-3 bg-[#F5F5F7] rounded-2xl text-xs text-zinc-600">
                All menu prices are tax-inclusive. No additional taxes are added at checkout.
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                Receipt Footer Note
              </label>
              <input
                type="text"
                value={form.receiptFooter}
                onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
                maxLength={240}
                className={inputClass}
              />
            </div>
          </div>

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-2xl px-4 py-2.5">
              {error}
            </p>
          )}

          {saved && (
            <div className="flex items-center gap-2 text-xs font-semibold text-[#22A447] bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-2.5">
              <Check className="w-4 h-4" />
              Settings saved and synced across storefront, receipts, and UPI QR codes.
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[48px] inline-flex items-center gap-2 px-7 py-3 text-sm font-semibold text-white bg-[#FF5A1F] hover:bg-[#E84D14] disabled:opacity-50 rounded-full transition-colors cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Restaurant Settings'}
            </button>
          </div>
        </form>

        {/* Live UPI & Receipt Preview */}
        <aside className="lg:col-span-4 lg:sticky lg:top-24 bg-white border border-zinc-200/80 rounded-3xl p-6 space-y-5 shadow-2xs">
          <div className="flex items-center gap-2 text-sm font-bold text-zinc-950">
            <QrCode className="w-4 h-4 text-[#FF5A1F]" />
            Live Receipt &amp; UPI Preview
          </div>

          <div className="border border-dashed border-zinc-300 rounded-2xl p-5 font-mono text-xs text-center space-y-2 bg-[#F5F5F7]">
            {form.logoUrl && (
              <img
                src={form.logoUrl}
                alt={form.restaurantName || 'Restaurant logo'}
                className="h-14 w-auto max-w-[160px] object-contain mx-auto"
              />
            )}
            <p className="text-base font-bold text-zinc-950">
              {form.restaurantName || 'Restaurant Name'}
            </p>
            <p className="text-[11px] text-zinc-600">{form.address}</p>
            <p className="text-[11px] text-zinc-600">{form.phone}</p>

            {previewUpiUri ? (
              <div className="pt-3 flex flex-col items-center">
                <div className="bg-white p-2.5 rounded-2xl border border-zinc-200">
                  <QRCodeSVG value={previewUpiUri} size={116} level="M" />
                </div>
                <p className="text-[11px] text-zinc-800 mt-2 font-semibold">{form.upiId}</p>
                <p className="text-[10px] text-zinc-500">
                  Payee: {form.upiPayeeName || form.restaurantName}
                </p>
              </div>
            ) : (
              <p className="text-[11px] text-amber-800 pt-2">
                Enter a UPI ID to enable instant QR payments.
              </p>
            )}

            <p className="text-[10px] text-zinc-500 pt-3 border-t border-zinc-200">
              {form.receiptFooter}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
