import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface DeliveryLocationMapProps {
  lat: number | null;
  lng: number | null;
  interactive?: boolean;
  onLocationChange?: (lat: number, lng: number) => void;
  heightClass?: string;
}

const DEFAULT_CENTER: [number, number] = [20.5937, 78.9629];

function createDeliveryPinIcon() {
  return L.divIcon({
    className: '',
    html: '<div style="width:28px;height:28px;border-radius:9999px;background:#FF5A1F;border:3px solid #FFFFFF;box-shadow:0 4px 12px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:9999px;background:#FFFFFF;"></div></div>',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

export function DeliveryLocationMap({
  lat,
  lng,
  interactive = false,
  onLocationChange,
  heightClass = 'h-48',
}: DeliveryLocationMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onLocationChange);
  onChangeRef.current = onLocationChange;

  const hasCoords =
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng);

  // Initialize Leaflet map instance
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const initialCenter: [number, number] = hasCoords ? [lat!, lng!] : DEFAULT_CENTER;
    const initialZoom = hasCoords ? 16 : 4;

    const map = L.map(el, {
      center: initialCenter,
      zoom: initialZoom,
      zoomControl: true,
      attributionControl: true,
      dragging: true,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    if (interactive) {
      map.on('click', (e: L.LeafletMouseEvent) => {
        const nextLat = Number(e.latlng.lat.toFixed(6));
        const nextLng = Number(e.latlng.lng.toFixed(6));
        onChangeRef.current?.(nextLat, nextLng);
      });
    }

    mapRef.current = map;

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        map.invalidateSize();
      });
      observer.observe(el);
    }

    return () => {
      window.clearTimeout(resizeTimer);
      observer?.disconnect();
      markerRef.current?.remove();
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [interactive]);

  // Sync pin & view whenever coordinates change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!hasCoords) {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      return;
    }

    const pos: [number, number] = [lat!, lng!];
    if (!markerRef.current) {
      const marker = L.marker(pos, {
        icon: createDeliveryPinIcon(),
        draggable: interactive,
      }).addTo(map);

      if (interactive) {
        marker.on('dragend', () => {
          const ll = marker.getLatLng();
          onChangeRef.current?.(Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6)));
        });
      }
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng(pos);
    }

    const targetZoom = Math.max(map.getZoom(), 16);
    map.setView(pos, targetZoom, { animate: true });
    window.setTimeout(() => map.invalidateSize(), 60);
  }, [hasCoords, lat, lng, interactive]);

  return (
    <div className={`relative w-full ${heightClass} rounded-2xl overflow-hidden border border-zinc-200 bg-zinc-100`}>
      <div ref={containerRef} className="w-full h-full z-0" />
      {interactive && !hasCoords && (
        <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex justify-center">
          <span className="px-3 py-1.5 rounded-full bg-zinc-950/80 text-white text-[11px] font-semibold backdrop-blur-xs">
            Tap anywhere on map to drop delivery pin
          </span>
        </div>
      )}
    </div>
  );
}
