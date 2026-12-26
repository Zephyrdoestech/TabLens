import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  KeyRound,
  Loader2,
  Receipt,
  RefreshCw,
  ShieldCheck,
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
  onUnlockCode: (code: string) => Promise<string | null>;
  onCreateGroupAsOwner: (params: {
    name: string;
    code: string;
    members: Friend[];
    adminKey: string;
  }) => Promise<string | null>;
  onEnterGuest: () => void;
}

export function GroupAccessGate({
  onUnlockCode,
  onCreateGroupAsOwner,
  onEnterGuest,
}: GroupAccessGateProps) {
  const [showOwnerCreate, setShowOwnerCreate] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [joinError, setJoinError] = useState('');
  const [isUnlocking, setIsUnlocking] = useState(false);

  const [adminKey, setAdminKey] = useState('');
  const [groupName, setGroupName] = useState('');
  const [memberNamesRaw, setMemberNamesRaw] = useState('');
  const [customCode, setCustomCode] = useState(() => generateGroupCode('SQUAD'));
  const [createError, setCreateError] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const handleJoinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const normalized = normalizeGroupCode(codeInput);
    if (!isValidGroupCode(normalized)) {
      setJoinError('Enter a valid code (4–32 letters, numbers, or hyphens).');
      return;
    }
    setJoinError('');
    setIsUnlocking(true);
    try {
      const err = await onUnlockCode(normalized);
      if (err) setJoinError(err);
    } finally {
      setIsUnlocking(false);
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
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
    if (!adminKey.trim()) {
      setCreateError('Owner Admin Key is required.');
      return;
    }

    setCreateError('');
    setIsCreating(true);
    try {
      const err = await onCreateGroupAsOwner({
        name: trimmedName,
        code: normalized,
        members: buildFriendsFromNames(names),
        adminKey,
      });
      setAdminKey('');
      if (err) setCreateError(err);
    } finally {
      setIsCreating(false);
    }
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

        {!showOwnerCreate ? (
          <form onSubmit={handleJoinSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="group-code-input"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"
              >
                <KeyRound className="h-3.5 w-3.5 text-emerald-600" />
                <span>Permanent Group Code</span>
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
                Enter the permanent code shared with your group to access your member
                roster and saved receipt history.
              </p>
            </div>

            <button
              type="submit"
              disabled={isUnlocking}
              className="btn-tactile flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white shadow-xs hover:bg-slate-800 disabled:opacity-60"
            >
              {isUnlocking ? (
                <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
              ) : (
                <ArrowRight className="h-4 w-4 text-emerald-400" />
              )}
              <span>{isUnlocking ? 'Checking Code…' : 'Unlock Group'}</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleCreateSubmit} className="mt-5 space-y-3">
            <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-semibold text-emerald-950">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-700" />
                Owner-Only Group Creation
              </span>
              <button
                type="button"
                onClick={() => {
                  setShowOwnerCreate(false);
                  setCreateError('');
                  setAdminKey('');
                }}
                className="text-[11px] font-medium text-emerald-800 underline"
              >
                Back
              </button>
            </div>

            <div>
              <label
                htmlFor="owner-admin-key"
                className="block text-xs font-semibold text-slate-700"
              >
                Owner Admin Key
              </label>
              <input
                id="owner-admin-key"
                type="password"
                autoComplete="off"
                value={adminKey}
                onChange={(e) => {
                  setAdminKey(e.target.value);
                  setCreateError('');
                }}
                placeholder="Enter server owner key…"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-base text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none sm:text-sm"
              />
            </div>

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
                placeholder="e.g. Lance Chan, Darryll, Kheila"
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
              disabled={isCreating}
              className="btn-tactile flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60"
            >
              {isCreating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Users className="h-4 w-4" />
              )}
              <span>{isCreating ? 'Creating…' : 'Create & Enter Group'}</span>
            </button>
          </form>
        )}

        <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-xs">
          <button
            type="button"
            onClick={onEnterGuest}
            className="font-medium text-slate-500 hover:text-slate-800 hover:underline"
          >
            Continue as Guest (Demo)
          </button>

          {!showOwnerCreate && (
            <button
              type="button"
              onClick={() => {
                setShowOwnerCreate(true);
                setJoinError('');
              }}
              className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-slate-800 hover:underline"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Owner Admin</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
