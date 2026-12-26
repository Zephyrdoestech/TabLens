# KKB-KanyaKanyaBayad — Product & Technical Specification (`SPEC.md`)

## 1. Overview
KKB-KanyaKanyaBayad is a client-side **Receipt OCR, Expense Breakdown & Friend Bill Splitter** built with React, TypeScript, Tailwind CSS, Vite, `tesseract.js`, `lucide-react`, and Vitest.

## 2. Core Architectural Rules
1. **Strict Separation of Concerns**: All bill-splitting math (`src/engine/splitCalculator.ts`), history aggregation (`src/engine/historyAnalytics.ts`), OCR parsing (`src/services/ocrService.ts`), and persistence (`src/services/storageService.ts`) are pure TypeScript modules independent of React UI components.
2. **Integer-Centavo Arithmetic**: All monetary values are represented and calculated in integer centavos (`number`). Formatting to Philippine Pesos (`₱XX.XX`) happens strictly at the UI/export boundary (`formatCents`).
3. **Centavo-Exact Reconciliation**: Shared items and proportional tax/tip/discounts use the **Largest Remainder Method** so `sum(friendBreakdowns.totalCents) + unassignedTotalCents === grandTotalCents` always holds down to `₱0.01`.

## 3. Domain Types (`src/types/receipt.ts`)
- `ReceiptCategory`: `'Food' | 'Drinks' | 'Groceries' | 'Tax & Tip'`
- `ItemCategory`: `'Food' | 'Drinks' | 'Groceries' | 'Other'`
- `ExpenseCategory`: `ItemCategory | 'Tax & Tip'`
- `BoundingBox`: `{ x: number; y: number; width: number; height: number }` (normalized `0..1`)
- `ReceiptItem` (alias `LineItem`): `id`, `name`, `quantity`, `unitPriceCents`, `totalPriceCents`, `category`, `confidence` (`0..1`), `bbox?`, `assignedFriendIds`, `rawText?`
- `Friend`: `id`, `name`, `colorKey`
- `SplitResult`: `itemsSubtotalCents`, `assignedSubtotalCents`, `unassignedSubtotalCents`, `unassignedItemIds`, `effectiveDiscountCents`, `taxCents`, `tipCents`, `grandTotalCents`, `assignedTotalCents`, `unassignedTotalCents`, `isFullyAssigned`, `friendBreakdowns`, `settlements`, `categoryBreakdown`
- `SettlementTransfer` (alias `SettlementEntry`): `fromFriendId`, `fromFriendName`, `toFriendId`, `toFriendName`, `amountCents`, `summaryLine`, `itemSummaryParts`

## 4. Functional & UX Requirements
- **Interactive Receipt Scanner & Bounding-Box Sync**: Hovering or tapping a line item highlights its normalized bounding box on the receipt image and vice versa; inline editing of name, qty, unit price, category, and **Add Missed Item**. Low-confidence lines (`< 0.78`) are highlighted in amber.
- **Demo Presets (`src/data/demoPresets.ts`)**: 3 instant-load thermal receipt presets (*Friday Group Dinner*, *Weekend Airbnb Grocery Run*, *Coffee & Pastry Meetup*) with generated SVG receipt images and exact pre-mapped bounding boxes.
- **Tap-to-Assign Splitter**: 4 default color-coded friends, add/remove friends, **Paid by** selector, multi-select bulk assignment, share badges (`100%`, `1/3 each`), and **Split Remaining Equally**.
- **Expense Breakdown & History**: SVG donut chart by category, person share bars with expandable itemized drawer, and `localStorage` **History & Trends** view with cumulative monthly spending.
- **1-Click Settlement Export**: Per-friend settlement cards + **Copy for Group Chat** (Plain & Markdown).
- **Responsive Layout**: 3-column desktop workspace (`1280x800`) and segmented mobile tabs (`Receipt`, `Split`, `Breakdown`) with sticky `Assigned / Total` bar (`390x844`).
