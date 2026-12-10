'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { PracticeStateLabel, ProblemRecord } from '@/features/catalog/types';
import {
  clearPartition,
  countNonTrivialGuestItems,
  createDefaultWorkspace,
  createEmptyPartition,
  flushPartitionSync,
  loadPartition,
  savePartition,
  STARTER_CPP17,
  type ContestDraftRecord,
  type ContestSessionRecord,
  type PartitionData,
  type PracticeEventRecord,
  type SelfPracticeStatus,
  type UvaSubmissionRecord,
  type WorkspaceConflictRecord,
  type WorkspaceDraft,
} from '@/lib/storage/idb';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase/client';
import {
  isValidUvaUsername,
  lookupExactSubmissionVerdict,
  syncPublicUserSubmissions,
  type ExactVerdictLookupResult,
} from '@/features/uva/uhunt';
import { API_ORIGIN, apiUrl, IS_STATIC_EXPORT } from '@/lib/paths';

export type CloudSyncState =
  | 'guest_local'
  | 'synced'
  | 'syncing'
  | 'pending_offline'
  | 'conflict'
  | 'error';

export interface AuthUserSummary {
  id: string;
  email?: string;
  userName?: string;
  avatarUrl?: string;
}

export interface GuestMergePreview {
  drafts: number;
  notes: number;
  bookmarks: number;
  contests: number;
  total: number;
}

export interface UvaDirectSessionInfo {
  reason?: string;
  enabled: boolean;
  connected: boolean;
  username: string | null;
  uvaUid: number | null;
  languages: ReadonlyArray<{ id: string; label: string }>;
}

interface CperContextValue {
  ready: boolean;
  supabaseEnabled: boolean;
  user: AuthUserSummary | null;
  sessionExpiredNotice: string | null;
  syncState: CloudSyncState;
  lastCloudSyncError: string | null;
  partition: PartitionData;
  theme: 'light' | 'dark';
  toastMessage: string | null;
  guestMergePreview: GuestMergePreview | null;
  acProblemIds: ReadonlySet<string>;
  uvaDirect: UvaDirectSessionInfo;
  notify: (msg: string) => void;
  toggleTheme: () => void;
  getProblemState: (problemId: string) => PracticeStateLabel;
  getWorkspace: (problemId: string) => WorkspaceDraft;
  updateWorkspace: (
    problemId: string,
    patch: Partial<
      Pick<
        WorkspaceDraft,
        'source' | 'note' | 'isBookmarked' | 'selfStatus' | 'stdin' | 'expectedOutput'
      >
    >,
    recordEventType?: PracticeEventRecord['type']
  ) => void;
  resetWorkspaceCode: (problemId: string) => void;
  recordPracticeEvent: (problemId: string, type: PracticeEventRecord['type']) => void;
  setDailyGoal: (goal: 1 | 3 | 5) => void;
  // Auth & Cloud Sync
  signInWithGitHub: () => Promise<void>;
  signOut: () => Promise<void>;
  confirmGuestMerge: () => Promise<void>;
  dismissGuestMerge: () => void;
  flushCloudSyncNow: () => Promise<void>;
  resolveConflict: (conflictId: string, choice: 'keep_local' | 'keep_remote') => Promise<void>;
  // UVa Direct In-Site Connection & Sync
  refreshDirectUvaStatus: () => Promise<void>;
  loginDirectUva: (username: string, password: string) => Promise<{ ok: boolean; message: string }>;
  logoutDirectUva: () => Promise<void>;
  syncDirectUva: () => Promise<{ ok: boolean; message: string }>;
  upsertDirectSubmissionRecord: (
    record: UvaSubmissionRecord,
    linkMeta?: { username: string; uid: number }
  ) => void;
  // UVa Read-Only Sync & Exact Tracking
  linkAndSyncUva: (username: string) => Promise<{ ok: boolean; message: string }>;
  unlinkUva: () => Promise<void>;
  trackExactSubmission: (params: {
    problem: ProblemRecord;
    sid: number;
    signal?: AbortSignal;
  }) => Promise<ExactVerdictLookupResult>;
  // Mock Contests
  startContest: (params: {
    examId: string | null;
    label: string;
    problemIds: string[];
    durationMinutes: number;
    catalogVersion: string;
  }) => ContestSessionRecord;
  getContest: (sessionId: string) => ContestSessionRecord | undefined;
  getContestDraft: (sessionId: string, problemId: string) => ContestDraftRecord;
  updateContestDraft: (
    sessionId: string,
    problemId: string,
    patch: Partial<
      Pick<
        ContestDraftRecord,
        'source' | 'stdin' | 'expectedOutput' | 'lastRunStatus' | 'samplePassed'
      >
    >
  ) => void;
  finishContest: (sessionId: string) => void;
  // Data Portability & Reset
  exportCurrentDataJson: () => string;
  importLocalDataJson: (rawJson: string) => Promise<{ ok: boolean; message: string }>;
  clearLocalGuestData: () => Promise<void>;
  deleteMemberAccount: () => Promise<{ ok: boolean; message: string }>;
}

const CperContext = createContext<CperContextValue | null>(null);

export function useCper(): CperContextValue {
  const ctx = useContext(CperContext);
  if (!ctx) throw new Error('useCper must be used within CperProvider');
  return ctx;
}

function mergeBootPartition(
  hydrated: PartitionData,
  live: PartitionData
): { merged: PartitionData; hadLiveChanges: boolean } {
  const hadLiveChanges =
    Object.keys(live.workspaces).length > 0 ||
    live.contests.length > 0 ||
    live.practiceEvents.length > 0 ||
    live.uvaSubmissions.length > 0 ||
    live.uvaLink !== null;

  if (!hadLiveChanges) {
    return { merged: hydrated, hadLiveChanges: false };
  }

  const workspaces: Record<string, WorkspaceDraft> = { ...hydrated.workspaces };
  for (const [pid, ws] of Object.entries(live.workspaces)) {
    const existing = workspaces[pid];
    if (!existing || ws.updatedAt >= existing.updatedAt) {
      workspaces[pid] = ws;
    }
  }

  const liveContestIds = new Set(live.contests.map((c) => c.id));
  const contests = [
    ...live.contests,
    ...hydrated.contests.filter((c) => !liveContestIds.has(c.id)),
  ];

  const liveEventIds = new Set(live.practiceEvents.map((e) => e.id));
  const practiceEvents = [
    ...live.practiceEvents,
    ...hydrated.practiceEvents.filter((e) => !liveEventIds.has(e.id)),
  ];

  const liveSubIds = new Set(live.uvaSubmissions.map((s) => s.submissionId));
  const uvaSubmissions = [
    ...live.uvaSubmissions,
    ...hydrated.uvaSubmissions.filter((s) => !liveSubIds.has(s.submissionId)),
  ];

  return {
    hadLiveChanges: true,
    merged: {
      ...hydrated,
      workspaces,
      contests,
      practiceEvents,
      uvaSubmissions,
      uvaLink: live.uvaLink ?? hydrated.uvaLink,
      updatedAt: Math.max(hydrated.updatedAt, live.updatedAt),
    },
  };
}

