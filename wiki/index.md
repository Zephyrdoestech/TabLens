# KKB-KanyaKanyaBayad Knowledge Base

Persistent project knowledge base documenting KKB-KanyaKanyaBayad's domain vocabulary, mathematical rounding guarantees, OCR/Vision pipeline, and security boundaries.

## Core Docs

- [Domain Glossary](./GLOSSARY.md) — Canonical domain terms without implementation coupling.
- [Product & Technical Specification](../SPEC.md) — Functional requirements, TypeScript domain contracts, and verification criteria.
- [Chronological Log](./log.md) — Append-only record of architecture initialization, hardening, and QA milestones.

## Concepts

- [Largest Remainder Rounding](./concepts/largest-remainder-rounding.md) — Integer-cent proportional allocation, tie-break rotation, and penny-exact reconciliation invariants.
- [OCR & Vision AI Pipeline](./concepts/ocr-and-vision-pipeline.md) — Client-side Tesseract.js preprocessing, heuristic line parsing, BYOK Vision JSON schema, and fallback rules.
- [Client-Side Security Boundaries](./concepts/security-boundaries.md) — Trust boundaries for BYOK API keys, untrusted Vision payloads, file uploads, and XSS-safe rendering.
