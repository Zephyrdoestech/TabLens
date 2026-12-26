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
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 15;
const UPSTREAM_TIMEOUT_MS = 25_000;

const rateLimitBuckets = new Map<string, number[]>();

export function resetRateLimitBuckets(): void {
  rateLimitBuckets.clear();
}

function getCorsHeaders(request: Request): Record<string, string> {
  const allowedOrigin = process.env.ALLOWED_ORIGIN?.trim();
  const requestOrigin = request.headers.get('origin');
  const originHeader = allowedOrigin
    ? allowedOrigin === '*' || allowedOrigin === requestOrigin
      ? requestOrigin || '*'
      : allowedOrigin
    : requestOrigin || '*';

  return {
    'Access-Control-Allow-Origin': originHeader,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
  };
}

function jsonResponse(
  body: unknown,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders,
    },
  });
}

function isRateLimited(ip: string, now = Date.now()): boolean {
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const recent = (rateLimitBuckets.get(ip) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    rateLimitBuckets.set(ip, recent);
    return true;
  }
  recent.push(now);
  rateLimitBuckets.set(ip, recent);
  return false;
}

export async function OPTIONS(request: Request): Promise<Response> {
  return new Response(null, { status: 204, headers: getCorsHeaders(request) });
}

export async function POST(request: Request): Promise<Response> {
  const cors = getCorsHeaders(request);

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (!geminiKey && !openaiKey) {
    return jsonResponse(
      { error: 'Built-in AI Vision is not configured on this server yet.' },
      503,
      cors
    );
  }

  const forwarded = request.headers.get('x-forwarded-for');
  const clientIp = forwarded?.split(',')[0]?.trim() || 'unknown';
  if (isRateLimited(clientIp)) {
    return jsonResponse(
      { error: 'Rate limit exceeded. Please wait a few minutes and try again.' },
      429,
      cors
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400, cors);
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return jsonResponse({ error: 'Invalid request payload.' }, 400, cors);
  }

  const imageDataUrl = (body as Record<string, unknown>).imageDataUrl;
  if (typeof imageDataUrl !== 'string') {
    return jsonResponse({ error: 'Missing imageDataUrl.' }, 400, cors);
  }
  if (imageDataUrl.length > MAX_IMAGE_DATA_URL_LENGTH) {
    return jsonResponse({ error: 'Receipt image payload too large.' }, 413, cors);
  }

  const match = imageDataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    return jsonResponse(
      { error: 'Unsupported image format. Use JPG, PNG, or WebP.' },
      400,
      cors
    );
  }

  const mimeType = match[1].toLowerCase();
  const base64Data = match[2];

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    let rawJsonText = '';
    let usedProvider: 'gemini' | 'openai' = 'gemini';

    if (geminiKey) {
      usedProvider = 'gemini';
      const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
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
            generationConfig: {
              temperature: 0.1,
              responseMimeType: 'application/json',
            },
          }),
        }
      );

      if (!res.ok) {
        return jsonResponse(
          { error: `Vision provider error (${res.status}).` },
          502,
          cors
        );
      }

      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      rawJsonText = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    } else if (openaiKey) {
      usedProvider = 'openai';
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
          { error: `Vision provider error (${res.status}).` },
          502,
          cors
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

    return jsonResponse({ payload, provider: usedProvider }, 200, cors);
  } catch (err) {
    const isTimeout = err instanceof DOMException && err.name === 'AbortError';
    return jsonResponse(
      { error: isTimeout ? 'Vision request timed out.' : 'Failed to parse receipt.' },
      isTimeout ? 504 : 502,
      cors
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
