/**
 * Partitioned local state storage backed by IndexedDB with emergency flush fallback (FR-EDI-02, FR-SYNC-01).
 * Partition keys:
 *  - "guest" for unauthenticated visitors
 *  - "user:<uuid>" for authenticated members (purged on sign-out so private drafts never leak)
 */

export type SelfPracticeStatus = 'new' | 'doing' | 'done';

export interface WorkspaceDraft {
  problemId: string;
  source: string;
  language: 'cpp17';
  note: string;
  isBookmarked: boolean;
  selfStatus: SelfPracticeStatus;
  stdin: string;
  expectedOutput: string;
  revision: number;
  updatedAt: number;
  dirtySync?: boolean;
}

export interface WorkspaceConflictRecord {
  id: string;
  problemId: string;
  localSource: string;
  localNote: string;
  remoteSource: string;
  remoteNote: string;
  remoteRevision: number;
  detectedAt: number;
}

export interface UvaLinkState {
  username: string;
  uid: number;
  linkedAt: number;
  lastSyncAt: number | null;
  lastSyncStatus: string;
  ownershipVerified: false;
}

export interface UvaSubmissionRecord {
  submissionId: number;
  uvaUid: number;
  uvaPid: number;
  problemId: string | null; // null if unknown or variant
  verdictId: number;
  runtimeMs: number;
  submittedAt: number; // UTC ms
  languageId?: number;
  source: 'uhunt-sync' | 'uhunt-exact' | 'uva-direct';
}

export interface PracticeEventRecord {
  id: string;
  problemId: string;
  type: 'edit' | 'run' | 'sample_pass' | 'self_complete';
  occurredAt: number;
}

export interface ContestDraftRecord {
  source: string;
  stdin: string;
  expectedOutput: string;
  lastRunStatus?: string;
  samplePassed?: boolean;
  revision: number;
  updatedAt: number;
}

export interface ContestSessionRecord {
  id: string;
  examId: string | null;
  label: string;
  problemIds: string[];
  catalogVersion: string;
  durationSeconds: number;
  startAt: number;
  endAt: number;
  finishedAt: number | null;
  uvaUidSnapshot: number | null;
  drafts: Record<string, ContestDraftRecord>;
}

export interface PartitionData {
  workspaces: Record<string, WorkspaceDraft>;
  conflicts: WorkspaceConflictRecord[];
  uvaLink: UvaLinkState | null;
  uvaSubmissions: UvaSubmissionRecord[];
  practiceEvents: PracticeEventRecord[];
  contests: ContestSessionRecord[];
  dailyGoal: 1 | 3 | 5;
  updatedAt: number;
}

export const STARTER_CPP17 = `#include <iostream>
#include <vector>
#include <string>
#include <algorithm>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    // 在此撰寫 C++17 解法
    return 0;
}
`;

export function createEmptyPartition(): PartitionData {
  return {
    workspaces: {},
    conflicts: [],
    uvaLink: null,
    uvaSubmissions: [],
    practiceEvents: [],
    contests: [],
    dailyGoal: 3,
    updatedAt: Date.now(),
  };
}

export function createDefaultWorkspace(problemId: string): WorkspaceDraft {
  return {
    problemId,
    source: STARTER_CPP17,
    language: 'cpp17',
    note: '',
    isBookmarked: false,
    selfStatus: 'new',
    stdin: '',
    expectedOutput: '',
    revision: 0,
    updatedAt: Date.now(),
  };
}

const DB_NAME = 'cper-storage-v1';
const STORE_NAME = 'partitions';
const EMERGENCY_FLUSH_PREFIX = 'cper-flush:';
const LEGACY_V020_KEY = 'cper-v020';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open error'));
  });
}

