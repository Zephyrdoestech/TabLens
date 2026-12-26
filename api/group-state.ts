import type {
  Friend,
  FriendColorKey,
  FriendGroup,
  GroupCloudState,
  SavedReceiptRecord,
} from '../src/types/receipt';

const GROUP_CODE_RE = /^[A-Z0-9][A-Z0-9-]{3,31}$/;
const MAX_CONTENT_LENGTH_BYTES = 2_500_000;
const MAX_HISTORY_RECORDS = 100;
const MAX_ITEMS_PER_RECORD = 200;
const MAX_DELETED_IDS = 200;
const MAX_MEMBERS = 25;
const MAX_IMAGE_DATA_URL_IN_CLOUD = 250_000;

const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 60;
const FAILED_CODE_MAX_REQUESTS = 15;
const ADMIN_FAIL_WINDOW_MS = 15 * 60 * 1000;
const ADMIN_FAIL_MAX_REQUESTS = 5;
const RATE_LIMIT_PRUNE_THRESHOLD = 500;

const VALID_COLOR_KEYS = new Set<FriendColorKey>([
  'indigo',
  'teal',
  'rose',
  'orange',
  'violet',
  'sky',
  'fuchsia',
  'emerald',
]);

const BACKGATERS_DEFAULT_MEMBERS: Friend[] = [
  { id: 'bg-lance', name: 'Lance Chan', colorKey: 'indigo' },
  { id: 'bg-darryll', name: 'Darryll', colorKey: 'teal' },
  { id: 'bg-kheila', name: 'Kheila', colorKey: 'rose' },
  { id: 'bg-christine', name: 'Christine', colorKey: 'orange' },
  { id: 'bg-owyn', name: 'Owyn', colorKey: 'violet' },
];

const rateLimitBuckets = new Map<string, number[]>();
const failedCodeBuckets = new Map<string, number[]>();
const failedAdminBuckets = new Map<string, number[]>();

export function resetGroupRateLimitBuckets(): void {
  rateLimitBuckets.clear();
  failedCodeBuckets.clear();
  failedAdminBuckets.clear();
}

function getEffectiveBackGatersCode(): string {
  const envCode = (process.env.BACKGATERS_ACCESS_CODE ?? '').trim().toUpperCase();
  return GROUP_CODE_RE.test(envCode) ? envCode : 'BACKGATERS';
}

function createBackGatersServerGroup(code: string): FriendGroup {
  const now = new Date().toISOString();
  return {
    code,
    name: 'BackGaters',
    members: BACKGATERS_DEFAULT_MEMBERS.map((m) => ({ ...m })),
    createdAt: '2026-12-26T00:00:00.000Z',
    updatedAt: now,
    isBuiltIn: true,
  };
}

function getAllowedOrigin(request: Request): { allowed: boolean; originHeader: string | null } {
  const requestOrigin = request.headers.get('origin');
  if (!requestOrigin) {
    return { allowed: true, originHeader: null };
  }

  const allowedSet = new Set<string>();
  try {
    allowedSet.add(new URL(request.url).origin);
  } catch {
    // ignore invalid URL
  }

  const host = request.headers.get('host')?.trim();
  if (host) {
    allowedSet.add(`https://${host}`);
    allowedSet.add(`http://${host}`);
  }

  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  if (forwardedHost) {
    allowedSet.add(`https://${forwardedHost}`);
    allowedSet.add(`http://${forwardedHost}`);
  }

  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    allowedSet.add(`https://${vercelUrl}`);
  }

  const prodUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (prodUrl) {
    allowedSet.add(`https://${prodUrl}`);
  }

  for (const entry of (process.env.ALLOWED_ORIGIN ?? '').split(',')) {
    const trimmed = entry.trim();
    if (trimmed) allowedSet.add(trimmed);
  }

  if (allowedSet.has(requestOrigin)) {
    return { allowed: true, originHeader: requestOrigin };
  }
  return { allowed: false, originHeader: null };
}

function buildSecurityHeaders(originHeader: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Key',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
    'X-Content-Type-Options': 'nosniff',
  };
  if (originHeader) {
    headers['Access-Control-Allow-Origin'] = originHeader;
  }
  return headers;
}

