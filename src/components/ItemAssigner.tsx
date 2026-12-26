import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Edit3,
  Plus,
  RotateCcw,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  Friend,
  ItemCategory,
  ReceiptData,
  ReceiptItem,
  SplitResult,
} from '../types/receipt';
import { FRIEND_COLOR_PALETTE } from '../data/demoPresets';
import { dollarsToCents, formatCents } from '../engine/splitCalculator';

interface ItemAssignerProps {
  receipt: ReceiptData;
  split: SplitResult;
  friends: Friend[];
  paidByFriendId: string;
  hoveredItemId: string | null;
  focusedItemId: string | null;
  selectedItemIds: string[];
  onHoverItem: (itemId: string | null) => void;
  onToggleSelectItem: (itemId: string) => void;
  onClearSelection: () => void;
  onSelectUnassigned: () => void;
  onUpdateReceiptMeta: (patch: Partial<Pick<ReceiptData, 'merchantName' | 'date' | 'taxCents' | 'tipCents' | 'discountCents'>>) => void;
  onToggleFriendOnItem: (itemId: string, friendId: string) => void;
  onToggleFriendOnSelected: (friendId: string) => void;
  onSplitRemainingEqually: () => void;
  onUpdateItem: (itemId: string, patch: Partial<ReceiptItem>) => void;
  onDeleteItem: (itemId: string) => void;
  onAddMissedItem: () => string;
  onAddFriend: (name: string) => void;
  onRemoveFriend: (friendId: string) => void;
  onChangePaidBy: (friendId: string) => void;
  onRetryScan?: () => void;
  onOfflineScan?: () => void;
  onRetakePhoto?: () => void;
}

const CATEGORIES: ItemCategory[] = ['Food', 'Drinks', 'Groceries', 'Other'];

const CATEGORY_BADGE_STYLES: Record<ItemCategory, string> = {
  Food: 'bg-sky-50 text-sky-700 border-sky-200',
  Drinks: 'bg-violet-50 text-violet-700 border-violet-200',
  Groceries: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Other: 'bg-slate-100 text-slate-700 border-slate-200',
};

