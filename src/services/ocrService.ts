import { createWorker } from 'tesseract.js';
import type {
  BoundingBox,
  ItemCategory,
  ReceiptData,
  ReceiptItem,
  VisionSettings,
} from '../types/receipt';
import { dollarsToCents } from '../engine/splitCalculator';

export interface RawOcrLine {
  text: string;
  confidence: number; // 0..1
  bbox?: BoundingBox;
}

export interface ParsedReceiptResult {
  merchantName: string;
  date: string;
  items: ReceiptItem[];
  taxCents: number;
  tipCents: number;
  discountCents: number;
}

export const MAX_RECEIPT_FILE_BYTES = 15 * 1024 * 1024; // 15 MB
export const ALLOWED_RECEIPT_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export function validateReceiptImageFile(file: {
  type: string;
  size: number;
}): { ok: true } | { ok: false; reason: string } {
  if (!ALLOWED_RECEIPT_MIME_TYPES.has(file.type.toLowerCase())) {
    return {
      ok: false,
      reason: 'Unsupported file type. Upload a JPG, PNG, or WebP receipt image.',
    };
  }
  if (file.size <= 0) {
    return { ok: false, reason: 'The selected image file is empty.' };
  }
  if (file.size > MAX_RECEIPT_FILE_BYTES) {
    return {
      ok: false,
      reason: 'Receipt image exceeds the 15 MB size limit.',
    };
  }
  return { ok: true };
}

const DRINK_KEYWORDS = [
  'latte',
  'espresso',
  'cappuccino',
  'americano',
  'coffee',
  'matcha',
  'tea',
  'boba',
  'juice',
  'soda',
  'cola',
  'sprite',
  'water',
  'sparkling',
  'kombucha',
  'beer',
  'ipa',
  'lager',
  'ale',
  'stout',
  'wine',
  'cabernet',
  'pinot',
  'chardonnay',
  'prosecco',
  'champagne',
  'cocktail',
  'spritz',
  'margarita',
  'mojito',
  'negroni',
  'martini',
  'whiskey',
  'bourbon',
  'tequila',
  'gin',
  'vodka',
  'smoothie',
  'tonic',
  'pour over',
  'cold brew',
];

const GROCERY_KEYWORDS = [
  'milk',
  'oatly',
  'almond milk',
  'eggs',
  'bread',
  'sourdough',
  'loaf',
  'butter',
  'cheese',
  'brie',
  'cheddar',
  'yogurt',
  'apple',
  'apples',
  'banana',
  'avocado',
  'spinach',
  'kale',
  'lettuce',
  'tomato',
  'onion',
  'garlic',
  'potato',
  'rice',
  'pasta',
  'olive oil',
  'flour',
  'sugar',
  'cereal',
  'oatmeal',
  'chicken',
  'beef',
  'salmon',
  'tofu',
  'produce',
  'organic',
  'org ',
  'jar',
  'chips',
  'tortilla',
  'beans',
  'paper towel',
  'detergent',
];

const FOOD_KEYWORDS = [
  'burger',
  'pizza',
  'margherita',
  'pepperoni',
  'pasta',
  'rigatoni',
  'spaghetti',
  'ramen',
  'udon',
  'pho',
  'taco',
  'burrito',
  'nachos',
  'fries',
  'salad',
  'soup',
  'sandwich',
  'steak',
  'salmon',
  'wings',
  'arancini',
  'burrata',
  'calamari',
  'sushi',
  'roll',
  'dumpling',
  'gyoza',
  'croissant',
  'bun',
  'muffin',
  'cake',
  'tiramisu',
  'gelato',
  'ice cream',
  'dessert',
  'waffle',
  'pancake',
  'omelet',
  'bowl',
  'curry',
  'rice bowl',
  'appetizer',
];

/**
 * Classifies a line item name into Food, Drinks, Groceries, or Other.
 */
export function categorizeItemName(name: string): ItemCategory {
  const lower = name.toLowerCase();
  if (DRINK_KEYWORDS.some((kw) => lower.includes(kw))) return 'Drinks';
  if (GROCERY_KEYWORDS.some((kw) => lower.includes(kw))) return 'Groceries';
  if (FOOD_KEYWORDS.some((kw) => lower.includes(kw))) return 'Food';
  return 'Other';
}

