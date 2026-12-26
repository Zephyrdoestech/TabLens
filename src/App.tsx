import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Info } from 'lucide-react';
import {
  AVAILABLE_COLOR_KEYS,
  DEFAULT_FRIENDS,
  createDemoReceipt,
} from './data/demoPresets';
import {
  calculateSplit,
  formatCents,
  formatSettlementForChat,
} from './engine/splitCalculator';
import { scanReceipt, scanReceiptWithTesseract } from './services/ocrService';
import {
  clearAllHistory,
  deleteHistoryRecord,
  importHistoryJson,
  loadHistory,
  loadSampleHistory,
  saveReceiptToHistory,
} from './services/storageService';
import type {
  ExpenseCategory,
  Friend,
  ReceiptData,
  ReceiptItem,
  SavedReceiptRecord,
} from './types/receipt';
import { Header, type AppView } from './components/Header';
import { ReceiptViewer } from './components/ReceiptViewer';
import { ItemAssigner } from './components/ItemAssigner';
import { SettlementAndCharts } from './components/SettlementAndCharts';
import { HistoryTrends } from './components/HistoryTrends';

type MobileTab = 'receipt' | 'split' | 'breakdown';

export function App() {
  const [activeView, setActiveView] = useState<AppView>('studio');
  const [mobileTab, setMobileTab] = useState<MobileTab>('split');

  const [receipt, setReceipt] = useState<ReceiptData>(() =>
    createDemoReceipt('friday-dinner')
  );
  const [friends, setFriends] = useState<Friend[]>(() => [...DEFAULT_FRIENDS]);
  const [paidByFriendId, setPaidByFriendId] = useState<string>(DEFAULT_FRIENDS[0].id);

  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null);
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);

  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [scanStatus, setScanStatus] = useState('');
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);

  const [history, setHistory] = useState<SavedReceiptRecord[]>(() => loadHistory());
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'info' } | null>(
    null
  );
  const toastTimerRef = useRef<number | null>(null);
  const progressTimerRef = useRef<number | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const lastUploadedFileRef = useRef<File | null>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const triggerCameraCapture = () => {
    cameraInputRef.current?.click();
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (progressTimerRef.current !== null) {
        window.clearInterval(progressTimerRef.current);
      }
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  const showToast = (message: string, tone: 'success' | 'info' = 'success') => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ message, tone });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3200);
  };

  const split = useMemo(
    () =>
      calculateSplit({
        items: receipt.items,
        taxCents: receipt.taxCents,
        tipCents: receipt.tipCents,
        discountCents: receipt.discountCents,
        friends,
        paidByFriendId,
      }),
    [receipt, friends, paidByFriendId]
  );

  const handleSelectPreset = (presetId: string) => {
    setReceipt(createDemoReceipt(presetId));
    setFriends([...DEFAULT_FRIENDS]);
    setPaidByFriendId(DEFAULT_FRIENDS[0].id);
    setSelectedItemIds([]);
    setHoveredItemId(null);
    setFocusedItemId(null);
    setActiveView('studio');
  };

  const startScanPreview = (file: File, initialStatus: string, easeProgress: boolean) => {
    if (progressTimerRef.current !== null) {
      window.clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    const objectUrl = URL.createObjectURL(file);
    previewUrlRef.current = objectUrl;
    setPendingPreviewUrl(objectUrl);
    setIsScanning(true);
    setScanProgress(8);
    setScanStatus(initialStatus);
    setActiveView('studio');
    setMobileTab('receipt');

    if (easeProgress) {
      progressTimerRef.current = window.setInterval(() => {
        setScanProgress((prev) => {
          if (prev < 45 || prev >= 86) return prev;
          return Math.min(86, prev + 4);
        });
      }, 350);
    }
  };

  const stopScanPreview = () => {
    if (progressTimerRef.current !== null) {
      window.clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPendingPreviewUrl(null);
    setIsScanning(false);
  };

  const handleUploadFile = async (file: File) => {
    lastUploadedFileRef.current = file;
    startScanPreview(file, 'Starting receipt scan…', true);

    try {
      const scanned = await scanReceipt(file, (pct, status) => {
        setScanProgress((prev) => Math.max(prev, pct));
        setScanStatus(status);
      });
      setReceipt(scanned);
      setSelectedItemIds([]);
      setHoveredItemId(null);
      setFocusedItemId(null);

      if (scanned.scanError) {
        showToast(scanned.scanError, 'info');
      } else {
        showToast(
          `Extracted ${scanned.items.length} item${
            scanned.items.length === 1 ? '' : 's'
          } from ${scanned.merchantName}`
        );
      }
      setMobileTab('split');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to scan receipt image';
      showToast(msg, 'info');
    } finally {
      stopScanPreview();
    }
  };

  const handleOfflineScan = async (file: File) => {
    startScanPreview(file, 'Reading receipt offline…', false);

    try {
      const scanned = await scanReceiptWithTesseract(file, (pct, status) => {
        setScanProgress((prev) => Math.max(prev, pct));
        setScanStatus(status);
      });
      setReceipt(scanned);
      setSelectedItemIds([]);
      setHoveredItemId(null);
      setFocusedItemId(null);
      showToast(
        `Extracted ${scanned.items.length} item${
          scanned.items.length === 1 ? '' : 's'
        } offline`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Offline scan failed';
      showToast(msg, 'info');
    } finally {
      stopScanPreview();
    }
  };

  const handleUpdateReceiptMeta = (
    patch: Partial<
      Pick<ReceiptData, 'merchantName' | 'date' | 'taxCents' | 'tipCents' | 'discountCents'>
    >
  ) => {
    setReceipt((prev) => ({ ...prev, ...patch }));
  };

  const handleToggleFriendOnItem = (itemId: string, friendId: string) => {
    setReceipt((prev) => ({
      ...prev,
      items: prev.items.map((item) => {
        if (item.id !== itemId) return item;
        const exists = item.assignedFriendIds.includes(friendId);
        return {
          ...item,
          assignedFriendIds: exists
            ? item.assignedFriendIds.filter((id) => id !== friendId)
            : [...item.assignedFriendIds, friendId],
        };
      }),
    }));
  };

  const handleToggleFriendOnSelected = (friendId: string) => {
    if (selectedItemIds.length === 0) return;
    const selectedSet = new Set(selectedItemIds);

    setReceipt((prev) => {
      const allAlreadyHave = prev.items
        .filter((i) => selectedSet.has(i.id))
        .every((i) => i.assignedFriendIds.includes(friendId));

      return {
        ...prev,
        items: prev.items.map((item) => {
          if (!selectedSet.has(item.id)) return item;
          if (allAlreadyHave) {
            return {
              ...item,
              assignedFriendIds: item.assignedFriendIds.filter((id) => id !== friendId),
            };
          }
          return item.assignedFriendIds.includes(friendId)
            ? item
            : { ...item, assignedFriendIds: [...item.assignedFriendIds, friendId] };
        }),
      };
    });
  };

  const handleSplitRemainingEqually = () => {
    const allFriendIds = friends.map((f) => f.id);
    setReceipt((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.assignedFriendIds.length === 0
          ? { ...item, assignedFriendIds: allFriendIds }
          : item
      ),
    }));
    showToast('Split remaining items equally across all friends');
  };

  const handleUpdateItem = (itemId: string, patch: Partial<ReceiptItem>) => {
    setReceipt((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.id === itemId ? { ...item, ...patch } : item)),
    }));
  };

  const handleDeleteItem = (itemId: string) => {
    setReceipt((prev) => ({
      ...prev,
      items: prev.items.filter((item) => item.id !== itemId),
    }));
    setSelectedItemIds((prev) => prev.filter((id) => id !== itemId));
  };

  const handleAddMissedItem = (): string => {
    const newId = `manual-${Date.now().toString(36)}`;
    const newItem: ReceiptItem = {
      id: newId,
      name: 'Missed Item',
      quantity: 1,
      unitPriceCents: 1000,
      totalPriceCents: 1000,
      category: 'Food',
      confidence: 1,
      assignedFriendIds: [],
    };
    setReceipt((prev) => ({ ...prev, items: [...prev.items, newItem] }));
    return newId;
  };

  const handleAddFriend = (name: string) => {
    const usedKeys = new Set(friends.map((f) => f.colorKey));
    const nextColor =
      AVAILABLE_COLOR_KEYS.find((k) => !usedKeys.has(k)) ??
      AVAILABLE_COLOR_KEYS[friends.length % AVAILABLE_COLOR_KEYS.length];
    const newFriend: Friend = {
      id: `f-${Date.now().toString(36)}`,
      name,
      colorKey: nextColor,
    };
    setFriends((prev) => [...prev, newFriend]);
  };

  const handleRemoveFriend = (friendId: string) => {
    if (friends.length <= 1) return;
    const remaining = friends.filter((f) => f.id !== friendId);
    setFriends(remaining);
    if (paidByFriendId === friendId && remaining[0]) {
      setPaidByFriendId(remaining[0].id);
    }
    setReceipt((prev) => ({
      ...prev,
      items: prev.items.map((item) => ({
        ...item,
        assignedFriendIds: item.assignedFriendIds.filter((id) => id !== friendId),
      })),
    }));
  };

  const handleSaveToHistory = () => {
    const categoryTotalsCents: Record<ExpenseCategory, number> = {
      Food: 0,
      Drinks: 0,
      Groceries: 0,
      'Tax & Tip': 0,
      Other: 0,
    };
    for (const c of split.categoryBreakdown) {
      categoryTotalsCents[c.category] = c.amountCents;
    }

    const record: SavedReceiptRecord = {
      id: receipt.id.startsWith('preset-')
        ? `saved-${receipt.presetId}-${receipt.date}`
        : receipt.id,
      savedAt: new Date().toISOString(),
      receipt,
      friends,
      paidByFriendId,
      grandTotalCents: split.grandTotalCents,
      categoryTotalsCents,
    };

    const next = saveReceiptToHistory(record);
    setHistory(next);
    showToast(`Saved "${receipt.merchantName}" to History & Trends`);
  };

  const handleLoadRecord = (record: SavedReceiptRecord) => {
    setReceipt(record.receipt);
    setFriends(record.friends);
    setPaidByFriendId(record.paidByFriendId);
    setSelectedItemIds([]);
    setActiveView('studio');
    showToast(`Loaded "${record.receipt.merchantName}" into Split Studio`);
  };

  const handleMobileQuickAction = async () => {
    if (!split.isFullyAssigned && split.unassignedItemIds.length > 0) {
      handleSplitRemainingEqually();
      return;
    }
    const text = formatSettlementForChat(
      receipt,
      split,
      friends,
      paidByFriendId,
      'plain'
    );
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore
    }
    showToast('Copied settlement summary for group chat');
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleUploadFile(file);
            e.target.value = '';
          }
        }}
      />

      <Header
        activeView={activeView}
        onChangeView={setActiveView}
        activePresetId={receipt.presetId}
        onSelectPreset={handleSelectPreset}
        onTakePhoto={triggerCameraCapture}
        onUploadFile={handleUploadFile}
        onSaveToHistory={handleSaveToHistory}
        historyCount={history.length}
        isScanning={isScanning}
        mobileStudioTabs={
          activeView === 'studio' ? (
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  { id: 'receipt', label: 'Receipt' },
                  { id: 'split', label: `Split (${receipt.items.length})` },
                  { id: 'breakdown', label: 'Breakdown' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMobileTab(tab.id)}
                  className={`btn-tactile min-h-[34px] rounded-md py-1.5 text-xs font-semibold ${
                    mobileTab === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          ) : undefined
        }
      />

      {activeView === 'studio' ? (
        <>
          {/* 3-Column Studio Workspace (Desktop) / Tabbed Workspace (Mobile) */}
          <main className="mx-auto w-full max-w-[1600px] flex-1 p-2.5 pb-24 sm:p-3 sm:pb-24 lg:h-[calc(100vh-58px)] lg:overflow-hidden lg:p-4 lg:pb-4">
            <div className="grid h-full grid-cols-1 gap-3 lg:grid-cols-12 lg:gap-4">
              {/* Left Pane: Receipt Viewer */}
              <div
                className={`h-[calc(100dvh-250px)] min-h-[380px] lg:col-span-4 lg:block lg:h-full ${
                  mobileTab === 'receipt' ? 'block' : 'hidden'
                }`}
              >
                <ReceiptViewer
                  receipt={receipt}
                  friends={friends}
                  hoveredItemId={hoveredItemId}
                  selectedItemIds={selectedItemIds}
                  onHoverItem={setHoveredItemId}
                  onSelectItemFromReceipt={(itemId) => {
                    setFocusedItemId(itemId);
                    setHoveredItemId(itemId);
                    setMobileTab('split');
                  }}
                  onUploadFile={handleUploadFile}
                  onTakePhoto={triggerCameraCapture}
                  isScanning={isScanning}
                  scanProgress={scanProgress}
                  scanStatus={scanStatus}
                  previewImageUrl={pendingPreviewUrl}
                />
              </div>

              {/* Center Pane: Line Items & Friend Assignment */}
              <div
                className={`lg:col-span-4 lg:block lg:h-full lg:overflow-hidden ${
                  mobileTab === 'split' ? 'block' : 'hidden'
                }`}
              >
                <ItemAssigner
                  receipt={receipt}
                  split={split}
                  friends={friends}
                  paidByFriendId={paidByFriendId}
                  hoveredItemId={hoveredItemId}
                  focusedItemId={focusedItemId}
                  selectedItemIds={selectedItemIds}
                  onHoverItem={setHoveredItemId}
                  onToggleSelectItem={(itemId) =>
                    setSelectedItemIds((prev) =>
                      prev.includes(itemId)
                        ? prev.filter((id) => id !== itemId)
                        : [...prev, itemId]
                    )
                  }
                  onClearSelection={() => setSelectedItemIds([])}
                  onSelectUnassigned={() =>
                    setSelectedItemIds(
                      receipt.items
                        .filter((i) => i.assignedFriendIds.length === 0)
                        .map((i) => i.id)
                    )
                  }
                  onUpdateReceiptMeta={handleUpdateReceiptMeta}
                  onToggleFriendOnItem={handleToggleFriendOnItem}
                  onToggleFriendOnSelected={handleToggleFriendOnSelected}
                  onSplitRemainingEqually={handleSplitRemainingEqually}
                  onUpdateItem={handleUpdateItem}
                  onDeleteItem={handleDeleteItem}
                  onAddMissedItem={handleAddMissedItem}
                  onAddFriend={handleAddFriend}
                  onRemoveFriend={handleRemoveFriend}
                  onChangePaidBy={setPaidByFriendId}
                  onRetryScan={
                    lastUploadedFileRef.current
                      ? () => {
                          if (lastUploadedFileRef.current) {
                            void handleUploadFile(lastUploadedFileRef.current);
                          }
                        }
                      : undefined
                  }
                  onOfflineScan={
                    lastUploadedFileRef.current
                      ? () => {
                          if (lastUploadedFileRef.current) {
                            void handleOfflineScan(lastUploadedFileRef.current);
                          }
                        }
                      : undefined
                  }
                  onRetakePhoto={triggerCameraCapture}
                />
              </div>

              {/* Right Pane: Settlement & Charts */}
              <div
                className={`lg:col-span-4 lg:block lg:h-full lg:overflow-hidden ${
                  mobileTab === 'breakdown' ? 'block' : 'hidden'
                }`}
              >
                <SettlementAndCharts
                  receipt={receipt}
                  friends={friends}
                  paidByFriendId={paidByFriendId}
                  split={split}
                  onCopySuccess={(msg) => showToast(msg)}
                />
              </div>
            </div>
          </main>

          {/* Sticky Mobile Bottom Bar */}
          <div className="safe-bottom fixed inset-x-0 bottom-0 z-30 flex min-h-[56px] items-center justify-between gap-3 border-t border-slate-200 bg-white/95 px-3.5 pt-2 backdrop-blur-sm lg:hidden">
            <div className="min-w-0 text-xs">
              <span className="text-slate-500">Assigned: </span>
              <span className="tabular-nums-mono font-bold text-slate-900">
                {formatCents(split.assignedTotalCents)}
              </span>
              <span className="text-slate-400"> / </span>
              <span className="tabular-nums-mono font-semibold text-slate-700">
                {formatCents(split.grandTotalCents)}
              </span>
            </div>
            <button
              type="button"
              onClick={handleMobileQuickAction}
              className={`btn-tactile min-h-[40px] shrink-0 rounded-lg px-4 py-2 text-xs font-semibold text-white ${
                split.unassignedItemIds.length > 0
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-slate-900 hover:bg-slate-800'
              }`}
            >
              {split.unassignedItemIds.length > 0
                ? 'Split Remaining'
                : 'Copy Split'}
            </button>
          </div>
        </>
      ) : (
        <HistoryTrends
          records={history}
          onLoadRecord={handleLoadRecord}
          onDeleteRecord={(id) => {
            setHistory(deleteHistoryRecord(id));
            showToast('Removed receipt from history', 'info');
          }}
          onLoadSampleHistory={() => {
            setHistory(loadSampleHistory());
            showToast('Loaded 3 sample receipts into history');
          }}
          onClearAllHistory={() => {
            setHistory(clearAllHistory());
            showToast('Cleared personal receipt history', 'info');
          }}
          onImportHistory={(rawJson) => {
            try {
              const next = importHistoryJson(rawJson);
              setHistory(next);
              showToast(`Imported backup (${next.length} total saved)`);
            } catch {
              showToast('Invalid KKB-KanyaKanyaBayad backup file', 'info');
            }
          }}
          onNotify={(msg) => showToast(msg)}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed inset-x-3 bottom-20 z-50 mx-auto flex max-w-sm items-center gap-2 rounded-xl border border-slate-200 bg-slate-900 px-3.5 py-2.5 text-xs font-medium text-white shadow-lg lg:inset-x-auto lg:bottom-4 lg:right-4"
        >
          {toast.tone === 'success' ? (
            <Check className="h-4 w-4 text-emerald-400" />
          ) : (
            <Info className="h-4 w-4 text-amber-400" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default App;
