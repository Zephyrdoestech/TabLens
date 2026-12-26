# TabLens Knowledge Base Log

## [2026-12-26] init | Initialize TabLens Knowledge Base
- Created `wiki/index.md`, `wiki/GLOSSARY.md`, `wiki/log.md`, and concept pages for Largest Remainder rounding, OCR/Vision pipeline, and security boundaries.
- Authored `SPEC.md` and reinforced `src/types/receipt.ts` with canonical domain types.

## [2026-12-26] ship | Reinforce Engines, Security Audit, QA & Documentation
- Hardened `src/engine/splitCalculator.ts` for `$0` item + non-zero tax/tip edge cases and extracted `src/engine/historyAnalytics.ts` (22/22 Vitest tests passing).
- Security-hardened `src/services/ocrService.ts` (`validateReceiptImageFile`, `validateVisionPayload`, `x-goog-api-key` header for Gemini, 25s `AbortController` timeout) and `src/services/storageService.ts` (`clearVisionApiKey`, defensive JSON validation).
- Refined `ItemAssigner.tsx`, `HistoryTrends.tsx`, `SettingsModal.tsx`, and `App.tsx`; verified 0 console errors in Playwright across `1280x800` desktop and `390x844` mobile layouts.
- Added `README.md` and verified zero broken links in `./wiki/`.

## [2026-12-26] upgrade | Zero-Setup Built-in AI Proxy & Private Individual History
- Added `api/scan-receipt.ts`, `api/scan-receipt.test.ts`, and `vercel.json` so friends can scan receipts with zero API key setup while keeping keys server-side.
- Updated `storageService.ts` and `HistoryTrends.tsx` so each individual user starts with a clean, private local history with JSON export/import backup, clear all, and optional sample demo loading.