const NOISE_LINE_PATTERNS = [
  /\bsub[\s-]*total\b/i,
  /\btotal(\s+sales|\s+amount(\s+due)?)?\b/i,
  /\bvatable\s+sales\b/i,
  /\bvat[\s-]*exempt\b/i,
  /\bzero[\s-]*rated\b/i,
  /\bamount[\s-]*net[\s-]*of[\s-]*vat\b/i,
  /\bwithholding\b|\bw\/h\s*tax\b/i,
  /\bsc\/pwd\b|\bsole\s*parent\b/i,
  /\bvat\s*reg\b|\btin\s*[:#]?\s*\d/i,
  /\bbalance\b/i,
  /\bamount\s+due\b/i,
  /\bchange\b/i,
  /\bcash\b/i,
  /\bvisa\b/i,
  /\bmastercard\b/i,
  /\bamex\b/i,
  /\bdebit\b/i,
  /\bcredit\b/i,
  /\bauth\s*(code|#)/i,
  /\bthank\s*you\b/i,
  /\bserver\b/i,
  /\btable\s*#/i,
  /\bguest(s)?\b/i,
  /\btel[:\s]/i,
  /\bwww\./i,
];

function parsePriceToCents(raw: string): number | null {
  let cleaned = raw
    .replace(/₱|PHP|Php|php|\$/g, '')
    .replace(/^[Pp](?=\s*\d)/, '')
    .replace(/\s+/g, '');

  // Handle comma thousands ("1,250.00") vs European comma decimals ("5,25")
  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(cleaned)) {
    cleaned = cleaned.replace(/,/g, '');
  } else {
    cleaned = cleaned.replace(',', '.');
  }

  const num = Number.parseFloat(cleaned);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100);
}

function extractDateFromText(lines: RawOcrLine[]): string {
  const today = new Date().toISOString().slice(0, 10);
  for (const line of lines.slice(0, 10)) {
    const isoMatch = line.text.match(
      /\b(20\d{2})[-/](0?[1-9]|1[0-2])[-/](0?[1-9]|[12]\d|3[01])\b/
    );
    if (isoMatch) {
      return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
    }
    const usMatch = line.text.match(
      /\b(0?[1-9]|1[0-2])[-/](0?[1-9]|[12]\d|3[01])[-/](20\d{2}|\d{2})\b/
    );
    if (usMatch) {
      const yr = usMatch[3].length === 2 ? `20${usMatch[3]}` : usMatch[3];
      return `${yr}-${usMatch[1].padStart(2, '0')}-${usMatch[2].padStart(2, '0')}`;
    }
  }
  return today;
}