function jsonResponse(
  body: unknown,
  status: number,
  headers: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  });
}

function getClientIp(request: Request): string {
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;

  const vercelFwd = request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim();
  if (vercelFwd) return vercelFwd;

  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (forwarded) return forwarded;

  return 'unknown';
}

function checkBucket(
  bucket: Map<string, number[]>,
  ip: string,
  windowMs: number,
  maxRequests: number,
  recordAttempt: boolean,
  now = Date.now()
): boolean {
  const cutoff = now - windowMs;
  if (bucket.size > RATE_LIMIT_PRUNE_THRESHOLD) {
    for (const [key, timestamps] of bucket.entries()) {
      const active = timestamps.filter((ts) => ts > cutoff);
      if (active.length === 0) bucket.delete(key);
      else bucket.set(key, active);
    }
  }

  const recent = (bucket.get(ip) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= maxRequests) {
    bucket.set(ip, recent);
    return true;
  }
  if (recordAttempt) {
    recent.push(now);
    bucket.set(ip, recent);
  }
  return false;
}

async function timingSafeSecretEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

async function readBoundedJson(
  request: Request,
  maxBytes: number
): Promise<{ ok: true; data: unknown } | { ok: false; status: number; error: string }> {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const len = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(len) && len > maxBytes) {
      return { ok: false, status: 413, error: 'Payload too large.' };
    }
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return { ok: false, status: 400, error: 'Unable to read request body.' };
  }

  if (rawText.length > maxBytes) {
    return { ok: false, status: 413, error: 'Payload too large.' };
  }

  try {
    return { ok: true, data: JSON.parse(rawText) };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON request body.' };
  }
}

function getRedisConfig(): { url: string; token: string } | null {
  const url = (
    process.env.KV_REST_API_URL ??
    process.env.UPSTASH_REDIS_REST_URL ??
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const token = (
    process.env.KV_REST_API_TOKEN ??
    process.env.UPSTASH_REDIS_REST_TOKEN ??
    ''
  ).trim();
  if (!url || !token) return null;
  return { url, token };
}

export async function hashGroupCode(code: string): Promise<string> {
  const pepper = process.env.GROUP_CODE_PEPPER ?? '';
  const data = new TextEncoder().encode(`${pepper}:${code}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function redisGetState(
  cfg: { url: string; token: string },
  key: string
): Promise<GroupCloudState | null> {
  const res = await fetch(`${cfg.url}/get/${encodeURIComponent(key)}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${cfg.token}` },
  });
  if (!res.ok) {
    throw new Error(`KV read failed (${res.status})`);
  }
  const data = (await res.json()) as { result?: string | null };
  if (!data?.result) return null;
  try {
    return JSON.parse(data.result) as GroupCloudState;
  } catch {
    return null;
  }
}

async function redisSetState(
  cfg: { url: string; token: string },
  key: string,
  state: GroupCloudState
): Promise<void> {
  const res = await fetch(`${cfg.url}/set/${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'text/plain; charset=utf-8',
    },
    body: JSON.stringify(state),
  });
  if (!res.ok) {
    throw new Error(`KV write failed (${res.status})`);
  }
}

function sanitizeMembers(raw: unknown): Friend[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_MEMBERS) {
    return null;
  }
  const colorList = Array.from(VALID_COLOR_KEYS);
  const sanitized: Friend[] = [];

  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
    const f = entry as Record<string, unknown>;
    const id = typeof f.id === 'string' ? f.id.trim().slice(0, 64) : '';
    const name = typeof f.name === 'string' ? f.name.trim().slice(0, 40) : '';
    if (!id || !name) return null;
    const colorKey =
      typeof f.colorKey === 'string' && VALID_COLOR_KEYS.has(f.colorKey as FriendColorKey)
        ? (f.colorKey as FriendColorKey)
        : colorList[i % colorList.length];
    sanitized.push({ id, name, colorKey });
  }
  return sanitized;
}

const SAFE_IMAGE_DATA_URL_RE =
  /^data:image\/(jpeg|jpg|png|webp|svg\+xml);(base64,|charset=utf-8,)/i;

