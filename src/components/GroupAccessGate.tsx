import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  KeyRound,
  PlusCircle,
  Receipt,
  RefreshCw,
  Users,
} from 'lucide-react';
import type { Friend } from '../types/receipt';
import {
  buildFriendsFromNames,
  generateGroupCode,
  isValidGroupCode,
  normalizeGroupCode,
} from '../services/groupService';

interface GroupAccessGateProps {
  onUnlockCode: (code: string) => void;
  onCreateGroup: (name: string, code: string, members: Friend[]) => void;
  onEnterGuest: () => void;
}

export function GroupAccessGate({
  onUnlockCode,
  onCreateGroup,
  onEnterGuest,
}: GroupAccessGateProps) {
  const [mode, setMode] = useState<'join' | 'create'>('join');
  const [codeInput, setCodeInput] = useState('');
  const [joinError, setJoinError] = useState('');

  const [groupName, setGroupName] = useState('');
  const [memberNamesRaw, setMemberNamesRaw] = useState('');
  const [customCode, setCustomCode] = useState(() => generateGroupCode('SQUAD'));
  const [createError, setCreateError] = useState('');

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    const normalized = normalizeGroupCode(codeInput);
    if (!isValidGroupCode(normalized)) {
      setJoinError('Enter a valid code (4–32 letters, numbers, or hyphens).');
      return;
    }
    setJoinError('');
    onUnlockCode(normalized);
  };

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = groupName.trim();
    if (trimmedName.length < 2) {
      setCreateError('Enter a group name (e.g. Weekend Crew).');
      return;
    }
    const normalized = normalizeGroupCode(customCode);
    if (!isValidGroupCode(normalized)) {
      setCreateError('Group code must be 4–32 letters, numbers, or hyphens.');
      return;
    }
    const names = memberNamesRaw
      .split(/[,\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (names.length === 0) {
      setCreateError('Add at least 1 permanent member name.');
      return;
    }
    setCreateError('');
    onCreateGroup(trimmedName, normalized, buildFriendsFromNames(names));
  };

  return (
    <div className="receipt-stage-grid flex min-h-screen flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-lg sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white shadow-xs">
            <Receipt className="h-5 w-5 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900">
              KKB-KanyaKanyaBayad
            </h1>
            <p className="text-xs text-slate-500">
              Permanent group bill splitter &amp; receipt archive
            </p>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('join');
              setJoinError('');
            }}
            className={`btn-tactile flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold ${
              mode === 'join'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>Enter Group Code</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('create');
              setCreateError('');
            }}
            className={`btn-tactile flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold ${
              mode === 'create'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PlusCircle className="h-3.5 w-3.5" />
            <span>Create Group</span>
          </button>
        </div>

        {mode === 'join' ? (
          <form onSubmit={handleJoinSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="group-code-input"
                className="block text-xs font-semibold text-slate-700"
              >
                Permanent Group Code
              </label>
              <input
                id="group-code-input"
                type="text"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={codeInput}
                onChange={(e) => {
                  setCodeInput(e.target.value.toUpperCase());
                  setJoinError('');
                }}
                placeholder="Enter your group code…"
                className="tabular-nums-mono mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base font-semibold tracking-wider text-slate-900 uppercase placeholder:font-normal placeholder:tracking-normal placeholder:normal-case placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none sm:text-sm"
              />
              {joinError && (
                <p className="mt-1.5 text-xs font-medium text-rose-600">{joinError}</p>
              )}
              <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                Your group&apos;s permanent member list and saved receipt history stay
                linked to this code.
              </p>
            </div>

            <button
              type="submit"
              className="btn-tactile flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white shadow-xs hover:bg-slate-800"
            >
              <span>Unlock Group</span>
              <ArrowRight className="h-4 w-4 text-emerald-400" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleCreateSubmit} className="mt-5 space-y-3.5">
            <div>
              <label
                htmlFor="new-group-name"
                className="block text-xs font-semibold text-slate-700"
              >
                Group Name
              </label>
              <input
                id="new-group-name"
                type="text"
                value={groupName}
                onChange={(e) => {
                  setGroupName(e.target.value);
                  setCreateError('');
                }}
                placeholder="e.g. Barkada Dinner Club"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-base text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="new-group-members"
                className="block text-xs font-semibold text-slate-700"
              >
                Permanent Members (comma-separated)
              </label>
              <textarea
                id="new-group-members"
                rows={2}
                value={memberNamesRaw}
                onChange={(e) => {
                  setMemberNamesRaw(e.target.value);
                  setCreateError('');
                }}
                placeholder="e.g. Lance, Darryll, Kheila"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-base text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="new-group-code"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Permanent Access Code
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setCustomCode(generateGroupCode(groupName || 'SQUAD'))
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Regenerate</span>
                </button>
              </div>
              <input
                id="new-group-code"
                type="text"
                autoCapitalize="characters"
                spellCheck={false}
                value={customCode}
                onChange={(e) => {
                  setCustomCode(e.target.value.toUpperCase());
                  setCreateError('');
                }}
                className="tabular-nums-mono mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-base font-semibold tracking-wider text-slate-900 uppercase focus:border-emerald-500 focus:bg-white focus:outline-none sm:text-sm"
              />
            </div>

            {createError && (
              <p className="text-xs font-medium text-rose-600">{createError}</p>
            )}

            <button
              type="submit"
              className="btn-tactile flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700"
            >
              <Users className="h-4 w-4" />
              <span>Create &amp; Enter Group</span>
            </button>
          </form>
        )}

        <div className="mt-5 border-t border-slate-100 pt-4 text-center">
          <button
            type="button"
            onClick={onEnterGuest}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 hover:underline"
          >
            Continue as Guest (Demo Mode)
          </button>
        </div>
      </div>
    </div>
  );
}
