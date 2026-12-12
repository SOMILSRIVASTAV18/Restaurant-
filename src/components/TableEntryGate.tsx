import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  ChevronLeft,
  ImageUp,
  KeyRound,
  QrCode,
  Store,
  Truck,
} from 'lucide-react';
import { DiningTable, MenuItem, RestaurantSettings } from '../types';
import { formatMoney, getEffectivePrice } from '../utils/billing';
import { resolveTableByInput } from '../utils/tableCode';
import { DishVisual } from './DishVisual';
import { PWAInstallButton } from './PWAInstallButton';
import { OfflineIndicator } from './OfflineIndicator';

interface TableEntryGateProps {
  settings: RestaurantSettings;
  tables: DiningTable[];
  sharedItem?: MenuItem | null;
  initialError?: string;
  onSelectTable: (table: DiningTable) => void;
  onSelectTakeaway: () => void;
  onSelectDelivery: () => void;
  onStaffLogin: () => void;
  isStaffSignedIn: boolean;
  onOpenStaffView?: () => void;
}

export function TableEntryGate({
  settings,
  tables,
  sharedItem = null,
  initialError = '',
  onSelectTable,
  onSelectTakeaway,
  onSelectDelivery,
  onStaffLogin,
  isStaffSignedIn,
  onOpenStaffView,
}: TableEntryGateProps) {
  const [tableCode, setTableCode] = useState('');
  const [error, setError] = useState(initialError);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [cameraStarting, setCameraStarting] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pickupEnabled = settings.pickupEnabled !== false;
  const deliveryEnabled = settings.deliveryEnabled !== false;

  useEffect(() => {
    if (initialError) {
      setError(initialError);
    }
  }, [initialError]);

  const handleDecodedPayload = (raw: string) => {
    const matched = resolveTableByInput(raw, tables);
    if (!matched) {
      setScannerOpen(false);
      setError(`QR code "${raw}" does not match an active dining table.`);
      return;
    }
    setScannerOpen(false);
    setError('');
    onSelectTable(matched);
  };

  // Start / stop live camera QR scanning
  useEffect(() => {
    if (!scannerOpen) return;

    let cancelled = false;
    let stream: MediaStream | null = null;
    let timerId: number | null = null;

    const startCamera = async () => {
      setCameraError('');
      setCameraStarting(true);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraStarting(false);
        setCameraError('Camera access is not available here. Upload a QR photo or enter the table code.');
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const videoEl = videoRef.current;
        if (!videoEl) return;
        videoEl.srcObject = stream;
        await videoEl.play();
        setCameraStarting(false);

        const scanFrame = () => {
          if (cancelled) return;
          const v = videoRef.current;
          const canvas = canvasRef.current;
          if (v && canvas && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
            const width = v.videoWidth;
            const height = v.videoHeight;
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, width, height);
              const imgData = ctx.getImageData(0, 0, width, height);
              const decoded = jsQR(imgData.data, width, height, {
                inversionAttempts: 'dontInvert',
              });
              if (decoded?.data) {
                cancelled = true;
                stream?.getTracks().forEach((t) => t.stop());
                handleDecodedPayload(decoded.data);
                return;
              }
            }
          }
          timerId = window.setTimeout(scanFrame, 200);
        };

        timerId = window.setTimeout(scanFrame, 250);
      } catch {
        if (!cancelled) {
          setCameraStarting(false);
          setCameraError(
            'Camera permission denied or unavailable. You can upload a QR image below or enter your table code.'
          );
        }
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [scannerOpen, tables]);

  const handleQrImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, canvas.width, canvas.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (decoded?.data) {
          handleDecodedPayload(decoded.data);
        } else {
          setCameraError('No QR code detected in that photo. Try again or enter the table code.');
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitCode = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const matched = resolveTableByInput(tableCode, tables);
    if (!matched) {
      setError(
        pickupEnabled || deliveryEnabled
          ? 'Table code not found. Check the code on your table or select another order channel below.'
          : 'Table code not found. Check the code printed on your table.'
      );
      return;
    }
    onSelectTable(matched);
  };

  return (
    <div className="min-h-screen bg-white text-zinc-900 flex flex-col">
      {/* Compact Top Bar (No customer-facing Staff button) */}
      <header className="px-4 sm:px-6 h-14 sm:h-16 border-b border-zinc-100 flex items-center justify-between max-w-4xl w-full mx-auto">
        <div className="flex items-center gap-2.5 min-w-0">
          {settings.logoUrl && (
            <img
              src={settings.logoUrl}
              alt={settings.restaurantName}
              className="h-8 w-auto max-w-[120px] object-contain shrink-0"
            />
          )}
          <span className="text-lg font-bold tracking-tight text-zinc-950 truncate">
            {settings.restaurantName}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton restaurantName={settings.restaurantName} />
          <span className="text-[11px] font-medium text-zinc-400 hidden sm:inline">
            Order &amp; Dine
          </span>
        </div>
      </header>

      {/* Main Centered Gate (1-col mobile, 2-col split on desktop) */}
      <main className="flex-1 flex items-center justify-center px-4 py-8 lg:py-12">
        <div className="w-full max-w-md lg:max-w-5xl lg:grid lg:grid-cols-12 lg:gap-12 lg:items-center space-y-6 lg:space-y-0">
          <div className="lg:col-span-5 text-center lg:text-left space-y-3 lg:space-y-5">
            <div className="space-y-2 lg:space-y-3">
              {settings.logoUrl ? (
                <img
                  src={settings.logoUrl}
                  alt={settings.restaurantName}
                  className="h-16 lg:h-20 w-auto max-w-[180px] object-contain mx-auto lg:mx-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-full bg-orange-50 border border-orange-100 mx-auto lg:mx-0 flex items-center justify-center">
                  <QrCode className="w-8 h-8 text-[#FF5A1F]" />
                </div>
              )}
              <h1 className="text-2xl lg:text-4xl font-bold tracking-tight text-zinc-950 text-balance">
                Start Your Order
              </h1>
              <p className="text-xs lg:text-sm text-zinc-500 max-w-xs lg:max-w-md mx-auto lg:mx-0 leading-relaxed">
                {pickupEnabled && deliveryEnabled
                  ? 'Scan your dining table QR or enter your table code to dine in, or choose pickup or delivery.'
                  : pickupEnabled
                    ? 'Scan your dining table QR or enter your table code to dine in, or order for pickup.'
                    : deliveryEnabled
                      ? 'Scan your dining table QR or enter your table code to dine in, or order for delivery.'
                      : 'Scan your dining table QR or enter your table code to open the menu for your table.'}
              </p>
            </div>

            {sharedItem && (
              <div className="bg-orange-50/70 border border-orange-200 rounded-3xl p-3.5 flex items-center gap-3 text-left">
                <div className="w-16 h-16 rounded-2xl bg-white overflow-hidden shrink-0 border border-orange-100">
                  <DishVisual
                    imageKey={sharedItem.imageKey}
                    name={sharedItem.name}
                    category={sharedItem.category}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold text-[#FF5A1F]">Shared Item</p>
                  <p className="text-sm font-bold text-zinc-950 truncate">{sharedItem.name}</p>
                  <p className="text-xs text-zinc-600 font-mono tabular-nums">
                    {formatMoney(
                      getEffectivePrice(sharedItem, [], sharedItem.sizes?.[0] || null),
                      settings.currencySymbol
                    )}{' '}
                    · Choose how to order
                  </p>
                </div>
              </div>
            )}

            <div className="hidden lg:block pt-2 space-y-2 border-t border-zinc-100">
              {settings.tagline && (
                <p className="text-xs font-medium text-zinc-700">{settings.tagline}</p>
              )}
              <p className="text-xs text-zinc-500">
                {settings.address} · {settings.openingHours}
              </p>
              <button
                type="button"
                onClick={isStaffSignedIn && onOpenStaffView ? onOpenStaffView : onStaffLogin}
                className="text-xs text-zinc-500 hover:text-zinc-900 underline underline-offset-2 cursor-pointer"
              >
                {isStaffSignedIn ? 'Open Team Portal' : 'Team Sign In'}
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 lg:max-w-md lg:w-full lg:ml-auto space-y-6">
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-2xl px-4 py-3 text-center">
                {error}
              </div>
            )}

          {/* Dine-In: Scan QR + Table Code Card */}
          <div className="bg-white border border-zinc-200/90 rounded-3xl p-5 space-y-4 shadow-2xs">
            <button
              type="button"
              onClick={() => {
                setError('');
                setScannerOpen(true);
              }}
              className="w-full h-12 rounded-full bg-[#FF5A1F] hover:bg-[#E84D14] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              Scan Table QR
            </button>

            <div className="flex items-center gap-3 text-[11px] font-medium text-zinc-400">
              <span className="h-px flex-1 bg-zinc-200" />
              <span>or enter table code</span>
              <span className="h-px flex-1 bg-zinc-200" />
            </div>

            <form onSubmit={handleSubmitCode} className="space-y-3">
              <div className="relative">
                <KeyRound className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={tableCode}
                  onChange={(e) => {
                    setTableCode(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Enter 6-character code (e.g. K7M9P2)"
                  maxLength={32}
                  autoComplete="off"
                  className="w-full h-12 pl-11 pr-4 text-sm font-mono uppercase bg-[#F5F5F7] rounded-2xl border border-transparent focus:bg-white focus:border-[#FF5A1F] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={!tableCode.trim()}
                className="w-full h-12 rounded-full bg-zinc-950 hover:bg-zinc-800 disabled:opacity-40 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                Open Table Menu
              </button>
            </form>
          </div>

          {/* Alternative Channels: Pickup and/or Delivery (Controlled independently by admin) */}
          {(pickupEnabled || deliveryEnabled) && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-3 text-[11px] font-medium text-zinc-400">
                <span className="h-px flex-1 bg-zinc-200" />
                <span>not seated at a table?</span>
                <span className="h-px flex-1 bg-zinc-200" />
              </div>

              {pickupEnabled && (
                <button
                  type="button"
                  onClick={onSelectTakeaway}
                  className="w-full min-h-[54px] px-5 py-3 rounded-3xl bg-[#F5F5F7] hover:bg-zinc-200/80 text-zinc-950 flex items-center justify-between gap-3 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 text-left">
                    <span className="w-10 h-10 rounded-full bg-white flex items-center justify-center shrink-0">
                      <Store className="w-5 h-5 text-[#FF5A1F]" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-zinc-950">Pickup / Takeaway</p>
                      <p className="text-[11px] text-zinc-500">
                        Order ahead and collect at the counter
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[#FF5A1F] shrink-0">Select</span>
                </button>
              )}

              {deliveryEnabled && (
                <button
                  type="button"
                  onClick={onSelectDelivery}
                  className="w-full min-h-[54px] px-5 py-3 rounded-3xl bg-[#F5F5F7] hover:bg-zinc-200/80 text-zinc-950 flex items-center justify-between gap-3 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 text-left">
                    <span className="w-10 h-10 rounded-full bg-white flex items-center justify-center shrink-0">
                      <Truck className="w-5 h-5 text-[#FF5A1F]" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-zinc-950">Delivery</p>
                      <p className="text-[11px] text-zinc-500">Get your order delivered to you</p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[#FF5A1F] shrink-0">Select</span>
                </button>
              )}
            </div>
          )}

          <div className="text-center space-y-1.5 lg:hidden">
            <p className="text-[11px] text-zinc-400">
              {settings.address} · {settings.openingHours}
            </p>
            <button
              type="button"
              onClick={isStaffSignedIn && onOpenStaffView ? onOpenStaffView : onStaffLogin}
              className="text-[11px] text-zinc-400 hover:text-zinc-700 underline underline-offset-2 cursor-pointer"
            >
              {isStaffSignedIn ? 'Open Team Portal' : 'Team Sign In'}
            </button>
          </div>
          </div>
        </div>
      </main>

      {/* Live QR Camera Scanner Modal */}
      {scannerOpen && (
        <div
          className="fixed inset-0 z-50 bg-zinc-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Scan Table QR"
        >
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setScannerOpen(false)}
                className="w-10 h-10 rounded-full border border-zinc-200 flex items-center justify-center text-zinc-900 hover:bg-zinc-50 cursor-pointer"
                aria-label="Close scanner"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <h2 className="text-base font-bold text-zinc-950">Scan Table QR</h2>
              <span className="w-10" />
            </div>

            <div className="relative aspect-square w-full bg-zinc-950 rounded-3xl overflow-hidden flex items-center justify-center">
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />

              {/* Viewfinder Frame */}
              <div className="pointer-events-none absolute inset-10 border-2 border-[#FF5A1F] rounded-2xl shadow-[0_0_0_999px_rgba(0,0,0,0.35)]" />

              {cameraStarting && (
                <div className="absolute inset-0 bg-zinc-950/70 flex items-center justify-center text-xs font-medium text-white">
                  Starting camera...
                </div>
              )}
            </div>

            {cameraError ? (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-2xl px-3.5 py-2.5 text-center">
                {cameraError}
              </p>
            ) : (
              <p className="text-xs text-zinc-500 text-center">
                Point your camera at the QR code on your dining table.
              </p>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleQrImageUpload}
              className="hidden"
            />

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-11 rounded-full bg-[#F5F5F7] hover:bg-zinc-200/80 text-zinc-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ImageUp className="w-4 h-4 text-[#FF5A1F]" />
                Upload QR Image
              </button>
              <button
                type="button"
                onClick={() => setScannerOpen(false)}
                className="h-11 rounded-full bg-zinc-950 text-white text-xs font-semibold cursor-pointer"
              >
                Enter Code Instead
              </button>
            </div>
          </div>
        </div>
      )}
      <OfflineIndicator />
    </div>
  );
}
