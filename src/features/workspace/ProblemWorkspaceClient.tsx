'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { ProblemLearningContent, ProblemRecord } from '@/features/catalog/types';
import { compareSampleOutput } from '@/features/runner/checker';
import { createBrowserCppRunner, type BrowserCppRunner } from '@/features/runner/client';
import type { CompilerProgress, RunResult, SampleCheckResult } from '@/features/runner/types';
import { getVerdictLabel, isValidSubmissionId } from '@/features/uva/uhunt';
import { useCper } from '@/features/progress/CperProvider';
import { renderSafeMarkdown } from '@/lib/markdown';
import { STARTER_CPP17, type SelfPracticeStatus } from '@/lib/storage/idb';
import { StatusBadge } from '@/components/StatusBadge';

const CppMonacoEditor = dynamic(
  () => import('./CppMonacoEditor').then((m) => m.CppMonacoEditor),
  {
    ssr: false,
    loading: () => (
      <div
        className="rounded-lg border p-3 font-mono text-xs"
        style={{
          minHeight: '390px',
          background: 'var(--code-bg)',
          color: 'var(--code-ink)',
          borderColor: 'var(--line)',
        }}
      >
        載入 Monaco C++17 編輯器中…
      </div>
    ),
  }
);

type LeftTab = 'statement' | 'hints' | 'solution' | 'note';
type MobilePane = 'problem' | 'code' | 'runner';

interface RemoteJudgeStatus {
  mode: 'disabled' | 'demo';
  linked: boolean;
  csrf: string;
  jobs: Array<{ id: string; problem: string; status: string; official: boolean }>;
  reason?: string;
}

