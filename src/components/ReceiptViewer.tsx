import { useMemo, useState, type DragEvent } from 'react';
import {
  AlertTriangle,
  Camera,
  Eye,
  EyeOff,
  Loader2,
  RotateCcw,
  ScanLine,
  UploadCloud,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { Friend, LineItem, ReceiptData } from '../types/receipt';
import { FRIEND_COLOR_PALETTE } from '../data/demoPresets';
import { formatCents } from '../engine/splitCalculator';

interface ReceiptViewerProps {
  receipt: ReceiptData;
  friends: Friend[];
  hoveredItemId: string | null;
  selectedItemIds: string[];
  onHoverItem: (itemId: string | null) => void;
  onSelectItemFromReceipt: (itemId: string) => void;
  onUploadFile: (file: File) => void;
  onTakePhoto?: () => void;
  isScanning: boolean;
  scanProgress: number;
  scanStatus: string;
  previewImageUrl?: string | null;
}

export function ReceiptViewer({
  receipt,
  friends,
  hoveredItemId,
  selectedItemIds,
  onHoverItem,
  onSelectItemFromReceipt,
  onUploadFile,
  onTakePhoto,
  isScanning,
  scanProgress,
  scanStatus,
  previewImageUrl,
}: ReceiptViewerProps) {
  const [zoom, setZoom] = useState(1);
  const [showBoxes, setShowBoxes] = useState(true);
  const [isDragOver, setIsDragOver] = useState(false);

  const friendMap = useMemo(
    () => new Map(friends.map((f) => [f.id, f])),
    [friends]
  );
  const itemsWithBbox = receipt.items.filter((i) => i.bbox);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onUploadFile(file);
    }
  };

  return (
    <section
      aria-label="Receipt image and bounding boxes"
      className="flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDrop}
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-200 px-3 py-2">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <ScanLine className="h-4 w-4 shrink-0 text-slate-500" />
          <h2 className="text-xs font-semibold text-slate-800 sm:text-sm">
            <span className="sm:hidden">Scan</span>
            <span className="hidden sm:inline">Receipt Scan</span>
          </h2>
          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
            {itemsWithBbox.length} mapped
          </span>
        </div>

        <div className="flex items-center gap-1">
          {onTakePhoto && (
            <button
              type="button"
              disabled={isScanning}
              onClick={onTakePhoto}
              className="btn-tactile inline-flex min-h-[32px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              title="Take receipt photo"
              aria-label="Take receipt photo"
            >
              <Camera className="h-3.5 w-3.5 text-slate-600" />
              <span className="hidden sm:inline">Photo</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowBoxes((v) => !v)}
            className={`btn-tactile inline-flex min-h-[32px] items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium ${
              showBoxes
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
            title={showBoxes ? 'Hide bounding boxes' : 'Show bounding boxes'}
            aria-label={showBoxes ? 'Hide bounding boxes' : 'Show bounding boxes'}
          >
            {showBoxes ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">Boxes</span>
          </button>

          <div className="ml-0.5 flex items-center rounded-md border border-slate-200 bg-slate-50 sm:ml-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.15).toFixed(2)))}
              className="flex min-h-[30px] min-w-[28px] items-center justify-center p-1 text-slate-600 hover:text-slate-900"
              aria-label="Zoom out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="tabular-nums-mono min-w-[38px] text-center text-[11px] font-medium text-slate-700 sm:min-w-[42px]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.15).toFixed(2)))}
              className="flex min-h-[30px] min-w-[28px] items-center justify-center p-1 text-slate-600 hover:text-slate-900"
              aria-label="Zoom in"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            {zoom !== 1 && (
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="flex min-h-[30px] min-w-[26px] items-center justify-center border-l border-slate-200 p-1 text-slate-500 hover:text-slate-900"
                aria-label="Reset zoom"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Stage */}
      <div className="receipt-stage-grid studio-scroll relative flex-1 touch-pan-x touch-pan-y overflow-auto p-3 sm:p-4">
        {/* Drag-and-drop overlay */}
        {isDragOver && (
          <div className="absolute inset-3 z-20 flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-emerald-500 bg-emerald-50/90 backdrop-blur-[2px]">
            <UploadCloud className="h-8 w-8 text-emerald-600" />
            <p className="mt-2 text-sm font-semibold text-emerald-900">
              Drop receipt image to scan
            </p>
            <p className="text-xs text-emerald-700">JPG, PNG, WebP, or HEIC</p>
          </div>
        )}

        {/* OCR Scanning overlay */}
        {isScanning && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-100/95 p-4 backdrop-blur-xs">
            {previewImageUrl ? (
              <div className="relative flex max-h-full w-full max-w-[320px] flex-col items-center">
                <div className="relative w-full overflow-hidden rounded-lg border border-emerald-400/50 bg-white shadow-lg">
                  <img
                    src={previewImageUrl}
                    alt="Receipt being scanned"
                    className="block max-h-[44vh] w-full object-contain"
                  />
                  <div className="animate-scan-sweep pointer-events-none absolute inset-x-0 h-1 bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_12px_rgba(16,185,129,0.9)]" />
                </div>
                <div className="mt-3 w-full rounded-xl border border-slate-200 bg-white/95 px-3.5 py-2.5 shadow-md backdrop-blur-sm">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 font-semibold text-slate-900">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                      {scanStatus}
                    </span>
                    <span className="tabular-nums-mono font-medium text-slate-500">
                      {scanProgress}%
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                      style={{ width: `${Math.max(8, scanProgress)}%` }}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-white/95 p-6 shadow-md backdrop-blur-xs">
                <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
                <p className="mt-3 text-sm font-semibold text-slate-900">{scanStatus}</p>
                <div className="mt-3 h-2 w-48 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${Math.max(8, scanProgress)}%` }}
                  />
                </div>
                <p className="tabular-nums-mono mt-1.5 text-xs text-slate-500">
                  {scanProgress}%
                </p>
              </div>
            )}
          </div>
        )}

        {/* Receipt Image + Bounding Boxes */}
        <div className="flex min-h-full items-start justify-center">
          <div
            className="relative inline-block origin-top transition-transform duration-150"
            style={{
              width: `${Math.round(340 * zoom)}px`,
              maxWidth: zoom <= 1 ? '100%' : 'none',
            }}
          >
            {receipt.imageDataUrl ? (
              <img
                src={receipt.imageDataUrl}
                alt={`${receipt.merchantName} receipt`}
                className="block h-auto w-full rounded-lg shadow-md select-none"
                draggable={false}
              />
            ) : (
              <div className="flex h-96 w-full flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center">
                <UploadCloud className="h-8 w-8 text-slate-400" />
                <p className="mt-2 text-sm font-medium text-slate-700">
                  No receipt image loaded
                </p>
              </div>
            )}

            {/* Bounding Boxes Overlay */}
            {showBoxes &&
              receipt.items.map((item: LineItem) => {
                if (!item.bbox) return null;
                const isHovered = hoveredItemId === item.id;
                const isSelected = selectedItemIds.includes(item.id);
                const isLowConfidence = item.confidence < 0.78;
                const isAssigned = item.assignedFriendIds.length > 0;

                let boxClasses =
                  'border border-indigo-400/35 bg-indigo-500/[0.04] hover:border-indigo-500 hover:bg-indigo-500/12';
                if (isHovered || isSelected) {
                  boxClasses =
                    'border-2 border-indigo-600 bg-indigo-500/12 ring-2 ring-indigo-500/25 z-10';
                } else if (isLowConfidence) {
                  boxClasses =
                    'border border-dashed border-amber-500 bg-amber-400/14 hover:bg-amber-400/22';
                } else if (isAssigned) {
                  boxClasses =
                    'border border-emerald-500/45 bg-emerald-500/8 hover:bg-emerald-500/15';
                }

                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => onHoverItem(item.id)}
                    onMouseLeave={() => onHoverItem(null)}
                    onClick={() => onSelectItemFromReceipt(item.id)}
                    aria-label={`Highlight ${item.name} ${formatCents(item.totalPriceCents)}`}
                    className={`group absolute rounded-[3px] transition-colors duration-150 focus:outline-none ${boxClasses}`}
                    style={{
                      left: `${item.bbox.x * 100}%`,
                      top: `${item.bbox.y * 100}%`,
                      width: `${item.bbox.width * 100}%`,
                      height: `${item.bbox.height * 100}%`,
                    }}
                  >
                    {/* Tiny friend color dots just outside right edge */}
                    {item.assignedFriendIds.length > 0 && (
                      <span className="pointer-events-none absolute -right-2.5 top-1/2 flex -translate-y-1/2 flex-col gap-0.5 rounded-full bg-white/95 p-0.5 shadow-xs">
                        {item.assignedFriendIds.slice(0, 4).map((fid) => {
                          const f = friendMap.get(fid);
                          if (!f) return null;
                          return (
                            <span
                              key={fid}
                              className={`h-1.5 w-1.5 rounded-full ${FRIEND_COLOR_PALETTE[f.colorKey].dot}`}
                            />
                          );
                        })}
                      </span>
                    )}

                    {/* Low confidence icon indicator */}
                    {isLowConfidence && (
                      <span
                        className="pointer-events-none absolute -left-1.5 -top-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-amber-500 text-white shadow-xs"
                        title="Low OCR confidence — click to review"
                      >
                        <AlertTriangle className="h-2 w-2" />
                      </span>
                    )}

                    {/* Floating tooltip when hovered */}
                    {isHovered && (
                      <span className="pointer-events-none absolute -top-7 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white shadow-md">
                        <span>{item.name}</span>
                        <span className="tabular-nums-mono text-emerald-300">
                          {formatCents(item.totalPriceCents)}
                        </span>
                      </span>
                    )}
                  </button>
                );
              })}
          </div>
        </div>
      </div>

      {/* Footer legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-3 py-1.5 text-[11px] text-slate-500">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-xs border border-emerald-500 bg-emerald-500/20" />
            Assigned
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-xs border border-dashed border-amber-500 bg-amber-400/25" />
            Low confidence
          </span>
        </div>
        <span>
          <span className="lg:hidden">Tap lines to sync</span>
          <span className="hidden lg:inline">Hover or tap lines to sync</span>
        </span>
      </div>
    </section>
  );
}
