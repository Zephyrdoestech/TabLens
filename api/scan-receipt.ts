const VISION_SYSTEM_PROMPT = `Extract receipt or invoice data (including handwritten items, quantities, prices without .00 decimals, and Philippine BIR VAT invoices) into strict JSON with this exact shape (all monetary values as plain numbers in Philippine Pesos / PHP):
{
  "merchantName": "string",
  "date": "YYYY-MM-DD",
  "tax": 0.00,
  "tip": 0.00,
  "discount": 0.00,
  "items": [
    {
      "name": "string",
      "quantity": 1,
      "unitPrice": 0.00,
      "totalPrice": 0.00,
      "category": "Food" | "Drinks" | "Groceries" | "Other",
      "confidence": 0.95,
      "bbox": { "x": 0.1, "y": 0.3, "width": 0.8, "height": 0.05 }
    }
  ]
}
For bbox, estimate normalized 0..1 coordinates on the image for each item row. Return ONLY valid JSON without markdown fences.`;

const MAX_IMAGE_DATA_URL_LENGTH = 8_000_000;
const MAX_CONTENT_LENGTH_BYTES = 9_000_000;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 15;
const RATE_LIMIT_PRUNE_THRESHOLD = 500;
const UPSTREAM_TIMEOUT_MS = 25_000;

const rateLimitBuckets = new Map<string, number[]>();

export function resetRateLimitBuckets(): void {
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
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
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

export async function GET(request: Request): Promise<Response> {
  const { allowed, originHeader } = getAllowedOrigin(request);
  const secHeaders = buildSecurityHeaders(originHeader);
  if (!allowed) {
    return jsonResponse({ error: 'Origin not allowed.' }, 403, secHeaders);
  }

  const configured = Boolean(
    process.env.GEMINI_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim()
  );
  return jsonResponse({ ok: true, configured }, 200, secHeaders);
}

export async function OPTIONS(request: Request): Promise<Response> {
  const { allowed, originHeader } = getAllowedOrigin(request);
  const headers = buildSecurityHeaders(originHeader);
  if (!allowed) {
    return new Response(null, { status: 403, headers });
  }
  return new Response(null, { status: 204, headers });
}

export async function POST(request: Request): Promise<Response> {
  const { allowed, originHeader } = getAllowedOrigin(request);
  const secHeaders = buildSecurityHeaders(originHeader);

  if (!allowed) {
    return jsonResponse({ error: 'Origin not allowed.' }, 403, secHeaders);
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (!geminiKey && !openaiKey) {
    return jsonResponse(
      { error: 'Receipt scanner service is not configured.' },
      503,
      secHeaders
    );
  }

  const clientIp = getClientIp(request);
  if (isRateLimited(clientIp)) {
    return jsonResponse(
      { error: 'Too many scan requests. Please wait a few minutes and try again.' },
      429,
      secHeaders
    );
  }

  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return jsonResponse(
      { error: 'Content-Type must be application/json.' },
      415,
      secHeaders
    );
  }

  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const contentLength = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(contentLength) && contentLength > MAX_CONTENT_LENGTH_BYTES) {
      return jsonResponse({ error: 'Receipt image payload too large.' }, 413, secHeaders);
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

  const imageDataUrl = (body as Record<string, unknown>).imageDataUrl;
  if (typeof imageDataUrl !== 'string') {
    return jsonResponse({ error: 'Missing imageDataUrl.' }, 400, secHeaders);
  }
  if (imageDataUrl.length > MAX_IMAGE_DATA_URL_LENGTH) {
    return jsonResponse({ error: 'Receipt image payload too large.' }, 413, secHeaders);
  }

  const match = imageDataUrl.match(
    /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/i
  );
  if (!match) {
    return jsonResponse(
      { error: 'Unsupported image format. Use JPG, PNG, or WebP.' },
      400,
      secHeaders
    );
  }

  const mimeType = match[1].toLowerCase();
  const base64Data = match[2];

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    let rawJsonText = '';

    if (geminiKey) {
      const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
      const generationConfig: Record<string, unknown> = {
        temperature: 0.1,
        responseMimeType: 'application/json',
      };
      if (model.startsWith('gemini-2.5-')) {
        generationConfig.thinkingConfig = { thinkingBudget: 0 };
      }

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent`,
        {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': geminiKey,
          },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: VISION_SYSTEM_PROMPT },
                  { inline_data: { mime_type: mimeType, data: base64Data } },
                ],
              },
            ],
            generationConfig,
          }),
        }
      );

      if (!res.ok) {
        return jsonResponse(
          { error: `Receipt scanner upstream error (HTTP ${res.status}).` },
          502,
          secHeaders
        );
      }

      const data = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string; thought?: boolean }> };
        }>;
      };
      const parts = data?.candidates?.[0]?.content?.parts ?? [];
      const jsonPart =
        parts.find((p) => !p.thought && typeof p.text === 'string' && p.text.trim()) ??
        parts.find((p) => typeof p.text === 'string' && p.text.trim());
      rawJsonText = jsonPart?.text ?? '';
    } else if (openaiKey) {
      const model = process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: VISION_SYSTEM_PROMPT },
            {
              role: 'user',
              content: [
                { type: 'text', text: 'Parse this receipt into structured JSON.' },
                { type: 'image_url', image_url: { url: imageDataUrl } },
              ],
            },
          ],
          temperature: 0.1,
        }),
      });

      if (!res.ok) {
        return jsonResponse(
          { error: `Receipt scanner upstream error (HTTP ${res.status}).` },
          502,
          secHeaders
        );
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawJsonText = data?.choices?.[0]?.message?.content ?? '';
    }

    const cleaned = rawJsonText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    const payload = JSON.parse(cleaned);

    return jsonResponse({ payload }, 200, secHeaders);
  } catch (err) {
    const isTimeout = err instanceof DOMException && err.name === 'AbortError';
    return jsonResponse(
      {
        error: isTimeout
          ? 'Receipt scan timed out. Please try again.'
          : 'Unable to parse receipt scan response.',
      },
      isTimeout ? 504 : 502,
      secHeaders
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
