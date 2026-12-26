import type {
  Friend,
  FriendGroup,
  GroupCloudState,
  SavedReceiptRecord,
} from '../types/receipt';
import {
  AVAILABLE_COLOR_KEYS,
  BACKGATERS_CODE,
  createBackGatersGroup,
} from '../data/demoPresets';
import { isValidHistoryRecord } from './storageService';

export const GUEST_SESSION_CODE = 'GUEST';
const SAVED_GROUPS_KEY = 'kkb_saved_groups_v1';
const ACTIVE_GROUP_CODE_KEY = 'kkb_active_group_code_v1';

const GROUP_CODE_RE = /^[A-Z0-9][A-Z0-9-]{3,31}$/;

/**
 * Normalizes a permanent group code to uppercase alphanumeric + hyphens (max 32 chars).
 */
export function normalizeGroupCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

export function isValidGroupCode(code: string): boolean {
  return GROUP_CODE_RE.test(normalizeGroupCode(code));
}

export function generateGroupCode(groupName: string): string {
  const prefix =
    normalizeGroupCode(groupName)
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8) || 'GROUP';
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return normalizeGroupCode(`${prefix}-${suffix}`);
}

export function buildFriendsFromNames(names: string[]): Friend[] {
  const cleaned = names
    .map((n) => n.trim().slice(0, 40))
    .filter(Boolean);
  const uniqueNames = Array.from(new Set(cleaned));
  if (uniqueNames.length === 0) {
    return [{ id: 'm-you', name: 'You', colorKey: 'indigo' }];
  }
  return uniqueNames.map((name, idx) => {
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 16);
    return {
      id: `m-${idx + 1}-${slug || 'friend'}`,
      name,
      colorKey: AVAILABLE_COLOR_KEYS[idx % AVAILABLE_COLOR_KEYS.length],
    };
  });
}

function isValidFriend(val: unknown): val is Friend {
  if (!val || typeof val !== 'object') return false;
  const f = val as Record<string, unknown>;
  return (
    typeof f.id === 'string' &&
    f.id.trim().length > 0 &&
    typeof f.name === 'string' &&
    f.name.trim().length > 0 &&
    typeof f.colorKey === 'string' &&
    AVAILABLE_COLOR_KEYS.includes(f.colorKey as Friend['colorKey'])
  );
}

function isValidFriendGroup(val: unknown): val is FriendGroup {
  if (!val || typeof val !== 'object') return false;
  const g = val as Record<string, unknown>;
  return (
    typeof g.code === 'string' &&
    isValidGroupCode(g.code) &&
    typeof g.name === 'string' &&
    g.name.trim().length > 0 &&
    Array.isArray(g.members) &&
    g.members.length > 0 &&
    g.members.every(isValidFriend)
  );
}

export function loadSavedGroups(): FriendGroup[] {
  try {
    const raw = window.localStorage.getItem(SAVED_GROUPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidFriendGroup).map((g) => ({
      ...g,
      code: normalizeGroupCode(g.code),
    }));
  } catch {
    return [];
  }
}

export function upsertSavedGroup(group: FriendGroup): FriendGroup[] {
  const normalized: FriendGroup = {
    ...group,
    code: normalizeGroupCode(group.code),
    name: group.name.trim().slice(0, 60) || group.code,
    updatedAt: group.updatedAt || new Date().toISOString(),
  };
  const existing = loadSavedGroups().filter((g) => g.code !== normalized.code);
  const next = [normalized, ...existing];
  try {
    window.localStorage.setItem(SAVED_GROUPS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return next;
}

export function deleteSavedGroup(code: string): FriendGroup[] {
  const norm = normalizeGroupCode(code);
  const next = loadSavedGroups().filter((g) => g.code !== norm);
  try {
    window.localStorage.setItem(SAVED_GROUPS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return next;
}

export function loadActiveGroupCode(): string | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_GROUP_CODE_KEY);
    if (!raw) return null;
    const norm = normalizeGroupCode(raw);
    if (norm === GUEST_SESSION_CODE) return GUEST_SESSION_CODE;
    return isValidGroupCode(norm) ? norm : null;
  } catch {
    return null;
  }
}

export function saveActiveGroupCode(code: string | null): void {
  try {
    if (!code) {
      window.localStorage.removeItem(ACTIVE_GROUP_CODE_KEY);
      return;
    }
    const norm = normalizeGroupCode(code);
    window.localStorage.setItem(ACTIVE_GROUP_CODE_KEY, norm);
  } catch {
    // ignore storage errors
  }
}

export function resolveOrCreateGroupForCode(
  rawCode: string,
  customName?: string,
  customMembers?: Friend[]
): FriendGroup {
  const code = normalizeGroupCode(rawCode);
  const saved = loadSavedGroups().find((g) => g.code === code);
  if (saved && !customName && !customMembers) {
    return saved;
  }

  if (code === BACKGATERS_CODE && !customName && !customMembers) {
    const bg = createBackGatersGroup();
    upsertSavedGroup(bg);
    return bg;
  }

  const now = new Date().toISOString();
  const group: FriendGroup = {
    code,
    name: (customName ?? '').trim() || (code === BACKGATERS_CODE ? 'BackGaters' : code),
    members:
      customMembers && customMembers.length > 0
        ? customMembers
        : code === BACKGATERS_CODE
          ? createBackGatersGroup().members
          : [{ id: 'm-you', name: 'You', colorKey: 'indigo' }],
    createdAt: saved?.createdAt ?? now,
    updatedAt: now,
    isBuiltIn: code === BACKGATERS_CODE,
  };
  upsertSavedGroup(group);
  return group;
}

export function mergeHistoryRecords(
  local: SavedReceiptRecord[],
  remote: SavedReceiptRecord[],
  deletedIds: string[] = []
): SavedReceiptRecord[] {
  const deletedSet = new Set(deletedIds);
  const byId = new Map<string, SavedReceiptRecord>();

  for (const rec of [...remote, ...local]) {
    if (!isValidHistoryRecord(rec) || deletedSet.has(rec.id)) continue;
    const prev = byId.get(rec.id);
    if (!prev || rec.savedAt > prev.savedAt) {
      byId.set(rec.id, rec);
    }
  }

  return Array.from(byId.values()).sort((a, b) =>
    b.savedAt.localeCompare(a.savedAt)
  );
}

export interface GroupCloudResponse {
  ok: boolean;
  cloudEnabled: boolean;
  state: GroupCloudState | null;
}

export async function fetchGroupCloudState(
  rawCode: string
): Promise<GroupCloudResponse | null> {
  const code = normalizeGroupCode(rawCode);
  if (!isValidGroupCode(code)) return null;

  try {
    const res = await fetch(
      `/api/group-state?code=${encodeURIComponent(code)}`,
      { method: 'GET' }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as GroupCloudResponse;
    if (!data || typeof data.ok !== 'boolean') return null;
    return data;
  } catch {
    return null;
  }
}

export async function syncGroupCloudState(
  rawCode: string,
  group: FriendGroup,
  history: SavedReceiptRecord[],
  deletedIds?: string[]
): Promise<GroupCloudResponse | null> {
  const code = normalizeGroupCode(rawCode);
  if (!isValidGroupCode(code)) return null;

  try {
    const res = await fetch('/api/group-state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        group,
        history,
        deletedIds,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as GroupCloudResponse;
    if (!data || typeof data.ok !== 'boolean') return null;
    return data;
  } catch {
    return null;
  }
}
