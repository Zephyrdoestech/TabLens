import type { SavedReceiptRecord } from '../types/receipt';
import { createSeedHistoryRecords } from '../data/demoPresets';

const HISTORY_KEY = 'tablens_receipt_history_v1';

const SAFE_IMAGE_DATA_URL_RE =
  /^data:image\/(jpeg|jpg|png|webp|svg\+xml);(base64,|charset=utf-8,)/i;

function isValidHistoryRecord(val: unknown): val is SavedReceiptRecord {
  if (!val || typeof val !== 'object') return false;
  const rec = val as Record<string, unknown>;
  if (
    typeof rec.id !== 'string' ||
    typeof rec.savedAt !== 'string' ||
    typeof rec.grandTotalCents !== 'number' ||
    !Number.isFinite(rec.grandTotalCents) ||
    !rec.receipt ||
    typeof rec.receipt !== 'object' ||
    !Array.isArray(rec.friends)
  ) {
    return false;
  }

  const receipt = rec.receipt as Record<string, unknown>;
  if (
    typeof receipt.merchantName !== 'string' ||
    typeof receipt.date !== 'string' ||
    !Array.isArray(receipt.items)
  ) {
    return false;
  }

  const imgUrl = receipt.imageDataUrl;
  if (
    typeof imgUrl !== 'string' ||
    (imgUrl !== '' && !SAFE_IMAGE_DATA_URL_RE.test(imgUrl))
  ) {
    return false;
  }

  return true;
}

/**
 * Loads the current browser user's private receipt history.
 * Starts empty for each individual user so demo data never mixes into personal spending.
 */
export function loadHistory(): SavedReceiptRecord[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidHistoryRecord);
  } catch {
    return [];
  }
}

export function saveReceiptToHistory(record: SavedReceiptRecord): SavedReceiptRecord[] {
  const existing = loadHistory();
  const filtered = existing.filter((r) => r.id !== record.id);
  const next = [record, ...filtered].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors gracefully
  }
  return next;
}

export function deleteHistoryRecord(id: string): SavedReceiptRecord[] {
  const next = loadHistory().filter((r) => r.id !== id);
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors gracefully
  }
  return next;
}

export function clearAllHistory(): SavedReceiptRecord[] {
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify([]));
  } catch {
    // Ignore storage quota errors gracefully
  }
  return [];
}

export function loadSampleHistory(): SavedReceiptRecord[] {
  const existing = loadHistory();
  const samples = createSeedHistoryRecords();
  const byId = new Map<string, SavedReceiptRecord>();
  for (const r of existing) byId.set(r.id, r);
  for (const s of samples) {
    if (!byId.has(s.id)) byId.set(s.id, s);
  }
  const next = Array.from(byId.values()).sort((a, b) =>
    b.savedAt.localeCompare(a.savedAt)
  );
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors gracefully
  }
  return next;
}

export function exportHistoryJson(records: SavedReceiptRecord[]): string {
  return JSON.stringify(
    {
      app: 'KKB-KanyaKanyaBayad',
      version: 1,
      exportedAt: new Date().toISOString(),
      records,
    },
    null,
    2
  );
}

export function importHistoryJson(rawJson: string): SavedReceiptRecord[] {
  const parsed = JSON.parse(rawJson) as unknown;
  const candidateArray = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).records)
      ? ((parsed as Record<string, unknown>).records as unknown[])
      : null;

  if (!candidateArray) {
    throw new Error('Invalid KKB-KanyaKanyaBayad backup file.');
  }

  const validIncoming = candidateArray.filter(isValidHistoryRecord);
  const existing = loadHistory();
  const byId = new Map<string, SavedReceiptRecord>();
  for (const r of existing) byId.set(r.id, r);
  for (const r of validIncoming) byId.set(r.id, r);

  const next = Array.from(byId.values()).sort((a, b) =>
    b.savedAt.localeCompare(a.savedAt)
  );
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors gracefully
  }
  return next;
}
