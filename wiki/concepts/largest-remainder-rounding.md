# Largest Remainder Rounding

## Core Invariant

All monetary calculations in KKB-KanyaKanyaBayad run in **integer cents** (`number`). Floating-point dollar arithmetic is forbidden inside `src/engine/`.

For any receipt:

```
sum(friendBreakdowns[f].totalCents) + unassignedTotalCents === grandTotalCents
```

When every line item has at least one assigned friend (`unassignedItemIds.length === 0`):

```
sum(friendBreakdowns[f].totalCents) === grandTotalCents
```

## Allocation Rules

1. **Shared Line Items**: Each assigned item's `totalPriceCents` is split equally across `assignedFriendIds` via `allocateLargestRemainder(..., itemIdx)`. Passing `itemIdx` as `tieBreakRotation` rotates any leftover penny fairly across friends over multiple shared dishes.
2. **Discounts, Tax, and Tip**:
   - `effectiveDiscountCents = Math.min(discountCents, itemsSubtotalCents)` so discounts never produce negative subtotals.
   - Proportional weights are each friend's pre-tax `subtotalCents` plus a virtual `'__unassigned__'` bucket if `unassignedSubtotalCents > 0` (preventing tax/tip from being over-allocated onto assigned friends before all items are claimed).
3. **Zero-Subtotal Edge Case**:
   - If `itemsSubtotalCents === 0` (e.g., all `$0` complimentary items or empty item list) and `taxCents + tipCents > 0`:
     - Distribute tax and tip equally across participating friends (those assigned to `$0` items, or all friends if no items exist).
     - Any unassigned `$0` items leave tax/tip in the unassigned bucket only if no friends are assigned and items exist, or across friends when items are empty.
   - If some friends have `$0` items alongside friends with positive subtotals, the `$0`-item friends have weight `0` and pay `$0` proportional tax/tip.

## Related Pages

- [Domain Glossary](../GLOSSARY.md)
- [Product & Technical Specification](../../SPEC.md)
