import type { ExpenseCategory, SavedReceiptRecord } from '../types/receipt';

export const ORDERED_EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Food',
  'Drinks',
  'Groceries',
  'Tax & Tip',
  'Other',
];

export interface MonthlySpendingPoint {
  month: string;
  label: string;
  cats: Record<ExpenseCategory, number>;
  totalCents: number;
}

export interface HistoryTrendsSummary {
  totalSpendCents: number;
  averageBillCents: number;
  savedCount: number;
  topCategory: ExpenseCategory;
  categoryTotals: Record<ExpenseCategory, number>;
  totalGrossCategoriesCents: number;
  monthlySeries: MonthlySpendingPoint[];
  maxMonthlyTotalCents: number;
}

export function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-');
  const date = new Date(Number(y), Number(m) - 1, 1);
  if (Number.isNaN(date.getTime())) return ym;
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

/**
 * Pure aggregation engine for cumulative spending, top category, and monthly stacked series.
 */
export function computeHistoryTrends(records: SavedReceiptRecord[]): HistoryTrendsSummary {
  const totalSpendCents = records.reduce((sum, r) => sum + r.grandTotalCents, 0);
  const averageBillCents =
    records.length > 0 ? Math.round(totalSpendCents / records.length) : 0;

  const categoryTotals: Record<ExpenseCategory, number> = {
    Food: 0,
    Drinks: 0,
    Groceries: 0,
    'Tax & Tip': 0,
    Other: 0,
  };

  const monthMap = new Map<string, Record<ExpenseCategory, number>>();

  for (const rec of records) {
    const ym = /^\d{4}-\d{2}/.test(rec.receipt.date)
      ? rec.receipt.date.slice(0, 7)
      : '2026-12';
    const monthEntry = monthMap.get(ym) ?? {
      Food: 0,
      Drinks: 0,
      Groceries: 0,
      'Tax & Tip': 0,
      Other: 0,
    };

    for (const cat of ORDERED_EXPENSE_CATEGORIES) {
      const val = rec.categoryTotalsCents[cat] ?? 0;
      categoryTotals[cat] += val;
      monthEntry[cat] += val;
    }

    monthMap.set(ym, monthEntry);
  }

  const topCategory = ORDERED_EXPENSE_CATEGORIES.reduce(
    (best, cat) => (categoryTotals[cat] > categoryTotals[best] ? cat : best),
    'Food' as ExpenseCategory
  );

  const monthlySeries: MonthlySpendingPoint[] = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, cats]) => ({
      month,
      label: formatMonthLabel(month),
      cats,
      totalCents: ORDERED_EXPENSE_CATEGORIES.reduce((s, c) => s + cats[c], 0),
    }));

  const maxMonthlyTotalCents = Math.max(
    1,
    ...monthlySeries.map((m) => m.totalCents)
  );
  const totalGrossCategoriesCents = Math.max(
    1,
    ORDERED_EXPENSE_CATEGORIES.reduce((s, c) => s + categoryTotals[c], 0)
  );

  return {
    totalSpendCents,
    averageBillCents,
    savedCount: records.length,
    topCategory,
    categoryTotals,
    totalGrossCategoriesCents,
    monthlySeries,
    maxMonthlyTotalCents,
  };
}