function migrateLegacyV020IfPresent(): PartitionData | null {
  try {
    const raw = localStorage.getItem(LEGACY_V020_KEY);
    if (!raw) return null;
    const old = JSON.parse(raw);
    if (!old || typeof old !== 'object') return null;
    const base = createEmptyPartition();
    if (old.workspaces && typeof old.workspaces === 'object') {
      for (const [pid, w] of Object.entries<Record<string, unknown>>(old.workspaces)) {
        base.workspaces[pid] = {
          problemId: pid,
          source: typeof w.source === 'string' ? w.source : STARTER_CPP17,
          language: 'cpp17',
          note: typeof w.note === 'string' ? w.note : '',
          isBookmarked: Boolean(w.favorite),
          selfStatus: w.status === 'done' || w.status === 'doing' ? w.status : 'new',
          stdin: typeof w.stdin === 'string' ? w.stdin : '',
          expectedOutput: typeof w.expected === 'string' ? w.expected : '',
          revision: 1,
          updatedAt: Date.now(),
        };
      }
    }
    if (old.goal === 1 || old.goal === 3 || old.goal === 5) {
      base.dailyGoal = old.goal;
    }
    return base;
  } catch {
    return null;
  }
}

export async function loadPartition(partitionKey: string): Promise<PartitionData> {
  let idbData: PartitionData | null = null;
  try {
    const db = await openDatabase();
    idbData = await new Promise<PartitionData | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(partitionKey);
      req.onsuccess = () => resolve((req.result as PartitionData | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
  } catch {
    // Fallback to emergency storage if IndexedDB blocked
  }

  // Check if a newer beforeunload flush snapshot exists
  let flushData: PartitionData | null = null;
  try {
    const raw = sessionStorage.getItem(EMERGENCY_FLUSH_PREFIX + partitionKey) ??
      (partitionKey === 'guest' ? localStorage.getItem(EMERGENCY_FLUSH_PREFIX + partitionKey) : null);
    if (raw) {
      flushData = JSON.parse(raw) as PartitionData;
    }
  } catch {
    flushData = null;
  }

  if (idbData && flushData) {
    return flushData.updatedAt > idbData.updatedAt ? flushData : idbData;
  }
  if (idbData) return idbData;
  if (flushData) return flushData;

  if (partitionKey === 'guest') {
    const migrated = migrateLegacyV020IfPresent();
    if (migrated) {
      await savePartition('guest', migrated).catch(() => undefined);
      return migrated;
    }
  }

  return createEmptyPartition();
}

export async function savePartition(partitionKey: string, data: PartitionData): Promise<boolean> {
  const stamped: PartitionData = { ...data, updatedAt: Date.now() };
  let savedIdb = false;

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(stamped, partitionKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
    });
    db.close();
    savedIdb = true;
  } catch {
    savedIdb = false;
  }

  try {
    const serialized = JSON.stringify(stamped);
    sessionStorage.setItem(EMERGENCY_FLUSH_PREFIX + partitionKey, serialized);
    if (partitionKey === 'guest') {
      localStorage.setItem(EMERGENCY_FLUSH_PREFIX + 'guest', serialized);
    }
    return true;
  } catch {
    return savedIdb;
  }
}

export function flushPartitionSync(partitionKey: string, data: PartitionData): void {
  try {
    const stamped: PartitionData = { ...data, updatedAt: Date.now() };
    const serialized = JSON.stringify(stamped);
    sessionStorage.setItem(EMERGENCY_FLUSH_PREFIX + partitionKey, serialized);
    if (partitionKey === 'guest') {
      localStorage.setItem(EMERGENCY_FLUSH_PREFIX + 'guest', serialized);
    }
  } catch {
    // Ignore quota failure during synchronous unload
  }
}

export async function clearPartition(partitionKey: string): Promise<void> {
  try {
    sessionStorage.removeItem(EMERGENCY_FLUSH_PREFIX + partitionKey);
    localStorage.removeItem(EMERGENCY_FLUSH_PREFIX + partitionKey);
    if (partitionKey === 'guest') {
      localStorage.removeItem(LEGACY_V020_KEY);
    }
  } catch {
    // Ignore
  }

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(partitionKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}

export function countNonTrivialGuestItems(guest: PartitionData): {
  drafts: number;
  notes: number;
  bookmarks: number;
  contests: number;
  total: number;
} {
  let drafts = 0;
  let notes = 0;
  let bookmarks = 0;
  for (const w of Object.values(guest.workspaces)) {
    if (w.source.trim() !== STARTER_CPP17.trim() || w.selfStatus !== 'new') drafts++;
    if (w.note.trim().length > 0) notes++;
    if (w.isBookmarked) bookmarks++;
  }
  const contests = guest.contests.length;
  return { drafts, notes, bookmarks, contests, total: drafts + notes + bookmarks + contests };
}
