# Client-Side Security Boundaries

## Trust Boundaries & Controls

1. **BYOK API Keys (`localStorage`)**:
   - Keys are stored strictly in `window.localStorage` (`tablens_vision_settings_v1`) and never logged to `console`.
   - A one-click **Clear API Key** action wipes the stored key immediately.
   - Gemini requests pass the key in the `x-goog-api-key` HTTP header rather than URL query parameters so keys are not exposed in URL strings.
   - Error messages returned to the UI (`fallbackReason`) never echo API keys or raw HTTP response bodies.
2. **Untrusted External Vision Responses**:
   - All OpenAI/Gemini JSON payloads pass through `validateVisionPayload`:
     - Rejects non-object payloads.
     - Caps item array length (`<= 200`), truncates strings (`<= 120` chars), clamps quantities (`1..999`) and monetary amounts (`0..10_000_000` cents), validates `YYYY-MM-DD` dates, and clamps bounding-box coordinates to `[0, 1]`.
   - All parsed text renders strictly as React text nodes (no `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `Function`).
3. **File Uploads**:
   - `validateReceiptImageFile` enforces allowlisted MIME types (`image/jpeg`, `image/png`, `image/webp`) and a `15 MB` size cap before reading bytes.
4. **LocalStorage Persistence**:
   - `loadHistory` and `loadVisionSettings` wrap `JSON.parse` in `try/catch` and validate structure before use, falling back safely if storage is corrupted or unavailable.