function extractMerchantName(lines: RawOcrLine[]): string {
  for (const line of lines.slice(0, 6)) {
    const trimmed = line.text.trim();
    if (trimmed.length < 3) continue;
    if (/^\d+[\s-]/.test(trimmed)) continue;
    if (/\d{2}[:/]\d{2}/.test(trimmed)) continue;
    if (/[₱$]\d+|\bPHP\s*\d+/i.test(trimmed)) continue;
    if (/receipt|order|check|invoice/i.test(trimmed)) continue;
    return trimmed.replace(/[^a-zA-Z0-9\s&'.,-]/g, '').trim().slice(0, 80) || 'Scanned Receipt';
  }
  return 'Scanned Receipt';
}

/**
 * Parses raw OCR lines into structured merchant info, line items, tax, tip, and discount.
 */
export function parseReceiptLines(lines: RawOcrLine[]): ParsedReceiptResult {
  const merchantName = extractMerchantName(lines);
  const date = extractDateFromText(lines);

  let taxCents = 0;
  let tipCents = 0;
  let discountCents = 0;
  const items: ReceiptItem[] = [];

  lines.forEach((rawLine, index) => {
    const text = rawLine.text.trim();
    if (!text) return;

    // Match decimal prices, currency-prefixed whole numbers (₱120, PHP 250, P120),
    // or tabular trailing integers separated by 2+ spaces.
    const decimalMatch = text.match(
      /(-?(?:₱|PHP|Php|P|\$)?\s*(?:\d{1,3}(?:,\d{3})+|\d{1,5})(?:[.,]\d{2}))\s*[A-Za-z]?$/
    );
    const wholeCurrencyMatch = !decimalMatch
      ? text.match(/(-?(?:₱|PHP|Php|P|\$)\s*(?:\d{1,3}(?:,\d{3})+|\d{1,5}))\s*$/)
      : null;
    const tabularWholeMatch =
      !decimalMatch && !wholeCurrencyMatch
        ? text.match(/\s{2,}(\d{2,5})\s*$/)
        : null;

    const priceMatch = decimalMatch ?? wholeCurrencyMatch ?? tabularWholeMatch;
    if (!priceMatch) return;

    const rawPriceStr = priceMatch[1];
    const isNegative =
      rawPriceStr.includes('-') || /\b(discount|promo|coupon|savings)\b/i.test(text);
    const parsedCents = parsePriceToCents(rawPriceStr.replace('-', ''));
    if (parsedCents === null || parsedCents === 0) return;

    const labelPart = text.slice(0, priceMatch.index).replace(/[.·_-]{2,}/g, ' ').trim();

    if (NOISE_LINE_PATTERNS.some((re) => re.test(labelPart))) {
      return;
    }
    if (/\b(sales\s*)?tax\b|\bhst\b|\bgst\b|\b(add:\s*)?vat\b/i.test(labelPart)) {
      taxCents += parsedCents;
      return;
    }
    if (/\b(tip|gratuity|service\s*charge)\b/i.test(labelPart)) {
      tipCents += parsedCents;
      return;
    }
    if (isNegative || /\b(discount|promo|coupon|off)\b/i.test(labelPart)) {
      discountCents += parsedCents;
      return;
    }

    if (labelPart.length < 2) return;

    let quantity = 1;
    let cleanName = labelPart;
    const qtyMatch = labelPart.match(/^(\d{1,2})\s*(?:x|×|@)?\s+(.+)$/i);
    if (qtyMatch) {
      const q = Number.parseInt(qtyMatch[1], 10);
      if (q >= 1 && q <= 25) {
        quantity = q;
        cleanName = qtyMatch[2].trim();
      }
    }

    cleanName = cleanName
      .replace(/\s*@\s*(?:₱|PHP|Php|P|\$)?\s*(?:\d{1,3}(?:,\d{3})+|\d+)[.,]\d{2}\s*$/i, '')
      .trim();
    if (!cleanName) cleanName = labelPart;

    const unitPriceCents = Math.round(parsedCents / quantity);
    const category = categorizeItemName(cleanName);

    items.push({
      id: `ocr-item-${index + 1}-${Date.now().toString(36).slice(-4)}`,
      name: cleanName.slice(0, 120),
      quantity,
      unitPriceCents,
      totalPriceCents: parsedCents,
      category,
      confidence: Math.max(0, Math.min(1, rawLine.confidence)),
      bbox: rawLine.bbox,
      assignedFriendIds: [],
      rawText: text.slice(0, 200),
    });
  });

  return {
    merchantName,
    date,
    items,
    taxCents,
    tipCents,
    discountCents,
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read uploaded image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode receipt image.'));
    img.src = src;
  });
}

function preprocessImageForOcr(img: HTMLImageElement): {
  dataUrl: string;
  width: number;
  height: number;
} {
  const natW = img.naturalWidth || img.width || 800;
  const natH = img.naturalHeight || img.height || 1200;
  const scale = natW < 1400 ? Math.min(3, Math.ceil(1600 / natW)) : 1;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(natW * scale);
  canvas.height = Math.round(natH * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: img.src, width: natW, height: natH };
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;

  // Build luminance histogram for percentile auto-levels contrast stretch
  const hist = new Uint32Array(256);
  const pixelCount = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    hist[lum] += 1;
  }

  const lowTarget = Math.floor(pixelCount * 0.03);
  const highTarget = Math.floor(pixelCount * 0.93);
  let acc = 0;
  let lowBound = 0;
  let highBound = 255;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= lowTarget) {
      lowBound = v;
      break;
    }
  }
  acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= highTarget) {
      highBound = v;
      break;
    }
  }

  const span = Math.max(24, highBound - lowBound);
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const stretched = Math.max(0, Math.min(255, ((lum - lowBound) / span) * 255));
    data[i] = stretched;
    data[i + 1] = stretched;
    data[i + 2] = stretched;
  }
  ctx.putImageData(imageData, 0, 0);
  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: canvas.width,
    height: canvas.height,
  };
}

