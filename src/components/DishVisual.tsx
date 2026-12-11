import { useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';
import { DISH_IMAGE_PATHS } from '../data/seedData';
import { MenuCategory } from '../types';

interface DishVisualProps {
  imageKey: string;
  name: string;
  category: MenuCategory;
  className?: string;
}

export function DishVisual({ imageKey, name, category, className = '' }: DishVisualProps) {
  const [imgError, setImgError] = useState(false);

  const isSafeDataImage =
    imageKey.startsWith('data:image/jpeg;base64,') ||
    imageKey.startsWith('data:image/png;base64,') ||
    imageKey.startsWith('data:image/webp;base64,');

  const resolvedUrl =
    DISH_IMAGE_PATHS[imageKey] ||
    (imageKey.startsWith('/src/assets/') || imageKey.startsWith('https://') || isSafeDataImage
      ? imageKey
      : '');

  if (resolvedUrl && !imgError) {
    return (
      <img
        src={resolvedUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  return (
    <div
      className={`w-full h-full bg-zinc-100 flex flex-col items-center justify-center p-6 text-center select-none relative overflow-hidden ${className}`}
    >
      <svg
        viewBox="0 0 120 120"
        className="w-16 h-16 text-zinc-300 mb-2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        aria-hidden="true"
      >
        <circle cx="60" cy="60" r="44" />
        <circle cx="60" cy="60" r="32" strokeDasharray="3 3" />
        <path d="M44 46v28M60 44v32M76 46v28" strokeLinecap="round" />
      </svg>
      <span className="text-xs font-medium tracking-wider uppercase text-zinc-400">
        {category}
      </span>
      <UtensilsCrossed className="w-3.5 h-3.5 text-zinc-300 mt-1" aria-hidden="true" />
    </div>
  );
}
