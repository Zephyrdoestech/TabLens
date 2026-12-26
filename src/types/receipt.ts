export type ItemCategory = 'Food' | 'Drinks' | 'Groceries' | 'Other';
export type ReceiptCategory = 'Food' | 'Drinks' | 'Groceries' | 'Tax & Tip';
export type ExpenseCategory = ItemCategory | 'Tax & Tip';

export interface BoundingBox {
  /** Normalized 0..1 x coordinate relative to image width */
  x: number;
  /** Normalized 0..1 y coordinate relative to image height */
  y: number;
  /** Normalized 0..1 width relative to image width */
  width: number;
  /** Normalized 0..1 height relative to image height */
  height: number;
}

export interface ReceiptItem {
  id: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
  totalPriceCents: number;
  category: ItemCategory;
  /** OCR confidence score in [0, 1]; < 0.78 is flagged for review */
  confidence: number;
  bbox?: BoundingBox;
  assignedFriendIds: string[];
  rawText?: string;
}

/** Backward-compatible alias for ReceiptItem */
export type LineItem = ReceiptItem;

export type FriendColorKey =
  | 'indigo'
  | 'teal'
  | 'rose'
  | 'orange'
  | 'violet'
  | 'sky'
  | 'fuchsia'
  | 'emerald';

export interface Friend {
  id: string;
  name: string;
  colorKey: FriendColorKey;
}

export type OcrSource = 'preset' | 'scan' | 'manual';

export interface ReceiptData {
  id: string;
  merchantName: string;
  date: string; // YYYY-MM-DD
  imageDataUrl: string;
  imageWidth: number;
  imageHeight: number;
  items: ReceiptItem[];
  taxCents: number;
  tipCents: number;
  discountCents: number;
  printedTotalCents?: number;
  taxIncluded?: boolean;
  ocrSource: OcrSource;
  presetId?: string;
  rawOcrText?: string;
  scanError?: string;
}

export interface SplitInput {
  items: ReceiptItem[];
  taxCents: number;
  tipCents: number;
  discountCents: number;
  friends: Friend[];
  paidByFriendId: string;
}

export interface FriendItemShare {
  itemId: string;
  itemName: string;
  category: ItemCategory;
  shareCount: number;
  shareCents: number;
  fullItemCents: number;
}

export interface FriendBreakdown {
  friendId: string;
  friendName: string;
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  tipCents: number;
  taxAndTipCents: number;
  totalCents: number;
  itemShares: FriendItemShare[];
}

export interface SettlementTransfer {
  fromFriendId: string;
  fromFriendName: string;
  toFriendId: string;
  toFriendName: string;
  amountCents: number;
  summaryLine: string;
  itemSummaryParts: string[];
}

/** Backward-compatible alias for SettlementTransfer */
export type SettlementEntry = SettlementTransfer;

export interface CategoryBreakdownEntry {
  category: ExpenseCategory;
  amountCents: number;
  percentage: number;
}

export interface SplitResult {
  itemsSubtotalCents: number;
  assignedSubtotalCents: number;
  unassignedSubtotalCents: number;
  unassignedItemIds: string[];
  effectiveDiscountCents: number;
  taxCents: number;
  tipCents: number;
  grandTotalCents: number;
  assignedTotalCents: number;
  unassignedTotalCents: number;
  isFullyAssigned: boolean;
  friendBreakdowns: Record<string, FriendBreakdown>;
  settlements: SettlementTransfer[];
  categoryBreakdown: CategoryBreakdownEntry[];
}

export interface SavedReceiptRecord {
  id: string;
  savedAt: string; // ISO timestamp
  receipt: ReceiptData;
  friends: Friend[];
  paidByFriendId: string;
  grandTotalCents: number;
  categoryTotalsCents: Record<ExpenseCategory, number>;
}

export interface FriendGroup {
  code: string;
  name: string;
  members: Friend[];
  createdAt: string;
  updatedAt: string;
  isBuiltIn?: boolean;
}

export interface GroupCloudState {
  group: FriendGroup;
  history: SavedReceiptRecord[];
  updatedAt: string;
}
