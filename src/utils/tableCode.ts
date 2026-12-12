import { DiningTable } from '../types';

const TABLE_CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const TABLE_CODE_NUMBERS = '23456789';
const TABLE_CODE_ALPHABET = `${TABLE_CODE_LETTERS}${TABLE_CODE_NUMBERS}`;

function normalizeAlnum(val: string): string {
  return val.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

export function generateRandomTableCode(existingTables: DiningTable[] = []): string {
  const usedCodes = new Set(
    existingTables
      .flatMap((t) => [t.tableCode || '', t.tableNumber || ''])
      .map((v) => normalizeAlnum(v))
      .filter(Boolean)
  );

  for (let attempt = 0; attempt < 40; attempt += 1) {
    let code = '';
    for (let i = 0; i < 6; i += 1) {
      code += TABLE_CODE_ALPHABET.charAt(
        Math.floor(Math.random() * TABLE_CODE_ALPHABET.length)
      );
    }
    const hasLetter = /[A-Z]/.test(code);
    const hasDigit = /[0-9]/.test(code);
    if (!hasLetter || !hasDigit) continue;
    if (!usedCodes.has(code)) return code;
  }

  return `${TABLE_CODE_LETTERS[Math.floor(Math.random() * TABLE_CODE_LETTERS.length)]}${Date.now()
    .toString(36)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(-4)}${TABLE_CODE_NUMBERS[Math.floor(Math.random() * TABLE_CODE_NUMBERS.length)]}`;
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

  // 2. Exact 6-char random tableCode match (case-insensitive)
  const normToken = normalizeAlnum(token);
  if (!normToken) return null;

  const byCode = tables.find((t) => t.tableCode && normalizeAlnum(t.tableCode) === normToken);
  if (byCode) return byCode;

  // 3. Exact / normalized tableNumber or ID match (e.g. "T-01", "t01")
  const byNumber = tables.find(
    (t) => normalizeAlnum(t.tableNumber) === normToken || normalizeAlnum(t.id) === normToken
  );
  if (byNumber) return byNumber;

  // 4. Numeric shorthand match (e.g. "1" or "01" matching "T-01")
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
