import type {
  BoundingBox,
  ItemCategory,
  ReceiptData,
  ReceiptItem,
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
  printedTotalCents?: number;
  taxIncluded?: boolean;
}

/**
 * Prevents double-counting VAT on VAT-inclusive receipts where item prices already
 * sum to the printed grand total.
 */
export function reconcileTaxAgainstPrintedTotal(params: {
  itemsSubtotalCents: number;
  taxCents: number;
  tipCents: number;
  discountCents: number;
  printedTotalCents?: number;
  taxIncluded?: boolean;
}): { taxCents: number; taxIncluded: boolean } {
  const {
    itemsSubtotalCents,
    taxCents,
    tipCents,
    discountCents,
    printedTotalCents = 0,
    taxIncluded = false,
  } = params;

  if (taxCents > 0) {
    if (printedTotalCents > 0) {
      const errWithoutTax = Math.abs(
        itemsSubtotalCents + tipCents - discountCents - printedTotalCents
      );
      const errWithTax = Math.abs(
        itemsSubtotalCents + taxCents + tipCents - discountCents - printedTotalCents
      );
      const tolerance = Math.max(5, Math.round(printedTotalCents * 0.005));
      if (
        (errWithoutTax <= tolerance && errWithoutTax < errWithTax) ||
        (taxIncluded && errWithoutTax <= errWithTax)
      ) {
        return { taxCents: 0, taxIncluded: true };
      }
    } else if (taxIncluded) {
      return { taxCents: 0, taxIncluded: true };
    }
  }

  return {
    taxCents,
    taxIncluded: Boolean(taxIncluded && taxCents === 0),
  };
}

export const MAX_RECEIPT_FILE_BYTES = 25 * 1024 * 1024; // 25 MB for modern phone camera photos
export const ALLOWED_RECEIPT_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const ALLOWED_IMAGE_EXT_RE = /\.(jpe?g|png|webp|heic|heif)$/i;

export function validateReceiptImageFile(file: {
  type: string;
  size: number;
  name?: string;
}): { ok: true } | { ok: false; reason: string } {
  const mime = file.type.trim().toLowerCase();
  const hasAllowedMime = mime ? ALLOWED_RECEIPT_MIME_TYPES.has(mime) : false;
  const hasAllowedExt =
    !mime && typeof file.name === 'string' && ALLOWED_IMAGE_EXT_RE.test(file.name.trim());

  if (!hasAllowedMime && !hasAllowedExt) {
    return {
      ok: false,
      reason: 'Unsupported file type. Take or upload a JPG, PNG, WebP, or HEIC receipt photo.',
    };
  }
  if (file.size <= 0) {
    return { ok: false, reason: 'The selected image file is empty.' };
  }
  if (file.size > MAX_RECEIPT_FILE_BYTES) {
    return {
      ok: false,
      reason: 'Receipt photo exceeds the 25 MB size limit.',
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
  /\bvatable(?:\s+sales)?\b/i,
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
  let printedTotalCents = 0;
  let hasVatInclusiveClue = false;
  const items: ReceiptItem[] = [];

  lines.forEach((rawLine, index) => {
    const text = rawLine.text.trim();
    if (!text) return;

    if (/\bvatable\b|\bvat[\s-]*inclusive\b|\bvat\s+amount\b/i.test(text)) {
      hasVatInclusiveClue = true;
    }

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

    if (
      /^(?:grand\s*)?total(?:\s+amount(?:\s+due)?)?$/i.test(labelPart) &&
      !/sub[\s-]*total|tender|item/i.test(labelPart)
    ) {
      printedTotalCents = parsedCents;
      return;
    }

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

  const itemsSubtotalCents = items.reduce((sum, item) => sum + item.totalPriceCents, 0);
  const reconciled = reconcileTaxAgainstPrintedTotal({
    itemsSubtotalCents,
    taxCents,
    tipCents,
    discountCents,
    printedTotalCents,
    taxIncluded: hasVatInclusiveClue,
  });

  return {
    merchantName,
    date,
    items,
    taxCents: reconciled.taxCents,
    tipCents,
    discountCents,
    printedTotalCents: printedTotalCents > 0 ? printedTotalCents : undefined,
    taxIncluded: reconciled.taxIncluded,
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
    img.onerror = () =>
      reject(
        new Error(
          'Could not decode this photo format. Try taking a JPG or PNG photo.'
        )
      );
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

  onProgress?.(15, 'Enhancing image contrast & resolution…');
  const preprocessed = preprocessImageForOcr(img);

  onProgress?.(25, 'Preparing local reader…');
  const { createWorker } = await import('tesseract.js');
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
    const displayImage = compressImageForProxy(img);
    onProgress?.(100, 'Complete');

    return {
      id: `receipt-${Date.now()}`,
      merchantName: parsed.merchantName,
      date: parsed.date,
      imageDataUrl: displayImage.dataUrl,
      imageWidth: displayImage.width,
      imageHeight: displayImage.height,
      items: parsed.items,
      taxCents: parsed.taxCents,
      tipCents: parsed.tipCents,
      discountCents: parsed.discountCents,
      printedTotalCents: parsed.printedTotalCents,
      taxIncluded: parsed.taxIncluded,
      ocrSource: 'scan',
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

function parseBox2d(raw: unknown): BoundingBox | undefined {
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
  printedTotalCents?: number;
  taxIncluded: boolean;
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
        bbox: clampBbox(item.bbox) ?? parseBox2d(item.box_2d),
        assignedFriendIds: [],
      };
    });

  const itemsSubtotalCents = items.reduce((sum, item) => sum + item.totalPriceCents, 0);
  const printedTotalCents = clampCents(obj.total);
  const tipCents = clampCents(obj.tip);
  const discountCents = clampCents(obj.discount);
  const reconciled = reconcileTaxAgainstPrintedTotal({
    itemsSubtotalCents,
    taxCents: clampCents(obj.tax),
    tipCents,
    discountCents,
    printedTotalCents,
    taxIncluded: obj.taxIncluded === true,
  });

  return {
    merchantName,
    date,
    taxCents: reconciled.taxCents,
    tipCents,
    discountCents,
    printedTotalCents: printedTotalCents > 0 ? printedTotalCents : undefined,
    taxIncluded: reconciled.taxIncluded,
    items,
  };
}

function compressImageForProxy(img: HTMLImageElement): {
  dataUrl: string;
  width: number;
  height: number;
} {
  const natW = img.naturalWidth || img.width || 800;
  const natH = img.naturalHeight || img.height || 1200;
  const maxDim = 960;
  const ratio = natW > maxDim || natH > maxDim ? Math.min(maxDim / natW, maxDim / natH) : 1;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(natW * ratio));
  canvas.height = Math.max(1, Math.round(natH * ratio));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: img.src, width: natW, height: natH };
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.76),
    width: canvas.width,
    height: canvas.height,
  };
}

