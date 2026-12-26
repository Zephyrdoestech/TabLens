const VISION_SYSTEM_PROMPT = `Extract receipt or invoice data (including handwritten items, quantities, prices without .00 decimals, and Philippine BIR VAT invoices) into strict JSON with this exact shape (all monetary values as plain numbers in Philippine Pesos / PHP):
{
  "merchantName": "string",
  "date": "YYYY-MM-DD",
  "total": 0.00,
  "tax": 0.00,
  "taxIncluded": false,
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
      "box_2d": [300, 100, 350, 900]
    }
  ]
}
Rules:
- "total" is the final Grand Total / Total Amount Due printed on the receipt.
- CRITICAL VAT rule: Philippine BIR receipts almost always include 12% VAT inside item prices (e.g. "70.00V" with "Vatable Sales" + "VAT Amount" printed below Total for tax reporting). If sum(items.totalPrice) + tip - discount already equals the printed "total", set "tax" to 0 and "taxIncluded" to true. Only set "tax" > 0 when tax is added on top of item prices.
- "box_2d" is [ymin, xmin, ymax, xmax] as integers on a 0..1000 scale tightly framing each item's row on the image.
Return ONLY valid JSON without markdown fences.`;

const GEMINI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    merchantName: { type: 'STRING' },
    date: { type: 'STRING' },
    total: { type: 'NUMBER' },
    tax: { type: 'NUMBER' },
    taxIncluded: { type: 'BOOLEAN' },
    tip: { type: 'NUMBER' },
    discount: { type: 'NUMBER' },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          quantity: { type: 'INTEGER' },
          unitPrice: { type: 'NUMBER' },
          totalPrice: { type: 'NUMBER' },
          category: { type: 'STRING', enum: ['Food', 'Drinks', 'Groceries', 'Other'] },
          confidence: { type: 'NUMBER' },
          box_2d: { type: 'ARRAY', items: { type: 'INTEGER' } },
        },
        required: ['name', 'quantity', 'unitPrice', 'totalPrice', 'category'],
      },
    },
  },
  required: ['merchantName', 'items'],
};

const MAX_IMAGE_DATA_URL_LENGTH = 8_000_000;
const MAX_CONTENT_LENGTH_BYTES = 9_000_000;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 15;
const RATE_LIMIT_PRUNE_THRESHOLD = 500;
const TOTAL_SCAN_TIMEOUT_MS = 45_000;
const PER_MODEL_TIMEOUT_MS = 14_000;

const EXCLUDED_MODEL_TOKENS = [
  'embedding',
  'tts',
  'audio',
  'imagen',
  'veo',
  'live',
  'robotics',
  'computer-use',
  'learnlm',
  'gemma',
  'aqa',
  'bisheng',
];

const rateLimitBuckets = new Map<string, number[]>();
let cachedWorkingGeminiModel: string | null = null;

function toCents(val: unknown): number {
  return typeof val === 'number' && Number.isFinite(val) && val > 0
    ? Math.round(val * 100)
    : 0;
}

function box2dToBbox(raw: unknown): { x: number; y: number; width: number; height: number } | undefined {
  if (!Array.isArray(raw) || raw.length !== 4) return undefined;
  const nums = raw.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN));
  if (nums.some(Number.isNaN)) return undefined;
  const [ymin, xmin, ymax, xmax] = nums.map((n) => Math.max(0, Math.min(1000, n)));
  if (xmax <= xmin || ymax <= ymin) return undefined;
  return {
    x: Number((xmin / 1000).toFixed(4)),
    y: Number((ymin / 1000).toFixed(4)),
    width: Number(Math.max(0.01, (xmax - xmin) / 1000).toFixed(4)),
    height: Number(Math.max(0.01, (ymax - ymin) / 1000).toFixed(4)),
  };
}

/**
 * Normalizes Gemini `box_2d` coordinates into `bbox` and prevents double-counting
 * VAT on VAT-inclusive receipts where item prices already sum to the printed total.
 */
