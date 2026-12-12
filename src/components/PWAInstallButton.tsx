import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  restaurantName?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  restaurantName = 'Saffron POS',
}) => {
  const { isInstallable, isInstalled, isIOS, isMobile, install } = usePWAInstall();
  const [showMobileGuide, setShowMobileGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  // Native browser install prompt (Android Chrome, Edge, Desktop Chrome)
  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FF5A1F] hover:bg-[#E84D14] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Install App</span>
      </button>
    );
  }

  // Mobile fallback guide (iOS Safari or mobile browsers before prompt fires)
  if (isIOS || isMobile) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowMobileGuide(true)}
          className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-orange-50 hover:bg-orange-100 text-[#FF5A1F] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          <span>Install App</span>
        </button>

        {showMobileGuide && (
          <div
            className="fixed inset-0 z-50 bg-zinc-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={`Install ${restaurantName}`}
          >
            <div className="bg-white w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src="/pwa-192x192.png"
                    alt={restaurantName}
                    className="w-10 h-10 rounded-xl shrink-0"
                  />
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-zinc-950 truncate">
                      Install {restaurantName}
                    </h3>
                    <p className="text-[11px] text-zinc-500">Add to your mobile home screen</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMobileGuide(false)}
                  className="w-9 h-9 rounded-full bg-[#F5F5F7] hover:bg-zinc-200 flex items-center justify-center text-zinc-700 cursor-pointer shrink-0"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isIOS ? (
                <ol className="space-y-2.5 text-xs text-zinc-700 bg-[#F5F5F7] rounded-2xl p-4">
                  <li className="flex items-start gap-2">
                    <span className="font-mono font-bold text-[#FF5A1F]">1.</span>
                    <span>
                      Tap the <Share className="w-3.5 h-3.5 inline text-zinc-900 mx-0.5" />{' '}
                      <strong className="text-zinc-950">Share</strong> button in Safari&apos;s toolbar.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-mono font-bold text-[#FF5A1F]">2.</span>
                    <span>
                      Scroll down and tap <strong className="text-zinc-950">Add to Home Screen</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-mono font-bold text-[#FF5A1F]">3.</span>
                    <span>
                      Tap <strong className="text-zinc-950">Add</strong> to launch it full-screen like a mobile app.
                    </span>
                  </li>
                </ol>
              ) : (
                <ol className="space-y-2.5 text-xs text-zinc-700 bg-[#F5F5F7] rounded-2xl p-4">
                  <li className="flex items-start gap-2">
                    <span className="font-mono font-bold text-[#FF5A1F]">1.</span>
                    <span>
                      Open your browser menu (<strong className="text-zinc-950">⋮</strong>) in Chrome or Edge.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-mono font-bold text-[#FF5A1F]">2.</span>
                    <span>
                      Tap <strong className="text-zinc-950">Install app</strong> or{' '}
                      <strong className="text-zinc-950">Add to Home screen</strong>.
                    </span>
                  </li>
                </ol>
              )}

              <button
                type="button"
                onClick={() => setShowMobileGuide(false)}
                className="w-full h-11 rounded-full bg-[#FF5A1F] hover:bg-[#E84D14] text-white text-xs font-semibold cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
