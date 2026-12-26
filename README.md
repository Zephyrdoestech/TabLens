# TabLens — Receipt OCR, Expense Breakdown & Friend Bill Splitter

**Live App:** https://zephyrdoestech.github.io/TabLens/

A client-side **Receipt OCR, Expense Breakdown & Friend Bill Splitter** built with **React, TypeScript, Tailwind CSS, Vite, Tesseract.js, Lucide React, and Vitest**.

## Key Features

- **Interactive Receipt Scanner & Bounding-Box Sync**: Upload `JPG`/`PNG`/`WebP` receipts (client-side `Tesseract.js` with contrast preprocessing) or load 3 instant thermal-receipt demo presets (*Friday Dinner*, *Airbnb Groceries*, *Coffee & Pastry*). Hovering or tapping any line item highlights its bounding box on the receipt and vice versa.
- **Optional BYOK Vision AI**: Configure OpenAI Vision or Google Gemini Vision in Settings (`localStorage` only, one-click clear) with automatic fallback to local `Tesseract.js` if no key is set or an API call fails.
- **Centavo-Exact Largest Remainder Split Engine (`src/engine/splitCalculator.ts`)**: Pure TypeScript integer-centavo calculator distributing shared dishes, proportional discounts, tax, and tip via the **Largest Remainder Method** so friend shares always sum to the exact receipt grand total down to `₱0.01`.
- **Tap-to-Assign Friend Splitter**: Color-coded friend pills, **Paid by** selector, multi-select bulk assignment, share badges (`100%`, `1/3 each`), **Split Remaining Equally**, inline item editing, and **Add Missed Item**.
- **Expense Breakdown & History Trends**: Interactive SVG category donut chart (`Food`, `Drinks`, `Groceries`, `Tax & Tip`, `Other`), per-person share bars with itemized drawer, and `localStorage` **History & Trends** monthly stacked charts.
- **1-Click Settlement Export**: Per-friend settlement cards and **Copy for Group Chat** (Plain & Markdown).

## Development

```powershell
npm install
npm run dev
```

## Verification

```powershell
npm test          # Vitest unit tests (splitCalculator, historyAnalytics, ocrService, storageService)
npx tsc --noEmit  # Strict TypeScript check
npm run build     # Production Vite bundle
```

## Documentation

- [SPEC.md](./SPEC.md) — Product & technical specification
- [wiki/index.md](./wiki/index.md) — Project knowledge base & glossary
