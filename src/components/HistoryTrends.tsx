import { useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  Check,
  Copy,
  Download,
  FileText,
  Lock,
  Receipt,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';
import type { ExpenseCategory, FriendGroup, SavedReceiptRecord } from '../types/receipt';
import {
  calculateSplit,
  formatCents,
  formatSettlementForChat,
} from '../engine/splitCalculator';
import {
  ORDERED_EXPENSE_CATEGORIES,
  computeHistoryTrends,
} from '../engine/historyAnalytics';
import { exportHistoryJson } from '../services/storageService';
import { FRIEND_COLOR_PALETTE } from '../data/demoPresets';

interface HistoryTrendsProps {
  records: SavedReceiptRecord[];
  activeGroup?: FriendGroup | null;
  cloudSyncState?: 'synced' | 'local' | 'syncing';
  onRefreshCloud?: () => void;
  onOpenGroups?: () => void;
  onLoadRecord: (record: SavedReceiptRecord) => void;
  onDeleteRecord: (id: string) => void;
  onLoadSampleHistory: () => void;
  onClearAllHistory: () => void;
  onImportHistory: (rawJson: string) => void;
  onNotify: (msg: string) => void;
}

const CATEGORY_HEX: Record<ExpenseCategory, string> = {
  Food: '#0ea5e9',
  Drinks: '#8b5cf6',
  Groceries: '#10b981',
  'Tax & Tip': '#f59e0b',
  Other: '#64748b',
};

export function HistoryTrends({
  records,
  activeGroup,
  cloudSyncState = 'local',
  onRefreshCloud,
  onOpenGroups,
  onLoadRecord,
  onDeleteRecord,
  onLoadSampleHistory,
  onClearAllHistory,
  onImportHistory,
  onNotify,
}: HistoryTrendsProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const summary = useMemo(() => computeHistoryTrends(records), [records]);

  const handleCopyRecord = async (rec: SavedReceiptRecord) => {
    const split = calculateSplit({
      items: rec.receipt.items,
      taxCents: rec.receipt.taxCents,
      tipCents: rec.receipt.tipCents,
      discountCents: rec.receipt.discountCents,
      friends: rec.friends,
      paidByFriendId: rec.paidByFriendId,
    });
    const text = formatSettlementForChat(
      rec.receipt,
      split,
      rec.friends,
      rec.paidByFriendId,
      'plain'
    );
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore clipboard fallback
    }
    setCopiedId(rec.id);
    onNotify(`Copied ${rec.receipt.merchantName} settlement`);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  const handleExport = () => {
    const json = exportHistoryJson(records);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kkb-kanyakanyabayad-history-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify('Exported personal receipt backup');
  };

  return (
    <main className="mx-auto max-w-[1320px] space-y-4 px-3 py-4 sm:space-y-5 sm:px-6 sm:py-5">
      {/* Group & Sync Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs text-emerald-950">
        <div className="flex items-center gap-2">
          <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
          {activeGroup ? (
            <span>
              <strong>{activeGroup.name}</strong>{' '}
              <span className="tabular-nums-mono rounded bg-white/80 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-900">
                {activeGroup.code}
              </span>{' '}
              ·{' '}
              {cloudSyncState === 'syncing'
                ? 'Syncing group history…'
                : cloudSyncState === 'synced'
                  ? 'Shared across devices with this group code.'
                  : 'Retained on this device under your group code.'}
            </span>
          ) : (
            <span>
              <strong>Private to this device:</strong> Your saved splits and spending
              trends are stored locally in your own browser.
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {onOpenGroups && (
            <button
              type="button"
              onClick={onOpenGroups}
              className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-900 hover:bg-emerald-100/50"
            >
              <span>Group Code</span>
            </button>
          )}
          {onRefreshCloud && activeGroup && (
            <button
              type="button"
              onClick={onRefreshCloud}
              className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-900 hover:bg-emerald-100/50"
            >
              <span>Sync</span>
            </button>
          )}
          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                const text = await file.text();
                onImportHistory(text);
              } catch {
                onNotify('Could not import backup file');
              }
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-900 hover:bg-emerald-100/50"
          >
            <Upload className="h-3 w-3" />
            <span>Import</span>
          </button>
          {records.length > 0 && (
            <button
              type="button"
              onClick={handleExport}
              className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-900 hover:bg-emerald-100/50"
            >
              <Download className="h-3 w-3" />
              <span>Export</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs sm:p-4">
          <p className="text-xs font-medium text-slate-500">Cumulative Spend</p>
          <p className="tabular-nums-mono mt-1 text-lg font-bold text-slate-900 sm:text-xl">
            {formatCents(summary.totalSpendCents)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs sm:p-4">
          <p className="text-xs font-medium text-slate-500">Saved Receipts</p>
          <p className="tabular-nums-mono mt-1 text-lg font-bold text-slate-900 sm:text-xl">
            {summary.savedCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs sm:p-4">
          <p className="text-xs font-medium text-slate-500">Average Bill</p>
          <p className="tabular-nums-mono mt-1 text-lg font-bold text-slate-900 sm:text-xl">
            {formatCents(summary.averageBillCents)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs sm:p-4">
          <p className="text-xs font-medium text-slate-500">Top Category</p>
          <div className="mt-1 flex items-center gap-2">
            <span
              className="h-3 w-3 shrink-0 rounded-xs"
              style={{ backgroundColor: CATEGORY_HEX[summary.topCategory] }}
            />
            <span className="truncate text-base font-bold text-slate-900 sm:text-lg">
              {records.length === 0 ? '—' : summary.topCategory}
            </span>
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Monthly Stacked Bar Chart */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-bold text-slate-900">
                Cumulative Monthly Spending
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-slate-600">
              {ORDERED_EXPENSE_CATEGORIES.filter(
                (c) => summary.categoryTotals[c] > 0
              ).map((cat) => (
                <span key={cat} className="inline-flex items-center gap-1">
                  <span
                    className="h-2 w-2 rounded-xs"
                    style={{ backgroundColor: CATEGORY_HEX[cat] }}
                  />
                  {cat}
                </span>
              ))}
            </div>
          </div>

          {summary.monthlySeries.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500">
              Save a receipt split to see your personal monthly spending trends.
            </p>
          ) : (
            <div className="mt-4 flex items-end gap-6 overflow-x-auto pb-2 pt-4">
              {summary.monthlySeries.map((m) => {
                const barHeightPx = 140;
                return (
                  <div key={m.month} className="flex min-w-[76px] flex-col items-center">
                    <span className="tabular-nums-mono mb-1.5 text-[11px] font-semibold text-slate-700">
                      {formatCents(m.totalCents)}
                    </span>
                    <div
                      className="flex w-12 flex-col-reverse overflow-hidden rounded-t-md bg-slate-100"
                      style={{ height: `${barHeightPx}px` }}
                    >
                      {ORDERED_EXPENSE_CATEGORIES.map((cat) => {
                        const val = m.cats[cat];
                        if (val <= 0) return null;
                        const hPct = (val / summary.maxMonthlyTotalCents) * 100;
                        return (
                          <div
                            key={cat}
                            title={`${cat}: ${formatCents(val)}`}
                            style={{
                              height: `${hPct}%`,
                              backgroundColor: CATEGORY_HEX[cat],
                            }}
                          />
                        );
                      })}
                    </div>
                    <span className="mt-2 text-xs font-medium text-slate-600">
                      {m.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Cumulative Category Breakdown */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-5">
          <h2 className="text-sm font-bold text-slate-900">
            Cumulative Category Breakdown
          </h2>
          <div className="mt-4 space-y-3">
            {ORDERED_EXPENSE_CATEGORIES.map((cat) => {
              const amount = summary.categoryTotals[cat];
              const pct =
                records.length > 0
                  ? Math.round((amount / summary.totalGrossCategoriesCents) * 1000) / 10
                  : 0;
              return (
                <div key={cat}>
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-xs"
                        style={{ backgroundColor: CATEGORY_HEX[cat] }}
                      />
                      <span className="font-medium text-slate-700">{cat}</span>
                    </div>
                    <div className="tabular-nums-mono flex items-center gap-2">
                      <span className="text-slate-400">{pct.toFixed(1)}%</span>
                      <span className="font-semibold text-slate-900">
                        {formatCents(amount)}
                      </span>
                    </div>
                  </div>
                  <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: CATEGORY_HEX[cat],
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Saved Receipts Archive */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-slate-500" />
            <h2 className="text-sm font-bold text-slate-900">Saved Receipt Splits</h2>
          </div>

          {records.length > 0 && (
            <div className="flex items-center gap-2">
              {confirmClear ? (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-rose-700 font-medium">Clear all?</span>
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllHistory();
                      setConfirmClear(false);
                    }}
                    className="rounded-md bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                  >
                    Yes, Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="text-xs font-medium text-slate-500 hover:text-rose-600"
                >
                  Clear All
                </button>
              )}
            </div>
          )}
        </div>

        {records.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <p className="text-sm font-semibold text-slate-800">
              Your personal receipt history is empty
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              Click <strong>Save</strong> in Split Studio after splitting a bill to track
              your own monthly spending here.
            </p>
            <button
              type="button"
              onClick={onLoadSampleHistory}
              className="btn-tactile mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <FileText className="h-3.5 w-3.5 text-slate-600" />
              <span>Load Sample History (Demo)</span>
            </button>
          </div>
        ) : (
          <div className="mt-3 divide-y divide-slate-100">
            {records.map((rec) => (
              <div
                key={rec.id}
                className="flex flex-col justify-between gap-2.5 py-3 sm:flex-row sm:items-center sm:gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-sm font-semibold text-slate-900">
                      {rec.receipt.merchantName}
                    </h3>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      <Calendar className="h-3 w-3" />
                      {rec.receipt.date}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>{rec.receipt.items.length} items</span>
                    <span>·</span>
                    <div className="flex items-center gap-1">
                      {rec.friends.map((f) => (
                        <span
                          key={f.id}
                          className={`inline-block h-2 w-2 rounded-full ${
                            FRIEND_COLOR_PALETTE[f.colorKey].dot
                          }`}
                          title={f.name}
                        />
                      ))}
                      <span>{rec.friends.length} friends</span>
                    </div>
                  </div>
                </div>

                <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end">
                  <span className="tabular-nums-mono text-sm font-bold text-slate-900 sm:mr-2">
                    {formatCents(rec.grandTotalCents)}
                  </span>

                  <div className="flex items-center gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyRecord(rec)}
                      className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:py-1.5"
                    >
                      {copiedId === rec.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedId === rec.id ? 'Copied' : 'Copy'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onLoadRecord(rec)}
                      className="btn-tactile inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 sm:px-2.5 sm:py-1.5"
                    >
                      <span>Open</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteRecord(rec.id)}
                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 sm:p-1.5"
                      aria-label={`Delete ${rec.receipt.merchantName}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