function sanitizeRecord(val: unknown): SavedReceiptRecord | null {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return null;
  const r = val as Record<string, unknown>;
  if (
    typeof r.id !== 'string' ||
    typeof r.savedAt !== 'string' ||
    typeof r.grandTotalCents !== 'number' ||
    !Number.isFinite(r.grandTotalCents) ||
    !r.receipt ||
    typeof r.receipt !== 'object' ||
    !Array.isArray(r.friends)
  ) {
    return null;
  }
  const rec = r.receipt as Record<string, unknown>;
  if (
    typeof rec.merchantName !== 'string' ||
    typeof rec.date !== 'string' ||
    !Array.isArray(rec.items) ||
    typeof rec.imageDataUrl !== 'string' ||
    (rec.imageDataUrl !== '' && !SAFE_IMAGE_DATA_URL_RE.test(rec.imageDataUrl))
  ) {
    return null;
  }

  const safeImage =
    rec.imageDataUrl.length <= MAX_IMAGE_DATA_URL_IN_CLOUD ? rec.imageDataUrl : '';

  return {
    ...(r as unknown as SavedReceiptRecord),
    id: r.id.slice(0, 80),
    receipt: {
      ...(rec as unknown as SavedReceiptRecord['receipt']),
      merchantName: rec.merchantName.slice(0, 100),
      items: rec.items.slice(0, MAX_ITEMS_PER_RECORD),
      imageDataUrl: safeImage,
    },
  };
}