export function reconcileReceiptPayload(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return raw;
  }
  const obj = { ...(raw as Record<string, unknown>) };
  const rawItems = Array.isArray(obj.items) ? obj.items : [];

  let itemsSumCents = 0;
  const normalizedItems = rawItems.map((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return entry;
    const item = { ...(entry as Record<string, unknown>) };
    const lineCents = toCents(item.totalPrice ?? item.unitPrice);
    itemsSumCents += lineCents;
    if (!item.bbox && item.box_2d !== undefined) {
      const converted = box2dToBbox(item.box_2d);
      if (converted) {
        item.bbox = converted;
      }
    }
    return item;
  });

  obj.items = normalizedItems;

  const totalCents = toCents(obj.total);
  const taxCents = toCents(obj.tax);
  const tipCents = toCents(obj.tip);
  const discountCents = toCents(obj.discount);

  if (taxCents > 0) {
    if (totalCents > 0) {
      const errWithoutTax = Math.abs(itemsSumCents + tipCents - discountCents - totalCents);
      const errWithTax = Math.abs(itemsSumCents + taxCents + tipCents - discountCents - totalCents);
      const tolerance = Math.max(5, Math.round(totalCents * 0.005));
      if (
        (errWithoutTax <= tolerance && errWithoutTax < errWithTax) ||
        (obj.taxIncluded === true && errWithoutTax <= errWithTax)
      ) {
        obj.tax = 0;
        obj.taxIncluded = true;
      }
    } else if (obj.taxIncluded === true) {
      obj.tax = 0;
    }
  }

  return obj;
}

export function resetRateLimitBuckets(): void {
  rateLimitBuckets.clear();
}

export function resetCachedGeminiModel(): void {
  cachedWorkingGeminiModel = null;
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

function scoreGeminiModel(id: string): number {
  const lower = id.toLowerCase();
  const verMatch = lower.match(/^gemini-(\d+)(?:\.(\d+))?/);
  const major = verMatch ? Number.parseInt(verMatch[1], 10) : 0;
  const minor = verMatch?.[2] ? Number.parseInt(verMatch[2], 10) : 0;

  let score = major * 100 + minor * 10;
  // Always rank Flash models ahead of non-flash paid/preview models (e.g. carbon/pro)
  if (lower.includes('flash')) score += 10_000;
  // Prioritize ultra-fast, high-quota flash-lite models within the same generation
  if (lower.includes('lite')) score += 50;
  else if (lower.includes('flash')) score += 25;
  if (lower.includes('pro')) score += 15;
  if (lower.includes('preview') || lower.includes('exp')) score -= 15;
  return score;
}

async function discoverGeminiModels(
  apiKey: string,
  parentSignal: AbortSignal
): Promise<string[]> {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  parentSignal.addEventListener('abort', onParentAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), 6_000);

  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'x-goog-api-key': apiKey,
      },
    });
    if (!res.ok) return [];

    const data = (await res.json()) as {
      models?: Array<{
        name?: string;
        supportedGenerationMethods?: string[];
      }>;
    };

    const candidates = (data.models ?? [])
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
      .map((m) => (m.name ?? '').replace(/^models\//, '').trim())
      .filter((id) => {
        const lower = id.toLowerCase();
        return (
          lower.startsWith('gemini-') &&
          !EXCLUDED_MODEL_TOKENS.some((tok) => lower.includes(tok))
        );
      })
      .sort((a, b) => scoreGeminiModel(b) - scoreGeminiModel(a));

    return candidates.slice(0, 8);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
    parentSignal.removeEventListener('abort', onParentAbort);
  }
}

