import React, { useEffect, useRef, useState } from 'react';
import { Camera, ImageIcon, Trash2, Upload, X } from 'lucide-react';
import { DishVisual } from './DishVisual';
import { MenuCategory } from '../types';

interface DishImageUploaderProps {
  imageKey: string;
  dishName: string;
  category: MenuCategory;
  onChange: (nextImageKey: string) => void;
  label?: string;
  hidePresets?: boolean;
  allowClear?: boolean;
  preservePng?: boolean;
  previewShape?: 'landscape' | 'square';
}

const PRESETS = [
  { key: 'truffle_pasta', label: 'Truffle Tagliatelle Photo' },
  { key: 'spiced_tikka', label: 'Spiced Tikka Platter Photo' },
  { key: 'woodfired_pizza', label: 'Wood-Fired Pizza Photo' },
  { key: 'artisan_dessert', label: 'Artisan Tiramisu Photo' },
  { key: 'svg_sides', label: 'Minimalist Plate Graphic' },
];

async function compressImageSource(
  source: HTMLImageElement | HTMLVideoElement,
  srcWidth: number,
  srcHeight: number,
  preservePng = false
): Promise<string> {
  const maxWidth = preservePng ? 420 : 640;
  const maxHeight = preservePng ? 420 : 480;
  const ratio = Math.min(1, maxWidth / Math.max(1, srcWidth), maxHeight / Math.max(1, srcHeight));
  const width = Math.max(1, Math.round(srcWidth * ratio));
  const height = Math.max(1, Math.round(srcHeight * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to process image');

  if (preservePng) {
    ctx.drawImage(source, 0, 0, width, height);
    const pngUrl = canvas.toDataURL('image/png');
    if (pngUrl.length <= 210000) {
      return pngUrl;
    }
  }

  // Fill white behind transparent PNGs before exporting JPEG so transparency never turns black
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);

  let dataUrl = canvas.toDataURL('image/jpeg', 0.78);
  if (dataUrl.length > 180000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.55);
  }
  if (dataUrl.length > 240000) {
    throw new Error('Image is too large even after compression. Try a smaller photo.');
  }
  return dataUrl;
}

export function DishImageUploader({
  imageKey,
  dishName,
  category,
  onChange,
  label = 'Dish Image (Upload, Camera Capture, or Preset)',
  hidePresets = false,
  allowClear = false,
  preservePng = false,
  previewShape = 'landscape',
}: DishImageUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const captureInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError('');
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        try {
          const compressed = await compressImageSource(
            img,
            img.naturalWidth,
            img.naturalHeight,
            preservePng
          );
          onChange(compressed);
        } catch (err) {
          setUploadError(err instanceof Error ? err.message : 'Unable to compress image.');
        }
      };
      img.onerror = () => setUploadError('Invalid image file selected.');
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleOpenCamera = async () => {
    setUploadError('');
    if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        streamRef.current = stream;
        setCameraOpen(true);
        requestAnimationFrame(() => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            videoRef.current.play().catch(() => {});
          }
        });
        return;
      } catch {
        // Fallback to native file camera capture input below
      }
    }
    captureInputRef.current?.click();
  };

  const handleSnapPhoto = async () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      const compressed = await compressImageSource(
        video,
        video.videoWidth || 640,
        video.videoHeight || 480,
        preservePng
      );
      onChange(compressed);
      stopCamera();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to capture photo.');
    }
  };

  const isCustomPhoto = imageKey.startsWith('data:image/') || imageKey.startsWith('http');
  const hasImage = Boolean(imageKey && imageKey.trim());

  return (
    <div className="space-y-3">
      <label className="block text-xs font-semibold text-zinc-700">{label}</label>

      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
        <div
          className={`${
            category === 'Logo' && hasImage
              ? 'h-16 max-w-[140px] shrink-0 flex items-center justify-center'
              : `${
                  previewShape === 'square'
                    ? 'w-20 h-20 rounded-2xl'
                    : 'w-32 aspect-[4/3] rounded-2xl'
                } overflow-hidden border border-zinc-200 bg-[#F5F5F7] shrink-0 flex items-center justify-center`
          }`}
        >
          {hasImage ? (
            category === 'Logo' ? (
              <img
                src={imageKey}
                alt={dishName || 'Logo preview'}
                className="h-16 w-auto max-w-[140px] object-contain"
              />
            ) : previewShape === 'square' && isCustomPhoto ? (
              <img
                src={imageKey}
                alt={dishName || 'Preview'}
                className="w-full h-full object-contain p-1.5 bg-white"
              />
            ) : (
              <DishVisual
                imageKey={imageKey}
                name={dishName || 'Image preview'}
                category={category}
              />
            )
          ) : (
            <div className="flex flex-col items-center justify-center text-zinc-400 p-2 text-center">
              <ImageIcon className="w-5 h-5" />
              <span className="text-[10px] font-medium mt-1">No image</span>
            </div>
          )}
        </div>

        <div className="flex-1 space-y-2.5 w-full">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-zinc-950 text-white hover:bg-zinc-800 rounded-full cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Image
            </button>

            <button
              type="button"
              onClick={handleOpenCamera}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#FF5A1F] text-white hover:bg-[#E84D14] rounded-full cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              Capture Photo
            </button>

            {allowClear && hasImage && (
              <button
                type="button"
                onClick={() => onChange('')}
                className="min-h-[40px] inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-zinc-700 bg-[#F5F5F7] hover:bg-zinc-200 rounded-full cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove
              </button>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileSelected}
              className="hidden"
            />
            <input
              ref={captureInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileSelected}
              className="hidden"
            />
          </div>

          {!hidePresets && (
            <div className="flex items-center gap-2">
              <select
                value={isCustomPhoto || !hasImage ? '' : imageKey}
                onChange={(e) => {
                  if (e.target.value) onChange(e.target.value);
                }}
                className="min-h-[38px] px-3 text-xs border border-zinc-300 rounded-xl bg-white w-full sm:w-auto"
              >
                <option value="">
                  {isCustomPhoto ? 'Custom Uploaded / Captured Photo' : 'Select Preset Image (Optional)'}
                </option>
                {PRESETS.map((p) => (
                  <option key={p.key} value={p.key}>
                    Preset: {p.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {uploadError && <p className="text-xs text-red-700">{uploadError}</p>}
        </div>
      </div>

      {/* Live Camera Capture Modal */}
      {cameraOpen && (
        <div
          className="fixed inset-0 z-50 bg-zinc-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Capture photo"
        >
          <div className="bg-white border border-zinc-200 rounded-3xl max-w-md w-full overflow-hidden">
            <div className="px-4 py-3 border-b border-zinc-200 flex items-center justify-between">
              <span className="text-sm font-semibold text-zinc-950">Capture Photo</span>
              <button
                type="button"
                onClick={stopCamera}
                className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-zinc-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-black aspect-[4/3] relative">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-4 flex items-center justify-end gap-2 bg-zinc-50">
              <button
                type="button"
                onClick={stopCamera}
                className="min-h-[42px] px-4 py-2 text-xs font-medium text-zinc-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSnapPhoto}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#FF5A1F] hover:bg-[#E84D14] rounded-full cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                Take Snapshot
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
