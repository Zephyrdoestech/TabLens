# OCR & Vision AI Pipeline

## Extraction Modes

1. **Built-in AI Vision (Default — Serverless Proxy)**:
   - Compresses uploaded receipt image on an offscreen `<canvas>` (`<= 1600px`, JPEG `0.85`) and sends it to `/api/scan-receipt`.
   - The Vercel serverless function reads `GEMINI_API_KEY` (or `OPENAI_API_KEY`) from server environment variables, enforces per-IP rate limiting (`15` requests / `10 min`), and returns structured JSON for both printed and handwritten receipts.
   - Falls back gracefully to local `Tesseract.js` if `/api/scan-receipt` is unavailable (e.g. static GitHub Pages host) or returns an error.
2. **Tesseract.js (Offline Local OCR)**:
   - Validates image MIME type (`image/jpeg`, `image/png`, `image/webp`) and max file size (`15 MB`).
   - Upscales low-res photos and applies percentile auto-levels contrast stretching on an offscreen `<canvas>`.
   - Runs `createWorker('eng')` with `{ blocks: true }` and normalizes line bounding boxes to `[0, 1]` ratios.
3. **BYOK Vision AI (Optional OpenAI / Gemini)**:
   - Uses user-supplied API key stored only in browser `localStorage`, with `28s` timeout and automatic `Tesseract.js` fallback.

## Related Pages

- [Client-Side Security Boundaries](./security-boundaries.md)
- [Product & Technical Specification](../../SPEC.md)
