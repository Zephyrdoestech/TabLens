import type {
  BoundingBox,
  Friend,
  FriendColorKey,
  FriendGroup,
  ItemCategory,
  LineItem,
  ReceiptData,
  SavedReceiptRecord,
} from '../types/receipt';
import { calculateSplit, formatCents } from '../engine/splitCalculator';

export const BACKGATERS_CODE = 'BACKGATERS';

export const BACKGATERS_FRIENDS: Friend[] = [
  { id: 'bg-lance', name: 'Lance Chan', colorKey: 'indigo' },
  { id: 'bg-darryll', name: 'Darryll', colorKey: 'teal' },
  { id: 'bg-kheila', name: 'Kheila', colorKey: 'rose' },
  { id: 'bg-christine', name: 'Christine', colorKey: 'orange' },
  { id: 'bg-owyn', name: 'Owyn', colorKey: 'violet' },
];

export function createBackGatersGroup(): FriendGroup {
  const now = '2026-12-26T00:00:00.000Z';
  return {
    code: BACKGATERS_CODE,
    name: 'BackGaters',
    members: BACKGATERS_FRIENDS.map((f) => ({ ...f })),
    createdAt: now,
    updatedAt: now,
    isBuiltIn: true,
  };
}

export const DEFAULT_FRIENDS: Friend[] = [
  { id: 'f-sam', name: 'Sam', colorKey: 'indigo' },
  { id: 'f-alex', name: 'Alex', colorKey: 'teal' },
  { id: 'f-maya', name: 'Maya', colorKey: 'rose' },
  { id: 'f-jordan', name: 'Jordan', colorKey: 'orange' },
];

export const FRIEND_COLOR_PALETTE: Record<
  FriendColorKey,
  {
    bg: string;
    bgSolid: string;
    text: string;
    border: string;
    dot: string;
    ring: string;
    hex: string;
  }
> = {
  indigo: {
    bg: 'bg-indigo-50',
    bgSolid: 'bg-indigo-600',
    text: 'text-indigo-700',
    border: 'border-indigo-200',
    dot: 'bg-indigo-500',
    ring: 'ring-indigo-500',
    hex: '#4f46e5',
  },
  teal: {
    bg: 'bg-teal-50',
    bgSolid: 'bg-teal-600',
    text: 'text-teal-700',
    border: 'border-teal-200',
    dot: 'bg-teal-500',
    ring: 'ring-teal-500',
    hex: '#0d9488',
  },
  rose: {
    bg: 'bg-rose-50',
    bgSolid: 'bg-rose-600',
    text: 'text-rose-700',
    border: 'border-rose-200',
    dot: 'bg-rose-500',
    ring: 'ring-rose-500',
    hex: '#e11d48',
  },
  orange: {
    bg: 'bg-orange-50',
    bgSolid: 'bg-orange-500',
    text: 'text-orange-700',
    border: 'border-orange-200',
    dot: 'bg-orange-500',
    ring: 'ring-orange-500',
    hex: '#f97316',
  },
  violet: {
    bg: 'bg-violet-50',
    bgSolid: 'bg-violet-600',
    text: 'text-violet-700',
    border: 'border-violet-200',
    dot: 'bg-violet-500',
    ring: 'ring-violet-500',
    hex: '#7c3aed',
  },
  sky: {
    bg: 'bg-sky-50',
    bgSolid: 'bg-sky-600',
    text: 'text-sky-700',
    border: 'border-sky-200',
    dot: 'bg-sky-500',
    ring: 'ring-sky-500',
    hex: '#0284c7',
  },
  fuchsia: {
    bg: 'bg-fuchsia-50',
    bgSolid: 'bg-fuchsia-600',
    text: 'text-fuchsia-700',
    border: 'border-fuchsia-200',
    dot: 'bg-fuchsia-500',
    ring: 'ring-fuchsia-500',
    hex: '#c026d3',
  },
  emerald: {
    bg: 'bg-emerald-50',
    bgSolid: 'bg-emerald-600',
    text: 'text-emerald-700',
    border: 'border-emerald-200',
    dot: 'bg-emerald-500',
    ring: 'ring-emerald-500',
    hex: '#059669',
  },
};

