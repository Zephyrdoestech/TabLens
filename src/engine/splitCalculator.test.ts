import { describe, expect, it } from 'vitest';
import {
  allocateLargestRemainder,
  calculateSplit,
  formatCents,
  formatSettlementForChat,
} from './splitCalculator';
import type { Friend, ReceiptData, ReceiptItem } from '../types/receipt';

const FRIENDS: Friend[] = [
  { id: 'f1', name: 'Sam', colorKey: 'indigo' },
  { id: 'f2', name: 'Alex', colorKey: 'teal' },
  { id: 'f3', name: 'Maya', colorKey: 'rose' },
  { id: 'f4', name: 'Jordan', colorKey: 'orange' },
];

function makeItem(
  id: string,
  name: string,
  totalPriceCents: number,
  assignedFriendIds: string[],
  category: ReceiptItem['category'] = 'Food'
): ReceiptItem {
  return {
    id,
    name,
    quantity: 1,
    unitPriceCents: totalPriceCents,
    totalPriceCents,
    category,
    confidence: 0.96,
    assignedFriendIds,
  };
}

describe('allocateLargestRemainder', () => {
  it('splits $10.00 across 3 friends into 334, 333, 333 summing to 1000', () => {
    const alloc = allocateLargestRemainder(1000, [
      { id: 'a', weight: 1 },
      { id: 'b', weight: 1 },
      { id: 'c', weight: 1 },
    ]);
    expect(alloc).toEqual({ a: 334, b: 333, c: 333 });
    expect(Object.values(alloc).reduce((s, v) => s + v, 0)).toBe(1000);
  });

  it('splits $14.00 across 3 friends into 467, 467, 466 summing to 1400', () => {
    const alloc = allocateLargestRemainder(1400, [
      { id: 'a', weight: 1 },
      { id: 'b', weight: 1 },
      { id: 'c', weight: 1 },
    ]);
    expect(alloc).toEqual({ a: 467, b: 467, c: 466 });
    expect(Object.values(alloc).reduce((s, v) => s + v, 0)).toBe(1400);
  });

  it('rotates tie-break penny fairly when tieBreakRotation varies', () => {
    const alloc1 = allocateLargestRemainder(
      100,
      [
        { id: 'a', weight: 1 },
        { id: 'b', weight: 1 },
        { id: 'c', weight: 1 },
      ],
      1
    );
    expect(alloc1).toEqual({ a: 33, b: 34, c: 33 });
  });

  it('handles zero total or zero total weight cleanly without NaN', () => {
    expect(
      allocateLargestRemainder(500, [
        { id: 'a', weight: 0 },
        { id: 'b', weight: 0 },
      ])
    ).toEqual({ a: 0, b: 0 });
    expect(allocateLargestRemainder(0, [{ id: 'a', weight: 100 }])).toEqual({ a: 0 });
  });
});

