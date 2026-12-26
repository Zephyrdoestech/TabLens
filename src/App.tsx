import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Info } from 'lucide-react';
import {
  AVAILABLE_COLOR_KEYS,
  DEFAULT_FRIENDS,
  createBackGatersGroup,
  createDemoReceiptForFriends,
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
  replaceGroupHistory,
  saveReceiptToHistory,
} from './services/storageService';
import {
  GUEST_SESSION_CODE,
  createGroupAsOwner,
  fetchGroupCloudState,
  isValidGroupCode,
  loadActiveGroupCode,
  loadSavedGroups,
  mergeHistoryRecords,
  normalizeGroupCode,
  resolveOrCreateGroupForCode,
  saveActiveGroupCode,
  syncGroupCloudState,
  upsertSavedGroup,
  verifyAndResolveGroupCode,
} from './services/groupService';
import type {
  ExpenseCategory,
  Friend,
  FriendGroup,
  ReceiptData,
  ReceiptItem,
  SavedReceiptRecord,
} from './types/receipt';
import { Header, type AppView } from './components/Header';
import { ReceiptViewer } from './components/ReceiptViewer';
import { ItemAssigner } from './components/ItemAssigner';
import { SettlementAndCharts } from './components/SettlementAndCharts';
import { HistoryTrends } from './components/HistoryTrends';
import { GroupAccessGate } from './components/GroupAccessGate';
import { GroupManagerModal } from './components/GroupManagerModal';

type MobileTab = 'receipt' | 'split' | 'breakdown';

function extractCodeFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash;
  if (hash.startsWith('#')) {
    const hashCode = new URLSearchParams(hash.slice(1)).get('code');
    if (hashCode) return hashCode;
  }
  return new URLSearchParams(window.location.search).get('code');
}

function resolveInitialSession(): {
  activeCode: string | null;
  group: FriendGroup | null;
  pendingVerifyCode: string | null;
} {
  if (typeof window !== 'undefined') {
    const urlCode = extractCodeFromLocation();
    if (urlCode) {
      const normalized = normalizeGroupCode(urlCode);
      try {
        window.history.replaceState({}, '', window.location.pathname);
      } catch {
        // ignore
      }
      if (isValidGroupCode(normalized)) {
        const localSaved = loadSavedGroups().find((g) => g.code === normalized);
        if (localSaved || normalized === 'BACKGATERS') {
          const group = resolveOrCreateGroupForCode(normalized);
          saveActiveGroupCode(group.code);
          return { activeCode: group.code, group, pendingVerifyCode: null };
        }
        return { activeCode: null, group: null, pendingVerifyCode: normalized };
      }
    }
  }

  const savedCode = loadActiveGroupCode();
  if (!savedCode) {
    return { activeCode: null, group: null, pendingVerifyCode: null };
  }
  if (savedCode === GUEST_SESSION_CODE) {
    return { activeCode: GUEST_SESSION_CODE, group: null, pendingVerifyCode: null };
  }
  const group = resolveOrCreateGroupForCode(savedCode);
  return { activeCode: group.code, group, pendingVerifyCode: null };
}

