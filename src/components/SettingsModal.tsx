import { useEffect, useState } from 'react';
import { Eye, EyeOff, ShieldCheck, Sparkles, Trash2, X } from 'lucide-react';
import type { VisionProvider, VisionSettings } from '../types/receipt';

interface SettingsModalProps {
  isOpen: boolean;
  settings: VisionSettings;
  onSave: (settings: VisionSettings) => void;
  onClearApiKey: () => void;
  onClose: () => void;
}

const DEFAULT_MODELS: Record<VisionProvider, string> = {
  builtin: '',
  tesseract: '',
  openai: 'gpt-4o-mini',
  gemini: 'gemini-2.5-flash',
};

export function SettingsModal({
  isOpen,
  settings,
  onSave,
  onClearApiKey,
  onClose,
}: SettingsModalProps) {
  const [provider, setProvider] = useState<VisionProvider>(settings.provider);
  const [apiKey, setApiKey] = useState(settings.apiKey);
  const [model, setModel] = useState(settings.model || DEFAULT_MODELS[settings.provider]);
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setProvider(settings.provider);
    setApiKey(settings.apiKey);
    setModel(settings.model || DEFAULT_MODELS[settings.provider]);
    setShowKey(false);
  }, [isOpen, settings]);

  if (!isOpen) return null;

  const handleProviderChange = (next: VisionProvider) => {
    setProvider(next);
    if (next === 'openai' || next === 'gemini') {
      setModel(DEFAULT_MODELS[next]);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-600" />
            <h2 id="settings-title" className="text-base font-bold text-slate-900">
              OCR & AI Vision Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <p className="text-xs font-semibold text-slate-700">Receipt Extraction Engine</p>
            <div className="mt-2 grid grid-cols-1 gap-2">
              {(
                [
                  {
                    id: 'builtin',
                    title: 'Built-in AI Vision (Automatic — No Key Needed)',
                    desc: 'Uses the app server proxy so friends scan handwritten & printed receipts with zero setup. Falls back to Tesseract.js if unavailable.',
                  },
                  {
                    id: 'tesseract',
                    title: 'Tesseract.js (Offline Local OCR)',
                    desc: 'Free, 100% in-browser OCR for printed receipts with bounding boxes.',
                  },
                  {
                    id: 'gemini',
                    title: 'Google Gemini Vision (Own Key)',
                    desc: 'Use your personal Gemini API key directly from your browser.',
                  },
                  {
                    id: 'openai',
                    title: 'OpenAI Vision (Own Key)',
                    desc: 'Use your personal OpenAI API key directly from your browser.',
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleProviderChange(opt.id)}
                  className={`rounded-xl border p-3 text-left transition-colors ${
                    provider === opt.id
                      ? 'border-indigo-500 bg-indigo-50/60'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      {opt.title}
                    </span>
                    <span
                      className={`h-3.5 w-3.5 shrink-0 rounded-full border ${
                        provider === opt.id
                          ? 'border-4 border-indigo-600 bg-white'
                          : 'border-slate-300'
                      }`}
                    />
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-600">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {(provider === 'openai' || provider === 'gemini') && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <label className="block">
                <span className="text-xs font-semibold text-slate-700">
                  {provider === 'openai' ? 'OpenAI API Key' : 'Gemini API Key'}
                </span>
                <div className="relative mt-1">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={provider === 'openai' ? 'sk-...' : 'AIza...'}
                    className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-3 pr-9 text-xs text-slate-900 focus:border-indigo-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  >
                    {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-slate-700">Model</span>
                <input
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-400 focus:outline-none"
                />
              </label>
            </div>
          )}

          <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-[11px] text-emerald-900">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <p>
              Personal API keys stay strictly in your browser&apos;s{' '}
              <code className="font-mono">localStorage</code>. Built-in AI Vision uses the
              app&apos;s serverless proxy without exposing any keys to users.
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between gap-2">
          <div>
            {(settings.apiKey.trim() || apiKey.trim()) && (
              <button
                type="button"
                onClick={() => {
                  setApiKey('');
                  setProvider('builtin');
                  onClearApiKey();
                }}
                className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear API Key</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onSave({
                  provider,
                  apiKey: apiKey.trim(),
                  model: model.trim() || DEFAULT_MODELS[provider],
                });
                onClose();
              }}
              className="btn-tactile rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Save Settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
