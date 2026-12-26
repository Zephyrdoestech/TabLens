# Receipt Scanning Pipeline

## Extraction Flow

1. **Server Scan Endpoint (`/api/scan-receipt`)**:
   - Compresses uploaded receipt image on an offscreen `<canvas>` (`<= 1600px`, JPEG `0.85`) and sends it to `/api/scan-receipt`.
   - The Vercel serverless function reads `GEMINI_API_KEY` (or `OPENAI_API_KEY`) from server environment variables, enforces strict same-origin / `ALLOWED_ORIGIN` CORS, per-IP rate limiting (`15` requests / `10 min`), `415`/`413` guards, and returns structured JSON for both printed and handwritten receipts.
2. **Lazy-Loaded Local Fallback (`tesseract.js`)**:
   - Dynamically imported (`await import('tesseract.js')`) only when `/api/scan-receipt` is unavailable, keeping the initial app bundle small.
   - Upscales low-res photos and applies percentile auto-levels contrast stretching on an offscreen `<canvas>`, runs `createWorker('eng')` with `{ blocks: true }`, and normalizes line bounding boxes to `[0, 1]` ratios.

## Related Pages

- [Client-Side & Serverless Security Boundaries](./security-boundaries.md)
- [Product & Technical Specification](../../SPEC.md)
