import { MenuItem } from '../types';

export function buildShareableItemUrl(itemId: string): string {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.origin + window.location.pathname);
  url.searchParams.set('item', itemId);
  return url.toString();
}

async function copyTextFallback(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to execCommand copy below
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export async function shareOrCopyItem(
  item: Pick<MenuItem, 'id' | 'name'>,
  restaurantName: string
): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  const url = buildShareableItemUrl(item.id);
  if (!url) return 'failed';

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: `${item.name} · ${restaurantName}`,
        text: `Check out ${item.name} at ${restaurantName}`,
        url,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall back to clipboard copy when native share is blocked or unsupported in frame
    }
  }

  const copied = await copyTextFallback(url);
  return copied ? 'copied' : 'failed';
}
