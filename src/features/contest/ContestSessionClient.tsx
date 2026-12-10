'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ProblemLearningContent, ProblemRecord } from '@/features/catalog/types';
import { useCper } from '@/features/progress/CperProvider';
import { STARTER_CPP17 } from '@/lib/storage/idb';
import { ProblemWorkspaceClient } from '@/features/workspace/ProblemWorkspaceClient';
import { contestSessionHref, problemHref } from '@/lib/paths';

export function ContestSessionClient({
  sessionId: propSessionId,
  problemsById,
  contentById,
}: {
  sessionId?: string;
  problemsById: Record<string, ProblemRecord>;
  contentById: Record<string, ProblemLearningContent>;
}) {
  const searchParams = useSearchParams();
  const sessionId = propSessionId || searchParams.get('id') || '';
  const activeProblemParam = searchParams.get('problem');
  const { ready, partition, getContest, finishContest, linkAndSyncUva } = useCper();

  const session = getContest(sessionId);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [syncingLate, setSyncingLate] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  if (!ready) {
    return <div className="cper-card text-sm">正在載入模擬考資料…</div>;
  }

  if (!session) {
    return (
      <div className="cper-card space-y-3">
        <h1 className="text-xl font-bold m-0">找不到此場模擬考紀錄</h1>
        <p className="text-sm m-0" style={{ color: 'var(--muted)' }}>
          該模擬考可能建立於其他瀏覽器分區或已被清除。
        </p>
        <Link href="/contest" className="cper-btn text-sm">
          返回模擬考首頁
        </Link>
      </div>
    );
  }

  const cutoffMs = session.finishedAt
    ? Math.min(session.finishedAt, session.endAt)
    : session.endAt;
  const ended = Boolean(session.finishedAt) || nowMs >= session.endAt;
  const remainingSec = Math.max(0, Math.ceil((cutoffMs - nowMs) / 1000));

  // Render full workspace when a problem in this contest is selected
  if (activeProblemParam && session.problemIds.includes(activeProblemParam)) {
    const prob = problemsById[activeProblemParam];
    if (prob) {
      return (
        <ProblemWorkspaceClient
          problem={prob}
          content={contentById[prob.id] ?? null}
          prevProblemId={null}
          nextProblemId={null}
          contestSessionId={session.id}
        />
      );
    }
  }

  const formatClock = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
  };

  // Strict time-windowed UVa AC evaluation (FR-EXAM-02)
  const uidMatchesSnapshot = Boolean(
    session.uvaUidSnapshot && partition.uvaLink?.uid === session.uvaUidSnapshot
  );

  const evaluateProblemWindow = (prob: ProblemRecord) => {
    if (prob.mapping_status !== 'exact') {
      return { windowAc: false, label: 'CPE 變體題（不映射 UVa 成績）' };
    }
    if (!session.uvaUidSnapshot) {
      return { windowAc: false, label: '開賽時未綁定 UVa UID' };
    }
    if (!uidMatchesSnapshot) {
      return {
        windowAc: false,
        label: `目前連結帳號與開賽快照（UID ${session.uvaUidSnapshot}）不同，不混合計分`,
      };
    }

    const subsForProb = partition.uvaSubmissions.filter(
      (s) => s.uvaUid === session.uvaUidSnapshot && s.problemId === prob.id && s.verdictId === 90
    );
    const inWindow = subsForProb.some(
      (s) => s.submittedAt >= session.startAt && s.submittedAt <= cutoffMs
    );
    if (inWindow) {
      return { windowAc: true, label: '✓ 考試時間窗內 UVa AC' };
    }
    const priorAc = subsForProb.some((s) => s.submittedAt < session.startAt);
    const afterAc = subsForProb.some((s) => s.submittedAt > cutoffMs);
    if (afterAc) {
      return { windowAc: false, label: '截止後 AC（不計入本場分數）' };
    }
    if (priorAc) {
      return { windowAc: false, label: '賽前既有 AC（不計入本場新得分）' };
    }
    return { windowAc: false, label: '時間窗內無 UVa AC' };
  };

  const windowSolvedCount = session.problemIds.filter((pid) => {
    const p = problemsById[pid];
    return p ? evaluateProblemWindow(p).windowAc : false;
  }).length;

  const localSamplePassCount = session.problemIds.filter(
    (pid) => session.drafts[pid]?.samplePassed
  ).length;

  const downloadDraft = (filename: string, code: string) => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const u = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = u;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 500);
  };

  const handleRefreshUvaForContest = async () => {
    if (!partition.uvaLink || syncingLate) return;
    setSyncingLate(true);
    const res = await linkAndSyncUva(partition.uvaLink.username);
    setSyncFeedback(res.message);
    setSyncingLate(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link href="/contest" className="text-xs font-semibold">
            ← 返回模擬考列表
          </Link>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-1">
            {session.label} 模擬考
          </h1>
          <p className="text-xs" style={{ color: 'var(--muted)' }}>
            開始：{new Date(session.startAt).toLocaleString('zh-TW')} · 截止：
            {new Date(cutoffMs).toLocaleString('zh-TW')} · 非正式監考成績
          </p>
        </div>

        <div className="cper-card py-3 px-5 flex items-center gap-4">
          <div>
            <div className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
              {ended ? '考試狀態' : '剩餘作答時間'}
            </div>
            <div
              data-testid="session-clock"
              className="text-2xl font-mono font-extrabold"
              style={{ color: 'var(--accent)' }}
            >
              {ended ? '已結束' : formatClock(remainingSec)}
            </div>
          </div>

          {!ended && (
            <button
              type="button"
              data-testid="finish-contest-btn"
              onClick={() => {
                if (window.confirm('確定要結束本次模擬考並結算結果嗎？')) {
                  finishContest(session.id);
                }
              }}
              className="cper-btn cper-btn-danger text-xs"
            >
              結束考試
            </button>
          )}
        </div>
      </div>

      {/* Post-Exam Score Summary (FR-EXAM-02) */}
      {ended && (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="cper-card">
            <div className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
              時間窗內 UVa 正式 AC（僅計本場期間）
            </div>
            <div className="text-3xl font-extrabold mt-1">
              {windowSolvedCount} / {session.problemIds.length}
            </div>
            <div className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
              賽前既有 AC、截止後提交與變體題均已排除
            </div>
          </div>

          <div className="cper-card">
            <div className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
              本機 WASM 範例通過題數（另列參考）
            </div>
            <div className="text-3xl font-extrabold mt-1">
              {localSamplePassCount} / {session.problemIds.length}
            </div>
            <div className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
              本機測試不等同於 UVa 隱藏測資評判
            </div>
          </div>

          <div className="cper-card space-y-2">
            <div className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
              延遲評測同步修正
            </div>
            {partition.uvaLink ? (
              <button
                type="button"
                disabled={syncingLate}
                onClick={() => void handleRefreshUvaForContest()}
                className="cper-btn text-xs w-full"
              >
                {syncingLate ? '同步中…' : `重新同步 ${partition.uvaLink.username} 評測紀錄`}
              </button>
            ) : (
              <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
                開賽時未綁定公開 UVa 帳號。
              </p>
            )}
            {syncFeedback && (
              <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
                {syncFeedback}
              </p>
            )}
          </div>
        </section>
      )}

      {/* Contest Problem Table */}
      <div className="cper-card divide-y" style={{ borderColor: 'var(--line)' }}>
        {session.problemIds.map((pid, idx) => {
          const p = problemsById[pid];
          const draft = session.drafts[pid];
          const edited = Boolean(draft && draft.source !== STARTER_CPP17);
          const evalRes = p ? evaluateProblemWindow(p) : { windowAc: false, label: '未知題目' };

          return (
            <div
              key={pid}
              className="py-3.5 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="cper-tag font-mono">P{idx + 1}</span>
                  <span className="font-bold text-base">
                    {p
                      ? `${p.mapping_status === 'exact' ? `UVa ${p.uva_number}` : `CPE (${p.listed_number})`} · ${p.title}`
                      : pid}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs" style={{ color: 'var(--muted)' }}>
                  <span>
                    本機狀態：
                    {draft?.samplePassed
                      ? 'Sample Passed（非正式 AC）'
                      : draft?.lastRunStatus
                        ? `已執行（${draft.lastRunStatus}）`
                        : edited
                          ? '已編輯草稿'
                          : '尚未作答'}
                  </span>
                  {ended && (
                    <span
                      style={{
                        color: evalRes.windowAc ? 'var(--ok-ink)' : 'var(--muted)',
                        fontWeight: evalRes.windowAc ? 700 : 500,
                      }}
                    >
                      UVa 紀錄：{evalRes.label}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={contestSessionHref(session.id, pid)}
                  className="cper-btn cper-btn-primary text-xs"
                >
                  {ended ? '檢視作答與題解' : '進入作答 →'}
                </Link>
                {ended && p && (
                  <Link
                    href={problemHref(p.id)}
                    className="cper-btn text-xs"
                  >
                    開啟一般工作區
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() =>
                    downloadDraft(`contest_P${idx + 1}.cpp`, draft?.source ?? STARTER_CPP17)
                  }
                  className="cper-btn text-xs"
                >
                  下載草稿 .cpp
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