async function callGeminiModel(
  model: string,
  apiKey: string,
  mimeType: string,
  base64Data: string,
  parentSignal: AbortSignal
): Promise<Response> {
  const sendRequest = async (includeAdvancedConfig: boolean): Promise<Response> => {
    const controller = new AbortController();
    const onParentAbort = () => controller.abort();
    parentSignal.addEventListener('abort', onParentAbort, { once: true });
    const timer = setTimeout(() => controller.abort(), PER_MODEL_TIMEOUT_MS);

    try {
      const generationConfig: Record<string, unknown> = {
        temperature: 0.1,
        maxOutputTokens: 2048,
        responseMimeType: 'application/json',
      };

      if (includeAdvancedConfig) {
        generationConfig.responseSchema = GEMINI_RESPONSE_SCHEMA;
        if (/^gemini-3/i.test(model)) {
          generationConfig.thinkingConfig = { thinkingLevel: 'MINIMAL' };
        } else if (/^gemini-2\.5/i.test(model)) {
          generationConfig.thinkingConfig = { thinkingBudget: 0 };
        }
      }

      return await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent`,
        {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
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
    } finally {
      clearTimeout(timer);
      parentSignal.removeEventListener('abort', onParentAbort);
    }
  };

  const res = await sendRequest(true);
  if (res.status === 400 && !parentSignal.aborted) {
    return sendRequest(false);
  }
  return res;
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
    const rawText = await request.text();
    if (rawText.length > MAX_CONTENT_LENGTH_BYTES) {
      return jsonResponse({ error: 'Receipt image payload too large.' }, 413, secHeaders);
    }
    body = JSON.parse(rawText);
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
  const timeoutId = setTimeout(() => controller.abort(), TOTAL_SCAN_TIMEOUT_MS);

  try {
    let rawJsonText = '';

    if (geminiKey) {
      const envModel = process.env.GEMINI_MODEL?.trim();
      const initialCandidates = Array.from(
        new Set(
          [envModel, cachedWorkingGeminiModel, 'gemini-2.5-flash'].filter(
            (m): m is string => Boolean(m)
          )
        )
      );

      let activeRes: Response | null = null;
      let lastModel = initialCandidates[0] ?? 'gemini-2.5-flash';
      let lastTimedOut = false;
      const shouldCascade = (status: number) =>
        status === 404 || status === 429 || status === 403 || status === 400;

      const tryModel = async (model: string): Promise<boolean> => {
        lastModel = model;
        try {
          const res = await callGeminiModel(
            model,
            geminiKey,
            mimeType,
            base64Data,
            controller.signal
          );
          activeRes = res;
          lastTimedOut = false;
          if (res.ok) {
            cachedWorkingGeminiModel = model;
            return true;
          }
          return !shouldCascade(res.status);
        } catch (err) {
          if (controller.signal.aborted) {
            throw err;
          }
          // Per-model 12s timeout or transient abort — cascade to next model
          lastTimedOut = err instanceof DOMException && err.name === 'AbortError';
          return false;
        }
      };

      for (const model of initialCandidates) {
        if (await tryModel(model)) break;
      }

      const firstAttemptRes = activeRes as Response | null;
      if (!firstAttemptRes || !firstAttemptRes.ok) {
        if (
          !firstAttemptRes ||
          lastTimedOut ||
          shouldCascade(firstAttemptRes.status)
        ) {
          const discovered = await discoverGeminiModels(geminiKey, controller.signal);
          const triedSet = new Set(initialCandidates);
          const freshCandidates = discovered
            .filter((m) => !triedSet.has(m))
            .slice(0, 6);

          for (const model of freshCandidates) {
            if (await tryModel(model)) break;
          }
        }
      }

      const finalRes = activeRes as Response | null;
      if (!finalRes || !finalRes.ok) {
        if (lastTimedOut && !finalRes) {
          return jsonResponse(
            {
              error: `Receipt scan timed out on ${lastModel}. Try again or use Offline Scan.`,
            },
            504,
            secHeaders
          );
        }
        const statusCode = finalRes?.status ?? 404;
        return jsonResponse(
          {
            error: `Receipt scanner upstream error (HTTP ${statusCode} on ${lastModel}).`,
          },
          502,
          secHeaders
        );
      }

      const data = (await finalRes.json()) as {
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
    const payload = reconcileReceiptPayload(JSON.parse(cleaned));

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
