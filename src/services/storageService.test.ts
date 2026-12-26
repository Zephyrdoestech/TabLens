import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearAllHistory,
  exportHistoryJson,
  importHistoryJson,
  loadHistory,
  loadSampleHistory,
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

  it('starts new individual users with empty private history', () => {
    expect(loadHistory()).toEqual([]);
  });

  it('recovers gracefully from corrupted JSON in localStorage', () => {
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

  it('throws on invalid backup JSON', () => {
    expect(() => importHistoryJson('{"invalid":true}')).toThrow();
  });

  it('rejects imported records with unsafe or external imageDataUrl schemes', () => {
    const samples = loadSampleHistory();
    clearAllHistory();

    const malicious = {
      app: 'KKB-KanyaKanyaBayad',
      version: 1,
      records: [
        {
          ...samples[0],
          id: 'bad-js',
          receipt: { ...samples[0].receipt, imageDataUrl: 'javascript:alert(1)' },
        },
        {
          ...samples[1],
          id: 'bad-ext',
          receipt: {
            ...samples[1].receipt,
            imageDataUrl: 'https://evil.example/tracker.png',
          },
        },
        samples[2],
      ],
    };

    const imported = importHistoryJson(JSON.stringify(malicious));
    expect(imported).toHaveLength(1);
    expect(imported[0].id).toBe(samples[2].id);
  });
});
