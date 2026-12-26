import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST, resetRateLimitBuckets } from './scan-receipt';

const SAMPLE_IMAGE_DATA_URL = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';

describe('api/scan-receipt', () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetRateLimitBuckets();
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.ALLOWED_ORIGIN;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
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

  it('calls Gemini via x-goog-api-key header on same-origin and omits internal provider name', async () => {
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
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://example.com');

    const body = (await res.json()) as {
      provider?: string;
      payload: { merchantName: string; items: Array<{ name: string }> };
    };
    expect(body.provider).toBeUndefined();
    expect(body.payload.merchantName).toBe('Islandphoto Center, Inc.');
    expect(body.payload.items).toHaveLength(1);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).not.toContain('test-gemini-key');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(
      'test-gemini-key'
    );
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
});
