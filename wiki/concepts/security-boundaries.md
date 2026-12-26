# Security Boundaries

## Trust Boundaries & Controls

1. **Serverless Scan Endpoint (`api/scan-receipt.ts`)**:
   - `GEMINI_API_KEY` / `OPENAI_API_KEY` live exclusively in server environment variables and are never bundled into frontend JS or returned in responses.
   - Enforces strict origin validation (`403` for disallowed cross-origin requests, `Vary: Origin`, no wildcard `*`), `Content-Type: application/json` (`415`), `Content-Length <= 9 MB` (`413`), `8 MB` base64 cap, `data:image/(jpeg|png|webp);base64,` check, bounded per-IP rate limiting (`15` req / `10 min`, `429`), and `25s` upstream timeout.
   - `vercel.json` sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`.
2. **Zero Client-Side API Keys**:
   - No `SettingsModal`, no BYOK key inputs, and no API keys stored in browser `localStorage`.
3. **Private Per-Browser History (`localStorage`)**:
   - Each user's receipt history (`tablens_receipt_history_v1`) starts empty and stays local to their own browser, with JSON export/import validation (`isValidHistoryRecord`).
4. **Untrusted External Responses & XSS Prevention**:
   - All `/api/scan-receipt` JSON payloads pass through `validateVisionPayload` (item cap, string truncation, numeric clamping, bbox `[0, 1]` clamping) and render strictly as React text nodes.
