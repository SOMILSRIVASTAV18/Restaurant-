import React, { useEffect, useState } from 'react';
import { Check, QrCode, Save } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { FIELD_LIMITS, RestaurantSettings } from '../types';
import { saveSettings } from '../services/firestoreService';
import { buildUpiUri } from '../utils/billing';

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

  return (
    <div className="space-y-8 pb-16">
      <div>
        <h1 className="font-display text-3xl font-semibold text-zinc-950">
          Restaurant Settings &amp; UPI Setup
        </h1>
        <p className="text-sm text-zinc-500 mt-1">
          Changes here update the website storefront, printed receipts, and customer UPI payment codes in real time
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-8 bg-white border border-zinc-200 rounded-xl p-6 sm:p-8 space-y-6"
        >
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-zinc-900 border-b border-zinc-200 pb-2">
              Brand &amp; Details
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Restaurant Name
                </label>
                <input
                  required
                  type="text"
                  value={form.restaurantName}
                  onChange={(e) => setForm({ ...form, restaurantName: e.target.value })}
                  maxLength={FIELD_LIMITS.restaurantNameMax}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Tagline
                </label>
                <input
                  type="text"
                  value={form.tagline}
                  onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                  maxLength={FIELD_LIMITS.taglineMax}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                About / Storefront Description
              </label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                maxLength={FIELD_LIMITS.descriptionMax}
                className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Opening Hours
              </label>
              <input
                type="text"
                value={form.openingHours}
                onChange={(e) => setForm({ ...form, openingHours: e.target.value })}
                maxLength={120}
                className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-base font-semibold text-zinc-900 border-b border-zinc-200 pb-2">
              Address &amp; Contact Details
            </h2>
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Street Address
              </label>
              <input
                required
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                maxLength={FIELD_LIMITS.addressMax}
                className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Contact Phone
                </label>
                <input
                  required
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  maxLength={FIELD_LIMITS.phoneMax}
                  className="w-full px-3 py-2 text-sm font-mono border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Contact Email
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  maxLength={FIELD_LIMITS.emailMax}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-base font-semibold text-zinc-900 border-b border-zinc-200 pb-2">
              UPI Payment &amp; Billing Configuration
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Merchant UPI ID (VPA)
                </label>
                <input
                  type="text"
                  value={form.upiId}
                  onChange={(e) => setForm({ ...form, upiId: e.target.value })}
                  placeholder="merchant@okaxis"
                  maxLength={FIELD_LIMITS.upiIdMax}
                  className="w-full px-3 py-2 text-sm font-mono border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  UPI Payee / Account Name
                </label>
                <input
                  type="text"
                  value={form.upiPayeeName}
                  onChange={(e) => setForm({ ...form, upiPayeeName: e.target.value })}
                  maxLength={FIELD_LIMITS.restaurantNameMax}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Currency
                </label>
                <select
                  value={form.currencySymbol}
                  onChange={(e) => setForm({ ...form, currencySymbol: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg bg-white"
                >
                  <option value="₹">INR (₹)</option>
                  <option value="$">USD ($)</option>
                  <option value="€">EUR (€)</option>
                  <option value="£">GBP (£)</option>
                </select>
              </div>
              <div className="px-3.5 py-2.5 bg-zinc-50 border border-zinc-200 rounded-lg text-xs text-zinc-600">
                All menu item prices are tax-inclusive. No additional tax or service charge is added at checkout.
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Receipt Footer Note
              </label>
              <input
                type="text"
                value={form.receiptFooter}
                onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
                maxLength={240}
                className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
              />
            </div>
          </div>

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          {saved && (
            <div className="flex items-center gap-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
              <Check className="w-4 h-4" />
              Settings saved and synced across storefront, receipts, and UPI QR codes.
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#FF5A1F] hover:bg-[#E84D14] disabled:opacity-50 rounded-full transition-colors cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Restaurant Settings'}
            </button>
          </div>
        </form>

        {/* Live UPI & Receipt Preview */}
        <aside className="lg:col-span-4 bg-white border border-zinc-200 rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
            <QrCode className="w-4 h-4 text-[#FF5A1F]" />
            Live Receipt &amp; UPI Preview
          </div>

          <div className="border border-dashed border-zinc-300 rounded-lg p-5 font-mono text-xs text-center space-y-2 bg-zinc-50">
            <p className="font-display text-lg font-bold text-zinc-950">
              {form.restaurantName || 'Restaurant Name'}
            </p>
            <p className="text-[11px] text-zinc-600">{form.address}</p>
            <p className="text-[11px] text-zinc-600">{form.phone}</p>

            {previewUpiUri ? (
              <div className="pt-3 flex flex-col items-center">
                <div className="bg-white p-2.5 rounded-lg border border-zinc-200">
                  <QRCodeSVG value={previewUpiUri} size={116} level="M" />
                </div>
                <p className="text-[11px] text-zinc-700 mt-2 font-medium">{form.upiId}</p>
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