export async function scanReceiptWithTesseract(
  file: File,
  onProgress?: (pct: number, status: string) => void
): Promise<ReceiptData> {
  const check = validateReceiptImageFile(file);
  if (!check.ok) {
    throw new Error(check.reason);
  }

  onProgress?.(5, 'Loading receipt image…');
  const imageDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(imageDataUrl);
  const imageWidth = img.naturalWidth || img.width || 800;
  const imageHeight = img.naturalHeight || img.height || 1200;

  onProgress?.(15, 'Enhancing image contrast & resolution…');
  const preprocessed = preprocessImageForOcr(img);

  onProgress?.(25, 'Initializing Tesseract OCR…');
  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        const pct = Math.round(30 + m.progress * 60);
        onProgress?.(pct, 'Reading receipt text…');
      }
    },
  });

  try {
    // Request blocks output explicitly so Tesseract.js v6 populates lines + bboxes
    const result = await worker.recognize(preprocessed.dataUrl, {}, { blocks: true });
    onProgress?.(92, 'Extracting line items & prices…');

    const rawLines: RawOcrLine[] = [];
    const dataAny = result.data as unknown as {
      lines?: Array<{
        text: string;
        confidence: number;
        bbox?: { x0: number; y0: number; x1: number; y1: number };
      }>;
      blocks?: Array<{
        paragraphs?: Array<{
          lines?: Array<{
            text: string;
            confidence: number;
            bbox?: { x0: number; y0: number; x1: number; y1: number };
          }>;
        }>;
      }>;
      text?: string;
    };

    const collectedLines =
      dataAny.lines && dataAny.lines.length > 0
        ? dataAny.lines
        : (dataAny.blocks ?? []).flatMap((b) =>
            (b.paragraphs ?? []).flatMap((p) => p.lines ?? [])
          );

    for (const line of collectedLines) {
      const normalizedBbox: BoundingBox | undefined = line.bbox
        ? {
            x: Math.max(0, Math.min(1, line.bbox.x0 / preprocessed.width)),
            y: Math.max(0, Math.min(1, line.bbox.y0 / preprocessed.height)),
            width: Math.max(
              0.02,
              Math.min(1, (line.bbox.x1 - line.bbox.x0) / preprocessed.width)
            ),
            height: Math.max(
              0.015,
              Math.min(1, (line.bbox.y1 - line.bbox.y0) / preprocessed.height)
            ),
          }
        : undefined;

      rawLines.push({
        text: line.text ?? '',
        confidence: typeof line.confidence === 'number' ? line.confidence / 100 : 0.75,
        bbox: normalizedBbox,
      });
    }

    if (rawLines.length === 0 && dataAny.text) {
      for (const t of dataAny.text.split('\n')) {
        rawLines.push({ text: t, confidence: 0.75 });
      }
    }

    const parsed = parseReceiptLines(rawLines);
    onProgress?.(100, 'Complete');

    return {
      id: `receipt-${Date.now()}`,
      merchantName: parsed.merchantName,
      date: parsed.date,
      imageDataUrl,
      imageWidth,
      imageHeight,
      items: parsed.items,
      taxCents: parsed.taxCents,
      tipCents: parsed.tipCents,
      discountCents: parsed.discountCents,
      ocrSource: 'tesseract',
      rawOcrText: dataAny.text,
    };
  } finally {
    await worker.terminate();
  }
}

function normalizeCategory(raw?: unknown): ItemCategory {
  if (raw === 'Food' || raw === 'Drinks' || raw === 'Groceries' || raw === 'Other') {
    return raw;
  }
  return typeof raw === 'string' ? categorizeItemName(raw) : 'Other';
}

