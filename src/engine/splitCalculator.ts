import type {
  CategoryBreakdownEntry,
  ExpenseCategory,
  Friend,
  FriendBreakdown,
  FriendItemShare,
  ReceiptData,
  SettlementTransfer,
  SplitInput,
  SplitResult,
} from '../types/receipt';

export type {
  CategoryBreakdownEntry,
  FriendBreakdown,
  FriendItemShare,
  SettlementTransfer,
  SplitInput,
  SplitResult,
};
export type SettlementEntry = SettlementTransfer;

const UNASSIGNED_BUCKET_ID = '__unassigned__';

/**
 * Formats integer centavos into a Philippine Peso string (e.g. 3482 -> "₱34.82", -500 -> "-₱5.00").
 */
export function formatCents(cents: number): string {
  const safe = Math.round(cents);
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const pesos = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${sign}₱${pesos.toLocaleString('en-US')}.${rem.toString().padStart(2, '0')}`;
}

/**
 * Converts a major-unit amount (PHP) to integer centavos safely.
 */
export function dollarsToCents(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100);
}

/** Alias for dollarsToCents in Philippine Peso context */
export const pesosToCents = dollarsToCents;

/**
 * Distributes `totalCents` across weighted buckets using the Largest Remainder Method
 * in integer arithmetic so that the allocated cents always sum to `totalCents`.
 *
 * When remainders tie, `tieBreakRotation` rotates priority fairly across buckets
 * so repeated equal splits (e.g. three 3-way items) don't always give the extra penny
 * to the first friend.
 */
export function allocateLargestRemainder(
  totalCents: number,
  weights: Array<{ id: string; weight: number }>,
  tieBreakRotation = 0
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const w of weights) {
    result[w.id] = 0;
  }

  const safeTotal = Math.round(totalCents);
  if (safeTotal <= 0 || weights.length === 0) {
    return result;
  }

  const positiveWeights = weights.map((w) => ({
    id: w.id,
    weight: Math.max(0, Math.round(w.weight)),
  }));
  const totalWeight = positiveWeights.reduce((sum, w) => sum + w.weight, 0);

  if (totalWeight <= 0) {
    return result;
  }

  const n = positiveWeights.length;
  const entries = positiveWeights.map((w, idx) => {
    const exactNumerator = safeTotal * w.weight;
    const floorShare = Math.floor(exactNumerator / totalWeight);
    const remainder = exactNumerator % totalWeight;
    const rotatedOrder = (idx - (tieBreakRotation % n) + n) % n;
    return {
      id: w.id,
      floorShare,
      remainder,
      rotatedOrder,
    };
  });

  let allocated = 0;
  for (const entry of entries) {
    result[entry.id] = entry.floorShare;
    allocated += entry.floorShare;
  }

  const remainingPennies = safeTotal - allocated;
  if (remainingPennies > 0) {
    const sorted = [...entries].sort((a, b) => {
      if (b.remainder !== a.remainder) {
        return b.remainder - a.remainder;
      }
      return a.rotatedOrder - b.rotatedOrder;
    });

    for (let i = 0; i < remainingPennies; i++) {
      const target = sorted[i % sorted.length];
      result[target.id] += 1;
    }
  }

  return result;
}

/**
 * Pure, penny-accurate bill split calculator.
 * All intermediate and final amounts are computed in integer cents.
 */
export function calculateSplit(input: SplitInput): SplitResult {
  const { items, friends, paidByFriendId } = input;
  const taxCents = Math.max(0, Math.round(input.taxCents));
  const tipCents = Math.max(0, Math.round(input.tipCents));
  const discountCents = Math.max(0, Math.round(input.discountCents));

  const validFriendIds = new Set(friends.map((f) => f.id));

  const friendBreakdowns: Record<string, FriendBreakdown> = {};
  for (const friend of friends) {
    friendBreakdowns[friend.id] = {
      friendId: friend.id,
      friendName: friend.name,
      subtotalCents: 0,
      discountCents: 0,
      taxCents: 0,
      tipCents: 0,
      taxAndTipCents: 0,
      totalCents: 0,
      itemShares: [],
    };
  }

  const categoryTotals: Record<ExpenseCategory, number> = {
    Food: 0,
    Drinks: 0,
    Groceries: 0,
    Other: 0,
    'Tax & Tip': taxCents + tipCents,
  };

  let itemsSubtotalCents = 0;
  let assignedSubtotalCents = 0;
  let unassignedSubtotalCents = 0;
  const unassignedItemIds: string[] = [];
  const participatingFriendIds = new Set<string>();

  items.forEach((item, itemIdx) => {
    const itemCents = Math.max(0, Math.round(item.totalPriceCents));
    itemsSubtotalCents += itemCents;
    categoryTotals[item.category] = (categoryTotals[item.category] ?? 0) + itemCents;

    const assignedValid = item.assignedFriendIds.filter((id) => validFriendIds.has(id));
    if (assignedValid.length === 0) {
      unassignedSubtotalCents += itemCents;
      unassignedItemIds.push(item.id);
      return;
    }

    assignedSubtotalCents += itemCents;
    const itemAllocation = allocateLargestRemainder(
      itemCents,
      assignedValid.map((id) => ({ id, weight: 1 })),
      itemIdx
    );

    for (const friendId of assignedValid) {
      participatingFriendIds.add(friendId);
      const shareCents = itemAllocation[friendId] ?? 0;
      const breakdown = friendBreakdowns[friendId];
      breakdown.subtotalCents += shareCents;
      breakdown.itemShares.push({
        itemId: item.id,
        itemName: item.name,
        category: item.category,
        shareCount: assignedValid.length,
        shareCents,
        fullItemCents: itemCents,
      });
    }
  });

  const effectiveDiscountCents = Math.min(discountCents, itemsSubtotalCents);
  const grandTotalCents = Math.max(
    0,
    itemsSubtotalCents - effectiveDiscountCents + taxCents + tipCents
  );

  // Build proportional weights from each friend's pre-tax subtotal.
  // Include a virtual unassigned bucket when unassigned items exist so tax/tip/discount
  // aren't over-allocated onto assigned friends before everything is claimed.
  // Edge case: when itemsSubtotalCents === 0 (e.g. all $0 complimentary items) and tax/tip > 0,
  // distribute equally across participating friends (or all friends if items list is empty).
  let proportionalWeights: Array<{ id: string; weight: number }>;

  if (itemsSubtotalCents === 0 && (taxCents > 0 || tipCents > 0)) {
    const fallbackIds =
      participatingFriendIds.size > 0
        ? Array.from(participatingFriendIds)
        : friends.map((f) => f.id);
    if (unassignedItemIds.length > 0 && participatingFriendIds.size === 0) {
      proportionalWeights = [{ id: UNASSIGNED_BUCKET_ID, weight: 1 }];
    } else {
      proportionalWeights = fallbackIds.map((id) => ({ id, weight: 1 }));
    }
  } else {
    proportionalWeights = friends.map((f) => ({
      id: f.id,
      weight: friendBreakdowns[f.id].subtotalCents,
    }));

    if (unassignedSubtotalCents > 0) {
      proportionalWeights.push({
        id: UNASSIGNED_BUCKET_ID,
        weight: unassignedSubtotalCents,
      });
    }
  }

  const discountAllocation = allocateLargestRemainder(
    effectiveDiscountCents,
    proportionalWeights,
    0
  );
  const taxAllocation = allocateLargestRemainder(taxCents, proportionalWeights, 1);
  const tipAllocation = allocateLargestRemainder(tipCents, proportionalWeights, 2);

  let assignedTotalCents = 0;
  for (const friend of friends) {
    const b = friendBreakdowns[friend.id];
    b.discountCents = discountAllocation[friend.id] ?? 0;
    b.taxCents = taxAllocation[friend.id] ?? 0;
    b.tipCents = tipAllocation[friend.id] ?? 0;
    b.taxAndTipCents = b.taxCents + b.tipCents;
    b.totalCents = b.subtotalCents - b.discountCents + b.taxAndTipCents;
    assignedTotalCents += b.totalCents;
  }

  const unassignedTotalCents =
    unassignedItemIds.length > 0
      ? unassignedSubtotalCents -
        (discountAllocation[UNASSIGNED_BUCKET_ID] ?? 0) +
        (taxAllocation[UNASSIGNED_BUCKET_ID] ?? 0) +
        (tipAllocation[UNASSIGNED_BUCKET_ID] ?? 0)
      : 0;

  // Compute settlements against the payer
  const payer = friends.find((f) => f.id === paidByFriendId) ?? friends[0];
  const settlements: SettlementTransfer[] = [];

  if (payer) {
    for (const friend of friends) {
      if (friend.id === payer.id) continue;
      const b = friendBreakdowns[friend.id];
      if (!b || b.totalCents <= 0) continue;

      const itemParts = b.itemShares.map((share) => {
        const prefix = share.shareCount > 1 ? `1/${share.shareCount} ` : '';
        return `${prefix}${share.itemName} (${formatCents(share.shareCents)})`;
      });

      if (b.discountCents > 0) {
        itemParts.push(`Discount (-${formatCents(b.discountCents)})`);
      }
      if (b.taxAndTipCents > 0) {
        itemParts.push(`Tax & Tip (${formatCents(b.taxAndTipCents)})`);
      }

      const summaryLine = `${friend.name} owes ${payer.name} ${formatCents(b.totalCents)} — ${itemParts.join(', ')}`;
      settlements.push({
        fromFriendId: friend.id,
        fromFriendName: friend.name,
        toFriendId: payer.id,
        toFriendName: payer.name,
        amountCents: b.totalCents,
        summaryLine,
        itemSummaryParts: itemParts,
      });
    }
  }

  // Category breakdown based on gross receipt spend (items + tax & tip)
  const grossSpendCents = itemsSubtotalCents + taxCents + tipCents;
  const orderedCategories: ExpenseCategory[] = [
    'Food',
    'Drinks',
    'Groceries',
    'Tax & Tip',
    'Other',
  ];

  const categoryBreakdown: CategoryBreakdownEntry[] = orderedCategories
    .map((category) => {
      const amountCents = categoryTotals[category] ?? 0;
      const percentage =
        grossSpendCents > 0 ? Math.round((amountCents / grossSpendCents) * 1000) / 10 : 0;
      return { category, amountCents, percentage };
    })
    .filter((c) => c.amountCents > 0);

  return {
    itemsSubtotalCents,
    assignedSubtotalCents,
    unassignedSubtotalCents,
    unassignedItemIds,
    effectiveDiscountCents,
    taxCents,
    tipCents,
    grandTotalCents,
    assignedTotalCents,
    unassignedTotalCents,
    isFullyAssigned: unassignedItemIds.length === 0 && items.length > 0,
    friendBreakdowns,
    settlements,
    categoryBreakdown,
  };
}

/**
 * Formats a clean, copy-ready settlement summary for WhatsApp, Messenger, or iMessage.
 */
export function formatSettlementForChat(
  receipt: ReceiptData,
  split: SplitResult,
  friends: Friend[],
  paidByFriendId: string,
  format: 'plain' | 'markdown' = 'plain'
): string {
  const payer = friends.find((f) => f.id === paidByFriendId) ?? friends[0];
  const payerName = payer?.name ?? 'Payer';
  const payerBreakdown = payer ? split.friendBreakdowns[payer.id] : undefined;

  const lines: string[] = [];
  if (format === 'markdown') {
    lines.push(`**${receipt.merchantName}** (${receipt.date})`);
    lines.push(
      `Total: **${formatCents(split.grandTotalCents)}** · Paid by **${payerName}**`
    );
  } else {
    lines.push(`${receipt.merchantName} (${receipt.date})`);
    lines.push(`Total: ${formatCents(split.grandTotalCents)} · Paid by ${payerName}`);
  }

  lines.push('');

  if (split.settlements.length === 0) {
    lines.push('No balances owed yet — assign items to friends to calculate shares.');
  } else {
    for (const s of split.settlements) {
      if (format === 'markdown') {
        lines.push(
          `- **${s.fromFriendName}** owes **${s.toFriendName}** **${formatCents(s.amountCents)}** — ${s.itemSummaryParts.join(', ')}`
        );
      } else {
        lines.push(`• ${s.summaryLine}`);
      }
    }
  }

  if (payerBreakdown && payerBreakdown.totalCents > 0) {
    lines.push('');
    lines.push(
      `${payerName}'s own share: ${formatCents(payerBreakdown.totalCents)}`
    );
  }

  if (split.unassignedItemIds.length > 0) {
    lines.push(
      `Note: ${formatCents(split.unassignedTotalCents)} (${split.unassignedItemIds.length} item${split.unassignedItemIds.length === 1 ? '' : 's'}) still unassigned.`
    );
  }

  return lines.join('\n');
}