export function App() {
  const [initialSession] = useState(() => resolveInitialSession());
  const [activeCode, setActiveCode] = useState<string | null>(
    initialSession.activeCode
  );
  const [activeGroup, setActiveGroup] = useState<FriendGroup | null>(
    initialSession.group
  );
  const [savedGroups, setSavedGroups] = useState<FriendGroup[]>(() =>
    loadSavedGroups()
  );
  const [isGroupsModalOpen, setIsGroupsModalOpen] = useState(false);
  const [cloudSyncState, setCloudSyncState] = useState<'synced' | 'local' | 'syncing'>(
    'local'
  );

  const initialFriends = initialSession.group
    ? initialSession.group.members
    : [...DEFAULT_FRIENDS];

  const [activeView, setActiveView] = useState<AppView>('studio');
  const [mobileTab, setMobileTab] = useState<MobileTab>('split');

  const [receipt, setReceipt] = useState<ReceiptData>(() =>
    createDemoReceiptForFriends('friday-dinner', initialFriends)
  );
  const [friends, setFriends] = useState<Friend[]>(() => initialFriends);
  const [paidByFriendId, setPaidByFriendId] = useState<string>(
    initialFriends[0]?.id ?? DEFAULT_FRIENDS[0].id
  );

  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null);
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);

  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [scanStatus, setScanStatus] = useState('');
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);

  const [history, setHistory] = useState<SavedReceiptRecord[]>(() =>
    initialSession.activeCode === null
      ? []
      : loadHistory(
          initialSession.group ? initialSession.group.code : undefined
        )
  );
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

  const syncWithCloudForGroup = async (
    group: FriendGroup,
    localHistory: SavedReceiptRecord[]
  ) => {
    setCloudSyncState('syncing');
    const fetched = await fetchGroupCloudState(group.code);
    if (!fetched || !fetched.cloudEnabled) {
      setCloudSyncState('local');
      return;
    }

    if (fetched.state) {
      const mergedHistory = mergeHistoryRecords(localHistory, fetched.state.history);
      const nextGroup: FriendGroup =
        fetched.state.group && fetched.state.group.members.length > 0
          ? {
              ...group,
              name: fetched.state.group.name || group.name,
              members: fetched.state.group.members,
              updatedAt: fetched.state.group.updatedAt || group.updatedAt,
            }
          : group;
      replaceGroupHistory(mergedHistory, group.code);
      setHistory(mergedHistory);
      upsertSavedGroup(nextGroup);
      setSavedGroups(loadSavedGroups());
      setActiveGroup(nextGroup);
      setFriends(nextGroup.members);
      setPaidByFriendId((prev) =>
        nextGroup.members.some((m) => m.id === prev)
          ? prev
          : (nextGroup.members[0]?.id ?? prev)
      );
    } else if (localHistory.length > 0 || group.members.length > 0) {
      await syncGroupCloudState(group.code, group, localHistory);
    }
    setCloudSyncState('synced');
  };

  useEffect(() => {
    if (!activeGroup) return;
    const local = loadHistory(activeGroup.code);
    void syncWithCloudForGroup(activeGroup, local);
  }, [activeGroup?.code]);

  const enterGroupSession = (group: FriendGroup) => {
    saveActiveGroupCode(group.code);
    upsertSavedGroup(group);
    setSavedGroups(loadSavedGroups());
    setActiveCode(group.code);
    setActiveGroup(group);
    setFriends(group.members);
    setPaidByFriendId(group.members[0]?.id ?? DEFAULT_FRIENDS[0].id);
    setReceipt((prev) =>
      prev.ocrSource === 'preset'
        ? createDemoReceiptForFriends(prev.presetId ?? 'friday-dinner', group.members)
        : prev
    );
    setSelectedItemIds([]);
    setHistory(loadHistory(group.code));
    showToast(`Opened ${group.name} (${group.code})`);
  };

  const handleUnlockGroupCode = async (rawCode: string): Promise<string | null> => {
    const res = await verifyAndResolveGroupCode(rawCode);
    if (!res.ok) {
      return res.error;
    }
    enterGroupSession(res.group);
    if (res.cloudState) {
      const merged = mergeHistoryRecords(
        loadHistory(res.group.code),
        res.cloudState.history
      );
      replaceGroupHistory(merged, res.group.code);
      setHistory(merged);
      setCloudSyncState(res.cloudEnabled ? 'synced' : 'local');
    }
    return null;
  };

  useEffect(() => {
    if (initialSession.pendingVerifyCode) {
      void handleUnlockGroupCode(initialSession.pendingVerifyCode);
    }
  }, []);

  const handleCreateGroupAsOwner = async (params: {
    name: string;
    code: string;
    members: Friend[];
    adminKey: string;
  }): Promise<string | null> => {
    const res = await createGroupAsOwner(params);
    if (!res.ok) {
      return res.error;
    }
    enterGroupSession(res.group);
    setCloudSyncState(res.cloudEnabled ? 'synced' : 'local');
    return null;
  };

  const handleEnterGuest = () => {
    saveActiveGroupCode(GUEST_SESSION_CODE);
    setActiveCode(GUEST_SESSION_CODE);
    setActiveGroup(null);
    setFriends([...DEFAULT_FRIENDS]);
    setPaidByFriendId(DEFAULT_FRIENDS[0].id);
    setReceipt(createDemoReceiptForFriends('friday-dinner', DEFAULT_FRIENDS));
    setHistory(loadHistory());
    setCloudSyncState('local');
  };

  const handleLockToGate = () => {
    saveActiveGroupCode(null);
    setActiveCode(null);
    setActiveGroup(null);
  };

  const persistGroupMembers = (nextMembers: Friend[]) => {
    if (!activeGroup) return;
    const updatedGroup: FriendGroup = {
      ...activeGroup,
      members: nextMembers,
      updatedAt: new Date().toISOString(),
    };
    setActiveGroup(updatedGroup);
    setSavedGroups(upsertSavedGroup(updatedGroup));
    void syncGroupCloudState(updatedGroup.code, updatedGroup, history).then((res) => {
      if (res?.cloudEnabled) setCloudSyncState('synced');
    });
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
    setReceipt(createDemoReceiptForFriends(presetId, friends));
    setPaidByFriendId((prev) =>
      friends.some((f) => f.id === prev) ? prev : (friends[0]?.id ?? DEFAULT_FRIENDS[0].id)
    );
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
    const nextFriends = [...friends, newFriend];
    setFriends(nextFriends);
    persistGroupMembers(nextFriends);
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
    persistGroupMembers(remaining);
  };

  const handleRestoreBackGaters = () => {
    const bg = createBackGatersGroup();
    setActiveGroup(bg);
    setSavedGroups(upsertSavedGroup(bg));
    setFriends(bg.members);
    setPaidByFriendId(bg.members[0].id);
    void syncGroupCloudState(bg.code, bg, history);
    showToast('Restored BackGaters default members');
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

    const groupCode = activeGroup?.code;
    const next = saveReceiptToHistory(record, groupCode);
    setHistory(next);
    if (activeGroup) {
      void syncGroupCloudState(activeGroup.code, activeGroup, next).then((res) => {
        if (res?.cloudEnabled) setCloudSyncState('synced');
      });
    }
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

  if (activeCode === null) {
    return (
      <GroupAccessGate
        onUnlockCode={handleUnlockGroupCode}
        onCreateGroupAsOwner={handleCreateGroupAsOwner}
        onEnterGuest={handleEnterGuest}
      />
    );
  }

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
        activeGroupName={activeGroup ? activeGroup.name : 'Guest Demo'}
        activeMemberCount={friends.length}
        isGuestMode={!activeGroup}
        onOpenGroups={() => setIsGroupsModalOpen(true)}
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
          activeGroup={activeGroup}
          cloudSyncState={cloudSyncState}
          onRefreshCloud={
            activeGroup
              ? () => {
                  void syncWithCloudForGroup(activeGroup, history);
                  showToast('Synced group history');
                }
              : undefined
          }
          onOpenGroups={() => setIsGroupsModalOpen(true)}
          onLoadRecord={handleLoadRecord}
          onDeleteRecord={(id) => {
            const next = deleteHistoryRecord(id, activeGroup?.code);
            setHistory(next);
            if (activeGroup) {
              void syncGroupCloudState(activeGroup.code, activeGroup, next, [id]);
            }
            showToast('Removed receipt from history', 'info');
          }}
          onLoadSampleHistory={() => {
            const next = loadSampleHistory(activeGroup?.code);
            setHistory(next);
            if (activeGroup) {
              void syncGroupCloudState(activeGroup.code, activeGroup, next);
            }
            showToast('Loaded 3 sample receipts into history');
          }}
          onClearAllHistory={() => {
            const deletedIds = history.map((r) => r.id);
            const next = clearAllHistory(activeGroup?.code);
            setHistory(next);
            if (activeGroup) {
              void syncGroupCloudState(activeGroup.code, activeGroup, next, deletedIds);
            }
            showToast('Cleared group receipt history', 'info');
          }}
          onImportHistory={(rawJson) => {
            try {
              const next = importHistoryJson(rawJson, activeGroup?.code);
              setHistory(next);
              if (activeGroup) {
                void syncGroupCloudState(activeGroup.code, activeGroup, next);
              }
              showToast(`Imported backup (${next.length} total saved)`);
            } catch {
              showToast('Invalid KKB-KanyaKanyaBayad backup file', 'info');
            }
          }}
          onNotify={(msg) => showToast(msg)}
        />
      )}

      <GroupManagerModal
        isOpen={isGroupsModalOpen}
        onClose={() => setIsGroupsModalOpen(false)}
        activeGroup={activeGroup}
        isGuestMode={!activeGroup}
        savedGroups={savedGroups}
        cloudEnabled={cloudSyncState === 'synced'}
        onSelectGroupCode={handleUnlockGroupCode}
        onCreateGroupAsOwner={handleCreateGroupAsOwner}
        onAddMember={handleAddFriend}
        onRemoveMember={handleRemoveFriend}
        onRestoreBackGaters={handleRestoreBackGaters}
        onLockToGate={handleLockToGate}
        onNotify={(msg) => showToast(msg)}
      />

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
