import type { FriendGroup, GroupCloudState, SavedReceiptRecord } from '../src/types/receipt';

const GROUP_CODE_RE = /^[A-Z0-9][A-Z0-9-]{3,31}$/;
const MAX_CONTENT_LENGTH_BYTES = 2_500_000;
const MAX_HISTORY_RECORDS = 100;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 60;
const RATE_LIMIT_PRUNE_THRESHOLD = 500;

const rateLimitBuckets = new Map<string, number[]>();

export function resetGroupRateLimitBuckets(): void {
  rateLimitBuckets.clear();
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
    'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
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

function isRateLimited(ip: string, now = Date.now()): boolean {
  const cutoff = now - RATE_LIMIT_WINDOW_MS;

  if (rateLimitBuckets.size > RATE_LIMIT_PRUNE_THRESHOLD) {
    for (const [key, timestamps] of rateLimitBuckets.entries()) {
      const active = timestamps.filter((ts) => ts > cutoff);
      if (active.length === 0) {
        rateLimitBuckets.delete(key);
      } else {
        rateLimitBuckets.set(key, active);
      }
    }
  }

  const recent = (rateLimitBuckets.get(ip) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    rateLimitBuckets.set(ip, recent);
    return true;
  }
  recent.push(now);
  rateLimitBuckets.set(ip, recent);
  return false;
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

const SAFE_IMAGE_DATA_URL_RE =
  /^data:image\/(jpeg|jpg|png|webp|svg\+xml);(base64,|charset=utf-8,)/i;

function isValidRecord(val: unknown): val is SavedReceiptRecord {
  if (!val || typeof val !== 'object') return false;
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
    return false;
  }
  const rec = r.receipt as Record<string, unknown>;
  if (
    typeof rec.merchantName !== 'string' ||
    typeof rec.date !== 'string' ||
    !Array.isArray(rec.items) ||
    typeof rec.imageDataUrl !== 'string' ||
    (rec.imageDataUrl !== '' && !SAFE_IMAGE_DATA_URL_RE.test(rec.imageDataUrl))
  ) {
    return false;
  }
  return true;
}

function mergeCloudHistory(
  existing: SavedReceiptRecord[],
  incoming: SavedReceiptRecord[],
  deletedIds: string[]
): SavedReceiptRecord[] {
  const deletedSet = new Set(deletedIds);
  const byId = new Map<string, SavedReceiptRecord>();
  for (const rec of [...existing, ...incoming]) {
    if (!isValidRecord(rec) || deletedSet.has(rec.id)) continue;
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

  const cfg = getRedisConfig();
  if (!cfg) {
    return jsonResponse({ ok: true, cloudEnabled: false, state: null }, 200, secHeaders);
  }

  if (isRateLimited(getClientIp(request))) {
    return jsonResponse({ error: 'Too many requests.' }, 429, secHeaders);
  }

  try {
    const hash = await hashGroupCode(rawCode);
    const state = await redisGetState(cfg, `kkb:grp:${hash}`);
    return jsonResponse({ ok: true, cloudEnabled: true, state }, 200, secHeaders);
  } catch {
    return jsonResponse({ error: 'Failed to load group state.' }, 502, secHeaders);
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

  if (isRateLimited(getClientIp(request))) {
    return jsonResponse({ error: 'Too many requests.' }, 429, secHeaders);
  }

  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return jsonResponse({ error: 'Content-Type must be application/json.' }, 415, secHeaders);
  }

  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const len = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(len) && len > MAX_CONTENT_LENGTH_BYTES) {
      return jsonResponse({ error: 'Payload too large.' }, 413, secHeaders);
    }
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400, secHeaders);
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return jsonResponse({ error: 'Invalid request payload.' }, 400, secHeaders);
  }

  const obj = body as Record<string, unknown>;
  const code = typeof obj.code === 'string' ? obj.code.trim().toUpperCase() : '';
  if (!GROUP_CODE_RE.test(code)) {
    return jsonResponse({ error: 'Invalid group code.' }, 400, secHeaders);
  }

  const incomingGroup = obj.group as FriendGroup | undefined;
  if (
    !incomingGroup ||
    typeof incomingGroup !== 'object' ||
    typeof incomingGroup.name !== 'string' ||
    !Array.isArray(incomingGroup.members) ||
    incomingGroup.members.length === 0
  ) {
    return jsonResponse({ error: 'Invalid group definition.' }, 400, secHeaders);
  }

  const incomingHistory = Array.isArray(obj.history)
    ? obj.history.filter(isValidRecord)
    : [];
  const deletedIds = Array.isArray(obj.deletedIds)
    ? obj.deletedIds.filter((id): id is string => typeof id === 'string')
    : [];

  try {
    const hash = await hashGroupCode(code);
    const key = `kkb:grp:${hash}`;
    const existing = await redisGetState(cfg, key);
    const now = new Date().toISOString();

    const mergedGroup: FriendGroup = {
      ...incomingGroup,
      code,
      name: incomingGroup.name.trim().slice(0, 60) || code,
      updatedAt: now,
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
