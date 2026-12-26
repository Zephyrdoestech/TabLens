# TabLens Knowledge Base Log

## [2026-12-26] init | Initialize TabLens Knowledge Base
- Created `wiki/index.md`, `wiki/GLOSSARY.md`, `wiki/log.md`, and concept pages for Largest Remainder rounding, OCR/Vision pipeline, and security boundaries.
- Authored `SPEC.md` and reinforced `src/types/receipt.ts` with canonical domain types.

## [2026-12-26] ship | Reinforce Engines, Security Audit, QA & Documentation
- Hardened `src/engine/splitCalculator.ts` for `$0` item + non-zero tax/tip edge cases and extracted `src/engine/historyAnalytics.ts` (22/22 Vitest tests passing).
- Security-hardened `src/services/ocrService.ts` and `src/services/storageService.ts`.
- Refined `ItemAssigner.tsx`, `HistoryTrends.tsx`, and `App.tsx`.

## [2026-12-26] upgrade | Zero-Setup Serverless Scan Proxy & Private Individual History
- Added `api/scan-receipt.ts`, `api/scan-receipt.test.ts`, and `vercel.json` so friends can scan receipts with zero API key setup while keeping keys server-side.
- Updated `storageService.ts` and `HistoryTrends.tsx` so each individual user starts with a clean, private local history with JSON export/import backup, clear all, and optional sample demo loading.

## [2026-12-26] harden | Remove AI/BYOK UI Chrome, Security Audit & Lazy-Load Optimization
- Removed `SettingsModal.tsx`, `demoReceipts.ts`, and all AI/BYOK UI chrome, icons, and `localStorage` key storage.
- Hardened `api/scan-receipt.ts` (strict origin check `403`, `415` Content-Type guard, `413` Content-Length guard, bounded rate-limit pruning, zero provider leakage) and added HTTP security headers in `vercel.json`.
- Code-split `tesseract.js` via dynamic `import()` and fixed toast timer + JSON import error handling (32/32 Vitest tests passing).

## [2026-12-26] audit | Deep Security, Performance & Reliability Audit
- Compressed stored `receipt.imageDataUrl` in `ocrService.ts` (`<= 1024px` JPEG) to prevent `localStorage` quota overflow and cut mobile RAM usage.
- Hardened `storageService.ts` (`SAFE_IMAGE_DATA_URL_RE` check on imported backups), added HSTS in `vercel.json`, and enabled TypeScript checking on `api/` via `tsconfig.json` + `api/env.d.ts`.
- Fixed `ReceiptViewer.tsx` drag-and-drop for HEIC/empty-MIME photos + memoized `friendMap`, added `Escape` key closing in `SettlementAndCharts.tsx`, and added timer cleanup on unmount.