describe('calculateSplit', () => {
  it('matches grand total to the exact penny on uneven 3-way splits with odd tax, tip, and discount', () => {
    const items: ReceiptItem[] = [
      makeItem('i1', 'Truffle Arancini', 1400, ['f1', 'f2', 'f3']),
      makeItem('i2', 'Wagyu Burger', 1899, ['f2']),
      makeItem('i3', 'Margherita Pizza', 2150, ['f1', 'f3', 'f4']),
      makeItem('i4', 'Matcha Tonic', 725, ['f3'], 'Drinks'),
      makeItem('i5', 'Craft IPA', 950, ['f1', 'f4'], 'Drinks'),
    ];

    const split = calculateSplit({
      items,
      taxCents: 637,
      tipCents: 1319,
      discountCents: 500,
      friends: FRIENDS,
      paidByFriendId: 'f1',
    });

    const sumOfFriendTotals = Object.values(split.friendBreakdowns).reduce(
      (sum, f) => sum + f.totalCents,
      0
    );

    expect(split.isFullyAssigned).toBe(true);
    expect(split.grandTotalCents).toBe(1400 + 1899 + 2150 + 725 + 950 - 500 + 637 + 1319);
    expect(sumOfFriendTotals).toBe(split.grandTotalCents);
    expect(split.assignedTotalCents).toBe(split.grandTotalCents);
    expect(split.unassignedTotalCents).toBe(0);
  });

  it('gives $0 proportional tax/tip to a friend who only had a $0 item', () => {
    const items: ReceiptItem[] = [
      makeItem('i1', 'Free Water / Bread', 0, ['f3']),
      makeItem('i2', 'Steak', 3000, ['f2']),
    ];

    const split = calculateSplit({
      items,
      taxCents: 300,
      tipCents: 600,
      discountCents: 0,
      friends: FRIENDS.slice(0, 3),
      paidByFriendId: 'f1',
    });

    expect(split.friendBreakdowns['f3'].totalCents).toBe(0);
    expect(split.friendBreakdowns['f2'].totalCents).toBe(3900);
    expect(split.settlements).toHaveLength(1);
    expect(split.settlements[0].fromFriendId).toBe('f2');
    expect(split.settlements[0].amountCents).toBe(3900);
  });

  it('distributes tax and tip across participating friends when all items are $0', () => {
    const items: ReceiptItem[] = [
      makeItem('i1', 'Complimentary Tasting', 0, ['f1', 'f2', 'f3']),
    ];

    const split = calculateSplit({
      items,
      taxCents: 100,
      tipCents: 900,
      discountCents: 0,
      friends: FRIENDS.slice(0, 3),
      paidByFriendId: 'f1',
    });

    const sum = Object.values(split.friendBreakdowns).reduce(
      (acc, f) => acc + f.totalCents,
      0
    );
    expect(sum).toBe(1000);
    expect(split.assignedTotalCents).toBe(1000);
  });

  it('handles payer with $0 own share while others owe the full bill', () => {
    const items: ReceiptItem[] = [
      makeItem('i1', 'Ramen', 1850, ['f2']),
      makeItem('i2', 'Udon', 1650, ['f3']),
    ];

    const split = calculateSplit({
      items,
      taxCents: 315,
      tipCents: 630,
      discountCents: 0,
      friends: FRIENDS.slice(0, 3),
      paidByFriendId: 'f1',
    });

    expect(split.friendBreakdowns['f1'].totalCents).toBe(0);
    expect(split.settlements).toHaveLength(2);
    const owedTotal = split.settlements.reduce((s, t) => s + t.amountCents, 0);
    expect(owedTotal).toBe(split.grandTotalCents);
  });

  it('handles single-friend split and empty items cleanly', () => {
    const solo = calculateSplit({
      items: [makeItem('i1', 'Latte', 625, ['f1'], 'Drinks')],
      taxCents: 55,
      tipCents: 120,
      discountCents: 0,
      friends: [FRIENDS[0]],
      paidByFriendId: 'f1',
    });
    expect(solo.friendBreakdowns['f1'].totalCents).toBe(800);
    expect(solo.settlements).toHaveLength(0);

    const empty = calculateSplit({
      items: [],
      taxCents: 0,
      tipCents: 0,
      discountCents: 0,
      friends: FRIENDS,
      paidByFriendId: 'f1',
    });
    expect(empty.grandTotalCents).toBe(0);
    expect(empty.isFullyAssigned).toBe(false);
  });

  it('maintains assigned + unassigned === grandTotalCents when some items are unassigned', () => {
    const items: ReceiptItem[] = [
      makeItem('i1', 'Burger', 1600, ['f2']),
      makeItem('i2', 'Nachos', 1400, ['f1', 'f2', 'f3']),
      makeItem('i3', 'Unclaimed Dessert', 1133, []),
    ];

    const split = calculateSplit({
      items,
      taxCents: 371,
      tipCents: 743,
      discountCents: 0,
      friends: FRIENDS.slice(0, 3),
      paidByFriendId: 'f1',
    });

    expect(split.isFullyAssigned).toBe(false);
    expect(split.unassignedItemIds).toEqual(['i3']);
    expect(split.assignedTotalCents + split.unassignedTotalCents).toBe(
      split.grandTotalCents
    );
  });

  it('preserves exact penny reconciliation across 100 varied uneven splits', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const items: ReceiptItem[] = [
        makeItem('a', 'App', 701 + seed * 13, ['f1', 'f2', 'f3']),
        makeItem('b', 'Main', 1337 + seed * 7, ['f2', 'f4']),
        makeItem('c', 'Drink', 499 + seed * 3, seed % 5 === 0 ? [] : ['f1', 'f3', 'f4']),
      ];
      const split = calculateSplit({
        items,
        taxCents: 111 + seed * 5,
        tipCents: 223 + seed * 9,
        discountCents: seed % 4 === 0 ? 500 : 0,
        friends: FRIENDS,
        paidByFriendId: FRIENDS[seed % FRIENDS.length].id,
      });

      const sumFriends = Object.values(split.friendBreakdowns).reduce(
        (sum, b) => sum + b.totalCents,
        0
      );
      expect(sumFriends + split.unassignedTotalCents).toBe(split.grandTotalCents);
      for (const b of Object.values(split.friendBreakdowns)) {
        expect(b.totalCents).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('caps effective discount at itemsSubtotalCents and formats settlement lines cleanly', () => {
    const items: ReceiptItem[] = [
      makeItem('i1', 'Burger', 1600, ['f2']),
      makeItem('i2', 'Nachos', 1400, ['f1', 'f2', 'f3']),
    ];

    const receipt: ReceiptData = {
      id: 'r1',
      merchantName: 'Test Bistro',
      date: '2026-12-20',
      imageDataUrl: '',
      imageWidth: 400,
      imageHeight: 600,
      items,
      taxCents: 300,
      tipCents: 600,
      discountCents: 99999,
      ocrSource: 'manual',
    };

    const split = calculateSplit({
      items,
      taxCents: 300,
      tipCents: 600,
      discountCents: 99999,
      friends: FRIENDS.slice(0, 3),
      paidByFriendId: 'f1',
    });

    expect(split.effectiveDiscountCents).toBe(3000);
    expect(split.grandTotalCents).toBe(900);

    const chatText = formatSettlementForChat(
      receipt,
      split,
      FRIENDS.slice(0, 3),
      'f1',
      'plain'
    );
    expect(chatText).toContain('Test Bistro (2026-12-20)');
    expect(chatText).toContain('Alex owes Sam');
    expect(formatCents(-505)).toBe('-₱5.05');
    expect(formatCents(125000)).toBe('₱1,250.00');
  });
});