export function CperProvider({
  problems,
  children,
}: {
  problems: readonly ProblemRecord[];
  children: React.ReactNode;
}) {
  const supabaseEnabled = isSupabaseConfigured();
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<AuthUserSummary | null>(null);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState<string | null>(null);
  const [partition, setPartition] = useState<PartitionData>(createEmptyPartition);
  const [syncState, setSyncState] = useState<CloudSyncState>('guest_local');
  const [lastCloudSyncError, setLastCloudSyncError] = useState<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [guestMergePreview, setGuestMergePreview] = useState<GuestMergePreview | null>(null);
  const [uvaDirect, setUvaDirect] = useState<UvaDirectSessionInfo>({
    enabled: false,
    connected: false,
    username: null,
    uvaUid: null,
    languages: [
      { id: '5', label: 'C++11 5.3.0 (UVa 推薦 · 相容標準 C++)' },
      { id: '3', label: 'C++ 5.3.0 (GNU C++98)' },
      { id: '1', label: 'ANSI C 5.3.0' },
      { id: '2', label: 'JAVA 1.8.0' },
      { id: '6', label: 'PYTH3 3.5.1 (Python 3)' },
    ],
  });

  const partitionKey = user ? `user:${user.id}` : 'guest';
  const partitionRef = useRef<PartitionData>(partition);
  partitionRef.current = partition;
  const partitionKeyRef = useRef<string>(partitionKey);
  partitionKeyRef.current = partitionKey;

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cloudTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pidToCanonicalProblemId = useMemo(() => {
    const map = new Map<number, string>();
    for (const p of problems) {
      if (p.mapping_status === 'exact' && p.uva_pid) {
        map.set(p.uva_pid, p.id);
      }
    }
    return map;
  }, [problems]);

  const exactProblemIds = useMemo(() => {
    const set = new Set<string>();
    for (const p of problems) {
      if (p.mapping_status === 'exact') set.add(p.id);
    }
    return set;
  }, [problems]);

  const notify = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 4000);
  }, []);

  // Theme initialization
  useEffect(() => {
    try {
      const stored = localStorage.getItem('cper-theme');
      const preferred: 'light' | 'dark' =
        stored === 'dark' || stored === 'light'
          ? stored
          : window.matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light';
      setTheme(preferred);
      document.documentElement.dataset.theme = preferred;
    } catch {
      // Ignore
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem('cper-theme', next);
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  const pushGuestDiskBackup = useCallback((data: PartitionData) => {
    if (IS_STATIC_EXPORT) return;
    if (typeof window !== 'undefined') {
      const h = window.location.hostname;
      if (h !== 'localhost' && h !== '127.0.0.1') return;
    }
    void fetch(apiUrl('/api/local-store'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).catch(() => undefined);
  }, []);

  // Schedule debounced local IndexedDB write (+ local disk JSON store) within 450ms (< 1s requirement FR-EDI-02)
  const schedulePersist = useCallback(
    (nextData: PartitionData, keyOverride?: string) => {
      const targetKey = keyOverride ?? partitionKeyRef.current;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(async () => {
        const ok = await savePartition(targetKey, nextData);
        if (targetKey === 'guest') {
          pushGuestDiskBackup(nextData);
        }
        if (!ok) {
          notify('本機儲存空間不足或受限，請匯出 JSON 或下載 .cpp 備份草稿。');
        }
      }, 450);
    },
    [notify, pushGuestDiskBackup]
  );

  // Flush synchronously before page unload / tab hide (FR-EDI-02)
  useEffect(() => {
    const onBeforeUnload = () => {
      flushPartitionSync(partitionKeyRef.current, partitionRef.current);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPartitionSync(partitionKeyRef.current, partitionRef.current);
        void savePartition(partitionKeyRef.current, partitionRef.current);
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('pagehide', onBeforeUnload);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('pagehide', onBeforeUnload);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  // Push dirty workspaces to cloud (/api/workspace/save with revision CAS)
  const pushDirtyWorkspacesToCloud = useCallback(async () => {
    if (!user || !supabaseEnabled) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncState('pending_offline');
      return;
    }

    const current = partitionRef.current;
    const dirtyList = Object.values(current.workspaces).filter((w) => w.dirtySync);
    if (dirtyList.length === 0) {
      setSyncState(current.conflicts.length > 0 ? 'conflict' : 'synced');
      return;
    }

    setSyncState('syncing');
    let encounteredConflict = false;
    let encounteredError: string | null = null;
    const updatedWorkspaces = { ...current.workspaces };
    const updatedConflicts = [...current.conflicts];

    for (const item of dirtyList) {
      try {
        const res = await fetch('/api/workspace/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            problemId: item.problemId,
            source: item.source,
            language: item.language,
            note: item.note,
            isBookmarked: item.isBookmarked,
            selfStatus: item.selfStatus,
            baseRevision: item.revision,
          }),
        });

        if (res.status === 401) {
          setSessionExpiredNotice('登入工作階段已過期，請重新以 GitHub 登入以繼續雲端同步。');
          encounteredError = '登入憑證過期';
          break;
        }

        const payload = (await res.json()) as Record<string, unknown>;
        if (res.status === 409 && payload.current) {
          encounteredConflict = true;
          const remote = payload.current as {
            source: string;
            note: string;
            revision: number;
          };
          updatedConflicts.push({
            id: `${item.problemId}-${Date.now()}`,
            problemId: item.problemId,
            localSource: item.source,
            localNote: item.note,
            remoteSource: remote.source,
            remoteNote: remote.note,
            remoteRevision: remote.revision,
            detectedAt: Date.now(),
          });
          updatedWorkspaces[item.problemId] = {
            ...item,
            revision: remote.revision,
            dirtySync: false,
          };
        } else if (res.ok) {
          const newRev = typeof payload.revision === 'number' ? payload.revision : item.revision + 1;
          updatedWorkspaces[item.problemId] = {
            ...item,
            revision: newRev,
            dirtySync: false,
          };
        } else {
          const errObj = payload.error as { message?: string } | undefined;
          encounteredError = errObj?.message ?? `HTTP ${res.status}`;
        }
      } catch (err) {
        encounteredError = err instanceof Error ? err.message : '網路連線失敗';
      }
    }

    const nextPartition: PartitionData = {
      ...partitionRef.current,
      workspaces: updatedWorkspaces,
      conflicts: updatedConflicts,
      updatedAt: Date.now(),
    };
    setPartition(nextPartition);
    await savePartition(partitionKeyRef.current, nextPartition);

    if (encounteredConflict || updatedConflicts.length > 0) {
      setSyncState('conflict');
      notify('偵測到跨裝置版本衝突，已同時保留兩份草稿，請至「個人設定」檢視與合併。');
    } else if (encounteredError) {
      setLastCloudSyncError(encounteredError);
      setSyncState(navigator.onLine ? 'error' : 'pending_offline');
    } else {
      setLastCloudSyncError(null);
      setSyncState('synced');
    }
  }, [notify, supabaseEnabled, user]);

  // Pull cloud snapshot for signed-in member
  const pullCloudSnapshot = useCallback(
    async (authUser: AuthUserSummary) => {
      const sb = getSupabaseBrowserClient();
      if (!sb) return;
      setSyncState('syncing');
      try {
        const [wsRes, linkRes, subsRes, contestsRes] = await Promise.all([
          sb.from('workspaces').select('*').eq('user_id', authUser.id),
          sb.from('uva_links').select('*').eq('user_id', authUser.id).maybeSingle(),
          sb.from('uva_submissions').select('*').eq('user_id', authUser.id).order('submission_id', { ascending: false }).limit(5000),
          sb.from('contest_sessions').select('*, contest_drafts(*)').eq('user_id', authUser.id).order('start_at', { ascending: false }).limit(50),
        ]);

        const localMember = await loadPartition(`user:${authUser.id}`);
        const mergedWorkspaces: Record<string, WorkspaceDraft> = { ...localMember.workspaces };

        if (Array.isArray(wsRes.data)) {
          for (const row of wsRes.data) {
            const pid = String(row.problem_id);
            const existing = mergedWorkspaces[pid];
            const remoteRev = Number(row.revision ?? 1);
            if (!existing || (!existing.dirtySync && remoteRev >= existing.revision)) {
              mergedWorkspaces[pid] = {
                problemId: pid,
                source: String(row.source ?? STARTER_CPP17),
                language: 'cpp17',
                note: String(row.note ?? ''),
                isBookmarked: Boolean(row.is_bookmarked),
                selfStatus:
                  row.self_status === 'done' || row.self_status === 'doing'
                    ? row.self_status
                    : 'new',
                stdin: existing?.stdin ?? '',
                expectedOutput: existing?.expectedOutput ?? '',
                revision: remoteRev,
                updatedAt: row.updated_at ? new Date(String(row.updated_at)).getTime() : Date.now(),
                dirtySync: false,
              };
            }
          }
        }

        const uvaLink = linkRes.data
          ? {
              username: String(linkRes.data.username),
              uid: Number(linkRes.data.uva_uid),
              linkedAt: new Date(String(linkRes.data.linked_at)).getTime(),
              lastSyncAt: linkRes.data.last_sync_at
                ? new Date(String(linkRes.data.last_sync_at)).getTime()
                : null,
              lastSyncStatus: String(linkRes.data.last_sync_status ?? 'ok'),
              ownershipVerified: false as const,
            }
          : localMember.uvaLink;

        const uvaSubmissions: UvaSubmissionRecord[] = Array.isArray(subsRes.data) && subsRes.data.length > 0
          ? subsRes.data.map((s) => ({
              submissionId: Number(s.submission_id),
              uvaUid: Number(s.uva_uid),
              uvaPid: Number(s.uva_pid),
              problemId: s.problem_id ? String(s.problem_id) : null,
              verdictId: Number(s.verdict_id),
              runtimeMs: Number(s.runtime_ms ?? 0),
              submittedAt: new Date(String(s.submitted_at)).getTime(),
              languageId: s.language_id ? Number(s.language_id) : undefined,
              source: 'uhunt-sync' as const,
            }))
          : localMember.uvaSubmissions;

        const cloudContests: ContestSessionRecord[] = Array.isArray(contestsRes.data) && contestsRes.data.length > 0
          ? contestsRes.data.map((c) => {
              const draftsMap: Record<string, ContestDraftRecord> = {};
              if (Array.isArray(c.contest_drafts)) {
                for (const d of c.contest_drafts) {
                  draftsMap[String(d.problem_id)] = {
                    source: String(d.source ?? STARTER_CPP17),
                    stdin: '',
                    expectedOutput: '',
                    revision: Number(d.revision ?? 1),
                    updatedAt: d.updated_at ? new Date(String(d.updated_at)).getTime() : Date.now(),
                  };
                }
              }
              return {
                id: String(c.id),
                examId: c.exam_id ? String(c.exam_id) : null,
                label: c.exam_id ? String(c.exam_id).replace(/^cpe-/, '') : '自訂模擬考',
                problemIds: Array.isArray(c.problem_ids_snapshot)
                  ? c.problem_ids_snapshot.map(String)
                  : [],
                catalogVersion: String(c.catalog_version ?? '0.3.0'),
                durationSeconds: Number(c.duration_seconds ?? 10800),
                startAt: new Date(String(c.start_at)).getTime(),
                endAt: new Date(String(c.end_at)).getTime(),
                finishedAt: c.finished_at ? new Date(String(c.finished_at)).getTime() : null,
                uvaUidSnapshot: c.uva_uid_snapshot ? Number(c.uva_uid_snapshot) : null,
                drafts: draftsMap,
              };
            })
          : localMember.contests;

        const nextData: PartitionData = {
          ...localMember,
          workspaces: mergedWorkspaces,
          uvaLink,
          uvaSubmissions,
          contests: cloudContests,
          updatedAt: Date.now(),
        };

        setPartition(nextData);
        await savePartition(`user:${authUser.id}`, nextData);
        setSyncState(nextData.conflicts.length > 0 ? 'conflict' : 'synced');

        // Check if guest partition has non-trivial data that hasn't been prompted yet
        const mergeDismissKey = `cper-merge-prompted:${authUser.id}`;
        if (!sessionStorage.getItem(mergeDismissKey)) {
          const guestData = await loadPartition('guest');
          const summary = countNonTrivialGuestItems(guestData);
          if (summary.total > 0) {
            setGuestMergePreview(summary);
          }
        }
      } catch (err) {
        setLastCloudSyncError(err instanceof Error ? err.message : '雲端讀取失敗');
        setSyncState('error');
      }
    },
    []
  );

  // Initial boot: check auth session and load corresponding partition
  useEffect(() => {
    let mounted = true;

    async function boot() {
      const sb = getSupabaseBrowserClient();
      if (sb) {
        const { data, error } = await sb.auth.getUser();
        if (error && error.message.toLowerCase().includes('expired')) {
          if (mounted) {
            setSessionExpiredNotice('您的登入憑證已失效，目前處於本機訪客模式，請重新登入以同步雲端資料。');
          }
        }
        if (data?.user && mounted) {
          const authUser: AuthUserSummary = {
            id: data.user.id,
            email: data.user.email,
            userName:
              (data.user.user_metadata?.user_name as string | undefined) ??
              (data.user.user_metadata?.preferred_username as string | undefined) ??
              data.user.email,
            avatarUrl: data.user.user_metadata?.avatar_url as string | undefined,
          };
          setUser(authUser);
          const localMember = await loadPartition(`user:${authUser.id}`);
          setPartition(localMember);
          setReady(true);
          await pullCloudSnapshot(authUser);
          return;
        }
      }

      let guestData = await loadPartition('guest');
      const isLocalHost =
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
      if (!IS_STATIC_EXPORT && isLocalHost) {
        try {
          const diskRes = await fetch(apiUrl('/api/local-store'), { cache: 'no-store' });
          if (diskRes.ok) {
            const diskPayload = (await diskRes.json()) as {
              enabled?: boolean;
              data?: PartitionData | null;
            };
            if (diskPayload.enabled && diskPayload.data && typeof diskPayload.data === 'object') {
              const idbSummary = countNonTrivialGuestItems(guestData);
              const hasIdbContent =
                idbSummary.total > 0 ||
                Boolean(guestData.uvaLink) ||
                guestData.uvaSubmissions.length > 0;
              if (!hasIdbContent || (diskPayload.data.updatedAt ?? 0) > (guestData.updatedAt ?? 0)) {
                guestData = { ...createEmptyPartition(), ...diskPayload.data };
                await savePartition('guest', guestData);
              } else {
                pushGuestDiskBackup(guestData);
              }
            }
          }
        } catch {
          // Ignore offline/static mode
        }
      }

      if (!IS_STATIC_EXPORT || API_ORIGIN) {
        void fetch(apiUrl('/api/uva/direct/status'), { cache: 'no-store' })
          .then(async (directRes) => {
            if (directRes.ok && mounted) {
              const st = (await directRes.json()) as UvaDirectSessionInfo;
              setUvaDirect(st);
            }
          })
          .catch(() => undefined);
      }

      const { merged: finalGuestData, hadLiveChanges } = mergeBootPartition(
        guestData,
        partitionRef.current
      );
      if (hadLiveChanges) {
        await savePartition('guest', finalGuestData);
      }

      if (mounted) {
        partitionRef.current = finalGuestData;
        setUser(null);
        setSyncState('guest_local');
        setPartition(finalGuestData);
        setReady(true);
      }
    }

    void boot();

    const sb = getSupabaseBrowserClient();
    const sub = sb?.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return;
      if (event === 'SIGNED_OUT') {
        const prevKey = partitionKeyRef.current;
        if (prevKey.startsWith('user:')) {
          await clearPartition(prevKey);
        }
        setUser(null);
        setSyncState('guest_local');
        setGuestMergePreview(null);
        const freshGuest = await loadPartition('guest');
        setPartition(freshGuest);
      } else if (event === 'SIGNED_IN' && session?.user) {
        setSessionExpiredNotice(null);
        const authUser: AuthUserSummary = {
          id: session.user.id,
          email: session.user.email,
          userName:
            (session.user.user_metadata?.user_name as string | undefined) ??
            session.user.email,
          avatarUrl: session.user.user_metadata?.avatar_url as string | undefined,
        };
        setUser(authUser);
        await pullCloudSnapshot(authUser);
      }
    });

    return () => {
      mounted = false;
      sub?.data.subscription.unsubscribe();
    };
  }, [pullCloudSnapshot]);

  // Flush offline queue automatically when browser comes back online
  useEffect(() => {
    const onOnline = () => {
      if (user) {
        void pushDirtyWorkspacesToCloud();
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [pushDirtyWorkspacesToCloud, user]);

  const scheduleCloudPush = useCallback(() => {
    if (!user || !supabaseEnabled) return;
    if (cloudTimerRef.current) clearTimeout(cloudTimerRef.current);
    cloudTimerRef.current = setTimeout(() => {
      void pushDirtyWorkspacesToCloud();
    }, 1500);
  }, [pushDirtyWorkspacesToCloud, supabaseEnabled, user]);

  // Derived set of verified UVa AC canonical problem IDs (exact mapping + current linked uid + verdict 90)
  const acProblemIds = useMemo(() => {
    const set = new Set<string>();
    const linkedUid = partition.uvaLink?.uid;
    if (!linkedUid) return set;
    for (const sub of partition.uvaSubmissions) {
      if (
        sub.uvaUid === linkedUid &&
        sub.verdictId === 90 &&
        sub.problemId &&
        exactProblemIds.has(sub.problemId)
      ) {
        set.add(sub.problemId);
      }
    }
    return set;
  }, [exactProblemIds, partition.uvaLink?.uid, partition.uvaSubmissions]);

  const getProblemState = useCallback(
    (problemId: string): PracticeStateLabel => {
      if (acProblemIds.has(problemId)) return 'UVa AC';
      const st = partition.workspaces[problemId]?.selfStatus;
      if (st === 'done') return '本機標記完成';
      if (st === 'doing') return '練習中';
      return '未練習';
    },
    [acProblemIds, partition.workspaces]
  );

  const getWorkspace = useCallback(
    (problemId: string): WorkspaceDraft => {
      return partition.workspaces[problemId] ?? createDefaultWorkspace(problemId);
    },
    [partition.workspaces]
  );

  const appendEventInternal = (
    events: readonly PracticeEventRecord[],
    problemId: string,
    type: PracticeEventRecord['type']
  ): PracticeEventRecord[] => {
    const now = Date.now();
    const last = events[events.length - 1];
    if (last && last.problemId === problemId && last.type === type && now - last.occurredAt < 60_000) {
      return [...events];
    }
    const cutoff = now - 90 * 86_400_000;
    const next = [...events.filter((e) => e.occurredAt >= cutoff), {
      id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
      problemId,
      type,
      occurredAt: now,
    }];
    return next.slice(-2000);
  };

  const updateWorkspace = useCallback(
    (
      problemId: string,
      patch: Partial<
        Pick<
          WorkspaceDraft,
          'source' | 'note' | 'isBookmarked' | 'selfStatus' | 'stdin' | 'expectedOutput'
        >
      >,
      recordEventType?: PracticeEventRecord['type']
    ) => {
      setPartition((prev) => {
        const existing = prev.workspaces[problemId] ?? createDefaultWorkspace(problemId);
        let nextStatus: SelfPracticeStatus = patch.selfStatus ?? existing.selfStatus;
        if (
          patch.source !== undefined &&
          patch.selfStatus === undefined &&
          existing.selfStatus === 'new' &&
          patch.source !== STARTER_CPP17
        ) {
          nextStatus = 'doing';
        }
        const cloudRelevantChanged =
          patch.source !== undefined ||
          patch.note !== undefined ||
          patch.isBookmarked !== undefined ||
          patch.selfStatus !== undefined ||
          nextStatus !== existing.selfStatus;

        const updatedWs: WorkspaceDraft = {
          ...existing,
          ...patch,
          selfStatus: nextStatus,
          updatedAt: Date.now(),
          dirtySync: user ? (cloudRelevantChanged ? true : existing.dirtySync) : false,
        };

        const nextEvents = recordEventType
          ? appendEventInternal(prev.practiceEvents, problemId, recordEventType)
          : prev.practiceEvents;

        const nextData: PartitionData = {
          ...prev,
          workspaces: { ...prev.workspaces, [problemId]: updatedWs },
          practiceEvents: nextEvents,
          updatedAt: Date.now(),
        };
        schedulePersist(nextData);
        if (user && cloudRelevantChanged) {
          scheduleCloudPush();
        }
        return nextData;
      });
    },
    [scheduleCloudPush, schedulePersist, user]
  );

  const resetWorkspaceCode = useCallback(
    (problemId: string) => {
      updateWorkspace(problemId, { source: STARTER_CPP17 });
      notify('已重設為預設 C++17 樣板');
    },
    [notify, updateWorkspace]
  );

  const recordPracticeEvent = useCallback(
    (problemId: string, type: PracticeEventRecord['type']) => {
      setPartition((prev) => {
        const nextData: PartitionData = {
          ...prev,
          practiceEvents: appendEventInternal(prev.practiceEvents, problemId, type),
          updatedAt: Date.now(),
        };
        schedulePersist(nextData);
        return nextData;
      });
    },
    [schedulePersist]
  );

  const setDailyGoal = useCallback(
    (goal: 1 | 3 | 5) => {
      setPartition((prev) => {
        const nextData: PartitionData = { ...prev, dailyGoal: goal, updatedAt: Date.now() };
        schedulePersist(nextData);
        return nextData;
      });
    },
    [schedulePersist]
  );

  const signInWithGitHub = useCallback(async () => {
    const sb = getSupabaseBrowserClient();
    if (!sb) {
      notify('尚未設定 Supabase 環境變數（NEXT_PUBLIC_SUPABASE_URL / ANON_KEY），目前維持本機訪客模式。');
      return;
    }
    flushPartitionSync(partitionKeyRef.current, partitionRef.current);
    await savePartition(partitionKeyRef.current, partitionRef.current);
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(
      window.location.pathname + window.location.search
    )}`;
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'github',
      options: { redirectTo },
    });
    if (error) {
      notify(`GitHub OAuth 啟動失敗：${error.message}`);
    }
  }, [notify]);

  const signOut = useCallback(async () => {
    const prevKey = partitionKeyRef.current;
    const sb = getSupabaseBrowserClient();
    if (sb) {
      await sb.auth.signOut().catch(() => undefined);
    }
    // Strictly purge private member partition on sign-out (FR-EDI-02)
    if (prevKey.startsWith('user:')) {
      await clearPartition(prevKey);
    }
    setUser(null);
    setSyncState('guest_local');
    setGuestMergePreview(null);
    const guestData = await loadPartition('guest');
    setPartition(guestData);
    notify('已登出並清除此瀏覽器的會員私有快取');
  }, [notify]);

  const confirmGuestMerge = useCallback(async () => {
    if (!user) return;
    const guestData = await loadPartition('guest');
    const current = partitionRef.current;
    const mergedWs: Record<string, WorkspaceDraft> = { ...current.workspaces };
    const newConflicts: WorkspaceConflictRecord[] = [...current.conflicts];

    for (const [pid, gw] of Object.entries(guestData.workspaces)) {
      const isTrivial =
        gw.source.trim() === STARTER_CPP17.trim() &&
        !gw.note.trim() &&
        !gw.isBookmarked &&
        gw.selfStatus === 'new';
      if (isTrivial) continue;

      const existing = mergedWs[pid];
      if (!existing) {
        mergedWs[pid] = { ...gw, revision: 0, dirtySync: true, updatedAt: Date.now() };
      } else if (existing.source !== gw.source || existing.note !== gw.note) {
        // Preserve both without silently overwriting cloud version (FR-SYNC-01)
        newConflicts.push({
          id: `guest-merge-${pid}-${Date.now()}`,
          problemId: pid,
          localSource: gw.source,
          localNote: gw.note,
          remoteSource: existing.source,
          remoteNote: existing.note,
          remoteRevision: existing.revision,
          detectedAt: Date.now(),
        });
      }
    }

    const existingContestIds = new Set(current.contests.map((c) => c.id));
    const mergedContests = [
      ...current.contests,
      ...guestData.contests.filter((c) => !existingContestIds.has(c.id)),
    ];

    const nextData: PartitionData = {
      ...current,
      workspaces: mergedWs,
      conflicts: newConflicts,
      contests: mergedContests,
      updatedAt: Date.now(),
    };

    sessionStorage.setItem(`cper-merge-prompted:${user.id}`, '1');
    setGuestMergePreview(null);
    setPartition(nextData);
    await savePartition(`user:${user.id}`, nextData);
    void pushDirtyWorkspacesToCloud();
    notify('已合併訪客資料（若有差異已同時保留於衝突清單）');
  }, [notify, pushDirtyWorkspacesToCloud, user]);

  const dismissGuestMerge = useCallback(() => {
    if (user) {
      sessionStorage.setItem(`cper-merge-prompted:${user.id}`, '1');
    }
    setGuestMergePreview(null);
    notify('已略過訪客資料匯入，訪客本機分區仍獨立保留');
  }, [notify, user]);

  const resolveConflict = useCallback(
    async (conflictId: string, choice: 'keep_local' | 'keep_remote') => {
      const current = partitionRef.current;
      const target = current.conflicts.find((c) => c.id === conflictId);
      if (!target) return;

      const existingWs =
        current.workspaces[target.problemId] ?? createDefaultWorkspace(target.problemId);
      const chosenWs: WorkspaceDraft =
        choice === 'keep_local'
          ? {
              ...existingWs,
              source: target.localSource,
              note: target.localNote,
              revision: target.remoteRevision,
              dirtySync: Boolean(user),
              updatedAt: Date.now(),
            }
          : {
              ...existingWs,
              source: target.remoteSource,
              note: target.remoteNote,
              revision: target.remoteRevision,
              dirtySync: false,
              updatedAt: Date.now(),
            };

      const remainingConflicts = current.conflicts.filter((c) => c.id !== conflictId);
      const nextData: PartitionData = {
        ...current,
        workspaces: { ...current.workspaces, [target.problemId]: chosenWs },
        conflicts: remainingConflicts,
        updatedAt: Date.now(),
      };
      setPartition(nextData);
      await savePartition(partitionKeyRef.current, nextData);
      if (user && choice === 'keep_local') {
        await pushDirtyWorkspacesToCloud();
      } else {
        setSyncState(remainingConflicts.length > 0 ? 'conflict' : user ? 'synced' : 'guest_local');
      }
      notify('已解決草稿版本衝突');
    },
    [notify, pushDirtyWorkspacesToCloud, user]
  );

  // UVa public account link & sync (uses server route when signed in, direct public read-only API for guests)
  const linkAndSyncUva = useCallback(
    async (username: string): Promise<{ ok: boolean; message: string }> => {
      const clean = username.trim();
      if (!isValidUvaUsername(clean)) {
        return { ok: false, message: '請輸入有效的公開 UVa username（1–64 字元）。' };
      }

      const prevLink = partitionRef.current.uvaLink;
      const switchingAccount = prevLink && prevLink.username.toLowerCase() !== clean.toLowerCase();

      // Throttle repeated syncs of same account within 15s locally
      if (
        !switchingAccount &&
        prevLink?.lastSyncAt &&
        Date.now() - prevLink.lastSyncAt < 15_000
      ) {
        return {
          ok: false,
          message: '同步過於頻繁，請至少間隔 15 秒後再重試（外部服務保護機制）。',
        };
      }

      try {
        if (user && supabaseEnabled) {
          const linkRes = await fetch('/api/uva/link', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: clean }),
          });
          const linkJson = (await linkRes.json()) as Record<string, unknown>;
          if (!linkRes.ok) {
            const errMsg =
              (linkJson.error as { message?: string } | undefined)?.message ??
              `HTTP ${linkRes.status}`;
            throw new Error(errMsg);
          }

          const syncRes = await fetch('/api/uva/sync', { method: 'POST' });
          const syncJson = (await syncRes.json()) as Record<string, unknown>;
          if (!syncRes.ok) {
            const errMsg =
              (syncJson.error as { message?: string } | undefined)?.message ??
              `HTTP ${syncRes.status}`;
            throw new Error(errMsg);
          }

          await pullCloudSnapshot(user);
          const msg = `已同步 UVa 公開紀錄（UID ${String(linkJson.uid)} · 更新 ${String(syncJson.addedOrUpdated ?? 0)} 筆）。`;
          notify(msg);
          return { ok: true, message: msg };
        }

        // Guest mode: query server proxy /api/uva/public-sync so server handles CORS & rate backoff cleanly
        const res = await fetch('/api/uva/public-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: clean,
            minSid: switchingAccount
              ? undefined
              : partitionRef.current.uvaSubmissions[0]
                ? Math.max(1, partitionRef.current.uvaSubmissions[0].submissionId - 20)
                : undefined,
          }),
        });

        let syncResult: {
          uid: number;
          username: string;
          submissions: UvaSubmissionRecord[];
          addedOrUpdated: number;
          syncedAt: number;
        };

        if (res.ok) {
          const j = (await res.json()) as typeof syncResult;
          // Merge with existing if same uid
          const baseSubs = switchingAccount ? [] : partitionRef.current.uvaSubmissions;
          const bySid = new Map<number, UvaSubmissionRecord>();
          for (const s of baseSubs) {
            if (s.uvaUid === j.uid) bySid.set(s.submissionId, s);
          }
          for (const s of j.submissions) {
            bySid.set(s.submissionId, s);
          }
          syncResult = {
            ...j,
            submissions: Array.from(bySid.values()).sort((a, b) => b.submissionId - a.submissionId),
          };
        } else {
          const errPayload = (await res.json().catch(() => ({}))) as {
            error?: { message?: string };
          };
          if (errPayload.error?.message) {
            throw new Error(errPayload.error.message);
          }
          // Direct browser fallback if static export without server route
          syncResult = await syncPublicUserSubmissions({
            username: clean,
            existingUid: switchingAccount ? undefined : prevLink?.uid,
            pidToCanonicalProblemId,
            existingSubmissions: switchingAccount ? [] : partitionRef.current.uvaSubmissions,
          });
        }

        const nextData: PartitionData = {
          ...partitionRef.current,
          uvaLink: {
            username: syncResult.username,
            uid: syncResult.uid,
            linkedAt: switchingAccount ? syncResult.syncedAt : (prevLink?.linkedAt ?? syncResult.syncedAt),
            lastSyncAt: syncResult.syncedAt,
            lastSyncStatus: 'ok',
            ownershipVerified: false,
          },
          uvaSubmissions: syncResult.submissions,
          updatedAt: Date.now(),
        };
        setPartition(nextData);
        await savePartition(partitionKeyRef.current, nextData);
        const msg = `已同步 ${syncResult.submissions.length} 筆 UVa 公開紀錄（公開 username 關聯非身分驗證）。`;
        notify('UVa 公開紀錄同步完成');
        return { ok: true, message: msg };
      } catch (err) {
        const reason = err instanceof Error ? err.message : '未知錯誤';
        // Preserve existing submissions & link on failure (FR-UVA-02)
        if (partitionRef.current.uvaLink) {
          const preserved: PartitionData = {
            ...partitionRef.current,
            uvaLink: {
              ...partitionRef.current.uvaLink,
              lastSyncStatus: `error: ${reason}`,
            },
            updatedAt: Date.now(),
          };
          setPartition(preserved);
          await savePartition(partitionKeyRef.current, preserved);
        }
        return {
          ok: false,
          message: `同步失敗：${reason}。既有紀錄已完整保留，未產生任何模擬資料。`,
        };
      }
    },
    [notify, pidToCanonicalProblemId, pullCloudSnapshot, supabaseEnabled, user]
  );

  const unlinkUva = useCallback(async () => {
    if (user && supabaseEnabled) {
      await fetch('/api/uva/link', { method: 'DELETE' }).catch(() => undefined);
    }
    const nextData: PartitionData = {
      ...partitionRef.current,
      uvaLink: null,
      uvaSubmissions: [],
      updatedAt: Date.now(),
    };
    setPartition(nextData);
    await savePartition(partitionKeyRef.current, nextData);
    notify('已解除 UVa 公開帳號關聯並清除匯入紀錄');
  }, [notify, supabaseEnabled, user]);

  const trackExactSubmission = useCallback(
    async (params: {
      problem: ProblemRecord;
      sid: number;
      signal?: AbortSignal;
    }): Promise<ExactVerdictLookupResult> => {
      const link = partitionRef.current.uvaLink;
      if (!link) {
        throw new Error('請先至「個人設定」連結公開 UVa username。');
      }
      if (params.problem.mapping_status !== 'exact' || !params.problem.uva_number) {
        throw new Error('此題為 CPE 變體題，不對應 UVa 公開題號。');
      }

      // Query through server proxy first (avoids browser CORS issues & handles rate control), fallback to direct
      let res: ExactVerdictLookupResult;
      const apiResp = await fetch(
        `/api/uva/verdict?uid=${link.uid}&number=${params.problem.uva_number}&pid=${params.problem.uva_pid ?? ''}&sid=${params.sid}`,
        { signal: params.signal, cache: 'no-store' }
      ).catch(() => null);

      if (apiResp) {
        const body = (await apiResp.json().catch(() => ({}))) as Record<string, unknown>;
        if (!apiResp.ok) {
          const msg =
            (body.error as { message?: string } | undefined)?.message ??
            `uHunt HTTP ${apiResp.status}`;
          throw new Error(msg);
        }
        res = body.result as ExactVerdictLookupResult;
      } else {
        res = await lookupExactSubmissionVerdict({
          uid: link.uid,
          uvaNumber: params.problem.uva_number,
          expectedUvaPid: params.problem.uva_pid,
          sid: params.sid,
          opts: { signal: params.signal },
        });
      }

      // Verify account didn't change mid-flight
      if (partitionRef.current.uvaLink?.uid !== link.uid) {
        throw new Error('查詢期間 UVa 關聯帳號已變更，已放棄更新。');
      }

      if (res.state === 'pending' || res.state === 'final') {
        const existing = partitionRef.current.uvaSubmissions.find(
          (x) => x.submissionId === res.sid
        );
        if (existing && existing.problemId && existing.problemId !== params.problem.id) {
          throw new Error('Submission ID 與既有紀錄題目不一致，已拒絕覆寫。');
        }
        const record: UvaSubmissionRecord = {
          submissionId: res.sid,
          uvaUid: res.uid,
          uvaPid: res.uvaPid,
          problemId: params.problem.id,
          verdictId: res.verdictId,
          runtimeMs: res.runtimeMs,
          submittedAt: res.submittedAt,
          source: 'uhunt-exact',
        };
        const nextSubs = [
          record,
          ...partitionRef.current.uvaSubmissions.filter((x) => x.submissionId !== res.sid),
        ].sort((a, b) => b.submissionId - a.submissionId);

        const nextData: PartitionData = {
          ...partitionRef.current,
          uvaSubmissions: nextSubs,
          updatedAt: Date.now(),
        };
        setPartition(nextData);
        await savePartition(partitionKeyRef.current, nextData);
      }

      return res;
    },
    []
  );

  // Mock Contest management (FR-EXAM-01, FR-EXAM-02)
  const startContest = useCallback(
    (params: {
      examId: string | null;
      label: string;
      problemIds: string[];
      durationMinutes: number;
      catalogVersion: string;
    }): ContestSessionRecord => {
      const now = Date.now();
      const durationSeconds = Math.max(60, Math.min(36_000, Math.round(params.durationMinutes * 60)));
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `contest-${now}`;
      const session: ContestSessionRecord = {
        id,
        examId: params.examId,
        label: params.label,
        problemIds: [...params.problemIds],
        catalogVersion: params.catalogVersion,
        durationSeconds,
        startAt: now,
        endAt: now + durationSeconds * 1000,
        finishedAt: null,
        uvaUidSnapshot: partitionRef.current.uvaLink?.uid ?? null,
        drafts: {},
      };

      const nextData: PartitionData = {
        ...partitionRef.current,
        contests: [session, ...partitionRef.current.contests],
        updatedAt: now,
      };
      partitionRef.current = nextData;
      setPartition(nextData);
      void savePartition(partitionKeyRef.current, nextData);

      if (user && supabaseEnabled) {
        const sb = getSupabaseBrowserClient();
        void sb
          ?.from('contest_sessions')
          .upsert({
            id: session.id,
            user_id: user.id,
            exam_id: session.examId,
            problem_ids_snapshot: session.problemIds,
            catalog_version: session.catalogVersion,
            duration_seconds: session.durationSeconds,
            start_at: new Date(session.startAt).toISOString(),
            end_at: new Date(session.endAt).toISOString(),
            finished_at: null,
            uva_uid_snapshot: session.uvaUidSnapshot,
            status: 'active',
          })
          .then(() => undefined);
      }

      return session;
    },
    [supabaseEnabled, user]
  );

  const getContest = useCallback(
    (sessionId: string): ContestSessionRecord | undefined => {
      return partition.contests.find((c) => c.id === sessionId);
    },
    [partition.contests]
  );

  const getContestDraft = useCallback(
    (sessionId: string, problemId: string): ContestDraftRecord => {
      const c = partition.contests.find((s) => s.id === sessionId);
      return (
        c?.drafts[problemId] ?? {
          source: STARTER_CPP17,
          stdin: '',
          expectedOutput: '',
          revision: 0,
          updatedAt: Date.now(),
        }
      );
    },
    [partition.contests]
  );

  const updateContestDraft = useCallback(
    (
      sessionId: string,
      problemId: string,
      patch: Partial<
        Pick<
          ContestDraftRecord,
          'source' | 'stdin' | 'expectedOutput' | 'lastRunStatus' | 'samplePassed'
        >
      >
    ) => {
      setPartition((prev) => {
        const idx = prev.contests.findIndex((c) => c.id === sessionId);
        if (idx === -1) return prev;
        const target = prev.contests[idx];
        const prevDraft = target.drafts[problemId] ?? {
          source: STARTER_CPP17,
          stdin: '',
          expectedOutput: '',
          revision: 0,
          updatedAt: Date.now(),
        };
        const nextDraft: ContestDraftRecord = {
          ...prevDraft,
          ...patch,
          revision: prevDraft.revision + 1,
          updatedAt: Date.now(),
        };
        const nextContest: ContestSessionRecord = {
          ...target,
          drafts: { ...target.drafts, [problemId]: nextDraft },
        };
        const nextContests = [...prev.contests];
        nextContests[idx] = nextContest;
        const nextData: PartitionData = {
          ...prev,
          contests: nextContests,
          updatedAt: Date.now(),
        };
        schedulePersist(nextData);

        if (user && supabaseEnabled && patch.source !== undefined) {
          const sb = getSupabaseBrowserClient();
          void sb
            ?.from('contest_drafts')
            .upsert({
              session_id: sessionId,
              problem_id: problemId,
              user_id: user.id,
              source: nextDraft.source,
              revision: nextDraft.revision,
              updated_at: new Date().toISOString(),
            })
            .then(() => undefined);
        }
        return nextData;
      });
    },
    [schedulePersist, supabaseEnabled, user]
  );

  const finishContest = useCallback(
    (sessionId: string) => {
      const now = Date.now();
      setPartition((prev) => {
        const idx = prev.contests.findIndex((c) => c.id === sessionId);
        if (idx === -1) return prev;
        const target = prev.contests[idx];
        if (target.finishedAt) return prev;
        const nextContest: ContestSessionRecord = { ...target, finishedAt: now };
        const nextContests = [...prev.contests];
        nextContests[idx] = nextContest;
        const nextData: PartitionData = {
          ...prev,
          contests: nextContests,
          updatedAt: now,
        };
        void savePartition(partitionKeyRef.current, nextData);
        return nextData;
      });

      if (user && supabaseEnabled) {
        const sb = getSupabaseBrowserClient();
        void sb
          ?.from('contest_sessions')
          .update({ finished_at: new Date(now).toISOString(), status: 'finished' })
          .eq('id', sessionId)
          .eq('user_id', user.id)
          .then(() => undefined);
      }
      notify('已結束模擬考，現在可檢視題解與同步時間窗內的 UVa 結果');
    },
    [notify, supabaseEnabled, user]
  );

  const exportCurrentDataJson = useCallback((): string => {
    const payload = {
      exportedAt: new Date().toISOString(),
      mode: user ? 'member' : 'guest',
      user: user ? { id: user.id, userName: user.userName } : null,
      data: partitionRef.current,
    };
    return JSON.stringify(payload, null, 2);
  }, [user]);

  const refreshDirectUvaStatus = useCallback(async () => {
    if (IS_STATIC_EXPORT && !API_ORIGIN) return;
    try {
      const res = await fetch(apiUrl('/api/uva/direct/status'), { cache: 'no-store' });
      if (res.ok) {
        const st = (await res.json()) as UvaDirectSessionInfo;
        setUvaDirect(st);
      }
    } catch {
      // Ignore
    }
  }, []);

  const mergeDirectSubmissionsIntoPartition = useCallback(
    async (username: string, uvaUid: number, incoming: UvaSubmissionRecord[]) => {
      const prev = partitionRef.current;
      const sameAccount =
        prev.uvaLink && prev.uvaLink.username.toLowerCase() === username.toLowerCase();
      const effectiveUid = sameAccount ? prev.uvaLink!.uid : uvaUid;

      const bySid = new Map<number, UvaSubmissionRecord>();
      if (sameAccount) {
        for (const s of prev.uvaSubmissions) {
          bySid.set(s.submissionId, { ...s, uvaUid: effectiveUid });
        }
      }
      for (const s of incoming) {
        bySid.set(s.submissionId, { ...s, uvaUid: effectiveUid });
      }

      const merged = Array.from(bySid.values()).sort((a, b) => b.submissionId - a.submissionId);
      const now = Date.now();
      const nextData: PartitionData = {
        ...prev,
        uvaLink: {
          username,
          uid: effectiveUid,
          linkedAt: sameAccount ? (prev.uvaLink?.linkedAt ?? now) : now,
          lastSyncAt: now,
          lastSyncStatus: 'ok (UVa 官網直連)',
          ownershipVerified: false,
        },
        uvaSubmissions: merged,
        updatedAt: now,
      };
      setPartition(nextData);
      await savePartition(partitionKeyRef.current, nextData);
      if (partitionKeyRef.current === 'guest') {
        pushGuestDiskBackup(nextData);
      }
    },
    [pushGuestDiskBackup]
  );

  const loginDirectUva = useCallback(
    async (username: string, password: string): Promise<{ ok: boolean; message: string }> => {
      try {
        const res = await fetch(apiUrl('/api/uva/direct/login'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
        });
        const payload = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          username?: string;
          uvaUid?: number;
          submissions?: UvaSubmissionRecord[];
          solvedCount?: number;
        };
        if (!res.ok || !payload.ok || !payload.username || !payload.uvaUid) {
          return {
            ok: false,
            message: payload.error ?? `UVa 登入失敗（HTTP ${res.status}）`,
          };
        }

        await mergeDirectSubmissionsIntoPartition(
          payload.username,
          payload.uvaUid,
          payload.submissions ?? []
        );
        await refreshDirectUvaStatus();
        const msg = `已連上 UVa 官網（${payload.username}）並同步 ${payload.solvedCount ?? 0} 題 CPE 相關 AC 紀錄！現在可直接在站內一鍵送交程式碼。`;
        notify(`已連上 UVa：${payload.username}`);
        return { ok: true, message: msg };
      } catch (err) {
        return {
          ok: false,
          message: err instanceof Error ? err.message : '連線至 UVa 失敗',
        };
      }
    },
    [mergeDirectSubmissionsIntoPartition, notify, refreshDirectUvaStatus]
  );

  const logoutDirectUva = useCallback(async () => {
    await fetch(apiUrl('/api/uva/direct/logout'), { method: 'POST' }).catch(() => undefined);
    setUvaDirect((prev) => ({
      ...prev,
      connected: false,
      username: null,
      uvaUid: null,
    }));
    notify('已登出 UVa 直連工作階段（本機已同步之紀錄仍保留）');
  }, [notify]);

  const syncDirectUva = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    try {
      const res = await fetch(apiUrl('/api/uva/direct/sync'), { method: 'POST' });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        username?: string;
        uvaUid?: number;
        submissions?: UvaSubmissionRecord[];
        solvedCount?: number;
      };
      if (!res.ok || !payload.ok || !payload.username || !payload.uvaUid) {
        return {
          ok: false,
          message: payload.error ?? `同步失敗（HTTP ${res.status}）`,
        };
      }
      await mergeDirectSubmissionsIntoPartition(
        payload.username,
        payload.uvaUid,
        payload.submissions ?? []
      );
      const msg = `已從 UVa 官網同步最新紀錄（共對應 ${payload.solvedCount ?? 0} 題 AC）。`;
      notify('已同步 UVa 官網紀錄');
      return { ok: true, message: msg };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : '同步失敗',
      };
    }
  }, [mergeDirectSubmissionsIntoPartition, notify]);

  const upsertDirectSubmissionRecord = useCallback(
    (record: UvaSubmissionRecord, linkMeta?: { username: string; uid: number }) => {
      setPartition((prev) => {
        const effectiveLink =
          prev.uvaLink ??
          (linkMeta
            ? {
                username: linkMeta.username,
                uid: linkMeta.uid,
                linkedAt: Date.now(),
                lastSyncAt: Date.now(),
                lastSyncStatus: 'ok (UVa 官網直連)',
                ownershipVerified: false as const,
              }
            : null);

        const normalizedUid = effectiveLink ? effectiveLink.uid : record.uvaUid;
        const normalizedRecord: UvaSubmissionRecord = {
          ...record,
          uvaUid: normalizedUid,
        };

        const nextSubs = [
          normalizedRecord,
          ...prev.uvaSubmissions.filter((x) => x.submissionId !== normalizedRecord.submissionId),
        ].sort((a, b) => b.submissionId - a.submissionId);

        const nextData: PartitionData = {
          ...prev,
          uvaLink: effectiveLink,
          uvaSubmissions: nextSubs,
          updatedAt: Date.now(),
        };
        schedulePersist(nextData);
        return nextData;
      });
    },
    [schedulePersist]
  );

  const importLocalDataJson = useCallback(
    async (rawJson: string): Promise<{ ok: boolean; message: string }> => {
      try {
        const parsed = JSON.parse(rawJson) as Record<string, unknown>;
        const candidate = (
          parsed && typeof parsed.data === 'object' && parsed.data !== null ? parsed.data : parsed
        ) as Partial<PartitionData>;
        if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
          return { ok: false, message: 'JSON 格式無效，無法匯入。' };
        }
        const merged: PartitionData = {
          ...createEmptyPartition(),
          workspaces:
            candidate.workspaces && typeof candidate.workspaces === 'object'
              ? (candidate.workspaces as PartitionData['workspaces'])
              : {},
          uvaLink: candidate.uvaLink ?? null,
          uvaSubmissions: Array.isArray(candidate.uvaSubmissions) ? candidate.uvaSubmissions : [],
          practiceEvents: Array.isArray(candidate.practiceEvents) ? candidate.practiceEvents : [],
          contests: Array.isArray(candidate.contests) ? candidate.contests : [],
          dailyGoal:
            candidate.dailyGoal === 1 || candidate.dailyGoal === 3 || candidate.dailyGoal === 5
              ? candidate.dailyGoal
              : 3,
          conflicts: [],
          updatedAt: Date.now(),
        };
        setPartition(merged);
        await savePartition(partitionKeyRef.current, merged);
        if (partitionKeyRef.current === 'guest') {
          pushGuestDiskBackup(merged);
        }
        notify('已成功匯入 JSON 備份資料！');
        return { ok: true, message: '已成功匯入 JSON 備份資料。' };
      } catch {
        return { ok: false, message: '檔案非有效的 CPER JSON 備份格式。' };
      }
    },
    [notify, pushGuestDiskBackup]
  );

  const clearLocalGuestData = useCallback(async () => {
    await clearPartition('guest');
    if (!IS_STATIC_EXPORT) {
      await fetch(apiUrl('/api/local-store'), { method: 'DELETE' }).catch(() => undefined);
    }
    if (!user) {
      const empty = createEmptyPartition();
      setPartition(empty);
    }
    notify('已清除本機儲存資料');
  }, [notify, user]);

  const deleteMemberAccount = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    if (!user) return { ok: false, message: '目前未登入會員帳號。' };
    try {
      const res = await fetch('/api/account', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'DELETE_MY_ACCOUNT' }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      if (!res.ok) {
        return {
          ok: false,
          message: body.error?.message ?? `刪除失敗（HTTP ${res.status}）`,
        };
      }
      await signOut();
      return { ok: true, message: '已永久刪除雲端帳號與所有私有資料。' };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : '網路連線失敗，可稍後重試。',
      };
    }
  }, [signOut, user]);

  const value = useMemo<CperContextValue>(
    () => ({
      ready,
      supabaseEnabled,
      user,
      sessionExpiredNotice,
      syncState,
      lastCloudSyncError,
      partition,
      theme,
      toastMessage,
      guestMergePreview,
      acProblemIds,
      uvaDirect,
      notify,
      toggleTheme,
      getProblemState,
      getWorkspace,
      updateWorkspace,
      resetWorkspaceCode,
      recordPracticeEvent,
      setDailyGoal,
      signInWithGitHub,
      signOut,
      confirmGuestMerge,
      dismissGuestMerge,
      flushCloudSyncNow: pushDirtyWorkspacesToCloud,
      resolveConflict,
      refreshDirectUvaStatus,
      loginDirectUva,
      logoutDirectUva,
      syncDirectUva,
      upsertDirectSubmissionRecord,
      linkAndSyncUva,
      unlinkUva,
      trackExactSubmission,
      startContest,
      getContest,
      getContestDraft,
      updateContestDraft,
      finishContest,
      exportCurrentDataJson,
      importLocalDataJson,
      clearLocalGuestData,
      deleteMemberAccount,
    }),
    [
      acProblemIds,
      clearLocalGuestData,
      confirmGuestMerge,
      deleteMemberAccount,
      dismissGuestMerge,
      exportCurrentDataJson,
      finishContest,
      getContest,
      getContestDraft,
      getProblemState,
      getWorkspace,
      guestMergePreview,
      importLocalDataJson,
      lastCloudSyncError,
      linkAndSyncUva,
      loginDirectUva,
      logoutDirectUva,
      notify,
      partition,
      pushDirtyWorkspacesToCloud,
      ready,
      recordPracticeEvent,
      refreshDirectUvaStatus,
      resetWorkspaceCode,
      resolveConflict,
      sessionExpiredNotice,
      setDailyGoal,
      signInWithGitHub,
      signOut,
      startContest,
      supabaseEnabled,
      syncDirectUva,
      syncState,
      theme,
      toastMessage,
      toggleTheme,
      trackExactSubmission,
      unlinkUva,
      updateContestDraft,
      updateWorkspace,
      upsertDirectSubmissionRecord,
      user,
      uvaDirect,
    ]
  );

  return <CperContext.Provider value={value}>{children}</CperContext.Provider>;
}
