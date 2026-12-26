import { useRef } from 'react';
import {
  BarChart3,
  BookmarkCheck,
  Receipt,
  Settings,
  Sparkles,
  Upload,
} from 'lucide-react';
import { DEMO_PRESET_METAS } from '../data/demoReceipts';
import type { VisionSettings } from '../types/receipt';

export type AppView = 'studio' | 'history';

interface HeaderProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  activePresetId?: string;
  onSelectPreset: (presetId: string) => void;
  onUploadFile: (file: File) => void;
  onSaveToHistory: () => void;
  onOpenSettings: () => void;
  visionSettings: VisionSettings;
  historyCount: number;
  isScanning: boolean;
}

export function Header({
  activeView,
  onChangeView,
  activePresetId,
  onSelectPreset,
  onUploadFile,
  onSaveToHistory,
  onOpenSettings,
  visionSettings,
  historyCount,
  isScanning,
}: HeaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const engineLabel =
    visionSettings.provider === 'builtin'
      ? 'AI Vision'
      : visionSettings.provider === 'openai' && visionSettings.apiKey.trim()
        ? 'OpenAI AI'
        : visionSettings.provider === 'gemini' && visionSettings.apiKey.trim()
          ? 'Gemini AI'
          : 'Tesseract';

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 sm:px-5">
        {/* Brand + View Switch */}
        <div className="flex items-center gap-3 sm:gap-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white shadow-xs">
              <Receipt className="h-4 w-4 text-emerald-400" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-slate-900">
                TabLens
              </span>
              <span className="ml-2 hidden rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 2xl:inline-block">
                Penny-Exact Split
              </span>
            </div>
          </div>

          <nav
            aria-label="Primary view"
            className="flex items-center rounded-lg border border-slate-200 bg-slate-100/80 p-0.5"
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
              <span>History<span className="hidden sm:inline"> & Trends</span></span>
              <span className="rounded-full bg-slate-200/80 px-1.5 py-0.2 text-[11px] font-semibold text-slate-700">
                {historyCount}
              </span>
            </button>
          </nav>
        </div>

        {/* Demo Presets (visible on lg+) */}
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
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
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
            disabled={isScanning}
            onClick={() => fileInputRef.current?.click()}
            className="btn-tactile inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-slate-800 disabled:opacity-60 sm:text-sm"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{isScanning ? 'Scanning…' : 'Upload Receipt'}</span>
          </button>

          {activeView === 'studio' && (
            <button
              type="button"
              onClick={onSaveToHistory}
              className="btn-tactile inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 sm:text-sm"
              title="Save split to History & Trends"
            >
              <BookmarkCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span className="hidden sm:inline">Save</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            className="btn-tactile inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50"
            title="OCR & Vision AI Settings"
          >
            {engineLabel !== 'Tesseract' ? (
              <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
            ) : (
              <Settings className="h-3.5 w-3.5 text-slate-500" />
            )}
            <span className="hidden md:inline">{engineLabel}</span>
          </button>
        </div>
      </div>

      {/* Compact Demo Preset Strip for smaller viewports */}
      {activeView === 'studio' && (
        <div className="flex items-center gap-1.5 overflow-x-auto border-t border-slate-100 bg-slate-50/70 px-3 py-1.5 xl:hidden">
          <span className="shrink-0 text-[11px] font-medium text-slate-500">
            Sample receipts:
          </span>
          {DEMO_PRESET_METAS.map((preset) => {
            const isActive = activePresetId === preset.presetId;
            return (
              <button
                key={preset.presetId}
                type="button"
                onClick={() => onSelectPreset(preset.presetId)}
                className={`btn-tactile shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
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
    </header>
  );
}
