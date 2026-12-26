# KKB-KanyaKanyaBayad — Receipt Scanner, Expense Breakdown & Bill Splitter

**Live App:** https://zephyrdoestech.github.io/TabLens/

A fast, client-friendly **Receipt Scanner, Expense Breakdown & Centavo-Exact Bill Splitter** built with **React, TypeScript, Tailwind CSS, Vite, Lucide React, and Vitest**.

## Key Features

- **One-Tap Phone Camera & Upload Scanning**: Snap a receipt directly with your phone's rear camera (**Take Photo**, `capture="environment"`) or upload `JPG`, `PNG`, `WebP`, or `HEIC` photos. Uses `/api/scan-receipt` (Vercel serverless endpoint with `GEMINI_API_KEY` or `OPENAI_API_KEY` kept strictly on the server) and falls back automatically to lazy-loaded client-side OCR when running offline or on static hosts.
- **Interactive Bounding-Box Sync**: Hovering or tapping any line item highlights its bounding box on the receipt image and vice versa; includes 3 instant thermal-receipt demo presets (*Friday Dinner*, *Airbnb Groceries*, *Coffee & Pastry*).
- **Centavo-Exact Largest Remainder Split Engine (`src/engine/splitCalculator.ts`)**: Pure TypeScript integer-centavo calculator distributing shared dishes, proportional discounts, tax, and tip via the **Largest Remainder Method** so friend shares always sum to the exact receipt grand total down to `₱0.01`.
- **Private Per-User History (`src/services/storageService.ts`)**: Each user's **History & Trends** starts clean and stays strictly private to their own browser's `localStorage`, with JSON **Export / Import** backup, **Clear All**, and an optional **Load Sample History (Demo)** button.
- **1-Click Settlement Export**: Per-friend itemized settlement cards and **Copy for Group Chat** (Plain & Markdown).

## Deploying on Vercel

1. Import `Zephyrdoestech/TabLens` in **Vercel** (`vercel.json` is configured with security headers and Vite build output).
2. Add Environment Variable `GEMINI_API_KEY` (or `OPENAI_API_KEY`) in **Project Settings → Environment Variables**.
3. Deploy — `/api/scan-receipt` powers receipt scanning for all users without exposing any API keys in the browser.

## Commands

```bash
npm install
npm run dev        # Start Vite dev server
npm test           # Run Vitest unit tests
npx tsc --noEmit   # Type-check TypeScript
npm run build      # Build production bundle
```
