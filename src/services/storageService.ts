import type { SavedReceiptRecord, VisionSettings } from '../types/receipt';
import { createSeedHistoryRecords } from '../data/demoPresets';

const HISTORY_KEY = 'tablens_receipt_history_v1';
const SETTINGS_KEY = 'tablens_vision_settings_v1';

export const DEFAULT_VISION_SETTINGS: VisionSettings = {
  provider: 'builtin',
  apiKey: '',
  model: 'gpt-4o-mini',
};

function isValidHistoryRecord(val: unknown): val is SavedReceiptRecord {
  if (!val || typeof val !== 'object') return false;
  const rec = val as Record<string, unknown>;
  return (
    typeof rec.id === 'string' &&
    typeof rec.savedAt === 'string' &&
    typeof rec.grandTotalCents === 'number' &&
    Boolean(rec.receipt && typeof rec.receipt === 'object') &&
    Array.isArray(rec.friends)
  );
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
      app: 'TabLens',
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
    throw new Error('Invalid TabLens backup file.');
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

export function loadVisionSettings(): VisionSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_VISION_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<VisionSettings>;
    return {
      provider:
        parsed.provider === 'openai' ||
        parsed.provider === 'gemini' ||
        parsed.provider === 'tesseract' ||
        parsed.provider === 'builtin'
          ? parsed.provider
          : 'builtin',
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      model:
        typeof parsed.model === 'string' && parsed.model.trim()
          ? parsed.model.trim()
          : 'gpt-4o-mini',
    };
  } catch {
    return DEFAULT_VISION_SETTINGS;
  }
}

export function saveVisionSettings(settings: VisionSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearVisionApiKey(): VisionSettings {
  const current = loadVisionSettings();
  const cleared: VisionSettings = {
    ...current,
    provider: 'builtin',
    apiKey: '',
  };
  saveVisionSettings(cleared);
  return cleared;
}
