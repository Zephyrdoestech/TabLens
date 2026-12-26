import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GET,
  PUT,
  hashGroupCode,
  resetGroupRateLimitBuckets,
} from './group-state';
import { BACKGATERS_FRIENDS } from '../src/data/demoPresets';

describe('api/group-state', () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetGroupRateLimitBuckets();
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.GROUP_CODE_PEPPER;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('returns cloudEnabled: false gracefully when KV/Redis is not configured', async () => {
    const res = await GET(
      new Request('https://example.com/api/group-state?code=BACKGATERS')
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      cloudEnabled: false,
      state: null,
    });
  });

  it('rejects disallowed cross-origin requests with 403', async () => {
    const res = await GET(
      new Request('https://example.com/api/group-state?code=BACKGATERS', {
        headers: { origin: 'https://evil.example' },
      })
    );
    expect(res.status).toBe(403);
  });

  it('rejects invalid group codes with 400', async () => {
    const res = await GET(
      new Request('https://example.com/api/group-state?code=AB')
    );
    expect(res.status).toBe(400);
  });

  it('stores and merges group history in Upstash Redis using hashed group keys', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example.upstash.io';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'secret-token';

    const kvStore = new Map<string, string>();
    globalThis.fetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const parsedUrl = new URL(url);
      if (parsedUrl.pathname.startsWith('/get/')) {
        const key = decodeURIComponent(parsedUrl.pathname.slice('/get/'.length));
        return new Response(
          JSON.stringify({ result: kvStore.get(key) ?? null }),
          { status: 200 }
        );
      }
      if (parsedUrl.pathname.startsWith('/set/')) {
        const key = decodeURIComponent(parsedUrl.pathname.slice('/set/'.length));
        kvStore.set(key, String(init?.body ?? ''));
        return new Response(JSON.stringify({ result: 'OK' }), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    }) as unknown as typeof fetch;

    const expectedHash = await hashGroupCode('BACKGATERS');
    expect(expectedHash).toMatch(/^[a-f0-9]{64}$/);

    const putRes = await PUT(
      new Request('https://example.com/api/group-state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '1.2.3.4' },
        body: JSON.stringify({
          code: 'BACKGATERS',
          group: {
            code: 'BACKGATERS',
            name: 'BackGaters',
            members: BACKGATERS_FRIENDS,
            createdAt: '2026-12-26T00:00:00.000Z',
            updatedAt: '2026-12-26T00:00:00.000Z',
          },
          history: [
            {
              id: 'rec-1',
              savedAt: '2026-12-26T10:00:00.000Z',
              grandTotalCents: 89500,
              friends: BACKGATERS_FRIENDS,
              paidByFriendId: 'bg-darryll',
              categoryTotalsCents: { Food: 0, Drinks: 0, Groceries: 89500, 'Tax & Tip': 0, Other: 0 },
              receipt: {
                id: 'r1',
                merchantName: 'Supermarket',
                date: '2026-12-26',
                imageDataUrl: '',
                imageWidth: 100,
                imageHeight: 100,
                items: [],
                taxCents: 0,
                tipCents: 0,
                discountCents: 0,
                ocrSource: 'scan',
              },
            },
          ],
        }),
      })
    );

    expect(putRes.status).toBe(200);
    expect(kvStore.has(`kkb:grp:${expectedHash}`)).toBe(true);

    const getRes = await GET(
      new Request('https://example.com/api/group-state?code=BACKGATERS', {
        headers: { 'x-real-ip': '1.2.3.4' },
      })
    );
    expect(getRes.status).toBe(200);
    const getBody = (await getRes.json()) as {
      cloudEnabled: boolean;
      state: { group: { name: string }; history: Array<{ id: string }> };
    };
    expect(getBody.cloudEnabled).toBe(true);
    expect(getBody.state.group.name).toBe('BackGaters');
    expect(getBody.state.history.map((h) => h.id)).toEqual(['rec-1']);
  });
});