export function ProblemWorkspaceClient({
  problem,
  content,
  prevProblemId,
  nextProblemId,
  contestSessionId,
}: {
  problem: ProblemRecord;
  content: ProblemLearningContent | null;
  prevProblemId: string | null;
  nextProblemId: string | null;
  contestSessionId?: string;
}) {
  const {
    theme,
    partition,
    notify,
    getProblemState,
    getWorkspace,
    updateWorkspace,
    resetWorkspaceCode,
    recordPracticeEvent,
    trackExactSubmission,
    getContest,
    getContestDraft,
    updateContestDraft,
    finishContest,
  } = useCper();

  const contestSession = contestSessionId ? getContest(contestSessionId) : undefined;
  const isContestActive = Boolean(
    contestSession && !contestSession.finishedAt && Date.now() < contestSession.endAt
  );
  const isContestMode = Boolean(contestSessionId && contestSession);

  const normalWs = getWorkspace(problem.id);
  const contestDraft = contestSessionId
    ? getContestDraft(contestSessionId, problem.id)
    : undefined;

  const currentSource = isContestMode ? (contestDraft?.source ?? STARTER_CPP17) : normalWs.source;
  const currentStdin = isContestMode ? (contestDraft?.stdin ?? '') : normalWs.stdin;
  const currentExpected = isContestMode
    ? (contestDraft?.expectedOutput ?? '')
    : normalWs.expectedOutput;

  const [leftTab, setLeftTab] = useState<LeftTab>('statement');
  const [mobilePane, setMobilePane] = useState<MobilePane>('problem');
  const [isDesktop, setIsDesktop] = useState<boolean>(true);
  const [splitPercent, setSplitPercent] = useState<number>(44);
  const [notePreview, setNotePreview] = useState<boolean>(false);
  const [confirmingReset, setConfirmingReset] = useState<boolean>(false);

  // Runner state
  const runnerRef = useRef<BrowserCppRunner | null>(null);
  const runAbortRef = useRef<AbortController | null>(null);
  const [compilerProgress, setCompilerProgress] = useState<CompilerProgress>({
    phase: 'idle',
    message: '尚未載入編譯器（點擊 Run 時自動於背景 Worker 載入並快取）',
  });
  const [isRunning, setIsRunning] = useState(false);
  const [runResult, setRunResult] = useState<RunResult | null>(null);
  const [sampleCheck, setSampleCheck] = useState<SampleCheckResult | null>(null);

  // Exact Submission ID tracking state (FR-REMOTE-03)
  const [sidInput, setSidInput] = useState('');
  const [trackingBusy, setTrackingBusy] = useState(false);
  const [trackingMessage, setTrackingMessage] = useState('尚未查詢指定 Submission ID。');
  const trackAbortRef = useRef<AbortController | null>(null);

  // Remote Judge status state (FR-EXT-01 / FR-REMOTE-01..02)
  const [remoteStatus, setRemoteStatus] = useState<RemoteJudgeStatus | null>(null);
  const [remoteMessage, setRemoteMessage] = useState<string>('正在檢查站內提交閘門狀態…');
  const [remoteBusy, setRemoteBusy] = useState(false);

  // Contest live countdown in workspace header
  const [contestRemainingSec, setContestRemainingSec] = useState<number | null>(null);

  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem('cper-split-pct'));
      if (Number.isFinite(saved) && saved >= 28 && saved <= 70) {
        setSplitPercent(saved);
      }
    } catch {
      // Ignore
    }
    const mq = window.matchMedia('(min-width: 1024px)');
    const syncLayout = () => setIsDesktop(mq.matches);
    syncLayout();
    mq.addEventListener('change', syncLayout);
    return () => mq.removeEventListener('change', syncLayout);
  }, []);

  useEffect(() => {
    runnerRef.current = createBrowserCppRunner();
    return () => {
      runAbortRef.current?.abort();
      trackAbortRef.current?.abort();
      runnerRef.current?.dispose();
    };
  }, []);

  // Contest countdown timer inside workspace
  useEffect(() => {
    if (!contestSession) {
      setContestRemainingSec(null);
      return;
    }
    const tick = () => {
      const cutoff = contestSession.finishedAt
        ? Math.min(contestSession.finishedAt, contestSession.endAt)
        : contestSession.endAt;
      const rem = Math.max(0, Math.ceil((cutoff - Date.now()) / 1000));
      setContestRemainingSec(rem);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [contestSession]);

  // Reset per-problem transient run output when switching problems
  useEffect(() => {
    setLeftTab('statement');
    setConfirmingReset(false);
    setRunResult(null);
    setSampleCheck(null);
    setSidInput('');
    setTrackingMessage('尚未查詢指定 Submission ID。');
  }, [problem.id]);

  // Load /api/remote/status
  const refreshRemoteStatus = useCallback(async () => {
    if (problem.mapping_status !== 'exact') return;
    try {
      const res = await fetch('/api/remote/status', { cache: 'no-store' });
      const data = (await res.json()) as RemoteJudgeStatus;
      setRemoteStatus(data);
      if (data.mode === 'demo') {
        setRemoteMessage(
          data.linked
            ? '本機合成測試帳號已連結（不會向 UVa 發送密碼或程式碼，結果不計為正式 AC）。'
            : '本機合成測試模式可用（僅測試站內工作流狀態機，非真實 UVa 提交）。'
        );
      } else {
        setRemoteMessage(
          data.reason ??
            '正式站內代理提交受 G6 授權門檻保護預設停用（不蒐集 UVa 密碼）；請使用上方一鍵複製並開啟 UVa 官方專屬提交頁。'
        );
      }
    } catch {
      setRemoteMessage('正式站內代理提交預設停用；請使用上方 UVa 官方專屬提交頁。');
    }
  }, [problem.mapping_status]);

  useEffect(() => {
    void refreshRemoteStatus();
  }, [refreshRemoteStatus]);

  const setSource = useCallback(
    (nextSource: string) => {
      if (isContestMode && contestSessionId) {
        updateContestDraft(contestSessionId, problem.id, { source: nextSource });
      } else {
        updateWorkspace(problem.id, { source: nextSource }, 'edit');
      }
    },
    [contestSessionId, isContestMode, problem.id, updateContestDraft, updateWorkspace]
  );

  const setStdin = useCallback(
    (nextStdin: string) => {
      if (isContestMode && contestSessionId) {
        updateContestDraft(contestSessionId, problem.id, { stdin: nextStdin });
      } else {
        updateWorkspace(problem.id, { stdin: nextStdin });
      }
    },
    [contestSessionId, isContestMode, problem.id, updateContestDraft, updateWorkspace]
  );

  const setExpected = useCallback(
    (nextExpected: string) => {
      if (isContestMode && contestSessionId) {
        updateContestDraft(contestSessionId, problem.id, { expectedOutput: nextExpected });
      } else {
        updateWorkspace(problem.id, { expectedOutput: nextExpected });
      }
    },
    [contestSessionId, isContestMode, problem.id, updateContestDraft, updateWorkspace]
  );

  const handleLoadSample = () => {
    const tc = content?.test_cases[0];
    if (!tc) return;
    setStdin(tc.input);
    setExpected(tc.expected_output);
    notify('已載入 CPER 自製範例測資');
  };

  const handleWarmupCompiler = async () => {
    if (!runnerRef.current || isRunning) return;
    await runnerRef.current.initialize((p) => setCompilerProgress(p));
  };

  const handleRun = useCallback(async () => {
    if (!runnerRef.current || isRunning) return;
    runAbortRef.current?.abort();
    const controller = new AbortController();
    runAbortRef.current = controller;

    setIsRunning(true);
    setRunResult(null);
    setSampleCheck(null);

    try {
      const res = await runnerRef.current.run(
        { source: currentSource, stdin: currentStdin, language: 'cpp17' },
        {
          signal: controller.signal,
          onProgress: (p) => setCompilerProgress(p),
        }
      );
      setRunResult(res);

      let passedSample = false;
      if (res.status === 'OK' && currentExpected.length > 0) {
        const checkerMode = content?.test_cases[0]?.checker ?? 'exact';
        const cmp = compareSampleOutput({
          actual: res.stdout,
          expected: currentExpected,
          checker: checkerMode,
          specialJudge: problem.special_judge,
        });
        setSampleCheck(cmp);
        passedSample = cmp.passed === true;
      }

      if (isContestMode && contestSessionId) {
        updateContestDraft(contestSessionId, problem.id, {
          lastRunStatus: res.status,
          samplePassed: passedSample,
        });
      } else {
        recordPracticeEvent(problem.id, passedSample ? 'sample_pass' : 'run');
      }
    } finally {
      setIsRunning(false);
    }
  }, [
    content?.test_cases,
    contestSessionId,
    currentExpected,
    currentSource,
    currentStdin,
    isContestMode,
    isRunning,
    problem.id,
    problem.special_judge,
    recordPracticeEvent,
    updateContestDraft,
  ]);

  const handleCancelRun = () => {
    runAbortRef.current?.abort();
  };

  const copyCodeToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(currentSource);
      notify('已複製 C++17 程式碼至剪貼簿');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = currentSource;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      notify('已複製 C++17 程式碼');
    }
  };

  const downloadFile = (filename: string, text: string) => {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 500);
  };

  const handleCopyAndOpenUva = async (targetUrl: string) => {
    await copyCodeToClipboard();
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
  };

  // Bounded polling for exact Submission ID (max 4 polls, 5s apart)
  const handleTrackSid = async () => {
    const trimmed = sidInput.trim();
    if (!isValidSubmissionId(trimmed)) {
      setTrackingMessage('請輸入有效的正整數 Submission ID（1–16 位數字）。');
      return;
    }
    if (!partition.uvaLink) {
      setTrackingMessage('請先至「個人設定」連結公開 UVa username。');
      return;
    }

    trackAbortRef.current?.abort();
    const controller = new AbortController();
    trackAbortRef.current = controller;
    const sid = Number(trimmed);
    const startUid = partition.uvaLink.uid;

    setTrackingBusy(true);
    setTrackingMessage(`正在向 uHunt 查詢指定提交 #${sid}…`);

    try {
      for (let attempt = 0; attempt < 4; attempt++) {
        if (controller.signal.aborted) return;
        const r = await trackExactSubmission({
          problem,
          sid,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        if (r.state === 'not_found') {
          setTrackingMessage(
            `尚未在 uHunt 找到提交 #${sid}（可能尚未同步至 uHunt，或該 ID 不屬於帳號 ${partition.uvaLink.username} 與 UVa ${problem.uva_number}）。`
          );
        } else if (r.state === 'unknown') {
          setTrackingMessage(
            `收到未知評測代碼（verdict=${r.verdictId}），依規格保留 unknown 狀態且不計入 AC。`
          );
          break;
        } else {
          setTrackingMessage(
            `#${r.sid} · ${r.label}（${r.runtimeMs} ms）· uHunt 公開匯入紀錄`
          );
          if (r.state === 'final') break;
        }

        if (attempt < 3) {
          await new Promise<void>((resolve) => {
            const t = setTimeout(resolve, 5000);
            controller.signal.addEventListener(
              'abort',
              () => {
                clearTimeout(t);
                resolve();
              },
              { once: true }
            );
          });
          if (partition.uvaLink?.uid !== startUid) break;
        } else {
          setTrackingMessage((prev) => `${prev}；已完成 4 次輪詢上限，可稍後手動重試。`);
        }
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setTrackingMessage(
          `查詢失敗：${err instanceof Error ? err.message : String(err)}。既有紀錄已保留，絕不以其他提交替代。`
        );
      }
    } finally {
      setTrackingBusy(false);
    }
  };

  // Drag splitter on desktop
  const containerRef = useRef<HTMLDivElement | null>(null);
  const startDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    const onMove = (ev: MouseEvent) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const pct = Math.min(70, Math.max(28, ((ev.clientX - rect.left) / rect.width) * 100));
      setSplitPercent(Math.round(pct));
      try {
        localStorage.setItem('cper-split-pct', String(Math.round(pct)));
      } catch {
        // Ignore
      }
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Remote Judge synthetic demo handlers (active only when CPER_REMOTE_JUDGE_MODE=demo_loopback)
  const callRemoteApi = async (path: string, body?: Record<string, unknown>) => {
    const res = await fetch(`/api/remote/${path}`, {
      method: body ? 'POST' : 'GET',
      credentials: 'same-origin',
      headers: body
        ? {
            'Content-Type': 'application/json',
            'X-CPER-CSRF': remoteStatus?.csrf ?? '',
          }
        : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = (await res.json()) as Record<string, unknown>;
    if (!res.ok) throw new Error(String(j.error ?? `HTTP ${res.status}`));
    return j;
  };

  const handleRemoteDemoSubmit = async () => {
    if (!remoteStatus?.linked || remoteBusy || !problem.uva_number) return;
    setRemoteBusy(true);
    try {
      const created = await callRemoteApi('submit', {
        problem: String(problem.uva_number),
        source: currentSource,
        language: 'cpp11',
      });
      setRemoteMessage(`已建立本機合成測試工作 ${String(created.id)}（非真實 UVa 提交）。`);
      await refreshRemoteStatus();
      for (let i = 0; i < 4; i++) {
        await new Promise((r) => setTimeout(r, 900));
        const st = await callRemoteApi(`submissions/${encodeURIComponent(String(created.id))}`);
        await refreshRemoteStatus();
        if (st.status === 'DEMO_COMPLETE') break;
      }
    } catch (err) {
      setRemoteMessage(err instanceof Error ? err.message : '本機測試請求失敗');
    } finally {
      setRemoteBusy(false);
    }
  };

  const problemSavedSubs = useMemo(
    () =>
      partition.uvaSubmissions
        .filter((s) => s.problemId === problem.id)
        .sort((a, b) => b.submissionId - a.submissionId)
        .slice(0, 6),
    [partition.uvaSubmissions, problem.id]
  );

  const formatClock = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
  };

  const renderLeftPanel = () => (
    <section className="cper-card space-y-4 h-full">
      {/* Problem Tabs (Hints, Solutions & Notes hidden during active mock contest per FR-EXAM-01) */}
      <div
        role="tablist"
        aria-label="題目與學習資源分頁"
        className="flex flex-wrap gap-1.5 border-b pb-2.5"
        style={{ borderColor: 'var(--line)' }}
      >
        {(
          [
            ['statement', '題目與規格'],
            ...(!isContestActive
              ? ([
                  ['hints', '階段提示'],
                  ['solution', '解法草稿'],
                  ['note', '個人筆記'],
                ] as const)
              : []),
          ] as ReadonlyArray<readonly [LeftTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={leftTab === key}
            onClick={() => setLeftTab(key)}
            className="px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer border-0"
            style={{
              background: leftTab === key ? 'var(--accent-soft)' : 'transparent',
              color: leftTab === key ? 'var(--accent)' : 'var(--muted)',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {leftTab === 'statement' || isContestActive ? (
        <div className="space-y-4 text-sm">
          {/* Tags & Official Links */}
          <div className="flex flex-wrap gap-1.5">
            {problem.difficulty && (
              <span className="cper-tag" title={problem.difficulty_source ?? ''}>
                難度 {problem.difficulty}
              </span>
            )}
            {problem.official_tags.map((t) => (
              <span key={t} className="cper-tag">
                官方分類：{t}
              </span>
            ))}
            {problem.custom_tags.map((t) => (
              <span key={t} className="cper-tag cper-tag-subtle">
                補充：{t}
              </span>
            ))}
            {problem.special_judge && (
              <span className="cper-tag cper-tag-subtle">UVa Special Judge</span>
            )}
          </div>

          <div className="cper-notice space-y-2">
            <div className="font-bold text-xs uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
              官方原題入口（未轉載受著作權保護之原文）
            </div>
            <div className="flex flex-wrap gap-2">
              {problem.mapping_status === 'exact' ? (
                <>
                  <a
                    href={problem.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="cper-btn cper-btn-primary text-xs"
                  >
                    開啟 UVa {problem.uva_number} 題目頁 ↗
                  </a>
                  <a
                    href={problem.pdf_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="cper-btn text-xs"
                  >
                    開啟 UVa 英文題目 PDF ↗
                  </a>
                  {problem.video_url && !isContestActive && (
                    <a
                      href={problem.video_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="cper-btn text-xs"
                    >
                      CPE 官方解答影片 ↗
                    </a>
                  )}
                </>
              ) : (
                <a
                  href={problem.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="cper-btn cper-btn-primary text-xs"
                >
                  開啟 CPE 官方場次考題頁 ↗
                </a>
              )}
            </div>
          </div>

          {/* Original Chinese Summary & Custom Verified Sample (hidden or shown clearly as draft) */}
          {content && !isContestActive ? (
            <div className="space-y-3">
              <div className="cper-notice cper-notice-warn text-xs">
                <strong>AI 離線原創摘要草稿（待人工審查 · 非官方原文）：</strong>
                自製測資已通過 <code>clang++ -std=c++17</code> 獨立參考解交叉驗證。
              </div>

              <div>
                <h2 className="text-base font-bold mb-1">中文題意重點</h2>
                <p className="m-0">{content.summary}</p>
              </div>

              <div>
                <h3 className="text-sm font-bold mb-1">輸入／輸出規格摘要</h3>
                <p className="m-0 text-xs" style={{ color: 'var(--muted)' }}>
                  {content.io_spec}
                </p>
              </div>

              {content.test_cases.map((tc, idx) => (
                <div key={idx} className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold m-0">
                      {tc.origin} #{idx + 1}
                    </h3>
                    <button
                      type="button"
                      onClick={handleLoadSample}
                      className="cper-btn text-xs py-1 px-2.5"
                    >
                      填入右側測試區 →
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <div className="text-xs font-semibold mb-1" style={{ color: 'var(--muted)' }}>
                        範例輸入 (stdin)
                      </div>
                      <pre className="cper-codebox m-0 text-xs">{tc.input}</pre>
                    </div>
                    <div>
                      <div className="text-xs font-semibold mb-1" style={{ color: 'var(--muted)' }}>
                        預期輸出 (stdout)
                      </div>
                      <pre className="cper-codebox m-0 text-xs">{tc.expected_output}</pre>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : isContestActive ? (
            <div className="cper-notice text-xs">
              模擬考進行期間預設隱藏中文題意摘要、階段提示、題解與既有評測結果，請點擊上方官方連結閱讀英文原題作答。
            </div>
          ) : (
            <div className="text-xs" style={{ color: 'var(--muted)' }}>
              此題尚未收錄離線中文摘要草稿；請透過上方官方連結閱讀英文原題，並於右側編輯器撰寫與執行自訂測資。
            </div>
          )}

          {/* Exam Appearance History */}
          {!isContestActive && (
            <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--line)' }}>
              <h3 className="text-sm font-bold m-0">
                歷屆 CPE 出題紀錄（共 {problem.frequency} 次）
              </h3>
              {problem.exam_dates.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {problem.exam_dates.map((date) => (
                    <Link key={date} href={`/exams/${date}`} className="cper-tag text-xs">
                      {date} CPE
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
                  此題屬於官方選集題，於 2010–2026 已舉辦之 64 場中尚未出現在正題清單。
                </p>
              )}
            </div>
          )}
        </div>
      ) : leftTab === 'hints' ? (
        <div className="space-y-3 text-sm">
          {content ? (
            <>
              <div className="cper-notice cper-notice-warn text-xs">
                離線原創階段提示草稿（待人工審查），點擊展開逐層提示：
              </div>
              {content.hints.map((hint, idx) => (
                <details
                  key={idx}
                  className="rounded-lg border p-3"
                  style={{ borderColor: 'var(--line)' }}
                >
                  <summary className="font-bold cursor-pointer">階段提示 {idx + 1}</summary>
                  <p className="mt-2 mb-0 text-sm">{hint}</p>
                </details>
              ))}
            </>
          ) : (
            <p className="text-sm" style={{ color: 'var(--muted)' }}>
              此題尚未建立階段提示草稿。
            </p>
          )}
        </div>
      ) : leftTab === 'solution' ? (
        <div className="space-y-3 text-sm">
          {content ? (
            <>
              <div className="cper-notice cper-notice-warn text-xs">
                <strong>待人工審查草稿（非正式題解）：</strong>{' '}
                <code>review_status: {content.review_status}</code>。僅供思路核對參考。
              </div>
              <h3 className="text-base font-bold m-0">解法思路</h3>
              <p className="m-0">{content.solution}</p>
              <p className="text-xs font-semibold m-0" style={{ color: 'var(--muted)' }}>
                複雜度分析：{content.complexity}
              </p>
            </>
          ) : (
            <p className="text-sm" style={{ color: 'var(--muted)' }}>
              此題尚未收錄離線解法草稿。
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label htmlFor="personal-note-input" className="text-sm font-bold">
              個人解題筆記（支援安全 Markdown）
            </label>
            <button
              type="button"
              onClick={() => setNotePreview((v) => !v)}
              className="cper-btn text-xs py-1 px-2.5"
            >
              {notePreview ? '切換編輯' : '預覽 Markdown'}
            </button>
          </div>

          {notePreview ? (
            <div
              className="md-preview rounded-lg border p-3.5 text-sm min-h-[220px]"
              style={{ borderColor: 'var(--line)', background: 'var(--bg-subtle)' }}
              dangerouslySetInnerHTML={{ __html: renderSafeMarkdown(normalWs.note) }}
            />
          ) : (
            <textarea
              id="personal-note-input"
              rows={10}
              placeholder="記錄解題關鍵、易錯邊界或複雜度（支援 # 標題、**粗體**、`程式碼` 與 - 清單）…"
              value={normalWs.note}
              onChange={(e) => updateWorkspace(problem.id, { note: e.target.value })}
              className="cper-input w-full text-sm"
            />
          )}
          <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
            自動保存於本機 IndexedDB 分區；登入會員後支援跨裝置版本同步。
          </p>
        </div>
      )}
    </section>
  );

  const renderEditorBlock = () => (
    <div className="cper-card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono font-bold text-sm">C++17 (Clang WASM)</span>
          <span className="text-xs" style={{ color: 'var(--muted)' }}>
            支援標準 STL 與 <code>&lt;bits/stdc++.h&gt;</code>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {compilerProgress.phase === 'idle' && (
            <button
              type="button"
              onClick={() => void handleWarmupCompiler()}
              className="cper-btn text-xs py-1 px-2.5"
            >
              預載編譯器
            </button>
          )}

          {!confirmingReset ? (
            <button
              type="button"
              onClick={() => setConfirmingReset(true)}
              className="cper-btn text-xs py-1 px-2.5"
            >
              重設樣板
            </button>
          ) : (
            <span className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  if (isContestMode && contestSessionId) {
                    updateContestDraft(contestSessionId, problem.id, { source: STARTER_CPP17 });
                    notify('已重設此題模擬考草稿');
                  } else {
                    resetWorkspaceCode(problem.id);
                  }
                  setConfirmingReset(false);
                }}
                className="cper-btn cper-btn-danger text-xs py-1 px-2.5"
              >
                確認重設
              </button>
              <button
                type="button"
                onClick={() => setConfirmingReset(false)}
                className="cper-btn text-xs py-1 px-2"
              >
                取消
              </button>
            </span>
          )}

          <button
            type="button"
            onClick={() => void copyCodeToClipboard()}
            className="cper-btn text-xs py-1 px-2.5"
          >
            複製程式
          </button>

          <button
            type="button"
            onClick={() =>
              downloadFile(
                problem.uva_number ? `uva${problem.uva_number}.cpp` : 'main.cpp',
                currentSource
              )
            }
            className="cper-btn text-xs py-1 px-2.5"
          >
            下載 .cpp
          </button>
        </div>
      </div>

      <CppMonacoEditor
        value={currentSource}
        onChange={setSource}
        onRunShortcut={() => void handleRun()}
        theme={theme}
        height="390px"
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span style={{ color: 'var(--muted)' }}>
          {isContestMode
            ? '模擬考獨立草稿 · 自動保存於本機（重新整理不遺失）'
            : '已啟用 1 秒內自動寫入與離頁保護 · 登出時自動清除私有會員快取'}
        </span>

        {!isContestMode && (
          <label className="inline-flex items-center gap-1.5 font-semibold">
            <span>本機標記：</span>
            <select
              aria-label="本機練習狀態"
              value={normalWs.selfStatus}
              onChange={(e) => {
                const st = e.target.value as SelfPracticeStatus;
                updateWorkspace(
                  problem.id,
                  { selfStatus: st },
                  st === 'done' ? 'self_complete' : undefined
                );
                notify('已更新本機自我練習標記（不計入 UVa 正式 AC）');
              }}
              className="cper-input py-1 px-2 text-xs"
            >
              <option value="new">未練習</option>
              <option value="doing">練習中</option>
              <option value="done">本機標記完成</option>
            </select>
          </label>
        )}
      </div>
    </div>
  );

  const renderRunnerAndSubmitBlock = () => (
    <div className="cper-card space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold m-0">本機 WASM C++17 測資執行與比對</h2>
        <div className="flex items-center gap-2">
          {content && !isContestActive && (
            <button
              type="button"
              onClick={handleLoadSample}
              className="cper-btn text-xs py-1 px-2.5"
            >
              載入自製範例
            </button>
          )}
          <button
            type="button"
            onClick={() => downloadFile('input.txt', currentStdin)}
            className="cper-btn text-xs py-1 px-2.5"
          >
            下載測資
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="workspace-stdin" className="block text-xs font-bold mb-1">
            自訂輸入 stdin（上限 64 KiB）
          </label>
          <textarea
            id="workspace-stdin"
            rows={4}
            placeholder="輸入測試資料…"
            value={currentStdin}
            onChange={(e) => setStdin(e.target.value)}
            className="cper-input w-full font-mono text-xs"
          />
        </div>
        <div>
          <label htmlFor="workspace-expected" className="block text-xs font-bold mb-1">
            預期輸出（選填 · 僅正規化 CRLF）
          </label>
          <textarea
            id="workspace-expected"
            rows={4}
            placeholder="填入預期輸出即可自動比對 Sample Passed / Failed…"
            value={currentExpected}
            onChange={(e) => setExpected(e.target.value)}
            className="cper-input w-full font-mono text-xs"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          data-testid="run-cpp-btn"
          disabled={isRunning}
          onClick={() => void handleRun()}
          className="cper-btn cper-btn-primary text-sm px-4 py-2"
        >
          {isRunning ? '編譯／執行中…' : '▷ Run C++17 (⌘/Ctrl+Enter)'}
        </button>

        {isRunning && (
          <button
            type="button"
            data-testid="cancel-cpp-btn"
            onClick={handleCancelRun}
            className="cper-btn cper-btn-danger text-sm px-3 py-2"
          >
            ✕ 取消執行
          </button>
        )}

        <span className="text-xs" style={{ color: 'var(--muted)' }}>
          {compilerProgress.message}
        </span>
      </div>

      {compilerProgress.phase === 'downloading' && typeof compilerProgress.percent === 'number' && (
        <div
          className="h-2 rounded-full overflow-hidden"
          style={{ background: 'var(--bg-subtle)' }}
          aria-label={`編譯器載入進度 ${compilerProgress.percent}%`}
        >
          <div
            className="h-full transition-all"
            style={{ width: `${compilerProgress.percent}%`, background: '#076e60' }}
          />
        </div>
      )}

      {/* Execution Result Display */}
      {runResult && (
        <div
          data-testid="run-result-panel"
          className={`cper-notice space-y-2 ${
            runResult.status === 'OK'
              ? 'cper-notice-ok'
              : runResult.status === 'CANCELLED'
                ? 'cper-notice-warn'
                : 'cper-notice-err'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="text-sm">本機執行狀態：{runResult.status}</strong>
              {sampleCheck && (
                <span
                  data-testid="sample-verdict-badge"
                  className="px-2.5 py-0.5 rounded-full text-xs font-extrabold border"
                  style={{
                    background:
                      sampleCheck.verdict === 'Sample Passed'
                        ? 'var(--ok-bg)'
                        : sampleCheck.verdict === 'Special Judge'
                          ? 'var(--warn-bg)'
                          : 'var(--err-bg)',
                    color:
                      sampleCheck.verdict === 'Sample Passed'
                        ? 'var(--ok-ink)'
                        : sampleCheck.verdict === 'Special Judge'
                          ? 'var(--warn-ink)'
                          : 'var(--err-ink)',
                  }}
                >
                  {sampleCheck.verdict}
                </span>
              )}
            </div>
            <span className="text-xs font-mono">
              {runResult.compileElapsedMs !== undefined
                ? `編譯 ${runResult.compileElapsedMs} ms · `
                : ''}
              執行 {runResult.elapsedMs} ms（本機 WASM 參考耗時，非 UVa 時間）
            </span>
          </div>

          {sampleCheck && <div className="text-xs">{sampleCheck.note}</div>}

          {runResult.compileOutput && (
            <div>
              <div className="text-xs font-bold mb-1">編譯器訊息（Clang C++17）：</div>
              <pre className="cper-codebox m-0 text-xs">{runResult.compileOutput}</pre>
            </div>
          )}

          {runResult.status !== 'CE' && (
            <div>
              <div className="text-xs font-bold mb-1">標準輸出 (stdout)：</div>
              <pre data-testid="run-stdout" className="cper-codebox m-0 text-xs">
                {runResult.stdout || '（無輸出）'}
              </pre>
            </div>
          )}

          {runResult.stderr && (
            <div>
              <div className="text-xs font-bold mb-1">標準錯誤 / 資源診斷 (stderr)：</div>
              <pre className="cper-codebox m-0 text-xs">{runResult.stderr}</pre>
            </div>
          )}

          {runResult.status === 'UNAVAILABLE' && (
            <div className="text-xs">
              本機備援指引：點擊上方「下載 .cpp」後，於終端機執行{' '}
              <code>g++ -std=c++17 -O2 main.cpp -o main &amp;&amp; ./main &lt; input.txt</code>。
            </div>
          )}
        </div>
      )}

      {/* Official UVa Submission Entry (FR-UVA-01) */}
      <div className="pt-3 border-t space-y-2.5" style={{ borderColor: 'var(--line)' }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold m-0">正式評測入口（UVa Online Judge）</h3>
            <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
              {problem.mapping_status === 'exact'
                ? `UVa 題號：${problem.uva_number}（內部 problemid=${problem.uva_pid}）· 自動複製程式碼並開啟官方提交頁`
                : '此題為 CPE 變體題，無對應 UVa 公開提交頁，不計入 UVa AC'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {problem.mapping_status === 'exact' && problem.submit_url ? (
            <>
              <button
                type="button"
                onClick={() => void handleCopyAndOpenUva(problem.submit_url!)}
                className="cper-btn cper-btn-primary text-xs"
              >
                複製程式碼並開啟 UVa {problem.uva_number} 專屬提交頁 ↗
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleCopyAndOpenUva(
                    'https://onlinejudge.org/index.php?option=com_onlinejudge&Itemid=25'
                  )
                }
                className="cper-btn text-xs"
              >
                複製並開啟 UVa Quick Submit ↗
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void handleCopyAndOpenUva(problem.source_url)}
              className="cper-btn text-xs"
            >
              複製程式碼並查看 CPE 官方頁面 ↗
            </button>
          )}
        </div>
      </div>

      {/* Exact Submission ID Tracker (FR-REMOTE-03) */}
      {problem.mapping_status === 'exact' && !isContestActive && (
        <div className="pt-3 border-t space-y-2.5" style={{ borderColor: 'var(--line)' }}>
          <h3 className="text-sm font-bold m-0">UVa 正式評測精確追蹤（Submission ID）</h3>
          <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
            於 UVa 完成手動提交後，輸入 My Submissions 顯示的 Submission ID；CPER 嚴格核對同一 UID、PID 與 SID（最多輪詢 4 次），絕不以鄰近提交冒充。
          </p>

          {partition.uvaLink ? (
            <div className="text-xs">
              目前連結公開帳號：<strong>{partition.uvaLink.username}</strong>（UID{' '}
              {partition.uvaLink.uid} · 公開紀錄關聯非身分驗證）
            </div>
          ) : (
            <div className="text-xs">
              <Link href="/profile">請先前往「個人設定」連結公開 UVa username →</Link>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              inputMode="numeric"
              maxLength={16}
              aria-label="UVa Submission ID"
              placeholder="輸入該次提交的 Submission ID"
              value={sidInput}
              onChange={(e) => setSidInput(e.target.value)}
              disabled={trackingBusy}
              className="cper-input text-xs w-56"
            />
            <button
              type="button"
              disabled={!partition.uvaLink || trackingBusy}
              onClick={() => void handleTrackSid()}
              className="cper-btn text-xs"
            >
              {trackingBusy ? '查詢中…' : '查詢指定評測'}
            </button>
          </div>

          <p role="status" className="text-xs m-0" style={{ color: 'var(--muted)' }}>
            {trackingMessage}
          </p>

          {problemSavedSubs.length > 0 && (
            <div className="space-y-1">
              {problemSavedSubs.map((s) => (
                <div
                  key={s.submissionId}
                  className="text-xs px-2.5 py-1.5 rounded-md"
                  style={{ background: 'var(--bg-subtle)' }}
                >
                  #{s.submissionId} · <strong>{getVerdictLabel(s.verdictId)}</strong> ·{' '}
                  {s.runtimeMs} ms · {new Date(s.submittedAt).toLocaleString('zh-TW')} · uHunt 公開紀錄
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Station-in-Site Remote Judge Status Panel (FR-EXT-01, FR-REMOTE-01..02) */}
      {problem.mapping_status === 'exact' && !isContestActive && (
        <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--line)' }}>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold m-0">站內代理提交（Remote Judge · G6 狀態）</h3>
            <span className="cper-tag cper-tag-subtle text-[11px]">
              {remoteStatus?.mode === 'demo' ? '本機合成測試模式' : '正式代理預設停用'}
            </span>
          </div>
          <p role="status" className="text-xs m-0" style={{ color: 'var(--muted)' }}>
            {remoteMessage}
          </p>

          {remoteStatus?.mode === 'demo' && (
            <div className="flex flex-wrap items-center gap-2">
              {!remoteStatus.linked ? (
                <button
                  type="button"
                  onClick={async () => {
                    await callRemoteApi('link', { demo: true });
                    await refreshRemoteStatus();
                  }}
                  className="cper-btn text-xs"
                >
                  連結本機合成測試帳號
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={remoteBusy}
                    onClick={() => void handleRemoteDemoSubmit()}
                    className="cper-btn text-xs"
                  >
                    送出合成測試工作（非真實評測）
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await callRemoteApi('disconnect', {});
                      await refreshRemoteStatus();
                    }}
                    className="cper-btn text-xs"
                  >
                    解除測試連結
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-3">
      {/* Top Workspace Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {isContestMode && contestSession ? (
            <Link href={`/contest/${contestSession.id}`} className="cper-btn text-xs py-1 px-2.5">
              ← 返回模擬考總覽
            </Link>
          ) : (
            <Link href="/problems" className="cper-btn text-xs py-1 px-2.5">
              ← 返回題庫
            </Link>
          )}

          <h1 className="text-lg sm:text-xl font-extrabold m-0">
            {problem.mapping_status === 'exact'
              ? `UVa ${problem.uva_number}`
              : `CPE (${problem.listed_number})`}{' '}
            · {problem.title}
          </h1>

          {!isContestActive && <StatusBadge state={getProblemState(problem.id)} />}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isContestMode && contestSession && contestRemainingSec !== null && (
            <div className="flex items-center gap-2">
              <span
                data-testid="workspace-contest-clock"
                className="font-mono font-extrabold text-sm px-3 py-1 rounded-lg border"
                style={{
                  borderColor: 'var(--accent)',
                  background: 'var(--accent-soft)',
                  color: 'var(--accent)',
                }}
              >
                ⏱ 剩餘 {formatClock(contestRemainingSec)}
              </span>
              {isContestActive && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm('確定要提前結束本次模擬考嗎？')) {
                      finishContest(contestSession.id);
                    }
                  }}
                  className="cper-btn text-xs py-1 px-2.5"
                >
                  結束模擬考
                </button>
              )}
            </div>
          )}

          {!isContestMode && (
            <button
              type="button"
              onClick={() => {
                updateWorkspace(problem.id, { isBookmarked: !normalWs.isBookmarked });
                notify(normalWs.isBookmarked ? '已取消收藏' : '已加入收藏題目');
              }}
              className="cper-btn text-xs py-1 px-2.5"
            >
              {normalWs.isBookmarked ? '★ 已收藏' : '☆ 收藏'}
            </button>
          )}

          {prevProblemId && !isContestMode && (
            <Link
              href={`/problems/${encodeURIComponent(prevProblemId)}`}
              className="cper-btn text-xs py-1 px-2.5"
            >
              ← 上一題
            </Link>
          )}
          {nextProblemId && !isContestMode && (
            <Link
              href={`/problems/${encodeURIComponent(nextProblemId)}`}
              className="cper-btn text-xs py-1 px-2.5"
            >
              下一題 →
            </Link>
          )}
        </div>
      </div>

      {/* Contest Problem Switcher Bar */}
      {isContestMode && contestSession && (
        <div className="flex flex-wrap items-center gap-1.5">
          {contestSession.problemIds.map((pid, idx) => {
            const active = pid === problem.id;
            const d = contestSession.drafts[pid];
            return (
              <Link
                key={pid}
                href={`/contest/${contestSession.id}?problem=${encodeURIComponent(pid)}`}
                className="px-3 py-1 rounded-md text-xs font-bold border hover:no-underline"
                style={{
                  borderColor: active ? 'var(--accent)' : 'var(--line)',
                  background: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                  color: active ? 'var(--accent)' : 'var(--ink)',
                }}
              >
                P{idx + 1}
                {d?.samplePassed ? ' ✓' : d?.source && d.source !== STARTER_CPP17 ? ' •' : ''}
              </Link>
            );
          })}
        </div>
      )}

      {!isDesktop ? (
        <>
          <div
            role="tablist"
            aria-label="小螢幕工作區切換"
            className="flex gap-1.5 cper-card p-1.5"
          >
            {(
              [
                ['problem', '題目資訊'],
                ['code', 'C++17 程式'],
                ['runner', '測資與提交'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={mobilePane === key}
                onClick={() => setMobilePane(key)}
                className="flex-1 py-1.5 rounded-md text-xs font-bold border-0"
                style={{
                  background: mobilePane === key ? 'var(--accent-soft)' : 'transparent',
                  color: mobilePane === key ? 'var(--accent)' : 'var(--muted)',
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {mobilePane === 'problem' && renderLeftPanel()}
            {mobilePane === 'code' && renderEditorBlock()}
            {mobilePane === 'runner' && renderRunnerAndSubmitBlock()}
          </div>
        </>
      ) : (
        <div
          ref={containerRef}
          className="grid items-start"
          style={{
            gridTemplateColumns: `${splitPercent}% 10px minmax(0, 1fr)`,
          }}
        >
          <div className="min-w-0">{renderLeftPanel()}</div>

          <div
            role="separator"
            tabIndex={0}
            aria-label="調整左右工作區寬度"
            aria-orientation="vertical"
            aria-valuemin={28}
            aria-valuemax={70}
            aria-valuenow={splitPercent}
            onMouseDown={startDrag}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') setSplitPercent((p) => Math.max(28, p - 2));
              if (e.key === 'ArrowRight') setSplitPercent((p) => Math.min(70, p + 2));
            }}
            className="h-full min-h-[520px] flex items-center justify-center cursor-col-resize group select-none"
            title="拖曳或使用左右方向鍵調整寬度"
          >
            <span
              className="w-1 h-16 rounded-full transition-colors group-hover:bg-teal-600"
              style={{ background: 'var(--line)' }}
            />
          </div>

          <div className="min-w-0 space-y-3">
            {renderEditorBlock()}
            {renderRunnerAndSubmitBlock()}
          </div>
        </div>
      )}
    </div>
  );
}
