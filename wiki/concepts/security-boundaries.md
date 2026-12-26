# Client-Side Security Boundaries

## Trust Boundaries & Controls

1. **Built-in Serverless Proxy (`api/scan-receipt.ts`)**:
   - `GEMINI_API_KEY` / `OPENAI_API_KEY` live exclusively in server environment variables and are never bundled into frontend JS.
   - Enforces per-IP sliding-window rate limiting (`15` requests per `10 minutes`), `8 MB` payload cap, strict `data:image/(jpeg|png|webp);base64,` validation, and `25s` upstream timeout.
2. **Optional BYOK API Keys (`localStorage`)**:
   - Personal keys are stored strictly in `window.localStorage` (`tablens_vision_settings_v1`), never logged to `console`, and wipeable in one click via **Clear API Key**.
   - Gemini requests pass the key in the `x-goog-api-key` HTTP header rather than URL query parameters.
3. **Private Per-Browser History (`localStorage`)**:
   - Each user's receipt history (`tablens_receipt_history_v1`) starts empty and stays local to their own browser, with JSON export/import validation (`isValidHistoryRecord`).
4. **Untrusted External Vision Responses & XSS Prevention**:
   - All proxy/OpenAI/Gemini JSON payloads pass through `validateVisionPayload` (item cap, string truncation, numeric clamping, bbox `[0, 1]` clamping) and render strictly as React text nodes.
