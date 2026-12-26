import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  PieChart,
  Users,
  X,
} from 'lucide-react';
import type {
  ExpenseCategory,
  Friend,
  ReceiptData,
} from '../types/receipt';
import {
  formatCents,
  formatSettlementForChat,
  type SplitResult,
} from '../engine/splitCalculator';
import { FRIEND_COLOR_PALETTE } from '../data/demoPresets';

interface SettlementAndChartsProps {
  receipt: ReceiptData;
  friends: Friend[];
  paidByFriendId: string;
  split: SplitResult;
  onCopySuccess?: (message: string) => void;
}

const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  Food: '#0ea5e9',
  Drinks: '#8b5cf6',
  Groceries: '#10b981',
  'Tax & Tip': '#f59e0b',
  Other: '#64748b',
};

export function SettlementAndCharts({
  receipt,
  friends,
  paidByFriendId,
  split,
  onCopySuccess,
}: SettlementAndChartsProps) {
  const [copyFormat, setCopyFormat] = useState<'plain' | 'markdown'>('plain');
  const [copied, setCopied] = useState(false);
  const [hoveredCategory, setHoveredCategory] = useState<ExpenseCategory | null>(null);
  const [drawerFriendId, setDrawerFriendId] = useState<string | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!drawerFriendId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerFriendId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerFriendId]);

  const payer = friends.find((f) => f.id === paidByFriendId) ?? friends[0];
  const payerBreakdown = payer ? split.friendBreakdowns[payer.id] : undefined;
  const owedBackCents = split.settlements.reduce((s, e) => s + e.amountCents, 0);

  const assignedPct =
    split.grandTotalCents > 0
      ? Math.min(100, Math.round((split.assignedTotalCents / split.grandTotalCents) * 100))
      : 0;

  const handleCopy = async () => {
    const text = formatSettlementForChat(
      receipt,
      split,
      friends,
      paidByFriendId,
      copyFormat
    );
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback for non-HTTPS or restricted environments
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    onCopySuccess?.('Copied settlement summary for group chat');
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copiedTimerRef.current = null;
    }, 2000);
  };

  // SVG Donut geometry
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  let runningOffset = 0;

  const drawerFriend = drawerFriendId
    ? friends.find((f) => f.id === drawerFriendId)
    : undefined;
  const drawerBreakdown = drawerFriendId
    ? split.friendBreakdowns[drawerFriendId]
    : undefined;

  const maxFriendTotalCents = Math.max(
    1,
    ...friends.map((f) => split.friendBreakdowns[f.id]?.totalCents ?? 0)
  );

  return (
    <section
      aria-label="Settlement summary and expense charts"
      className="studio-scroll relative flex h-full flex-col gap-3 overflow-y-auto pr-0.5"
    >
      {/* Reconciliation Status Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-slate-500">Split Reconciliation</p>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="tabular-nums-mono text-base font-bold text-slate-900">
                {formatCents(split.assignedTotalCents)}
              </span>
              <span className="tabular-nums-mono text-xs text-slate-400">
                / {formatCents(split.grandTotalCents)}
              </span>
            </div>
          </div>

          {split.isFullyAssigned ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              Exact to ₱0.01
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
              <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
              {formatCents(split.unassignedTotalCents)} unassigned
            </span>
          )}
        </div>

        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className={`h-full rounded-full transition-all duration-200 ${
              split.isFullyAssigned ? 'bg-emerald-500' : 'bg-indigo-500'
            }`}
            style={{ width: `${assignedPct}%` }}
          />
        </div>
      </div>

      {/* 1-Click Settlement Export Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">Settlement Summary</h2>
          <div className="flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-medium">
            <button
              type="button"
              onClick={() => setCopyFormat('plain')}
              className={`rounded px-2 py-0.5 ${
                copyFormat === 'plain'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              Plain
            </button>
            <button
              type="button"
              onClick={() => setCopyFormat('markdown')}
              className={`rounded px-2 py-0.5 ${
                copyFormat === 'markdown'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              Markdown
            </button>
          </div>
        </div>

        {payer && payerBreakdown && (
          <div className="mt-2.5 flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2 text-xs">
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  FRIEND_COLOR_PALETTE[payer.colorKey].dot
                }`}
              />
              <span className="font-semibold text-slate-800">{payer.name} paid</span>
            </div>
            <div className="tabular-nums-mono text-right text-[11px] text-slate-600">
              Own share <strong className="text-slate-900">{formatCents(payerBreakdown.totalCents)}</strong>
              {' · '}Owed back{' '}
              <strong className="text-emerald-700">{formatCents(owedBackCents)}</strong>
            </div>
          </div>
        )}

        <div className="mt-2.5 space-y-2">
          {split.settlements.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 py-4 text-center text-xs text-slate-500">
              Assign items to friends to generate settlement transfers.
            </p>
          ) : (
            split.settlements.map((s) => {
              const fromFriend = friends.find((f) => f.id === s.fromFriendId);
              const palette = fromFriend
                ? FRIEND_COLOR_PALETTE[fromFriend.colorKey]
                : FRIEND_COLOR_PALETTE.indigo;

              return (
                <div
                  key={s.fromFriendId}
                  className="rounded-lg border border-slate-200/80 bg-white p-2.5 transition-colors hover:border-slate-300"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <span className={`h-2 w-2 rounded-full ${palette.dot}`} />
                      <span>
                        {s.fromFriendName} owes {s.toFriendName}
                      </span>
                    </div>
                    <span className="tabular-nums-mono text-sm font-bold text-slate-900">
                      {formatCents(s.amountCents)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                    {s.itemSummaryParts.join(', ')}
                  </p>
                </div>
              );
            })
          )}
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className={`btn-tactile mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg py-2.5 text-sm font-semibold shadow-xs lg:py-2 lg:text-xs ${
            copied
              ? 'bg-emerald-600 text-white'
              : 'bg-slate-900 text-white hover:bg-slate-800'
          }`}
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? 'Copied for Group Chat' : 'Copy for Group Chat'}</span>
        </button>
      </div>

      {/* Category Spending Donut Chart */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <div className="flex items-center gap-1.5">
          <PieChart className="h-4 w-4 text-slate-500" />
          <h3 className="text-sm font-bold text-slate-900">Spending by Category</h3>
        </div>

        <div className="mt-3 flex flex-col items-center gap-3 min-[420px]:flex-row min-[420px]:gap-4">
          <div className="relative h-28 w-28 shrink-0">
            <svg viewBox="0 0 112 112" className="h-full w-full -rotate-90">
              <circle
                cx="56"
                cy="56"
                r={radius}
                fill="none"
                stroke="#f1f5f9"
                strokeWidth="14"
              />
              {split.categoryBreakdown.map((entry) => {
                const segLength = (entry.percentage / 100) * circumference;
                const dashArray = `${Math.max(0, segLength - 1.5)} ${circumference}`;
                const dashOffset = -runningOffset;
                runningOffset += segLength;
                const isActive = hoveredCategory === entry.category;

                return (
                  <circle
                    key={entry.category}
                    cx="56"
                    cy="56"
                    r={radius}
                    fill="none"
                    stroke={CATEGORY_COLORS[entry.category]}
                    strokeWidth={isActive ? 17 : 14}
                    strokeDasharray={dashArray}
                    strokeDashoffset={dashOffset}
                    className="cursor-pointer transition-all duration-150"
                    onMouseEnter={() => setHoveredCategory(entry.category)}
                    onMouseLeave={() => setHoveredCategory(null)}
                  />
                );
              })}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[10px] font-medium text-slate-400">
                {hoveredCategory ?? 'Total'}
              </span>
              <span className="tabular-nums-mono text-xs font-bold text-slate-900">
                {hoveredCategory
                  ? formatCents(
                      split.categoryBreakdown.find((c) => c.category === hoveredCategory)
                        ?.amountCents ?? 0
                    )
                  : formatCents(split.grandTotalCents)}
              </span>
            </div>
          </div>

          <div className="w-full min-w-0 flex-1 space-y-1.5">
            {split.categoryBreakdown.map((entry) => (
              <div
                key={entry.category}
                onMouseEnter={() => setHoveredCategory(entry.category)}
                onMouseLeave={() => setHoveredCategory(null)}
                className={`flex items-center justify-between rounded px-1.5 py-0.5 text-xs transition-colors ${
                  hoveredCategory === entry.category ? 'bg-slate-50' : ''
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-xs"
                    style={{ backgroundColor: CATEGORY_COLORS[entry.category] }}
                  />
                  <span className="font-medium text-slate-700">{entry.category}</span>
                </div>
                <div className="tabular-nums-mono flex items-center gap-2 text-right">
                  <span className="text-[11px] text-slate-400">
                    {entry.percentage.toFixed(1)}%
                  </span>
                  <span className="font-semibold text-slate-900">
                    {formatCents(entry.amountCents)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* By Person Breakdown Bars */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Users className="h-4 w-4 text-slate-500" />
            <h3 className="text-sm font-bold text-slate-900">Share by Person</h3>
          </div>
          <span className="text-[11px] text-slate-400">Tap for itemized view</span>
        </div>

        <div className="mt-3 space-y-2">
          {friends.map((friend) => {
            const b = split.friendBreakdowns[friend.id];
            if (!b) return null;
            const palette = FRIEND_COLOR_PALETTE[friend.colorKey];
            const widthPct =
              b.totalCents > 0
                ? Math.max(4, Math.round((b.totalCents / maxFriendTotalCents) * 100))
                : 0;

            return (
              <button
                key={friend.id}
                type="button"
                onClick={() => setDrawerFriendId(friend.id)}
                className="group block w-full rounded-lg border border-transparent p-2 text-left transition-colors hover:border-slate-200 hover:bg-slate-50/80 lg:p-1.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className={`h-2 w-2 rounded-full ${palette.dot}`} />
                    <span className="font-semibold text-slate-800">{friend.name}</span>
                    {friend.id === paidByFriendId && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.2 text-[10px] font-medium text-slate-600">
                        Payer
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="tabular-nums-mono font-bold text-slate-900">
                      {formatCents(b.totalCents)}
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-300 group-hover:text-slate-500" />
                  </div>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{
                      width: `${widthPct}%`,
                      backgroundColor: palette.hex,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Itemized Friend Receipt Drawer Modal (Bottom Sheet on Mobile) */}
      {drawerFriend && drawerBreakdown && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={() => setDrawerFriendId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${drawerFriend.name} itemized receipt`}
            className="safe-bottom w-full max-w-md rounded-t-2xl border-t border-slate-200 bg-white p-4 pb-6 shadow-xl sm:max-w-sm sm:rounded-2xl sm:border sm:pb-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2">
                <span
                  className={`h-3 w-3 rounded-full ${
                    FRIEND_COLOR_PALETTE[drawerFriend.colorKey].dot
                  }`}
                />
                <h3 className="text-sm font-bold text-slate-900">
                  {drawerFriend.name}&apos;s Itemized Share
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDrawerFriendId(null)}
                className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 sm:p-1"
                aria-label="Close itemized drawer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto text-xs">
              {drawerBreakdown.itemShares.length === 0 ? (
                <p className="py-4 text-center text-slate-500">
                  No items assigned to {drawerFriend.name} yet.
                </p>
              ) : (
                drawerBreakdown.itemShares.map((share) => (
                  <div
                    key={share.itemId}
                    className="flex items-center justify-between rounded-md bg-slate-50 px-2.5 py-1.5"
                  >
                    <div>
                      <p className="font-medium text-slate-800">{share.itemName}</p>
                      <p className="text-[11px] text-slate-500">
                        {share.shareCount > 1
                          ? `1/${share.shareCount} of ${formatCents(share.fullItemCents)}`
                          : 'Full item'}
                      </p>
                    </div>
                    <span className="tabular-nums-mono font-semibold text-slate-900">
                      {formatCents(share.shareCents)}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="mt-3 space-y-1 border-t border-slate-200 pt-2.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Items Subtotal</span>
                <span className="tabular-nums-mono">
                  {formatCents(drawerBreakdown.subtotalCents)}
                </span>
              </div>
              {drawerBreakdown.discountCents > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Proportional Discount</span>
                  <span className="tabular-nums-mono">
                    -{formatCents(drawerBreakdown.discountCents)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>Proportional Tax</span>
                <span className="tabular-nums-mono">
                  {formatCents(drawerBreakdown.taxCents)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Proportional Tip</span>
                <span className="tabular-nums-mono">
                  {formatCents(drawerBreakdown.tipCents)}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-1.5 text-sm font-bold text-slate-900">
                <span>Total Share</span>
                <span className="tabular-nums-mono">
                  {formatCents(drawerBreakdown.totalCents)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
