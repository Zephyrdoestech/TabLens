# OCR & Vision AI Pipeline

## Extraction Modes

1. **Tesseract.js (Default, Client-Side)**:
   - Validates image MIME type (`image/jpeg`, `image/png`, `image/webp`) and max file size (`15 MB`).
   - Preprocesses image on an offscreen `<canvas>` (grayscale + `1.25x` contrast boost) while preserving original image dimensions and DataURL for display.
   - Runs `createWorker('eng')` and normalizes line bounding boxes to `[0, 1]` ratios.
   - Parses lines via `parseReceiptLines`: extracts merchant name, date, quantities (`2x`, `2 @`), unit/total prices, tax, tip, discounts, and auto-tags categories (`Food`, `Drinks`, `Groceries`, `Other`).
2. **BYOK Vision AI (Optional OpenAI / Gemini)**:
   - Uses user-supplied API key stored only in browser `localStorage`.
   - Enforces a `25s` `AbortController` timeout.
   - Sends Gemini key via `x-goog-api-key` header (never URL query params).
   - Validates external JSON output through `validateVisionPayload` before mapping to `ReceiptData`.
   - **Graceful Fallback**: Any missing key, network failure, timeout, HTTP error, or malformed JSON falls back automatically to `scanReceiptWithTesseract`.

## Related Pages

- [Client-Side Security Boundaries](./security-boundaries.md)
- [Product & Technical Specification](../../SPEC.md)