function mergeCloudHistory(
  existing: SavedReceiptRecord[],
  incoming: SavedReceiptRecord[],
  deletedIds: string[]
): SavedReceiptRecord[] {
  const deletedSet = new Set(deletedIds.slice(0, MAX_DELETED_IDS));
  const byId = new Map<string, SavedReceiptRecord>();
  for (const rawRec of [...existing, ...incoming]) {
    const rec = sanitizeRecord(rawRec);
    if (!rec || deletedSet.has(rec.id)) continue;
    const prev = byId.get(rec.id);
    if (!prev || rec.savedAt > prev.savedAt) {
      byId.set(rec.id, rec);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
    .slice(0, MAX_HISTORY_RECORDS);
}

export async function OPTIONS(request: Request): Promise<Response> {
  const { allowed, originHeader } = getAllowedOrigin(request);
  const headers = buildSecurityHeaders(originHeader);
  if (!allowed) {
    return new Response(null, { status: 403, headers });
  }
  return new Response(null, { status: 204, headers });
}

export async function GET(request: Request): Promise<Response> {
  const { allowed, originHeader } = getAllowedOrigin(request);
  const secHeaders = buildSecurityHeaders(originHeader);
  if (!allowed) {
    return jsonResponse({ error: 'Origin not allowed.' }, 403, secHeaders);
  }

  const url = new URL(request.url);
  const rawCode = (url.searchParams.get('code') ?? '').trim().toUpperCase();
  if (!GROUP_CODE_RE.test(rawCode)) {
    return jsonResponse({ error: 'Invalid group code.' }, 400, secHeaders);
  }

  const ip = getClientIp(request);
  if (checkBucket(rateLimitBuckets, ip, RATE_LIMIT_WINDOW_MS, RATE_LIMIT_MAX_REQUESTS, true)) {
    return jsonResponse({ error: 'Too many requests.' }, 429, secHeaders);
  }

  const backGatersCode = getEffectiveBackGatersCode();
  const cfg = getRedisConfig();
  if (!cfg) {
    if (rawCode === backGatersCode) {
      return jsonResponse(
        {
          ok: true,
          cloudEnabled: false,
          exists: true,
          state: {
            group: createBackGatersServerGroup(backGatersCode),
            history: [],
            updatedAt: new Date().toISOString(),
          },
        },
        200,
        secHeaders
      );
    }
    return jsonResponse(
      { ok: true, cloudEnabled: false, exists: false, state: null },
      200,
      secHeaders
    );
  }

  if (
    checkBucket(failedCodeBuckets, ip, RATE_LIMIT_WINDOW_MS, FAILED_CODE_MAX_REQUESTS, false)
  ) {
    return jsonResponse(
      { error: 'Too many failed code attempts. Please wait and try again.' },
      429,
      secHeaders
    );
  }

  try {
    const hash = await hashGroupCode(rawCode);
    const key = `kkb:grp:${hash}`;
    let state = await redisGetState(cfg, key);

    if (!state && rawCode === backGatersCode) {
      const seeded: GroupCloudState = {
        group: createBackGatersServerGroup(backGatersCode),
        history: [],
        updatedAt: new Date().toISOString(),
      };
      await redisSetState(cfg, key, seeded);
      state = seeded;
    }

    if (!state) {
      const locked = checkBucket(
        failedCodeBuckets,
        ip,
        RATE_LIMIT_WINDOW_MS,
        FAILED_CODE_MAX_REQUESTS,
        true
      );
      if (locked) {
        return jsonResponse(
          { error: 'Too many failed code attempts. Please wait and try again.' },
          429,
          secHeaders
        );
      }
      return jsonResponse(
        { ok: false, cloudEnabled: true, exists: false, error: 'Unknown group code.' },
        404,
        secHeaders
      );
    }

    return jsonResponse(
      { ok: true, cloudEnabled: true, exists: true, state },
      200,
      secHeaders
    );
  } catch {
    return jsonResponse({ error: 'Failed to load group state.' }, 502, secHeaders);
  }
}

/**
 * Owner-only group creation endpoint gated by `GROUP_ADMIN_SECRET`.
 */
export async function POST(request: Request): Promise<Response> {
  const { allowed, originHeader } = getAllowedOrigin(request);
  const secHeaders = buildSecurityHeaders(originHeader);
  if (!allowed) {
    return jsonResponse({ error: 'Origin not allowed.' }, 403, secHeaders);
  }

  const ip = getClientIp(request);
  if (
    checkBucket(failedAdminBuckets, ip, ADMIN_FAIL_WINDOW_MS, ADMIN_FAIL_MAX_REQUESTS, false)
  ) {
    return jsonResponse(
      { error: 'Too many failed owner key attempts. Try again later.' },
      429,
      secHeaders
    );
  }

  const adminSecret = process.env.GROUP_ADMIN_SECRET?.trim();
  if (!adminSecret) {
    return jsonResponse(
      { error: 'Owner group creation is not enabled on server.' },
      403,
      secHeaders
    );
  }

  const suppliedSecret = request.headers.get('x-admin-key')?.trim() ?? '';
  if (!suppliedSecret || !(await timingSafeSecretEqual(suppliedSecret, adminSecret))) {
    checkBucket(failedAdminBuckets, ip, ADMIN_FAIL_WINDOW_MS, ADMIN_FAIL_MAX_REQUESTS, true);
    return jsonResponse({ error: 'Invalid owner admin key.' }, 401, secHeaders);
  }

  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return jsonResponse({ error: 'Content-Type must be application/json.' }, 415, secHeaders);
  }

  const parsed = await readBoundedJson(request, MAX_CONTENT_LENGTH_BYTES);
  if (!parsed.ok) {
    return jsonResponse({ error: parsed.error }, parsed.status, secHeaders);
  }

  if (!parsed.data || typeof parsed.data !== 'object' || Array.isArray(parsed.data)) {
    return jsonResponse({ error: 'Invalid request payload.' }, 400, secHeaders);
  }

  const obj = parsed.data as Record<string, unknown>;
  const code = typeof obj.code === 'string' ? obj.code.trim().toUpperCase() : '';
  if (!GROUP_CODE_RE.test(code)) {
    return jsonResponse({ error: 'Invalid group code.' }, 400, secHeaders);
  }

  const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 60) : '';
  if (name.length < 2) {
    return jsonResponse({ error: 'Group name must be at least 2 characters.' }, 400, secHeaders);
  }

  const members = sanitizeMembers(obj.members);
  if (!members) {
    return jsonResponse({ error: 'Provide 1 to 25 valid group members.' }, 400, secHeaders);
  }

  const now = new Date().toISOString();
  const group: FriendGroup = {
    code,
    name,
    members,
    createdAt: now,
    updatedAt: now,
  };
  const state: GroupCloudState = {
    group,
    history: [],
    updatedAt: now,
  };

  const cfg = getRedisConfig();
  if (!cfg) {
    return jsonResponse({ ok: true, cloudEnabled: false, state }, 200, secHeaders);
  }

  try {
    const hash = await hashGroupCode(code);
    const key = `kkb:grp:${hash}`;
    const existing = await redisGetState(cfg, key);
    if (existing) {
      return jsonResponse(
        { error: 'A group with this code already exists.' },
        409,
        secHeaders
      );
    }

    await redisSetState(cfg, key, state);
    return jsonResponse({ ok: true, cloudEnabled: true, state }, 200, secHeaders);
  } catch {
    return jsonResponse({ error: 'Failed to create group.' }, 502, secHeaders);
  }
}

