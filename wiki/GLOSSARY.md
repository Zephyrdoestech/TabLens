# KKB-KanyaKanyaBayad Domain Glossary

Canonical vocabulary for the Receipt OCR, Expense Breakdown & Friend Bill Splitter domain.

## Bounding Box
A normalized rectangular region (`x`, `y`, `width`, `height` in `[0, 1]`) representing where a line item appears on a receipt image, independent of display resolution.

## Confidence Score
A normalized score in `[0, 1]` indicating how reliably OCR recognized a line item. Items below `0.78` are flagged for human review.

## Expense Category
A classification assigned to spending on a receipt: `Food`, `Drinks`, `Groceries`, `Tax & Tip`, or `Other`.

## Friend
A participant in a bill split, identified by a unique ID, display name, and color token.

## Largest Remainder Method
An integer allocation method that floors each participant's exact fractional share and distributes leftover pennies one by one to the participants with the largest fractional remainders.

## Line Item
A single purchasable entry on a receipt with a name, quantity, unit price, total price, category, and set of assigned friends.

## Payer
The friend who paid the merchant upfront and is owed reimbursement by the other friends.

## Proportional Allocation
Distributing shared receipt-level adjustments (tax, tip, discount) across friends in proportion to each friend's pre-tax item subtotal.

## Receipt
A merchant transaction record containing line items, tax, tip, discount, date, and optional source image.

## Reconciliation
The invariant check verifying whether the sum of all assigned friend shares plus any unassigned remainder equals the receipt grand total to the exact cent.

## Settlement Transfer
A directional reimbursement owed from one friend to the payer, accompanied by an itemized breakdown of dishes, shared fractions, discounts, and tax/tip.
