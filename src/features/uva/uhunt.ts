/**
 * Read-only uHunt API client & strict schema validator (FR-UVA-02, FR-UVA-03, FR-REMOTE-03).
 * Never sends UVa passwords, cookies, or user C++ source code.
 */

import type { UvaSubmissionRecord } from '@/lib/storage/idb';

export const UHUNT_VERDICT_LABELS: Record<number, string> = {
  10: 'Submission Error',
  15: "Can't be judged",
  20: 'In Queue',
  30: 'Compile Error',
  35: 'Restricted Function',
  40: 'Runtime Error',
  45: 'Output Limit Exceeded',
  50: 'Time Limit Exceeded',
  60: 'Memory Limit Exceeded',
  70: 'Wrong Answer',
  80: 'Presentation Error',
  90: 'Accepted',
};

export function getVerdictLabel(verdictId: number): string {
  return UHUNT_VERDICT_LABELS[verdictId] ?? `Unknown Verdict (${verdictId})`;
}

export function isValidUvaUsername(username: string): boolean {
  return /^[A-Za-z0-9_.-]{1,64}$/.test(username.trim());
}

export function isValidSubmissionId(sidText: string): boolean {
  if (!/^[1-9]\d{0,15}$/.test(sidText.trim())) return false;
  const num = Number(sidText.trim());
  return Number.isSafeInteger(num) && num > 0;
}

function isPositiveSafeInt(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0;
}

export interface UhuntFetchOptions {
  baseUrl?: string;
  fetcher?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
}

const DEFAULT_UHUNT_BASE = 'https://uhunt.onlinejudge.org/api';

async function fetchUhuntJson(path: string, opts?: UhuntFetchOptions): Promise<unknown> {
  const base = (opts?.baseUrl ?? process.env.UHUNT_API_BASE_URL ?? DEFAULT_UHUNT_BASE).replace(
    /\/+$/,
    ''
  );
  const fetcher = opts?.fetcher ?? globalThis.fetch;
  const timeoutMs = opts?.timeoutMs ?? 10_000;
  const signal = opts?.signal ?? AbortSignal.timeout(timeoutMs);

  let res: Response;
  try {
    res = await fetcher(`${base}/${path.replace(/^\/+/, '')}`, {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal,
    });
  } catch (err) {
    throw new Error(
      `無法連線至 uHunt 公開 API（${err instanceof Error ? err.message : '網路逾時或中斷'}）`
    );
  }

  if (!res.ok) {
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new Error(`uHunt 公開服務暫時無法使用（HTTP ${res.status} Bad Gateway / Service Unavailable）`);
    }
    if (res.status === 429) {
      throw new Error('uHunt 查詢頻率達上限（HTTP 429），請稍候再試');
    }
    throw new Error(`uHunt HTTP ${res.status}`);
  }

  return res.json();
}

export async function resolveUvaUsernameToUid(
  username: string,
  opts?: UhuntFetchOptions
): Promise<number> {
  const clean = username.trim();
  if (!isValidUvaUsername(clean)) {
    throw new Error('請輸入有效的公開 UVa username（英數、底線、點或連字號）。');
  }
  const uid = await fetchUhuntJson(`uname2uid/${encodeURIComponent(clean)}`, opts);
  if (!isPositiveSafeInt(uid)) {
    throw new Error(`在 uHunt 找不到公開 UVa 帳號「${clean}」（回傳 uid=${String(uid)}）。`);
  }
  return uid;
}

export interface SyncUserSubmissionsResult {
  uid: number;
  username: string;
  submissions: UvaSubmissionRecord[];
  addedOrUpdated: number;
  syncedAt: number;
}

export async function syncPublicUserSubmissions(params: {
  username: string;
  existingUid?: number;
  pidToCanonicalProblemId: ReadonlyMap<number, string>;
  existingSubmissions?: readonly UvaSubmissionRecord[];
  minSid?: number;
  opts?: UhuntFetchOptions;
}): Promise<SyncUserSubmissionsResult> {
  const uid =
    params.existingUid && isPositiveSafeInt(params.existingUid)
      ? params.existingUid
      : await resolveUvaUsernameToUid(params.username, params.opts);

  const subPath =
    params.minSid && isPositiveSafeInt(params.minSid)
      ? `subs-user/${uid}/${params.minSid}`
      : `subs-user/${uid}`;

  const subPayload = (await fetchUhuntJson(subPath, params.opts)) as Record<string, unknown> | null;
  if (!subPayload || typeof subPayload !== 'object' || !Array.isArray(subPayload.subs)) {
    throw new Error('uHunt 使用者提交清單格式不符預期。');
  }

  const merged = new Map<number, UvaSubmissionRecord>();
  if (params.existingSubmissions) {
    for (const s of params.existingSubmissions) {
      if (s.uvaUid === uid) {
        merged.set(s.submissionId, s);
      }
    }
  }

  let addedOrUpdated = 0;
  for (const row of subPayload.subs) {
    if (!Array.isArray(row) || row.length < 5) continue;
    const [sid, pid, verdictId, runtimeMs, submitTimeSec, langId] = row;
    if (
      !isPositiveSafeInt(sid) ||
      !isPositiveSafeInt(pid) ||
      typeof verdictId !== 'number' ||
      !Number.isSafeInteger(verdictId) ||
      typeof runtimeMs !== 'number' ||
      !Number.isFinite(runtimeMs) ||
      runtimeMs < 0 ||
      !isPositiveSafeInt(submitTimeSec)
    ) {
      continue;
    }

    const canonicalId = params.pidToCanonicalProblemId.get(pid) ?? null;
    const prev = merged.get(sid);
    const nextRec: UvaSubmissionRecord = {
      submissionId: sid,
      uvaUid: uid,
      uvaPid: pid,
      problemId: canonicalId,
      verdictId,
      runtimeMs,
      submittedAt: submitTimeSec * 1000,
      languageId: typeof langId === 'number' ? langId : undefined,
      source: 'uhunt-sync',
    };
    if (!prev || prev.verdictId !== verdictId || prev.runtimeMs !== runtimeMs) {
      addedOrUpdated++;
    }
    merged.set(sid, nextRec);
  }

  const sorted = Array.from(merged.values()).sort((a, b) => b.submissionId - a.submissionId);
  return {
    uid,
    username: params.username.trim(),
    submissions: sorted,
    addedOrUpdated,
    syncedAt: Date.now(),
  };
}