function clampBbox(raw: unknown): BoundingBox | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const b = raw as Record<string, unknown>;
  if (
    typeof b.x !== 'number' ||
    typeof b.y !== 'number' ||
    typeof b.width !== 'number' ||
    typeof b.height !== 'number'
  ) {
    return undefined;
  }
  if (![b.x, b.y, b.width, b.height].every(Number.isFinite)) return undefined;
  return {
    x: Math.max(0, Math.min(1, b.x)),
    y: Math.max(0, Math.min(1, b.y)),
    width: Math.max(0.01, Math.min(1, b.width)),
    height: Math.max(0.01, Math.min(1, b.height)),
  };
}

function clampCents(dollars: unknown): number {
  if (typeof dollars !== 'number' || !Number.isFinite(dollars) || dollars < 0) {
    return 0;
  }
  return Math.min(10_000_000, dollarsToCents(dollars));
}

/**
 * Strictly validates and sanitizes untrusted Vision LLM JSON output.
 */
export function validateVisionPayload(raw: unknown): {
  merchantName: string;
  date: string;
  taxCents: number;
  tipCents: number;
  discountCents: number;
  items: ReceiptItem[];
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid Vision AI JSON payload');
  }
  const obj = raw as Record<string, unknown>;
  const merchantName =
    typeof obj.merchantName === 'string' && obj.merchantName.trim()
      ? obj.merchantName.trim().slice(0, 100)
      : 'Scanned Receipt';

  const date =
    typeof obj.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.date.trim())
      ? obj.date.trim()
      : new Date().toISOString().slice(0, 10);

  const rawItems = Array.isArray(obj.items) ? obj.items.slice(0, 200) : [];
  const items: ReceiptItem[] = rawItems
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
    .map((item, idx) => {
      const qty =
        typeof item.quantity === 'number' && Number.isFinite(item.quantity)
          ? Math.max(1, Math.min(999, Math.round(item.quantity)))
          : 1;
      const totalCents = clampCents(item.totalPrice ?? item.unitPrice ?? 0);
      const unitCents =
        item.unitPrice !== undefined
          ? clampCents(item.unitPrice)
          : Math.round(totalCents / qty);
      const rawName = typeof item.name === 'string' ? item.name.trim() : '';
      const name = (rawName || `Item ${idx + 1}`).slice(0, 120);
      const confidence =
        typeof item.confidence === 'number' && Number.isFinite(item.confidence)
          ? Math.max(0, Math.min(1, item.confidence))
          : 0.94;

      return {
        id: `ai-item-${idx + 1}-${Date.now().toString(36).slice(-4)}`,
        name,
        quantity: qty,
        unitPriceCents: unitCents,
        totalPriceCents: totalCents,
        category: normalizeCategory(item.category || name),
        confidence,
        bbox: clampBbox(item.bbox),
        assignedFriendIds: [],
      };
    });

  return {
    merchantName,
    date,
    taxCents: clampCents(obj.tax),
    tipCents: clampCents(obj.tip),
    discountCents: clampCents(obj.discount),
    items,
  };
}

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

function compressImageForProxy(img: HTMLImageElement): string {
  const natW = img.naturalWidth || img.width || 800;
  const natH = img.naturalHeight || img.height || 1200;
  const maxDim = 1600;
  const ratio = natW > maxDim || natH > maxDim ? Math.min(maxDim / natW, maxDim / natH) : 1;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(natW * ratio));
  canvas.height = Math.max(1, Math.round(natH * ratio));
  const ctx = canvas.getContext('2d');
  if (!ctx) return img.src;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

const VISION_TIMEOUT_MS = 28_000;

/**
 * Runs Built-in Server Proxy, BYOK OpenAI, or BYOK Gemini Vision extraction,
 * falling back gracefully to client-side Tesseract.js on missing keys, timeouts, or errors.
 */