export function ItemAssigner({
  receipt,
  split,
  friends,
  paidByFriendId,
  hoveredItemId,
  focusedItemId,
  selectedItemIds,
  onHoverItem,
  onToggleSelectItem,
  onClearSelection,
  onSelectUnassigned,
  onUpdateReceiptMeta,
  onToggleFriendOnItem,
  onToggleFriendOnSelected,
  onSplitRemainingEqually,
  onUpdateItem,
  onDeleteItem,
  onAddMissedItem,
  onAddFriend,
  onRemoveFriend,
  onChangePaidBy,
  onRetryScan,
  onOfflineScan,
  onRetakePhoto,
}: ItemAssignerProps) {
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editQty, setEditQty] = useState('1');
  const [editUnitDollars, setEditUnitDollars] = useState('0.00');
  const [editCategory, setEditCategory] = useState<ItemCategory>('Food');

  const [showAddFriend, setShowAddFriend] = useState(false);
  const [newFriendName, setNewFriendName] = useState('');

  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    if (!focusedItemId) return;
    const row = rowRefs.current.get(focusedItemId);
    row?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [focusedItemId]);

  const startEditing = (item: ReceiptItem) => {
    setEditingItemId(item.id);
    setEditName(item.name);
    setEditQty(String(item.quantity));
    setEditUnitDollars((item.unitPriceCents / 100).toFixed(2));
    setEditCategory(item.category);
  };

  const commitEdit = (itemId: string) => {
    const qty = Math.max(1, Number.parseInt(editQty, 10) || 1);
    const unitCents = Math.max(0, dollarsToCents(Number.parseFloat(editUnitDollars) || 0));
    onUpdateItem(itemId, {
      name: editName.trim() || 'Untitled Item',
      quantity: qty,
      unitPriceCents: unitCents,
      totalPriceCents: unitCents * qty,
      category: editCategory,
      confidence: 1, // Mark reviewed
    });
    setEditingItemId(null);
  };

  const handleAddMissed = () => {
    const newId = onAddMissedItem();
    setEditingItemId(newId);
    setEditName('Missed Item');
    setEditQty('1');
    setEditUnitDollars('250.00');
    setEditCategory('Food');
  };

  const handleCreateFriend = () => {
    const trimmed = newFriendName.trim();
    if (!trimmed) return;
    onAddFriend(trimmed);
    setNewFriendName('');
    setShowAddFriend(false);
  };

  const itemsSubtotalCents = split.itemsSubtotalCents;
  const grandTotalCents = split.grandTotalCents;

  const lowConfidenceCount = receipt.items.filter((i) => i.confidence < 0.78).length;
  const unassignedCount = receipt.items.filter(
    (i) => i.assignedFriendIds.length === 0
  ).length;

  return (
    <section
      aria-label="Line items and friend assignment"
      className="flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs"
    >
      {/* Receipt Header Metadata */}
      <div className="border-b border-slate-200 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <input
              type="text"
              value={receipt.merchantName}
              onChange={(e) => onUpdateReceiptMeta({ merchantName: e.target.value })}
              aria-label="Merchant name"
              className="w-full truncate rounded-md border border-transparent bg-transparent px-1 -ml-1 text-base font-bold text-slate-900 hover:border-slate-200 focus:border-indigo-400 focus:bg-white focus:outline-none sm:text-base"
            />
          </div>

          <div className="flex items-center gap-2">
            <input
              type="date"
              value={receipt.date}
              onChange={(e) => onUpdateReceiptMeta({ date: e.target.value })}
              aria-label="Receipt date"
              className="tabular-nums-mono rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-sm text-slate-700 focus:border-indigo-400 focus:bg-white focus:outline-none sm:py-0.5 sm:text-xs"
            />
            {lowConfidenceCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                <AlertTriangle className="h-3 w-3 text-amber-600" />
                {lowConfidenceCount} review
              </span>
            )}
          </div>
        </div>

        {/* Friends & Payer Bar */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {friends.map((friend) => {
              const palette = FRIEND_COLOR_PALETTE[friend.colorKey];
              const isBulkMode = selectedItemIds.length > 0;
              return (
                <div
                  key={friend.id}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors lg:px-2 lg:py-0.5 ${palette.bg} ${palette.border} ${palette.text}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (isBulkMode) {
                        onToggleFriendOnSelected(friend.id);
                      }
                    }}
                    className={`flex items-center gap-1.5 ${
                      isBulkMode ? 'cursor-pointer hover:underline' : 'cursor-default'
                    }`}
                    title={
                      isBulkMode
                        ? `Assign ${friend.name} to ${selectedItemIds.length} selected item(s)`
                        : friend.name
                    }
                  >
                    <span className={`h-2 w-2 rounded-full ${palette.dot}`} />
                    <span>{friend.name}</span>
                  </button>
                  {friends.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onRemoveFriend(friend.id)}
                      className="ml-0.5 rounded-full p-1 opacity-60 hover:bg-black/10 hover:opacity-100 lg:p-0.5"
                      aria-label={`Remove ${friend.name}`}
                      title={`Remove ${friend.name}`}
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                </div>
              );
            })}

            {showAddFriend ? (
              <div className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-1 lg:px-2 lg:py-0.5">
                <input
                  type="text"
                  value={newFriendName}
                  onChange={(e) => setNewFriendName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreateFriend();
                    if (e.key === 'Escape') setShowAddFriend(false);
                  }}
                  placeholder="Name…"
                  autoFocus
                  className="w-24 text-base text-slate-800 focus:outline-none sm:w-20 sm:text-xs"
                />
                <button
                  type="button"
                  onClick={handleCreateFriend}
                  className="p-0.5 text-emerald-600 hover:text-emerald-700"
                  aria-label="Confirm add friend"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddFriend(false)}
                  className="p-0.5 text-slate-400 hover:text-slate-600"
                  aria-label="Cancel add friend"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowAddFriend(true)}
                className="btn-tactile inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:border-slate-400 hover:text-slate-900 lg:px-2 lg:py-0.5"
              >
                <UserPlus className="h-3 w-3" />
                <span>Add</span>
              </button>
            )}
          </div>

          {/* Paid By Selector */}
          <label className="flex items-center gap-1.5 text-xs text-slate-600">
            <span className="font-medium">Paid by</span>
            <select
              value={paidByFriendId}
              onChange={(e) => onChangePaidBy(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm font-semibold text-slate-900 focus:border-indigo-400 focus:bg-white focus:outline-none sm:px-2 sm:py-1 sm:text-xs"
            >
              {friends.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Bulk Action / Split Remaining Bar */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs">
          {selectedItemIds.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-indigo-700">
                {selectedItemIds.length} selected — tap a friend pill above to toggle
              </span>
              <button
                type="button"
                onClick={onClearSelection}
                className="text-slate-500 underline hover:text-slate-800"
              >
                Clear
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-slate-600">
              <Users className="h-3.5 w-3.5 text-slate-400" />
              <span>
                {unassignedCount === 0
                  ? 'All items assigned'
                  : `${unassignedCount} unassigned item${unassignedCount === 1 ? '' : 's'}`}
              </span>
              {unassignedCount > 0 && (
                <button
                  type="button"
                  onClick={onSelectUnassigned}
                  className="text-indigo-600 hover:underline"
                >
                  Select unassigned
                </button>
              )}
            </div>
          )}

          {unassignedCount > 0 && (
            <button
              type="button"
              onClick={onSplitRemainingEqually}
              className="btn-tactile inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Users className="h-3 w-3" />
              <span>Split Remaining Equally</span>
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Line Items */}
      <div className="studio-scroll flex-1 divide-y divide-slate-100 overflow-y-auto">
        {receipt.items.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-6 text-center">
            {receipt.ocrSource === 'scan' ? (
              <div className="w-full max-w-sm rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-left">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {receipt.scanError
                        ? 'Receipt scan failed'
                        : "Couldn't read items from this photo"}
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                      {receipt.scanError
                        ? receipt.scanError
                        : 'Glare, creases, or handwriting can make a receipt hard to scan. Try a clearer photo or add items manually while viewing your receipt.'}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {receipt.scanError && onRetryScan && (
                    <button
                      type="button"
                      onClick={onRetryScan}
                      className="btn-tactile inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Retry Scan</span>
                    </button>
                  )}
                  {onRetakePhoto && (
                    <button
                      type="button"
                      onClick={onRetakePhoto}
                      className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      <span>Retake Photo</span>
                    </button>
                  )}
                  {receipt.scanError && onOfflineScan && (
                    <button
                      type="button"
                      onClick={onOfflineScan}
                      className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <span>Try Offline Scan</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleAddMissed}
                    className={`btn-tactile inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      receipt.scanError && onRetryScan
                        ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        : 'bg-slate-900 text-white hover:bg-slate-800'
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Item Manually</span>
                  </button>
                </div>

                {receipt.rawOcrText !== undefined && (
                  <details className="mt-3 border-t border-amber-200/70 pt-2">
                    <summary className="cursor-pointer text-[11px] font-medium text-amber-900 hover:underline">
                      View raw scan text
                    </summary>
                    <pre className="mt-1.5 max-h-28 overflow-auto whitespace-pre-wrap rounded-md bg-white/90 p-2 font-mono text-[10px] text-slate-600">
                      {receipt.rawOcrText.trim() || '(no readable text detected)'}
                    </pre>
                  </details>
                )}
              </div>
            ) : (
              <>
                <p className="text-sm font-medium text-slate-700">No line items yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  Upload a receipt or add a missed item below.
                </p>
              </>
            )}
          </div>
        ) : (
          receipt.items.map((item) => {
            const isHovered = hoveredItemId === item.id;
            const isSelected = selectedItemIds.includes(item.id);
            const isEditing = editingItemId === item.id;
            const isLowConfidence = item.confidence < 0.78;
            const shareCount = item.assignedFriendIds.length;

            return (
              <div
                key={item.id}
                ref={(el) => {
                  if (el) {
                    rowRefs.current.set(item.id, el);
                  } else {
                    rowRefs.current.delete(item.id);
                  }
                }}
                data-item-id={item.id}
                onMouseEnter={() => onHoverItem(item.id)}
                onMouseLeave={() => onHoverItem(null)}
                className={`px-3.5 py-2.5 transition-colors duration-150 ${
                  isHovered
                    ? 'bg-indigo-50/60'
                    : isLowConfidence
                      ? 'bg-amber-50/45'
                      : isSelected
                        ? 'bg-slate-50'
                        : 'bg-white hover:bg-slate-50/60'
                }`}
              >
                {isEditing ? (
                  <div className="space-y-2.5 rounded-lg border border-indigo-200 bg-white p-3 shadow-xs sm:p-2.5">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-12">
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder="Item name"
                        className="col-span-2 rounded-md border border-slate-200 px-2.5 py-1.5 text-base font-medium text-slate-900 focus:border-indigo-400 focus:outline-none sm:col-span-5 sm:px-2 sm:py-1 sm:text-xs"
                      />
                      <select
                        value={editCategory}
                        onChange={(e) => setEditCategory(e.target.value as ItemCategory)}
                        className="col-span-2 rounded-md border border-slate-200 px-2.5 py-1.5 text-base text-slate-700 focus:border-indigo-400 focus:outline-none sm:col-span-3 sm:px-2 sm:py-1 sm:text-xs"
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={99}
                        value={editQty}
                        onChange={(e) => setEditQty(e.target.value)}
                        aria-label="Quantity"
                        className="tabular-nums-mono col-span-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-base text-slate-900 focus:border-indigo-400 focus:outline-none sm:col-span-2 sm:px-2 sm:py-1 sm:text-xs"
                      />
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        value={editUnitDollars}
                        onChange={(e) => setEditUnitDollars(e.target.value)}
                        aria-label="Unit price"
                        className="tabular-nums-mono col-span-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-base text-slate-900 focus:border-indigo-400 focus:outline-none sm:col-span-2 sm:px-2 sm:py-1 sm:text-xs"
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteItem(item.id);
                          setEditingItemId(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 sm:px-2 sm:py-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </button>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingItemId(null)}
                          className="rounded-md px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 sm:px-2.5 sm:py-1"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => commitEdit(item.id)}
                          className="btn-tactile inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 sm:px-2.5 sm:py-1"
                        >
                          <Check className="h-3 w-3" />
                          <span>Save</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5 sm:gap-2">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleSelectItem(item.id)}
                          aria-label={`Select ${item.name}`}
                          className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 lg:mt-0.5 lg:h-3.5 lg:w-3.5"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-medium text-slate-900">
                              {item.name}
                            </span>
                            {isLowConfidence && (
                              <button
                                type="button"
                                onClick={() => startEditing(item)}
                                className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100/80 px-1.5 py-0.2 text-[10px] font-semibold text-amber-800 hover:bg-amber-200/70"
                                title="OCR confidence below 78% — click to verify"
                              >
                                <AlertTriangle className="h-2.5 w-2.5" />
                                Check OCR
                              </button>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const next =
                                  CATEGORIES[
                                    (CATEGORIES.indexOf(item.category) + 1) %
                                      CATEGORIES.length
                                  ];
                                onUpdateItem(item.id, { category: next });
                              }}
                              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium transition-colors lg:py-0.2 ${CATEGORY_BADGE_STYLES[item.category]}`}
                              title="Click to cycle category"
                            >
                              {item.category}
                            </button>
                            {item.quantity > 1 && (
                              <span className="tabular-nums-mono text-[11px] text-slate-500">
                                {item.quantity} × {formatCents(item.unitPriceCents)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <span className="tabular-nums-mono text-sm font-semibold text-slate-900">
                          {formatCents(item.totalPriceCents)}
                        </span>
                        <button
                          type="button"
                          onClick={() => startEditing(item)}
                          className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 lg:p-1"
                          aria-label={`Edit ${item.name}`}
                          title="Edit item"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Tap-to-assign friend pills */}
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 pl-0 sm:pl-5">
                      <div className="flex flex-wrap items-center gap-1.5 lg:gap-1">
                        {friends.map((friend) => {
                          const assigned = item.assignedFriendIds.includes(friend.id);
                          const palette = FRIEND_COLOR_PALETTE[friend.colorKey];
                          return (
                            <button
                              key={friend.id}
                              type="button"
                              onClick={() => onToggleFriendOnItem(item.id, friend.id)}
                              className={`btn-tactile inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-medium transition-colors lg:px-2 lg:py-0.5 lg:text-[11px] ${
                                assigned
                                  ? `${palette.bgSolid} border-transparent text-white shadow-xs`
                                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  assigned ? 'bg-white' : palette.dot
                                }`}
                              />
                              <span>{friend.name}</span>
                            </button>
                          );
                        })}
                      </div>

                      <span
                        className={`tabular-nums-mono text-[11px] font-medium ${
                          shareCount === 0
                            ? 'text-amber-600'
                            : shareCount === 1
                              ? 'text-emerald-700'
                              : 'text-indigo-700'
                        }`}
                      >
                        {shareCount === 0
                          ? 'Unassigned'
                          : shareCount === 1
                            ? '100%'
                            : `1/${shareCount} each`}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Add Missed Item + Totals Footer */}
      <div className="border-t border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
        <button
          type="button"
          onClick={handleAddMissed}
          className="btn-tactile mb-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-white py-2.5 text-xs font-semibold text-slate-700 hover:border-slate-400 hover:text-slate-900 lg:py-1.5"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add Missed Item</span>
        </button>

        <div className="space-y-1.5 text-xs">
          <div className="flex items-center justify-between text-slate-600">
            <span>Items Subtotal</span>
            <span className="tabular-nums-mono font-medium text-slate-900">
              {formatCents(itemsSubtotalCents)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-2">
            <label className="block">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-medium text-slate-500">Tax (₱)</span>
                {receipt.taxIncluded && receipt.taxCents === 0 && (
                  <span
                    className="rounded bg-emerald-50 px-1 py-0.2 text-[9px] font-semibold text-emerald-700"
                    title="VAT is already included in item prices"
                  >
                    VAT incl.
                  </span>
                )}
              </div>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={(receipt.taxCents / 100).toFixed(2)}
                onChange={(e) =>
                  onUpdateReceiptMeta({
                    taxCents: Math.max(0, dollarsToCents(Number.parseFloat(e.target.value) || 0)),
                  })
                }
                className="tabular-nums-mono mt-0.5 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-base font-medium text-slate-900 focus:border-indigo-400 focus:outline-none sm:px-2 sm:py-1 sm:text-xs"
              />
            </label>

            <label className="order-last col-span-2 block sm:order-none sm:col-span-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-500">Tip (₱)</span>
                <div className="flex gap-1 sm:gap-0.5">
                  {[15, 18, 20].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() =>
                        onUpdateReceiptMeta({
                          tipCents: Math.round((itemsSubtotalCents * pct) / 100),
                        })
                      }
                      className="rounded bg-slate-200/70 px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-300 sm:px-1 sm:py-0 sm:text-[9px]"
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={(receipt.tipCents / 100).toFixed(2)}
                onChange={(e) =>
                  onUpdateReceiptMeta({
                    tipCents: Math.max(0, dollarsToCents(Number.parseFloat(e.target.value) || 0)),
                  })
                }
                className="tabular-nums-mono mt-0.5 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-base font-medium text-slate-900 focus:border-indigo-400 focus:outline-none sm:px-2 sm:py-1 sm:text-xs"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-medium text-slate-500">Discount (₱)</span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={(receipt.discountCents / 100).toFixed(2)}
                onChange={(e) =>
                  onUpdateReceiptMeta({
                    discountCents: Math.max(
                      0,
                      dollarsToCents(Number.parseFloat(e.target.value) || 0)
                    ),
                  })
                }
                className="tabular-nums-mono mt-0.5 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-base font-medium text-slate-900 focus:border-indigo-400 focus:outline-none sm:px-2 sm:py-1 sm:text-xs"
              />
            </label>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-1.5 text-sm font-bold text-slate-900">
            <div className="flex flex-wrap items-center gap-1.5">
              <span>Receipt Grand Total</span>
              {receipt.printedTotalCents && receipt.printedTotalCents > 0 && (
                grandTotalCents === receipt.printedTotalCents ? (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                    Matches receipt
                  </span>
                ) : (
                  <span className="tabular-nums-mono rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                    Receipt: {formatCents(receipt.printedTotalCents)}
                  </span>
                )
              )}
            </div>
            <span className="tabular-nums-mono text-base">
              {formatCents(grandTotalCents)}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
