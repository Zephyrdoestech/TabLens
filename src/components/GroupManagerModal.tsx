import { useState, type FormEvent } from 'react';
import {
  Check,
  Cloud,
  Copy,
  HardDrive,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  RotateCcw,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { Friend, FriendGroup } from '../types/receipt';
import { BACKGATERS_CODE, FRIEND_COLOR_PALETTE } from '../data/demoPresets';
import {
  buildFriendsFromNames,
  generateGroupCode,
  isValidGroupCode,
  normalizeGroupCode,
} from '../services/groupService';

interface GroupManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeGroup: FriendGroup | null;
  isGuestMode: boolean;
  savedGroups: FriendGroup[];
  cloudEnabled: boolean;
  onSelectGroupCode: (code: string) => Promise<string | null>;
  onCreateGroupAsOwner: (params: {
    name: string;
    code: string;
    members: Friend[];
    adminKey: string;
  }) => Promise<string | null>;
  onAddMember: (name: string) => void;
  onRemoveMember: (friendId: string) => void;
  onRestoreBackGaters: () => void;
  onLockToGate: () => void;
  onNotify: (msg: string) => void;
}

export function GroupManagerModal({
  isOpen,
  onClose,
  activeGroup,
  isGuestMode,
  savedGroups,
  cloudEnabled,
  onSelectGroupCode,
  onCreateGroupAsOwner,
  onAddMember,
  onRemoveMember,
  onRestoreBackGaters,
  onLockToGate,
  onNotify,
}: GroupManagerModalProps) {
  const [newMember, setNewMember] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [isJoining, setIsJoining] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [adminKey, setAdminKey] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupMembers, setNewGroupMembers] = useState('');
  const [newGroupCode, setNewGroupCode] = useState(() => generateGroupCode('CREW'));
  const [isCreating, setIsCreating] = useState(false);

  const [formError, setFormError] = useState('');
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);

  if (!isOpen) return null;

  const copyText = async (text: string, type: 'code' | 'link', label: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore fallback
    }
    setCopiedType(type);
    onNotify(label);
    window.setTimeout(() => setCopiedType(null), 1600);
  };

  const handleAddMemberSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newMember.trim();
    if (!trimmed) return;
    onAddMember(trimmed);
    setNewMember('');
  };

  const handleJoinCode = async (e: FormEvent) => {
    e.preventDefault();
    const norm = normalizeGroupCode(joinCode);
    if (!isValidGroupCode(norm)) {
      setFormError('Code must be 4–32 letters, numbers, or hyphens.');
      return;
    }
    setFormError('');
    setIsJoining(true);
    try {
      const err = await onSelectGroupCode(norm);
      if (err) {
        setFormError(err);
      } else {
        setJoinCode('');
        onClose();
      }
    } finally {
      setIsJoining(false);
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const name = newGroupName.trim();
    const code = normalizeGroupCode(newGroupCode);
    const names = newGroupMembers
      .split(/[,\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!adminKey.trim()) {
      setFormError('Owner Admin Key is required.');
      return;
    }
    if (name.length < 2) {
      setFormError('Enter a group name.');
      return;
    }
    if (!isValidGroupCode(code)) {
      setFormError('Code must be 4–32 letters, numbers, or hyphens.');
      return;
    }
    if (names.length === 0) {
      setFormError('Add at least 1 permanent member.');
      return;
    }

    setFormError('');
    setIsCreating(true);
    try {
      const err = await onCreateGroupAsOwner({
        name,
        code,
        members: buildFriendsFromNames(names),
        adminKey,
      });
      setAdminKey('');
      if (err) {
        setFormError(err);
      } else {
        setNewGroupName('');
        setNewGroupMembers('');
        setShowCreate(false);
        onClose();
      }
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Friend groups and access code"
        className="safe-bottom max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border-t border-slate-200 bg-white p-4 pb-6 shadow-xl sm:rounded-2xl sm:border sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200 sm:hidden" />

        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-900">
              Friend Groups &amp; Access Code
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close groups dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Active Group Card */}
        {activeGroup && !isGuestMode ? (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">
                    {activeGroup.name}
                  </span>
                  <span className="tabular-nums-mono rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                    {activeGroup.code}
                  </span>
                </div>
                <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                  {cloudEnabled ? (
                    <>
                      <Cloud className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Synced across devices with this code</span>
                    </>
                  ) : (
                    <>
                      <HardDrive className="h-3.5 w-3.5 text-slate-400" />
                      <span>Saved locally under code {activeGroup.code}</span>
                    </>
                  )}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  onLockToGate();
                  onClose();
                }}
                className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <Lock className="h-3 w-3" />
                <span>Switch / Lock</span>
              </button>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  void copyText(
                    activeGroup.code,
                    'code',
                    `Copied code ${activeGroup.code}`
                  )
                }
                className="btn-tactile inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {copiedType === 'code' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>Copy Code</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const inviteUrl = `${window.location.origin}/#code=${encodeURIComponent(
                    activeGroup.code
                  )}`;
                  void copyText(
                    inviteUrl,
                    'link',
                    `Copied ${activeGroup.name} invite link`
                  );
                }}
                className="btn-tactile inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                {copiedType === 'link' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Link2 className="h-3.5 w-3.5 text-emerald-400" />
                )}
                <span>Copy Invite Link</span>
              </button>
            </div>

            {/* Permanent Members */}
            <div className="mt-4 border-t border-slate-200/80 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Permanent Members ({activeGroup.members.length})
                </span>
                {activeGroup.code === BACKGATERS_CODE && (
                  <button
                    type="button"
                    onClick={onRestoreBackGaters}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset BackGaters</span>
                  </button>
                )}
              </div>

              <div className="mt-2 flex flex-wrap gap-1.5">
                {activeGroup.members.map((m) => {
                  const p = FRIEND_COLOR_PALETTE[m.colorKey];
                  return (
                    <span
                      key={m.id}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${p.bg} ${p.border} ${p.text}`}
                    >
                      <span className={`h-2 w-2 rounded-full ${p.dot}`} />
                      <span>{m.name}</span>
                      {activeGroup.members.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onRemoveMember(m.id)}
                          className="rounded-full p-0.5 opacity-60 hover:bg-black/10 hover:opacity-100"
                          aria-label={`Remove ${m.name}`}
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      )}
                    </span>
                  );
                })}
              </div>

              <form onSubmit={handleAddMemberSubmit} className="mt-2.5 flex gap-2">
                <input
                  type="text"
                  value={newMember}
                  onChange={(e) => setNewMember(e.target.value)}
                  placeholder="Add permanent member…"
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-base text-slate-900 focus:border-emerald-500 focus:outline-none sm:text-xs"
                />
                <button
                  type="submit"
                  className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
              </form>
            </div>
          </div>
        ) : (
          <div className="mt-4 flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
            <span>You are in Guest Demo Mode.</span>
            <button
              type="button"
              onClick={() => {
                onLockToGate();
                onClose();
              }}
              className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white"
            >
              Enter Group Code
            </button>
          </div>
        )}

        {/* Saved Group Chats Switcher */}
        <div className="mt-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-700">
              Your Group Chats
            </h3>
            <button
              type="button"
              onClick={() => {
                setShowCreate((v) => !v);
                setFormError('');
                setAdminKey('');
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-emerald-700 hover:underline"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{showCreate ? 'Cancel' : 'Owner: Create Group'}</span>
            </button>
          </div>

          {savedGroups.length > 0 && (
            <div className="mt-2 space-y-1.5">
              {savedGroups.map((grp) => {
                const isActive = activeGroup?.code === grp.code && !isGuestMode;
                return (
                  <button
                    key={grp.code}
                    type="button"
                    onClick={async () => {
                      await onSelectGroupCode(grp.code);
                      onClose();
                    }}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors ${
                      isActive
                        ? 'border-emerald-300 bg-emerald-50/70'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-xs font-bold text-slate-900">
                          {grp.name}
                        </span>
                        <span className="tabular-nums-mono rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          {grp.code}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500">
                        {grp.members.map((m) => m.name).join(', ')}
                      </p>
                    </div>
                    {isActive && (
                      <span className="ml-2 shrink-0 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                        Active
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Join by Code */}
          <form onSubmit={handleJoinCode} className="mt-3 flex gap-2">
            <div className="relative flex-1">
              <KeyRound className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                autoCapitalize="characters"
                spellCheck={false}
                value={joinCode}
                onChange={(e) => {
                  setJoinCode(e.target.value.toUpperCase());
                  setFormError('');
                }}
                placeholder="Open another group code…"
                className="tabular-nums-mono w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-base font-medium uppercase text-slate-900 placeholder:normal-case placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none sm:text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={isJoining}
              className="btn-tactile inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {isJoining && <Loader2 className="h-3 w-3 animate-spin" />}
              <span>Open</span>
            </button>
          </form>

          {/* Owner-Only Create Group */}
          {showCreate && (
            <form
              onSubmit={handleCreateSubmit}
              className="mt-3 space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3"
            >
              <input
                type="password"
                autoComplete="off"
                value={adminKey}
                onChange={(e) => setAdminKey(e.target.value)}
                placeholder="Owner Admin Key"
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-base text-slate-900 focus:border-emerald-500 focus:outline-none sm:text-xs"
              />
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="New group name (e.g. Roadtrip)"
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-base text-slate-900 focus:border-emerald-500 focus:outline-none sm:text-xs"
              />
              <input
                type="text"
                value={newGroupMembers}
                onChange={(e) => setNewGroupMembers(e.target.value)}
                placeholder="Members: Lance Chan, Darryll, Kheila…"
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-base text-slate-900 focus:border-emerald-500 focus:outline-none sm:text-xs"
              />
              <input
                type="text"
                autoCapitalize="characters"
                spellCheck={false}
                value={newGroupCode}
                onChange={(e) => setNewGroupCode(e.target.value.toUpperCase())}
                placeholder="Permanent code"
                className="tabular-nums-mono w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-base font-semibold uppercase text-slate-900 focus:border-emerald-500 focus:outline-none sm:text-xs"
              />
              <button
                type="submit"
                disabled={isCreating}
                className="btn-tactile flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {isCreating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Create &amp; Switch Group</span>
              </button>
            </form>
          )}

          {formError && (
            <p className="mt-2 text-xs font-medium text-rose-600">{formError}</p>
          )}
        </div>
      </div>
    </div>
  );
}
