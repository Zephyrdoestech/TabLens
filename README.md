# TabLens — Receipt OCR, Expense Breakdown & Friend Bill Splitter

**Live App:** https://zephyrdoestech.github.io/TabLens/

A client-side **Receipt OCR, Expense Breakdown & Centavo-Exact Bill Splitter** built with **React, TypeScript, Tailwind CSS, Vite, Tesseract.js, Lucide React, and Vitest**.

## Key Features

- **Built-in Zero-Setup AI Vision + Tesseract.js Fallback**: Upload `JPG`/`PNG`/`WebP` receipts (including handwritten invoices). Uses `/api/scan-receipt` (Vercel serverless proxy backed by `GEMINI_API_KEY` or `OPENAI_API_KEY`) automatically so friends never need to enter an API key, with graceful fallback to local `Tesseract.js` or optional personal BYOK keys in Settings.
- **Interactive Bounding-Box Sync**: Hovering or tapping any line item highlights its bounding box on the receipt image and vice versa; includes 3 instant thermal-receipt demo presets (*Friday Dinner*, *Airbnb Groceries*, *Coffee & Pastry*).
- **Centavo-Exact Largest Remainder Split Engine (`src/engine/splitCalculator.ts`)**: Pure TypeScript integer-centavo calculator distributing shared dishes, proportional discounts, tax, and tip via the **Largest Remainder Method** so friend shares always sum to the exact receipt grand total down to `₱0.01`.
- **Private Per-User History (`src/services/storageService.ts`)**: Each user's **History & Trends** starts clean and stays strictly private to their own browser's `localStorage`, with JSON **Export / Import** backup, **Clear All**, and an optional **Load Sample History (Demo)** button.
- **1-Click Settlement Export**: Per-friend itemized settlement cards and **Copy for Group Chat** (Plain & Markdown).

## Deploying with Built-in AI Vision (Vercel)

To give all friends automatic AI Vision scanning with zero setup (keeping your API key 100% secret on the server):
1. Import `Zephyrdoestech/TabLens` in **Vercel** (`vercel.json` is already configured).
2. Add Environment Variable `GEMINI_API_KEY` (or `OPENAI_API_KEY`) in **Project Settings → Environment Variables**.
3. Deploy — `/api/scan-receipt` will automatically power receipt scanning for everyone without exposing your key.

## Commands

```bash
npm install
npm run dev        # Start Vite dev server
npm test           # Run Vitest unit tests
npx tsc --noEmit   # Type-check TypeScript
npm run build      # Build production bundle
```
