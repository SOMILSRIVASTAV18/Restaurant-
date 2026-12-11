import { DiningTable } from '../types';

function normalizeAlnum(val: string): string {
  return val.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

export function extractTableToken(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';

  // Support full URLs or query fragments like https://host/?table=tbl_t01
  if (trimmed.includes('://') || trimmed.includes('table=') || trimmed.includes('code=')) {
    try {
      const url = trimmed.includes('://')
        ? new URL(trimmed)
        : new URL(trimmed.startsWith('?') ? `https://local.host/${trimmed}` : `https://local.host/?${trimmed}`);
      const q = url.searchParams.get('table') || url.searchParams.get('code');
      if (q) return q.trim();
    } catch {
      const match = trimmed.match(/[?&](?:table|code)=([^&#]+)/i);
      if (match?.[1]) {
        try {
          return decodeURIComponent(match[1]).trim();
        } catch {
          return match[1].trim();
        }
      }
    }
  }

  return trimmed;
}

export function resolveTableByInput(rawInput: string, tables: DiningTable[]): DiningTable | null {
  const token = extractTableToken(rawInput);
  if (!token || tables.length === 0) return null;

  // 1. Exact ID match
  const byId = tables.find((t) => t.id === token);
  if (byId) return byId;

  // 2. Exact / normalized tableNumber or ID match (e.g. "T-01", "t01")
  const normToken = normalizeAlnum(token);
  if (!normToken) return null;

  const byNumber = tables.find(
    (t) => normalizeAlnum(t.tableNumber) === normToken || normalizeAlnum(t.id) === normToken
  );
  if (byNumber) return byNumber;

  // 3. Numeric shorthand match (e.g. "1" or "01" matching "T-01")
  if (/^\d+$/.test(token)) {
    const targetNum = parseInt(token, 10);
    const byDigits = tables.find((t) => {
      const digits = t.tableNumber.replace(/\D+/g, '');
      return digits.length > 0 && parseInt(digits, 10) === targetNum;
    });
    if (byDigits) return byDigits;
  }

  return null;
}
