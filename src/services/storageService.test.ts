import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_VISION_SETTINGS,
  clearVisionApiKey,
  loadHistory,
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

  it('recovers gracefully from corrupted JSON in localStorage', () => {
    window.localStorage.setItem('tablens_vision_settings_v1', '{bad json');
    expect(loadVisionSettings()).toEqual(DEFAULT_VISION_SETTINGS);

    window.localStorage.setItem('tablens_receipt_history_v2', 'not-json');
    expect(loadHistory().length).toBe(3);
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
    expect(cleared.provider).toBe('tesseract');
    expect(loadVisionSettings().apiKey).toBe('');
  });
});