export const AVAILABLE_COLOR_KEYS: FriendColorKey[] = [
  'indigo',
  'teal',
  'rose',
  'orange',
  'violet',
  'sky',
  'fuchsia',
  'emerald',
];

interface DemoItemSpec {
  id: string;
  receiptLineText: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
  totalPriceCents: number;
  category: ItemCategory;
  confidence: number;
  assignedFriendIds: string[];
}

interface DemoPresetSpec {
  presetId: string;
  shortLabel: string;
  merchantName: string;
  addressLine: string;
  date: string;
  time: string;
  orderNumber: string;
  taxCents: number;
  tipCents: number;
  discountCents: number;
  discountLabel?: string;
  items: DemoItemSpec[];
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Renders a crisp, realistic thermal receipt SVG data URL and returns exact normalized
 * bounding boxes for every line item so hovering/clicking aligns pixel-for-pixel.
 */
function buildThermalReceiptSvg(spec: DemoPresetSpec): {
  imageDataUrl: string;
  width: number;
  height: number;
  itemBboxes: Record<string, BoundingBox>;
} {
  const width = 420;
  const headerHeight = 146;
  const rowHeight = 28;
  const itemsBlockHeight = spec.items.length * rowHeight;
  const summaryRows = 3 + (spec.discountCents > 0 ? 1 : 0) + (spec.tipCents > 0 ? 1 : 0);
  const footerHeight = 96 + summaryRows * 24;
  const height = headerHeight + itemsBlockHeight + footerHeight;

  const subtotalCents = spec.items.reduce((s, item) => s + item.totalPriceCents, 0);
  const grandTotalCents =
    subtotalCents - spec.discountCents + spec.taxCents + spec.tipCents;

  // Serrated top and bottom path
  const toothW = 14;
  const teethCount = Math.floor(width / toothW);
  let topZig = `M 0 10 `;
  for (let i = 0; i < teethCount; i++) {
    const xMid = i * toothW + toothW / 2;
    const xEnd = (i + 1) * toothW;
    topZig += `L ${xMid} 2 L ${xEnd} 10 `;
  }
  topZig += `L ${width} ${height - 10} `;
  for (let i = teethCount - 1; i >= 0; i--) {
    const xMid = i * toothW + toothW / 2;
    const xStart = i * toothW;
    topZig += `L ${xMid} ${height - 2} L ${xStart} ${height - 10} `;
  }
  topZig += 'Z';

  const itemBboxes: Record<string, BoundingBox> = {};
  const itemRowsSvg: string[] = [];

  spec.items.forEach((item, index) => {
    const rowTop = headerHeight + index * rowHeight;
    const textY = rowTop + 19;
    const priceStr = formatCents(item.totalPriceCents);

    itemBboxes[item.id] = {
      x: 20 / width,
      y: (rowTop + 1) / height,
      width: (width - 40) / width,
      height: (rowHeight - 2) / height,
    };

    const lowConfTint =
      item.confidence < 0.78 ? 'opacity="0.72" letter-spacing="0.4"' : '';

    itemRowsSvg.push(`
      <g>
        <text x="26" y="${textY}" font-family="'Consolas', 'DejaVu Sans Mono', monospace" font-size="13" fill="#1e293b" ${lowConfTint}>${escapeXml(
          item.receiptLineText
        )}</text>
        <text x="${width - 26}" y="${textY}" text-anchor="end" font-family="'Consolas', 'DejaVu Sans Mono', monospace" font-size="13" font-weight="600" fill="#0f172a" ${lowConfTint}>${escapeXml(
          priceStr
        )}</text>
      </g>
    `);
  });

  let summaryY = headerHeight + itemsBlockHeight + 14;
  const summarySvg: string[] = [];
  summarySvg.push(
    `<line x1="24" y1="${summaryY}" x2="${width - 24}" y2="${summaryY}" stroke="#94a3b8" stroke-dasharray="4 4" stroke-width="1" />`
  );
  summaryY += 24;

  const addSummaryRow = (label: string, value: string, bold = false) => {
    summarySvg.push(`
      <text x="26" y="${summaryY}" font-family="'Consolas', 'DejaVu Sans Mono', monospace" font-size="${
        bold ? 15 : 13
      }" font-weight="${bold ? 700 : 400}" fill="#0f172a">${escapeXml(label)}</text>
      <text x="${width - 26}" y="${summaryY}" text-anchor="end" font-family="'Consolas', 'DejaVu Sans Mono', monospace" font-size="${
        bold ? 15 : 13
      }" font-weight="${bold ? 700 : 600}" fill="#0f172a">${escapeXml(value)}</text>
    `);
    summaryY += 24;
  };

  addSummaryRow('SUBTOTAL', formatCents(subtotalCents));
  if (spec.discountCents > 0) {
    addSummaryRow(
      spec.discountLabel ?? 'PROMO DISCOUNT',
      `-${formatCents(spec.discountCents)}`
    );
  }
  addSummaryRow('TAX', formatCents(spec.taxCents));
  if (spec.tipCents > 0) {
    addSummaryRow('TIP / SERVICE', formatCents(spec.tipCents));
  }
  summaryY += 4;
  summarySvg.push(
    `<line x1="24" y1="${summaryY - 16}" x2="${width - 24}" y2="${summaryY - 16}" stroke="#334155" stroke-width="1.5" />`
  );
  addSummaryRow('TOTAL', formatCents(grandTotalCents), true);

  // Decorative barcode lines
  const barcodeY = summaryY + 8;
  const barcodeBars: string[] = [];
  let bx = 95;
  for (let i = 0; i < 46; i++) {
    const bw = (i * 7 + 3) % 4 === 0 ? 3 : 1.5;
    if (i % 2 === 0) {
      barcodeBars.push(
        `<rect x="${bx}" y="${barcodeY}" width="${bw}" height="28" fill="#1e293b" />`
      );
    }
    bx += bw + ((i % 3) + 1.5);
    if (bx > width - 95) break;
  }

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <linearGradient id="paperGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#ffffff" />
          <stop offset="50%" stop-color="#fcfcfa" />
          <stop offset="100%" stop-color="#f8fafc" />
        </linearGradient>
      </defs>
      <path d="${topZig}" fill="url(#paperGrad)" stroke="#cbd5e1" stroke-width="1.2" />
      <text x="${width / 2}" y="44" text-anchor="middle" font-family="'Consolas', 'DejaVu Sans Mono', monospace" font-size="17" font-weight="700" fill="#0f172a" letter-spacing="1">${escapeXml(
        spec.merchantName.toUpperCase()
      )}</text>
      <text x="${width / 2}" y="64" text-anchor="middle" font-family="'Consolas', 'DejaVu Sans Mono', monospace" font-size="11" fill="#475569">${escapeXml(
        spec.addressLine
      )}</text>
      <text x="${width / 2}" y="84" text-anchor="middle" font-family="'Consolas', 'DejaVu Sans Mono', monospace" font-size="11" fill="#64748b">${escapeXml(
        `${spec.date}  ${spec.time}  CHK #${spec.orderNumber}`
      )}</text>
      <line x1="24" y1="102" x2="${width - 24}" y2="102" stroke="#94a3b8" stroke-dasharray="4 4" stroke-width="1" />
      <text x="26" y="122" font-family="'Consolas', 'DejaVu Sans Mono', monospace" font-size="11" font-weight="700" fill="#64748b">ITEM</text>
      <text x="${width - 26}" y="122" text-anchor="end" font-family="'Consolas', 'DejaVu Sans Mono', monospace" font-size="11" font-weight="700" fill="#64748b">AMT</text>
      <line x1="24" y1="132" x2="${width - 24}" y2="132" stroke="#cbd5e1" stroke-width="1" />
      ${itemRowsSvg.join('')}
      ${summarySvg.join('')}
      ${barcodeBars.join('')}
      <text x="${width / 2}" y="${barcodeY + 46}" text-anchor="middle" font-family="'Consolas', 'DejaVu Sans Mono', monospace" font-size="10" fill="#64748b">THANK YOU FOR VISITING</text>
    </svg>
  `.trim();

  const imageDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return { imageDataUrl, width, height, itemBboxes };
}

const DEMO_SPECS: DemoPresetSpec[] = [
  {
    presetId: 'friday-dinner',
    shortLabel: 'Friday Dinner',
    merchantName: 'Osteria Verde Bistro',
    addressLine: 'IT Park, Lahug, Cebu City',
    date: '2026-12-19',
    time: '20:42',
    orderNumber: '4829',
    taxCents: 38100,
    tipCents: 34250,
    discountCents: 25000,
    discountLabel: 'TABLE PROMO -₱250',
    items: [
      {
        id: 'fd-1',
        receiptLineText: '1 TRUFFLE ARANCINI (SHR)',
        name: 'Truffle Arancini',
        quantity: 1,
        unitPriceCents: 42000,
        totalPriceCents: 42000,
        category: 'Food',
        confidence: 0.96,
        assignedFriendIds: ['f-sam', 'f-alex', 'f-maya'],
      },
      {
        id: 'fd-2',
        receiptLineText: '1 WOOD-FIRED MARGHERITA',
        name: 'Wood-Fired Margherita Pizza',
        quantity: 1,
        unitPriceCents: 65000,
        totalPriceCents: 65000,
        category: 'Food',
        confidence: 0.94,
        assignedFriendIds: ['f-sam', 'f-jordan'],
      },
      {
        id: 'fd-3',
        receiptLineText: '1 WAGYU SMASH BURGER',
        name: 'Wagyu Smash Burger',
        quantity: 1,
        unitPriceCents: 58500,
        totalPriceCents: 58500,
        category: 'Food',
        confidence: 0.95,
        assignedFriendIds: ['f-alex'],
      },
      {
        id: 'fd-4',
        receiptLineText: '1 RIGAT0N1 ALLA V0DKA',
        name: 'Rigatoni alla Vodka',
        quantity: 1,
        unitPriceCents: 54000,
        totalPriceCents: 54000,
        category: 'Food',
        confidence: 0.69, // Low-confidence OCR sample
        assignedFriendIds: ['f-maya'],
      },
      {
        id: 'fd-5',
        receiptLineText: '2x YUZU SPRITZ COCKTAIL',
        name: 'Yuzu Spritz Cocktail',
        quantity: 2,
        unitPriceCents: 32000,
        totalPriceCents: 64000,
        category: 'Drinks',
        confidence: 0.92,
        assignedFriendIds: ['f-sam', 'f-maya'],
      },
      {
        id: 'fd-6',
        receiptLineText: '1 CRAFT HAZY IPA PINT',
        name: 'Craft Hazy IPA',
        quantity: 1,
        unitPriceCents: 28000,
        totalPriceCents: 28000,
        category: 'Drinks',
        confidence: 0.93,
        assignedFriendIds: ['f-jordan'],
      },
      {
        id: 'fd-7',
        receiptLineText: '1 TIRAMISU DOLCE',
        name: 'Tiramisu Dolce',
        quantity: 1,
        unitPriceCents: 31000,
        totalPriceCents: 31000,
        category: 'Food',
        confidence: 0.74, // Low-confidence OCR sample
        assignedFriendIds: [],
      },
    ],
  },
  {
    presetId: 'airbnb-groceries',
    shortLabel: 'Airbnb Groceries',
    merchantName: 'Landers Superstore Cebu',
    addressLine: 'Cebu Business Park, Cebu City',
    date: '2026-12-21',
    time: '11:18',
    orderNumber: '7714',
    taxCents: 24060,
    tipCents: 0,
    discountCents: 0,
    items: [
      {
        id: 'ag-1',
        receiptLineText: 'ORG HONEYCRISP APPLES 1KG',
        name: 'Organic Honeycrisp Apples',
        quantity: 1,
        unitPriceCents: 29500,
        totalPriceCents: 29500,
        category: 'Groceries',
        confidence: 0.95,
        assignedFriendIds: ['f-sam', 'f-alex', 'f-maya', 'f-jordan'],
      },
      {
        id: 'ag-2',
        receiptLineText: 'SOURDOUGH BOULE LOAF',
        name: 'Sourdough Boule Loaf',
        quantity: 1,
        unitPriceCents: 18500,
        totalPriceCents: 18500,
        category: 'Groceries',
        confidence: 0.96,
        assignedFriendIds: ['f-sam', 'f-alex', 'f-maya', 'f-jordan'],
      },
      {
        id: 'ag-3',
        receiptLineText: '2x OATLY BARISTA BLEND',
        name: 'Oatly Barista Blend',
        quantity: 2,
        unitPriceCents: 24500,
        totalPriceCents: 49000,
        category: 'Groceries',
        confidence: 0.91,
        assignedFriendIds: ['f-maya', 'f-sam'],
      },
      {
        id: 'ag-4',
        receiptLineText: 'PASTURE RAISED EGGS 12CT',
        name: 'Pasture-Raised Eggs (12ct)',
        quantity: 1,
        unitPriceCents: 17500,
        totalPriceCents: 17500,
        category: 'Groceries',
        confidence: 0.94,
        assignedFriendIds: ['f-sam', 'f-alex', 'f-jordan'],
      },
      {
        id: 'ag-5',
        receiptLineText: 'SPICY CHILI CRISP JAR',
        name: 'Spicy Chili Crisp Jar',
        quantity: 1,
        unitPriceCents: 22000,
        totalPriceCents: 22000,
        category: 'Groceries',
        confidence: 0.72,
        assignedFriendIds: ['f-alex'],
      },
      {
        id: 'ag-6',
        receiptLineText: '4PK KOMBUCHA GINGER LIME',
        name: 'Ginger Lime Kombucha 4-Pack',
        quantity: 1,
        unitPriceCents: 46000,
        totalPriceCents: 46000,
        category: 'Drinks',
        confidence: 0.93,
        assignedFriendIds: ['f-maya', 'f-jordan'],
      },
      {
        id: 'ag-7',
        receiptLineText: 'TRIPLE CREAM BRIE WHEEL',
        name: 'Triple Cream Brie Wheel',
        quantity: 1,
        unitPriceCents: 38000,
        totalPriceCents: 38000,
        category: 'Groceries',
        confidence: 0.94,
        assignedFriendIds: [],
      },
    ],
  },
  {
    presetId: 'coffee-meetup',
    shortLabel: 'Coffee & Pastry',
    merchantName: 'Solstice Roasters & Bakery',
    addressLine: 'Banilad Town Centre, Cebu City',
    date: '2026-12-24',
    time: '09:34',
    orderNumber: '1192',
    taxCents: 12048,
    tipCents: 11500,
    discountCents: 0,
    items: [
      {
        id: 'cm-1',
        receiptLineText: '2x ICED OAT LATTE 12OZ',
        name: 'Iced Oat Latte',
        quantity: 2,
        unitPriceCents: 19500,
        totalPriceCents: 39000,
        category: 'Drinks',
        confidence: 0.97,
        assignedFriendIds: ['f-sam', 'f-maya'],
      },
      {
        id: 'cm-2',
        receiptLineText: '1 CEREMONIAL MATCHA TONIC',
        name: 'Ceremonial Matcha Tonic',
        quantity: 1,
        unitPriceCents: 21000,
        totalPriceCents: 21000,
        category: 'Drinks',
        confidence: 0.94,
        assignedFriendIds: ['f-alex'],
      },
      {
        id: 'cm-3',
        receiptLineText: '1 ALMOND FRANGIPANE CROIS',
        name: 'Almond Frangipane Croissant',
        quantity: 1,
        unitPriceCents: 18000,
        totalPriceCents: 18000,
        category: 'Food',
        confidence: 0.71,
        assignedFriendIds: ['f-sam'],
      },
      {
        id: 'cm-4',
        receiptLineText: '1 CARDAMOM KNOT BUN',
        name: 'Cardamom Knot Bun',
        quantity: 1,
        unitPriceCents: 16500,
        totalPriceCents: 16500,
        category: 'Food',
        confidence: 0.95,
        assignedFriendIds: ['f-maya', 'f-alex'],
      },
      {
        id: 'cm-5',
        receiptLineText: '1 SINGLE ORIGIN POUR OVER',
        name: 'Single Origin Pour Over',
        quantity: 1,
        unitPriceCents: 19000,
        totalPriceCents: 19000,
        category: 'Drinks',
        confidence: 0.96,
        assignedFriendIds: [],
      },
    ],
  },
];

export interface DemoPresetMeta {
  presetId: string;
  shortLabel: string;
  merchantName: string;
}

export const DEMO_PRESET_METAS: DemoPresetMeta[] = DEMO_SPECS.map((s) => ({
  presetId: s.presetId,
  shortLabel: s.shortLabel,
  merchantName: s.merchantName,
}));

export function createDemoReceipt(presetId: string): ReceiptData {
  const spec = DEMO_SPECS.find((s) => s.presetId === presetId) ?? DEMO_SPECS[0];
  const { imageDataUrl, width, height, itemBboxes } = buildThermalReceiptSvg(spec);

  const items: LineItem[] = spec.items.map((item) => ({
    id: item.id,
    name: item.name,
    quantity: item.quantity,
    unitPriceCents: item.unitPriceCents,
    totalPriceCents: item.totalPriceCents,
    category: item.category,
    confidence: item.confidence,
    bbox: itemBboxes[item.id],
    assignedFriendIds: [...item.assignedFriendIds],
    rawText: item.receiptLineText,
  }));

  return {
    id: `preset-${spec.presetId}`,
    presetId: spec.presetId,
    merchantName: spec.merchantName,
    date: spec.date,
    imageDataUrl,
    imageWidth: width,
    imageHeight: height,
    items,
    taxCents: spec.taxCents,
    tipCents: spec.tipCents,
    discountCents: spec.discountCents,
    ocrSource: 'preset',
  };
}

/**
 * Builds a demo receipt with default assignments mapped onto the active group's
 * permanent friend roster so switching demo receipts never resets BackGaters or
 * custom group members.
 */
export function createDemoReceiptForFriends(
  presetId: string,
  friends: Friend[]
): ReceiptData {
  const base = createDemoReceipt(presetId);
  if (friends.length === 0) return base;

  const defaultIndexMap = new Map(DEFAULT_FRIENDS.map((f, idx) => [f.id, idx]));
  return {
    ...base,
    items: base.items.map((item) => {
      if (item.assignedFriendIds.length === 0) return item;
      const mappedIds = Array.from(
        new Set(
          item.assignedFriendIds.map((fid) => {
            const idx = defaultIndexMap.get(fid) ?? 0;
            return friends[idx % friends.length].id;
          })
        )
      );
      return {
        ...item,
        assignedFriendIds: mappedIds,
      };
    }),
  };
}

/**
 * Seeds initial history records across two months so History & Trends
 * demonstrates cumulative category analytics immediately on first load.
 */
export function createSeedHistoryRecords(): SavedReceiptRecord[] {
  const seedConfigs = [
    {
      presetId: 'friday-dinner',
      overrideId: 'hist-seed-1',
      overrideDate: '2026-12-19',
      savedAt: '2026-12-19T21:15:00.000Z',
    },
    {
      presetId: 'airbnb-groceries',
      overrideId: 'hist-seed-2',
      overrideDate: '2026-12-07',
      savedAt: '2026-12-07T18:30:00.000Z',
    },
    {
      presetId: 'coffee-meetup',
      overrideId: 'hist-seed-3',
      overrideDate: '2026-11-22',
      savedAt: '2026-11-22T10:12:00.000Z',
    },
  ];

  return seedConfigs.map((cfg) => {
    const base = createDemoReceipt(cfg.presetId);
    const assignedItems = base.items.map((item) => ({
      ...item,
      assignedFriendIds:
        item.assignedFriendIds.length > 0
          ? item.assignedFriendIds
          : DEFAULT_FRIENDS.map((f) => f.id),
    }));
    const receipt: ReceiptData = {
      ...base,
      id: cfg.overrideId,
      date: cfg.overrideDate,
      items: assignedItems,
    };
    const split = calculateSplit({
      items: receipt.items,
      taxCents: receipt.taxCents,
      tipCents: receipt.tipCents,
      discountCents: receipt.discountCents,
      friends: DEFAULT_FRIENDS,
      paidByFriendId: DEFAULT_FRIENDS[0].id,
    });

    const categoryTotalsCents: SavedReceiptRecord['categoryTotalsCents'] = {
      Food: 0,
      Drinks: 0,
      Groceries: 0,
      'Tax & Tip': 0,
      Other: 0,
    };
    for (const c of split.categoryBreakdown) {
      categoryTotalsCents[c.category] = c.amountCents;
    }

    return {
      id: cfg.overrideId,
      savedAt: cfg.savedAt,
      receipt,
      friends: DEFAULT_FRIENDS,
      paidByFriendId: DEFAULT_FRIENDS[0].id,
      grandTotalCents: split.grandTotalCents,
      categoryTotalsCents,
    };
  });
}
