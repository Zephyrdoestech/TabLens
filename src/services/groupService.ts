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
  exists?: boolean;
  state: GroupCloudState | null;
  error?: string;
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
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.toLowerCase().includes('application/json')) return null;
    const data = (await res.json()) as GroupCloudResponse;
    if (!data || typeof data.ok !== 'boolean') return null;
    return data;
  } catch {
    return null;
  }
}

/**
 * Verifies an entered group code against the server (or local saved/built-in
 * registry when cloud storage is not configured) without creating arbitrary groups.
 */
export async function verifyAndResolveGroupCode(
  rawCode: string
): Promise<
  | {
      ok: true;
      group: FriendGroup;
      cloudState: GroupCloudState | null;
      cloudEnabled: boolean;
    }
  | { ok: false; error: string }
> {
  const code = normalizeGroupCode(rawCode);
  if (!isValidGroupCode(code)) {
    return {
      ok: false,
      error: 'Enter a valid code (4–32 letters, numbers, or hyphens).',
    };
  }

  try {
    const res = await fetch(
      `/api/group-state?code=${encodeURIComponent(code)}`,
      { method: 'GET' }
    );
    const ct = res.headers.get('content-type') ?? '';
    if (ct.toLowerCase().includes('application/json')) {
      const data = (await res.json()) as GroupCloudResponse;
      if (res.status === 429) {
        return {
          ok: false,
          error: data.error || 'Too many attempts. Wait a few minutes and try again.',
        };
      }
      if (res.status === 404 || (res.ok && data.cloudEnabled && !data.state)) {
        return {
          ok: false,
          error: 'Unknown group code. Ask Darryll for your group code.',
        };
      }
      if (res.ok && data.state?.group) {
        upsertSavedGroup(data.state.group);
        return {
          ok: true,
          group: data.state.group,
          cloudState: data.state,
          cloudEnabled: data.cloudEnabled,
        };
      }
    }
  } catch {
    // Offline or network unreachable — fall through to local saved registry
  }

  const saved = loadSavedGroups().find((g) => g.code === code);
  if (saved) {
    return { ok: true, group: saved, cloudState: null, cloudEnabled: false };
  }
  if (code === BACKGATERS_CODE) {
    const bg = createBackGatersGroup();
    upsertSavedGroup(bg);
    return { ok: true, group: bg, cloudState: null, cloudEnabled: false };
  }

  return {
    ok: false,
    error: 'Unknown group code. Ask Darryll for your group code.',
  };
}

/**
 * Creates a new permanent group via the owner-authenticated `POST /api/group-state`
 * endpoint. Never creates unauthenticated groups locally if the server rejects.
 */
export async function createGroupAsOwner(params: {
  name: string;
  code: string;
  members: Friend[];
  adminKey: string;
}): Promise<
  | { ok: true; group: FriendGroup; cloudEnabled: boolean }
  | { ok: false; error: string }
> {
  const code = normalizeGroupCode(params.code);
  const name = params.name.trim().slice(0, 60);
  const adminKey = params.adminKey.trim();

  if (name.length < 2) {
    return { ok: false, error: 'Enter a group name (at least 2 characters).' };
  }
  if (!isValidGroupCode(code)) {
    return { ok: false, error: 'Code must be 4–32 letters, numbers, or hyphens.' };
  }
  if (params.members.length === 0) {
    return { ok: false, error: 'Add at least 1 permanent member.' };
  }
  if (!adminKey) {
    return { ok: false, error: 'Owner Admin Key is required to create groups.' };
  }

  try {
    const res = await fetch('/api/group-state', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Key': adminKey,
      },
      body: JSON.stringify({
        name,
        code,
        members: params.members,
      }),
    });

    const ct = res.headers.get('content-type') ?? '';
    if (!ct.toLowerCase().includes('application/json')) {
      return {
        ok: false,
        error: 'Owner group creation requires the deployed server (GROUP_ADMIN_SECRET).',
      };
    }

    const data = (await res.json()) as GroupCloudResponse;
    if (!res.ok || !data.ok || !data.state?.group) {
      return {
        ok: false,
        error: data.error || `Unable to create group (HTTP ${res.status}).`,
      };
    }

    upsertSavedGroup(data.state.group);
    return {
      ok: true,
      group: data.state.group,
      cloudEnabled: data.cloudEnabled,
    };
  } catch {
    return { ok: false, error: 'Unable to reach server to verify Owner Admin Key.' };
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
