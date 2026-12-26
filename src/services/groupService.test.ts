import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildFriendsFromNames,
  isValidGroupCode,
  loadActiveGroupCode,
  loadSavedGroups,
  mergeHistoryRecords,
  normalizeGroupCode,
  resolveOrCreateGroupForCode,
  saveActiveGroupCode,
} from './groupService';
import { BACKGATERS_CODE, createDemoReceiptForFriends } from '../data/demoPresets';
import { loadHistory, saveReceiptToHistory } from './storageService';
import type { SavedReceiptRecord } from '../types/receipt';

describe('groupService', () => {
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

  it('normalizes and validates permanent group codes', () => {
    expect(normalizeGroupCode('  backgaters ')).toBe('BACKGATERS');
    expect(normalizeGroupCode('barkada crew!')).toBe('BARKADA-CREW');
    expect(isValidGroupCode('BACKGATERS')).toBe(true);
    expect(isValidGroupCode('AB')).toBe(false);
  });

  it('resolves BACKGATERS with the 5 permanent members in exact order', () => {
    const bg = resolveOrCreateGroupForCode('backgaters');
    expect(bg.code).toBe(BACKGATERS_CODE);
    expect(bg.name).toBe('BackGaters');
    expect(bg.members.map((m) => m.name)).toEqual([
      'Lance Chan',
      'Darryll',
      'Kheila',
      'Christine',
      'Owyn',
    ]);
    expect(loadSavedGroups()).toHaveLength(1);
  });

  it('retains active group code and isolates receipt history per group code', () => {
    saveActiveGroupCode('BACKGATERS');
    expect(loadActiveGroupCode()).toBe('BACKGATERS');

    const bg = resolveOrCreateGroupForCode('BACKGATERS');
    const crew = resolveOrCreateGroupForCode(
      'WEEKEND-99',
      'Weekend Crew',
      buildFriendsFromNames(['Alex', 'Sam'])
    );

    const receiptBg = createDemoReceiptForFriends('friday-dinner', bg.members);
    const recBg: SavedReceiptRecord = {
      id: 'rec-bg-1',
      savedAt: '2026-12-26T10:00:00.000Z',
      receipt: receiptBg,
      friends: bg.members,
      paidByFriendId: bg.members[0].id,
      grandTotalCents: 10000,
      categoryTotalsCents: { Food: 10000, Drinks: 0, Groceries: 0, 'Tax & Tip': 0, Other: 0 },
    };

    saveReceiptToHistory(recBg, bg.code);
    expect(loadHistory(bg.code)).toHaveLength(1);
    expect(loadHistory(crew.code)).toHaveLength(0);
  });

  it('merges local and remote history by id and honors deletedIds', () => {
    const bg = resolveOrCreateGroupForCode('BACKGATERS');
    const baseReceipt = createDemoReceiptForFriends('friday-dinner', bg.members);

    const localRec: SavedReceiptRecord = {
      id: 'r-1',
      savedAt: '2026-12-26T12:00:00.000Z',
      receipt: baseReceipt,
      friends: bg.members,
      paidByFriendId: bg.members[0].id,
      grandTotalCents: 5000,
      categoryTotalsCents: { Food: 5000, Drinks: 0, Groceries: 0, 'Tax & Tip': 0, Other: 0 },
    };
    const remoteOlder: SavedReceiptRecord = { ...localRec, savedAt: '2026-12-26T10:00:00.000Z', grandTotalCents: 4000 };
    const remoteDeleted: SavedReceiptRecord = { ...localRec, id: 'r-del' };

    const merged = mergeHistoryRecords([localRec], [remoteOlder, remoteDeleted], ['r-del']);
    expect(merged).toHaveLength(1);
    expect(merged[0].grandTotalCents).toBe(5000);
  });
});
