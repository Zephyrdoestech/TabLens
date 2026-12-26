import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_VISION_SETTINGS,
  clearAllHistory,
  clearVisionApiKey,
  exportHistoryJson,
  importHistoryJson,
  loadHistory,
  loadSampleHistory,
  loadVisionSettings,
  saveVisionSettings,
} from './storageService';

describe('storageService', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'window', {
      value: {
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => store.set(k, v),
          removeItem: (k: string) => store.delete(k),
        },
      },
      configurable: true,
    });
  });

  it('starts new individual users with empty private history and defaults to builtin Vision', () => {
    expect(loadHistory()).toEqual([]);
    expect(loadVisionSettings()).toEqual(DEFAULT_VISION_SETTINGS);
  });

  it('recovers gracefully from corrupted JSON in localStorage', () => {
    window.localStorage.setItem('tablens_vision_settings_v1', '{bad json');
    expect(loadVisionSettings()).toEqual(DEFAULT_VISION_SETTINGS);

    window.localStorage.setItem('tablens_receipt_history_v1', 'not-json');
    expect(loadHistory()).toEqual([]);
  });

  it('supports loading sample history, exporting/importing backup, and clearing history', () => {
    const samples = loadSampleHistory();
    expect(samples).toHaveLength(3);

    const backup = exportHistoryJson(samples);
    clearAllHistory();
    expect(loadHistory()).toEqual([]);

    const restored = importHistoryJson(backup);
    expect(restored).toHaveLength(3);
  });

  it('saves and clears Vision API key cleanly', () => {
    saveVisionSettings({
      provider: 'gemini',
      apiKey: 'AIza-secret-test',
      model: 'gemini-2.5-flash',
    });
    expect(loadVisionSettings().apiKey).toBe('AIza-secret-test');

    const cleared = clearVisionApiKey();
    expect(cleared.apiKey).toBe('');
    expect(cleared.provider).toBe('builtin');
    expect(loadVisionSettings().apiKey).toBe('');
  });
});