export async function PUT(request: Request): Promise<Response> {
  const { allowed, originHeader } = getAllowedOrigin(request);
  const secHeaders = buildSecurityHeaders(originHeader);
  if (!allowed) {
    return jsonResponse({ error: 'Origin not allowed.' }, 403, secHeaders);
  }

  const cfg = getRedisConfig();
  if (!cfg) {
    return jsonResponse({ ok: true, cloudEnabled: false, state: null }, 200, secHeaders);
  }

  if (
    checkBucket(
      rateLimitBuckets,
      getClientIp(request),
      RATE_LIMIT_WINDOW_MS,
      RATE_LIMIT_MAX_REQUESTS,
      true
    )
  ) {
    return jsonResponse({ error: 'Too many requests.' }, 429, secHeaders);
  }

  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return jsonResponse({ error: 'Content-Type must be application/json.' }, 415, secHeaders);
  }

  const parsed = await readBoundedJson(request, MAX_CONTENT_LENGTH_BYTES);
  if (!parsed.ok) {
    return jsonResponse({ error: parsed.error }, parsed.status, secHeaders);
  }

  if (!parsed.data || typeof parsed.data !== 'object' || Array.isArray(parsed.data)) {
    return jsonResponse({ error: 'Invalid request payload.' }, 400, secHeaders);
  }

  const obj = parsed.data as Record<string, unknown>;
  const code = typeof obj.code === 'string' ? obj.code.trim().toUpperCase() : '';
  if (!GROUP_CODE_RE.test(code)) {
    return jsonResponse({ error: 'Invalid group code.' }, 400, secHeaders);
  }

  const incomingGroup = obj.group as Record<string, unknown> | undefined;
  const members = sanitizeMembers(incomingGroup?.members);
  if (!incomingGroup || typeof incomingGroup.name !== 'string' || !members) {
    return jsonResponse({ error: 'Invalid group definition.' }, 400, secHeaders);
  }

  const incomingHistory = Array.isArray(obj.history)
    ? obj.history
        .map(sanitizeRecord)
        .filter((r): r is SavedReceiptRecord => r !== null)
    : [];
  const deletedIds = Array.isArray(obj.deletedIds)
    ? obj.deletedIds.filter((id): id is string => typeof id === 'string').slice(0, MAX_DELETED_IDS)
    : [];

  try {
    const hash = await hashGroupCode(code);
    const key = `kkb:grp:${hash}`;
    const existing = await redisGetState(cfg, key);

    if (!existing && code !== getEffectiveBackGatersCode()) {
      return jsonResponse(
        { error: 'Unknown group code. Only the owner can create new groups.' },
        404,
        secHeaders
      );
    }

    const now = new Date().toISOString();
    const mergedGroup: FriendGroup = {
      code,
      name: incomingGroup.name.trim().slice(0, 60) || code,
      members,
      createdAt: existing?.group.createdAt ?? now,
      updatedAt: now,
      isBuiltIn: existing?.group.isBuiltIn ?? code === getEffectiveBackGatersCode(),
    };

    const mergedState: GroupCloudState = {
      group: mergedGroup,
      history: mergeCloudHistory(existing?.history ?? [], incomingHistory, deletedIds),
      updatedAt: now,
    };

    await redisSetState(cfg, key, mergedState);
    return jsonResponse(
      { ok: true, cloudEnabled: true, state: mergedState },
      200,
      secHeaders
    );
  } catch {
    return jsonResponse({ error: 'Failed to save group state.' }, 502, secHeaders);
  }
}
