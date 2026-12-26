import { useRef, type ReactNode } from 'react';
import {
  BarChart3,
  BookmarkCheck,
  Camera,
  Receipt,
  Upload,
  Users,
} from 'lucide-react';
import { DEMO_PRESET_METAS } from '../data/demoPresets';

export type AppView = 'studio' | 'history';

interface HeaderProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  activePresetId?: string;
  onSelectPreset: (presetId: string) => void;
  onTakePhoto: () => void;
  onUploadFile: (file: File) => void;
  onSaveToHistory: () => void;
  historyCount: number;
  isScanning: boolean;
  activeGroupName: string;
  activeMemberCount: number;
  isGuestMode: boolean;
  onOpenGroups: () => void;
  mobileStudioTabs?: ReactNode;
}

export function Header({
  activeView,
  onChangeView,
  activePresetId,
  onSelectPreset,
  onTakePhoto,
  onUploadFile,
  onSaveToHistory,
  historyCount,
  isScanning,
  activeGroupName,
  activeMemberCount,
  isGuestMode,
  onOpenGroups,
  mobileStudioTabs,
}: HeaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-2 px-3 py-2 sm:px-5 sm:py-2.5">
        {/* Brand + Desktop View Switch */}
        <div className="flex min-w-0 items-center gap-3 sm:gap-5">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white shadow-xs">
              <Receipt className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <span className="whitespace-nowrap text-sm font-bold tracking-tight text-slate-900 sm:text-base">
                <span>KKB</span>
                <span className="hidden sm:inline">-KanyaKanyaBayad</span>
              </span>
              <span className="ml-2 hidden rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 2xl:inline-block">
                Centavo-Exact Split
              </span>
            </div>
          </div>

          <nav
            aria-label="Primary view"
            className="hidden items-center rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 md:flex"
          >
            <button
              type="button"
              onClick={() => onChangeView('studio')}
              className={`btn-tactile flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium sm:text-sm ${
                activeView === 'studio'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Receipt className="h-3.5 w-3.5 shrink-0" />
              <span>Split Studio</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeView('history')}
              className={`btn-tactile flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium sm:text-sm ${
                activeView === 'history'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5 shrink-0" />
              <span>
                History<span className="hidden sm:inline"> & Trends</span>
              </span>
              <span className="rounded-full bg-slate-200/80 px-1.5 py-0.2 text-[11px] font-semibold text-slate-700">
                {historyCount}
              </span>
            </button>
          </nav>
        </div>

        {/* Demo Presets (visible on xl+) */}
        {activeView === 'studio' && (
          <div className="hidden items-center gap-1.5 xl:flex">
            <span className="mr-1 text-xs font-medium text-slate-400">Demos:</span>
            {DEMO_PRESET_METAS.map((preset) => {
              const isActive = activePresetId === preset.presetId;
              return (
                <button
                  key={preset.presetId}
                  type="button"
                  onClick={() => onSelectPreset(preset.presetId)}
                  className={`btn-tactile rounded-full border px-2.5 py-1 text-xs font-medium ${
                    isActive
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  {preset.shortLabel}
                </button>
              );
            })}
          </div>
        )}

        {/* Right Actions */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onUploadFile(file);
                e.target.value = '';
              }
            }}
          />

          <button
            type="button"
            onClick={onOpenGroups}
            className={`btn-tactile inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              isGuestMode
                ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                : 'border-emerald-200 bg-emerald-50/80 text-emerald-900 hover:bg-emerald-100/80'
            }`}
            title="Switch friend group or view access code"
            aria-label="Open friend groups"
          >
            <Users className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
            <span className="max-w-[92px] truncate sm:max-w-[130px]">
              {activeGroupName}
            </span>
            <span className="hidden rounded-full bg-white/80 px-1.5 py-0.2 text-[10px] font-bold text-emerald-800 sm:inline">
              {activeMemberCount}
            </span>
          </button>

          <button
            type="button"
            disabled={isScanning}
            onClick={onTakePhoto}
            className="btn-tactile inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-slate-800 disabled:opacity-60 sm:px-3 sm:text-sm"
            title="Take a photo of a receipt with your phone camera"
          >
            <Camera className="h-3.5 w-3.5 text-emerald-400" />
            <span className="sm:hidden">{isScanning ? 'Scanning…' : 'Photo'}</span>
            <span className="hidden sm:inline">{isScanning ? 'Scanning…' : 'Take Photo'}</span>
          </button>

          <button
            type="button"
            disabled={isScanning}
            onClick={() => fileInputRef.current?.click()}
            className="btn-tactile inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60 sm:text-sm"
            title="Upload an existing receipt image"
            aria-label="Upload receipt image"
          >
            <Upload className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Upload</span>
          </button>

          {activeView === 'studio' && (
            <button
              type="button"
              onClick={onSaveToHistory}
              className="btn-tactile inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 sm:text-sm"
              title="Save split to History & Trends"
              aria-label="Save split to History & Trends"
            >
              <BookmarkCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span className="hidden sm:inline">Save</span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile Primary View Switch (< md) */}
      <div className="border-t border-slate-100 px-3 py-1.5 md:hidden">
        <nav
          aria-label="Mobile primary view"
          className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-0.5"
        >
          <button
            type="button"
            onClick={() => onChangeView('studio')}
            className={`btn-tactile flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold ${
              activeView === 'studio'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600'
            }`}
          >
            <Receipt className="h-3.5 w-3.5" />
            <span>Split Studio</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeView('history')}
            className={`btn-tactile flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold ${
              activeView === 'history'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span>History</span>
            <span className="rounded-full bg-slate-200/80 px-1.5 py-0.2 text-[11px] font-semibold text-slate-700">
              {historyCount}
            </span>
          </button>
        </nav>
      </div>

      {/* Compact Demo Preset Strip for smaller viewports */}
      {activeView === 'studio' && (
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-t border-slate-100 bg-slate-50/70 px-3 py-1.5 xl:hidden">
          <span className="shrink-0 text-[11px] font-medium text-slate-500">
            Demos:
          </span>
          {DEMO_PRESET_METAS.map((preset) => {
            const isActive = activePresetId === preset.presetId;
            return (
              <button
                key={preset.presetId}
                type="button"
                onClick={() => onSelectPreset(preset.presetId)}
                className={`btn-tactile min-h-[28px] shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                  isActive
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                {preset.shortLabel}
              </button>
            );
          })}
        </div>
      )}

      {/* Optional Mobile Studio Tabs (sticky together with header) */}
      {mobileStudioTabs && (
        <div className="border-t border-slate-200 bg-white px-3 py-1.5 lg:hidden">
          {mobileStudioTabs}
        </div>
      )}
    </header>
  );
}