const SCAN_TIMEOUT_MS = 48_000;

/**
 * Scans an uploaded receipt image via `/api/scan-receipt`, falling back to
 * lazy-loaded client-side OCR only when the endpoint is absent (404/405) or offline.
 * Real server/upstream errors are surfaced clearly instead of being swallowed.
 */
export async function scanReceipt(
  file: File,
  onProgress?: (pct: number, status: string) => void
): Promise<ReceiptData> {
  const fileCheck = validateReceiptImageFile(file);
  if (!fileCheck.ok) {
    throw new Error(fileCheck.reason);
  }

  onProgress?.(15, 'Preparing receipt…');
  const rawImageDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawImageDataUrl);
  const compressed = compressImageForProxy(img);

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), SCAN_TIMEOUT_MS);

  try {
    onProgress?.(45, 'Reading receipt…');
    const endpoint =
      (import.meta.env?.VITE_SCAN_API_URL as string | undefined)?.trim() ||
      '/api/scan-receipt';

    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageDataUrl: compressed.dataUrl }),
    });

    if (res.status === 404 || res.status === 405) {
      onProgress?.(20, 'Reading receipt locally…');
      return scanReceiptWithTesseract(file, onProgress);
    }

    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const errBody = (await res.json()) as { error?: string };
        if (errBody?.error) {
          detail = `HTTP ${res.status}: ${errBody.error}`;
        }
      } catch {
        // ignore non-JSON error body
      }
      onProgress?.(100, 'Scan failed');
      return {
        id: `receipt-${Date.now()}`,
        merchantName: 'Scanned Receipt',
        date: new Date().toISOString().slice(0, 10),
        imageDataUrl: compressed.dataUrl,
        imageWidth: compressed.width,
        imageHeight: compressed.height,
        items: [],
        taxCents: 0,
        tipCents: 0,
        discountCents: 0,
        ocrSource: 'scan',
        scanError: `Receipt scan failed (${detail})`,
      };
    }

    onProgress?.(85, 'Extracting items & totals…');
    const data = (await res.json()) as { payload?: unknown };
    const validated = validateVisionPayload(data?.payload);

    onProgress?.(100, 'Complete');
    return {
      id: `receipt-${Date.now()}`,
      merchantName: validated.merchantName,
      date: validated.date,
      imageDataUrl: compressed.dataUrl,
      imageWidth: compressed.width,
      imageHeight: compressed.height,
      items: validated.items,
      taxCents: validated.taxCents,
      tipCents: validated.tipCents,
      discountCents: validated.discountCents,
      printedTotalCents: validated.printedTotalCents,
      taxIncluded: validated.taxIncluded,
      ocrSource: 'scan',
    };
  } catch (err) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      onProgress?.(20, 'Offline — reading receipt locally…');
      return scanReceiptWithTesseract(file, onProgress);
    }
    const isTimeout = err instanceof DOMException && err.name === 'AbortError';
    const message = isTimeout
      ? 'Receipt scan timed out. Please retry or use Offline Scan.'
      : err instanceof Error
        ? err.message
        : 'Unable to reach receipt scanner.';
    return {
      id: `receipt-${Date.now()}`,
      merchantName: 'Scanned Receipt',
      date: new Date().toISOString().slice(0, 10),
      imageDataUrl: compressed.dataUrl,
      imageWidth: compressed.width,
      imageHeight: compressed.height,
      items: [],
      taxCents: 0,
      tipCents: 0,
      discountCents: 0,
      ocrSource: 'scan',
      scanError: message,
    };
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}
