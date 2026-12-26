import { describe, expect, it } from 'vitest';
import { computeHistoryTrends } from './historyAnalytics';
import { createSeedHistoryRecords } from '../data/demoPresets';

describe('computeHistoryTrends', () => {
  it('computes cumulative spend, average bill, top category, and chronological monthly series', () => {
    const records = createSeedHistoryRecords();
    const summary = computeHistoryTrends(records);

    expect(summary.savedCount).toBe(3);
    expect(summary.totalSpendCents).toBe(
      records.reduce((sum, r) => sum + r.grandTotalCents, 0)
    );
    expect(summary.averageBillCents).toBe(Math.round(summary.totalSpendCents / 3));
    expect(summary.topCategory).toBe('Food');
    expect(summary.monthlySeries.map((m) => m.month)).toEqual(['2026-11', '2026-12']);
  });

  it('handles empty history cleanly without NaN', () => {
    const empty = computeHistoryTrends([]);
    expect(empty.savedCount).toBe(0);
    expect(empty.totalSpendCents).toBe(0);
    expect(empty.averageBillCents).toBe(0);
    expect(empty.monthlySeries).toEqual([]);
  });
});