export async function scanReceiptWithVisionAI(
  file: File,
  settings: VisionSettings,
  onProgress?: (pct: number, status: string) => void
): Promise<{ receipt: ReceiptData; fallbackReason?: string }> {
  const fileCheck = validateReceiptImageFile(file);
  if (!fileCheck.ok) {
    throw new Error(fileCheck.reason);
  }

  if (settings.provider === 'tesseract') {
    const receipt = await scanReceiptWithTesseract(file, onProgress);
    return { receipt };
  }

  if (
    (settings.provider === 'openai' || settings.provider === 'gemini') &&
    !settings.apiKey.trim()
  ) {
    const receipt = await scanReceiptWithTesseract(file, onProgress);
    return {
      receipt,
      fallbackReason: 'No personal API key set — parsed locally with Tesseract.js',
    };
  }

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), VISION_TIMEOUT_MS);

  try {
    const providerLabel =
      settings.provider === 'builtin'
        ? 'Built-in AI Vision'
        : settings.provider === 'openai'
          ? 'OpenAI Vision'
          : 'Gemini Vision';
    onProgress?.(15, `Preparing image for ${providerLabel}…`);
    const imageDataUrl = await readFileAsDataUrl(file);
    const img = await loadImageElement(imageDataUrl);
    const imageWidth = img.naturalWidth || img.width || 800;
    const imageHeight = img.naturalHeight || img.height || 1200;

    let rawJsonText = '';
    let parsedPayload: unknown = null;

    if (settings.provider === 'builtin') {
      onProgress?.(45, 'Analyzing receipt with Built-in AI Vision…');
      const compressed = compressImageForProxy(img);
      const proxyUrl =
        (import.meta.env?.VITE_VISION_PROXY_URL as string | undefined)?.trim() ||
        '/api/scan-receipt';

      const res = await fetch(proxyUrl, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl: compressed }),
      });

      if (!res.ok) {
        let errMsg = `Proxy status ${res.status}`;
        try {
          const errJson = (await res.json()) as { error?: string };
          if (errJson?.error) errMsg = errJson.error;
        } catch {
          // ignore
        }
        throw new Error(errMsg);
      }

      const data = (await res.json()) as { payload?: unknown };
      parsedPayload = data?.payload;
    } else if (settings.provider === 'openai') {
      onProgress?.(45, 'Analyzing receipt with OpenAI Vision…');
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${settings.apiKey.trim()}`,
        },
        body: JSON.stringify({
          model: settings.model || 'gpt-4o-mini',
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
        throw new Error(`OpenAI API status ${res.status}`);
      }
      const data = await res.json();
      rawJsonText = data?.choices?.[0]?.message?.content ?? '';
    } else {
      onProgress?.(45, 'Analyzing receipt with Gemini Vision…');
      const base64Match = imageDataUrl.match(/^data:([^;]+);base64,(.+)$/);
      const mimeType = base64Match?.[1] ?? 'image/jpeg';
      const base64Data = base64Match?.[2] ?? '';
      const modelName = settings.model || 'gemini-2.5-flash';

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          modelName
        )}:generateContent`,
        {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': settings.apiKey.trim(),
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
        throw new Error(`Gemini API status ${res.status}`);
      }
      const data = await res.json();
      rawJsonText = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    }

    onProgress?.(85, 'Validating AI response…');
    if (parsedPayload === null) {
      const cleaned = rawJsonText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```$/i, '')
        .trim();
      parsedPayload = JSON.parse(cleaned);
    }
    const validated = validateVisionPayload(parsedPayload);

    onProgress?.(100, 'Complete');
    return {
      receipt: {
        id: `receipt-${Date.now()}`,
        merchantName: validated.merchantName,
        date: validated.date,
        imageDataUrl,
        imageWidth,
        imageHeight,
        items: validated.items,
        taxCents: validated.taxCents,
        tipCents: validated.tipCents,
        discountCents: validated.discountCents,
        ocrSource: settings.provider,
      },
    };
  } catch (err) {
    const safeReason =
      err instanceof DOMException && err.name === 'AbortError'
        ? 'Request timed out'
        : err instanceof Error
          ? err.message
          : 'Vision AI unavailable';
    onProgress?.(20, 'Vision AI unavailable — falling back to Tesseract.js…');
    const receipt = await scanReceiptWithTesseract(file, onProgress);
    return {
      receipt,
      fallbackReason: `Vision AI fallback (${safeReason}) — parsed locally with Tesseract.js`,
    };
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}
