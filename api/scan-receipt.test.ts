import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GET,
  POST,
  reconcileReceiptPayload,
  resetCachedGeminiModel,
  resetRateLimitBuckets,
} from './scan-receipt';

const SAMPLE_IMAGE_DATA_URL = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';

describe('api/scan-receipt', () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetRateLimitBuckets();
    resetCachedGeminiModel();
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.ALLOWED_ORIGIN;
    delete process.env.VERCEL_URL;
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('GET returns health status without exposing secrets', async () => {
    const resUnconf = await GET(new Request('https://example.com/api/scan-receipt'));
    expect(resUnconf.status).toBe(200);
    expect(await resUnconf.json()).toEqual({ ok: true, configured: false });

    process.env.GEMINI_API_KEY = 'secret-key';
    const resConf = await GET(new Request('https://example.com/api/scan-receipt'));
    expect(resConf.status).toBe(200);
    expect(await resConf.json()).toEqual({ ok: true, configured: true });
  });

  it('returns 503 when no server API key is configured', async () => {
    const req = new Request('https://example.com/api/scan-receipt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageDataUrl: SAMPLE_IMAGE_DATA_URL }),
    });
    const res = await POST(req);
    expect(res.status).toBe(503);
  });

  it('rejects disallowed cross-origin requests with 403', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const req = new Request('https://example.com/api/scan-receipt', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        origin: 'https://evil-site.example',
      },
      body: JSON.stringify({ imageDataUrl: SAMPLE_IMAGE_DATA_URL }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('allows same-origin requests via x-forwarded-host alias even if request.url differs', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { thought: true, text: 'thinking about receipt...' },
                  {
                    text: JSON.stringify({
                      merchantName: 'Islandphoto Center, Inc.',
                      date: '2025-07-14',
                      tax: 12.86,
                      tip: 0,
                      discount: 0,
                      items: [
                        {
                          name: '2x2 ID Photo',
                          quantity: 1,
                          unitPrice: 120,
                          totalPrice: 120,
                          category: 'Other',
                          confidence: 0.92,
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    const req = new Request('https://tablens-git-main-internal.vercel.app/api/scan-receipt', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        origin: 'https://tablens.vercel.app',
        'x-forwarded-host': 'tablens.vercel.app',
        'x-real-ip': '5.6.7.8',
      },
      body: JSON.stringify({ imageDataUrl: SAMPLE_IMAGE_DATA_URL }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://tablens.vercel.app');
    const body = (await res.json()) as {
      payload: { merchantName: string; items: Array<{ name: string }> };
    };
    expect(body.payload.merchantName).toBe('Islandphoto Center, Inc.');
    expect(body.payload.items).toHaveLength(1);
  });

  it('rejects non-JSON Content-Type with 415', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const req = new Request('https://example.com/api/scan-receipt', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain', 'x-real-ip': '1.1.1.1' },
      body: 'not-json',
    });
    const res = await POST(req);
    expect(res.status).toBe(415);
  });

  it('rejects oversized Content-Length before parsing with 413', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const req = new Request('https://example.com/api/scan-receipt', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': '10000000',
        'x-real-ip': '2.2.2.2',
      },
      body: JSON.stringify({ imageDataUrl: SAMPLE_IMAGE_DATA_URL }),
    });
    const res = await POST(req);
    expect(res.status).toBe(413);
  });

  it('rejects oversized chunked request bodies without Content-Length with 413', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const oversizedBody = JSON.stringify({
      imageDataUrl: `data:image/jpeg;base64,${'A'.repeat(9_000_050)}`,
    });
    const req = new Request('https://example.com/api/scan-receipt', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-real-ip': '2.2.2.3',
      },
      body: oversizedBody,
    });
    const res = await POST(req);
    expect(res.status).toBe(413);
  });

  it('rejects invalid image formats with 400', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const req = new Request('https://example.com/api/scan-receipt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-real-ip': '1.2.3.4' },
      body: JSON.stringify({ imageDataUrl: 'data:application/pdf;base64,AAAA' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('sends thinkingBudget: 0 for gemini-2.5-flash via x-goog-api-key header', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      merchantName: 'Islandphoto Center, Inc.',
                      date: '2025-07-14',
                      tax: 12.86,
                      tip: 0,
                      discount: 0,
                      items: [],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const req = new Request('https://example.com/api/scan-receipt', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        origin: 'https://example.com',
        'x-real-ip': '5.6.7.8',
      },
      body: JSON.stringify({ imageDataUrl: SAMPLE_IMAGE_DATA_URL }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).not.toContain('test-gemini-key');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(
      'test-gemini-key'
    );
    const sentBody = JSON.parse(String(init.body)) as {
      generationConfig?: { thinkingConfig?: { thinkingBudget?: number } };
    };
    expect(sentBody.generationConfig?.thinkingConfig?.thinkingBudget).toBe(0);
  });

  it('discovers and caches an active Gemini model when default returns 404', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';

    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/v1beta/models/gemini-2.5-flash:generateContent')) {
        return new Response(JSON.stringify({ error: { code: 404 } }), { status: 404 });
      }
      if (url === 'https://generativelanguage.googleapis.com/v1beta/models') {
        return new Response(
          JSON.stringify({
            models: [
              {
                name: 'models/embedding-001',
                supportedGenerationMethods: ['embedContent'],
              },
              {
                name: 'models/gemini-2.5-flash-lite',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-3.5-flash',
                supportedGenerationMethods: ['generateContent'],
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/v1beta/models/gemini-3.5-flash:generateContent')) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        merchantName: 'Islandphoto Center, Inc.',
                        date: '2025-07-14',
                        tax: 12.86,
                        tip: 0,
                        discount: 0,
                        items: [{ name: '2x2 Photo', quantity: 1, totalPrice: 120 }],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response('unexpected', { status: 500 });
    });

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    // First request triggers discovery and caches gemini-3.5-flash
    const res1 = await POST(
      new Request('https://example.com/api/scan-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '7.7.7.7' },
        body: JSON.stringify({ imageDataUrl: SAMPLE_IMAGE_DATA_URL }),
      })
    );
    expect(res1.status).toBe(200);
    const body1 = (await res1.json()) as { payload: { merchantName: string } };
    expect(body1.payload.merchantName).toBe('Islandphoto Center, Inc.');

    // Second request uses cached model directly without calling /v1beta/models again
    fetchMock.mockClear();
    const res2 = await POST(
      new Request('https://example.com/api/scan-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '7.7.7.7' },
        body: JSON.stringify({ imageDataUrl: SAMPLE_IMAGE_DATA_URL }),
      })
    );
    expect(res2.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('gemini-3.5-flash:generateContent');
  });

  it('prefers flash models over non-flash models, sets minimal thinking on Gemini 3, and cascades past 429', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';

    const calledModels: string[] = [];
    let gemini35ThinkingLevel: string | undefined;

    globalThis.fetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes('/v1beta/models/gemini-2.5-flash:generateContent')) {
        calledModels.push('gemini-2.5-flash');
        return new Response(JSON.stringify({ error: { code: 404 } }), { status: 404 });
      }
      if (url === 'https://generativelanguage.googleapis.com/v1beta/models') {
        return new Response(
          JSON.stringify({
            models: [
              {
                name: 'models/gemini-4-carbon',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-3.5-flash',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-2.5-flash-lite',
                supportedGenerationMethods: ['generateContent'],
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/v1beta/models/gemini-3.5-flash:generateContent')) {
        calledModels.push('gemini-3.5-flash');
        const parsedBody = JSON.parse(String(init?.body ?? '{}')) as {
          generationConfig?: { thinkingConfig?: { thinkingLevel?: string } };
        };
        gemini35ThinkingLevel = parsedBody.generationConfig?.thinkingConfig?.thinkingLevel;
        return new Response(JSON.stringify({ error: { code: 429 } }), { status: 429 });
      }
      if (url.includes('/v1beta/models/gemini-2.5-flash-lite:generateContent')) {
        calledModels.push('gemini-2.5-flash-lite');
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        merchantName: 'Islandphoto Center, Inc.',
                        items: [{ name: '2x2 ID Photo', quantity: 1, totalPrice: 120 }],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response('unexpected', { status: 500 });
    }) as unknown as typeof fetch;

    const res = await POST(
      new Request('https://example.com/api/scan-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '8.8.8.8' },
        body: JSON.stringify({ imageDataUrl: SAMPLE_IMAGE_DATA_URL }),
      })
    );

    expect(res.status).toBe(200);
    // gemini-3.5-flash tried with MINIMAL thinking, cascaded past 429 to 2.5-flash-lite, never 4-carbon
    expect(calledModels).toEqual([
      'gemini-2.5-flash',
      'gemini-3.5-flash',
      'gemini-2.5-flash-lite',
    ]);
    expect(gemini35ThinkingLevel).toBe('MINIMAL');
  });

  it('enforces per-IP rate limit (429 after 15 requests)', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    globalThis.fetch = vi.fn().mockImplementation(async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ merchantName: 'Test', items: [] }) }],
              },
            },
          ],
        }),
        { status: 200 }
      )
    ) as unknown as typeof fetch;

    for (let i = 0; i < 15; i++) {
      const res = await POST(
        new Request('https://example.com/api/scan-receipt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-real-ip': '9.9.9.9' },
          body: JSON.stringify({ imageDataUrl: SAMPLE_IMAGE_DATA_URL }),
        })
      );
      expect(res.status).toBe(200);
    }

    const blocked = await POST(
      new Request('https://example.com/api/scan-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '9.9.9.9' },
        body: JSON.stringify({ imageDataUrl: SAMPLE_IMAGE_DATA_URL }),
      })
    );
    expect(blocked.status).toBe(429);
  });

  it('reconcileReceiptPayload zeros double-counted VAT and converts box_2d to bbox', () => {
    const reconciled = reconcileReceiptPayload({
      merchantName: 'Self-Service Supermarket',
      total: 895,
      tax: 95.89,
      tip: 0,
      discount: 0,
      items: [
        { name: 'Hotcake Mix', quantity: 2, unitPrice: 35, totalPrice: 70, box_2d: [182, 210, 240, 780] },
        { name: 'Rest', quantity: 1, unitPrice: 825, totalPrice: 825 },
      ],
    }) as {
      tax: number;
      taxIncluded: boolean;
      items: Array<{ bbox?: { x: number; y: number; width: number; height: number } }>;
    };

    expect(reconciled.tax).toBe(0);
    expect(reconciled.taxIncluded).toBe(true);
    expect(reconciled.items[0].bbox).toEqual({
      x: 0.21,
      y: 0.182,
      width: 0.57,
      height: 0.058,
    });
  });

  it('sends responseSchema and retries without advanced config on HTTP 400', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';

    let attempt = 0;
    const fetchMock = vi.fn().mockImplementation(async () => {
      attempt += 1;
      if (attempt === 1) {
        return new Response(JSON.stringify({ error: { code: 400 } }), { status: 400 });
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      merchantName: 'Test Store',
                      total: 100,
                      tax: 0,
                      items: [{ name: 'Coffee', quantity: 1, unitPrice: 100, totalPrice: 100 }],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      );
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await POST(
      new Request('https://example.com/api/scan-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '10.10.10.10' },
        body: JSON.stringify({ imageDataUrl: SAMPLE_IMAGE_DATA_URL }),
      })
    );

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstBody = JSON.parse(String(fetchMock.mock.calls[0][1].body)) as {
      generationConfig?: { responseSchema?: unknown; thinkingConfig?: unknown };
    };
    const secondBody = JSON.parse(String(fetchMock.mock.calls[1][1].body)) as {
      generationConfig?: { responseSchema?: unknown; thinkingConfig?: unknown };
    };
    expect(firstBody.generationConfig?.responseSchema).toBeDefined();
    expect(firstBody.generationConfig?.thinkingConfig).toBeDefined();
    expect(secondBody.generationConfig?.responseSchema).toBeUndefined();
    expect(secondBody.generationConfig?.thinkingConfig).toBeUndefined();
  });
});