export type ExactVerdictLookupResult =
  | { state: 'not_found' }
  | {
      state: 'pending' | 'final' | 'unknown';
      sid: number;
      uid: number;
      uvaNumber: number;
      uvaPid: number;
      verdictId: number;
      label: string;
      runtimeMs: number;
      submittedAt: number;
    };

/**
 * Exact Submission ID lookup (FR-REMOTE-03, v0.2.2 contract).
 * Verifies exact UID, exact PID (both against cataloguvaPid if known and uHunt p/num), and exact SID.
 * Never substitutes an older or newer submission.
 */
export async function lookupExactSubmissionVerdict(params: {
  uid: number;
  uvaNumber: number;
  expectedUvaPid?: number | null;
  sid: number;
  opts?: UhuntFetchOptions;
}): Promise<ExactVerdictLookupResult> {
  const { uid, uvaNumber, expectedUvaPid, sid, opts } = params;
  if (![uid, uvaNumber, sid].every(isPositiveSafeInt)) {
    throw new Error('無效的 UVa UID、題號或 Submission ID。');
  }

  let verifiedPid: number;
  if (expectedUvaPid && isPositiveSafeInt(expectedUvaPid)) {
    // Still verify via p/num unless caller explicitly only has subs-pids, to match strict v0.2.2 contract
    const pMeta = (await fetchUhuntJson(`p/num/${uvaNumber}`, opts)) as Record<string, unknown> | null;
    if (!pMeta || !isPositiveSafeInt(pMeta.pid) || pMeta.num !== uvaNumber) {
      throw new Error('uHunt 題目 metadata 格式或題號不符。');
    }
    if (pMeta.pid !== expectedUvaPid) {
      throw new Error(`uHunt 內部題號 (${pMeta.pid}) 與題庫索引 (${expectedUvaPid}) 不一致。`);
    }
    verifiedPid = pMeta.pid;
  } else {
    const pMeta = (await fetchUhuntJson(`p/num/${uvaNumber}`, opts)) as Record<string, unknown> | null;
    if (!pMeta || !isPositiveSafeInt(pMeta.pid) || pMeta.num !== uvaNumber) {
      throw new Error('uHunt 題目 metadata 格式或題號不符。');
    }
    verifiedPid = pMeta.pid;
  }

  const data = (await fetchUhuntJson(`subs-pids/${uid}/${verifiedPid}/${sid - 1}`, opts)) as
    | Record<string, unknown>
    | null;

  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    !Object.prototype.hasOwnProperty.call(data, String(uid)) ||
    !Array.isArray(data[String(uid)])
  ) {
    throw new Error('uHunt 使用者評測資料格式或 UID 不符。');
  }

  const rows = data[String(uid)] as unknown[];
  const matches = rows.filter((r): r is unknown[] => Array.isArray(r) && r[0] === sid);
  if (matches.length === 0) {
    return { state: 'not_found' };
  }
  if (matches.length !== 1) {
    throw new Error('uHunt 回傳重複的 Submission ID，拒絕寫入不明確紀錄。');
  }

  const row = matches[0];
  const [, rowPid, verdictId, runtimeMs, submittedSec] = row;
  if (
    rowPid !== verifiedPid ||
    typeof verdictId !== 'number' ||
    !Number.isSafeInteger(verdictId) ||
    typeof runtimeMs !== 'number' ||
    !Number.isFinite(runtimeMs) ||
    runtimeMs < 0 ||
    !isPositiveSafeInt(submittedSec)
  ) {
    throw new Error('uHunt 提交欄位驗證不符（PID 或評測數值異常）。');
  }

  const known = Object.prototype.hasOwnProperty.call(UHUNT_VERDICT_LABELS, verdictId);
  return {
    state: !known ? 'unknown' : verdictId === 20 ? 'pending' : 'final',
    sid,
    uid,
    uvaNumber,
    uvaPid: verifiedPid,
    verdictId,
    label: getVerdictLabel(verdictId),
    runtimeMs,
    submittedAt: submittedSec * 1000,
  };
}
