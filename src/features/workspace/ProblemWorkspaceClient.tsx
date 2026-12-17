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
import { reportTelemetryEvent } from '@/features/telemetry/client';
import { renderSafeMarkdown } from '@/lib/markdown';
import {
  STARTER_CPP17,
  type SelfPracticeStatus,
  type UvaSubmissionRecord,
} from '@/lib/storage/idb';
import { StatusBadge } from '@/components/StatusBadge';
import { apiUrl, contestSessionHref, IS_STATIC_EXPORT, problemHref } from '@/lib/paths';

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

type LeftTab = 'statement' | 'pdf' | 'hints' | 'solution' | 'note';
type MobilePane = 'problem' | 'code' | 'runner';

interface LiveUvaSubmissionState {
  sid: number;
  verdictId: number;
  verdictText: string;
  isPending: boolean;
  runtimeMs: number;
  languageText: string;
  compileError: string | null;
  pollCount: number;
  message: string;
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
    uvaDirect,
    notify,
    getProblemState,
    getWorkspace,
    updateWorkspace,
    resetWorkspaceCode,
    recordPracticeEvent,
    loginDirectUva,
    logoutDirectUva,
    syncDirectUva,
    upsertDirectSubmissionRecord,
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
  const [splitPercent, setSplitPercent] = useState<number>(46);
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

  // Direct In-Site UVa Login & Submission State
  const [uvaUserForm, setUvaUserForm] = useState('');
  const [uvaPassForm, setUvaPassForm] = useState('');
  const [uvaAuthBusy, setUvaAuthBusy] = useState(false);
  const [uvaAuthFeedback, setUvaAuthFeedback] = useState<string | null>(null);
  const [uvaLangId, setUvaLangId] = useState<string>('5'); // Default: C++11 5.3.0
  const [directSubmitting, setDirectSubmitting] = useState(false);
  const [liveSub, setLiveSub] = useState<LiveUvaSubmissionState | null>(null);
  const directPollAbortRef = useRef<AbortController | null>(null);

  // Manual Submission ID fallback state
  const [sidInput, setSidInput] = useState('');
  const [trackingBusy, setTrackingBusy] = useState(false);
  const [trackingMessage, setTrackingMessage] = useState('尚未查詢指定 Submission ID。');
  const trackAbortRef = useRef<AbortController | null>(null);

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
      directPollAbortRef.current?.abort();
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
    directPollAbortRef.current?.abort();
    setLeftTab('statement');
    setConfirmingReset(false);
    setRunResult(null);
    setSampleCheck(null);
    setLiveSub(null);
    setSidInput('');
    setTrackingMessage('尚未查詢指定 Submission ID。');
  }, [problem.id]);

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

      reportTelemetryEvent('wasm_run', problem.id);
      if (passedSample) {
        reportTelemetryEvent('sample_pass', problem.id);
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
      notify('已複製 C++ 程式碼至剪貼簿');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = currentSource;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      notify('已複製 C++ 程式碼');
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

  // Inline Direct UVa Login inside Workspace
  const handleInlineUvaLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uvaUserForm.trim() || !uvaPassForm) {
      setUvaAuthFeedback('請輸入您的 UVa 帳號與密碼。');
      return;
    }
    setUvaAuthBusy(true);
    setUvaAuthFeedback('正在連線至 onlinejudge.org 登入並同步紀錄…');
    const res = await loginDirectUva(uvaUserForm.trim(), uvaPassForm);
    setUvaPassForm('');
    setUvaAuthFeedback(res.ok ? null : res.message);
    setUvaAuthBusy(false);
  };

  // Poll UVa My Submissions for live verdict updates
  const pollSubmissionUntilFinal = useCallback(
    async (sid: number, uvaUid: number, username: string) => {
      directPollAbortRef.current?.abort();
      const controller = new AbortController();
      directPollAbortRef.current = controller;

      for (let attempt = 1; attempt <= 18; attempt++) {
        if (controller.signal.aborted) return;
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, attempt === 1 ? 1800 : 2500);
          controller.signal.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true }
          );
        });
        if (controller.signal.aborted) return;

        try {
          const res = await fetch(apiUrl(`/api/uva/direct/verdict?sid=${sid}`), {
            signal: controller.signal,
            cache: 'no-store',
          });
          const data = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            error?: string;
            found?: boolean;
            row?: {
              verdictId: number;
              verdictText: string;
              isPending: boolean;
              runtimeMs: number;
              languageText: string;
            };
            record?: UvaSubmissionRecord;
            compileError?: string | null;
          };

          if (!res.ok) {
            setLiveSub((prev) =>
              prev
                ? {
                    ...prev,
                    isPending: false,
                    message: data.error ?? `查詢失敗（HTTP ${res.status}）`,
                  }
                : null
            );
            return;
          }

          if (!data.found || !data.row) {
            setLiveSub((prev) =>
              prev
                ? {
                    ...prev,
                    pollCount: attempt,
                    message: `已送交 #${sid}，等待出現於 UVa My Submissions（第 ${attempt} 次查詢）…`,
                  }
                : null
            );
            continue;
          }

          if (data.record) {
            upsertDirectSubmissionRecord(
              { ...data.record, problemId: problem.id },
              { username, uid: uvaUid }
            );
          }

          const { verdictId, verdictText, isPending, runtimeMs, languageText } = data.row;
          setLiveSub({
            sid,
            verdictId,
            verdictText: verdictText || getVerdictLabel(verdictId),
            isPending,
            runtimeMs,
            languageText,
            compileError: data.compileError ?? null,
            pollCount: attempt,
            message: isPending
              ? `UVa 判題進行中：${verdictText || 'In judge queue'}（第 ${attempt} 次自動更新）…`
              : verdictId === 90
                ? `恭喜通過！UVa 正式判定 Accepted（耗時 ${(runtimeMs / 1000).toFixed(3)} s）`
                : `UVa 判題完成：${verdictText || getVerdictLabel(verdictId)}`,
          });

          if (!isPending) {
            if (verdictId === 90) {
              reportTelemetryEvent('uva_ac', problem.id);
              notify(`🎉 UVa ${problem.uva_number} Accepted!`);
            } else {
              notify(`UVa 判題結果：${verdictText}`);
            }
            return;
          }
        } catch {
          if (controller.signal.aborted) return;
        }
      }

      setLiveSub((prev) =>
        prev && prev.isPending
          ? {
              ...prev,
              isPending: false,
              message: `UVa 評測佇列較忙碌（#${sid} 仍在排隊），可點擊下方「重新整理此筆判題狀態」繼續查詢。`,
            }
          : prev
      );
    },
    [notify, problem.id, problem.uva_number, upsertDirectSubmissionRecord]
  );

  // Direct One-Click Submit to UVa!
  const handleDirectSubmitToUva = async () => {
    if (
      directSubmitting ||
      problem.mapping_status !== 'exact' ||
      !problem.uva_number ||
      !problem.uva_pid
    ) {
      return;
    }
    if (!currentSource.trim()) {
      notify('程式碼不可為空白');
      return;
    }

    setDirectSubmitting(true);
    setLiveSub({
      sid: 0,
      verdictId: 20,
      verdictText: 'Submitting…',
      isPending: true,
      runtimeMs: 0,
      languageText: 'C++11',
      compileError: null,
      pollCount: 0,
      message: `正在將程式碼直接送交至 UVa ${problem.uva_number}…`,
    });

    try {
      const res = await fetch(apiUrl('/api/uva/direct/submit'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uvaNumber: problem.uva_number,
          uvaPid: problem.uva_pid,
          source: currentSource,
          languageId: uvaLangId,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        submissionId?: number;
        uvaUid?: number;
        uvaPid?: number;
        username?: string;
        message?: string;
      };

      if (!res.ok || !payload.ok || !payload.submissionId || !payload.uvaUid) {
        setLiveSub({
          sid: 0,
          verdictId: 10,
          verdictText: 'Submit Failed',
          isPending: false,
          runtimeMs: 0,
          languageText: '',
          compileError: null,
          pollCount: 0,
          message: payload.error ?? `送交失敗（HTTP ${res.status}）`,
        });
        return;
      }

      const sid = payload.submissionId;
      const uid = payload.uvaUid;
      const uname = payload.username ?? uvaDirect.username ?? 'uva_user';

      upsertDirectSubmissionRecord(
        {
          submissionId: sid,
          uvaUid: uid,
          uvaPid: problem.uva_pid,
          problemId: problem.id,
          verdictId: 20,
          runtimeMs: 0,
          submittedAt: Date.now(),
          languageId: Number(uvaLangId),
          source: 'uva-direct',
        },
        { username: uname, uid }
      );

      setLiveSub({
        sid,
        verdictId: 20,
        verdictText: 'In judge queue',
        isPending: true,
        runtimeMs: 0,
        languageText: uvaLangId === '5' ? 'C++11' : '',
        compileError: null,
        pollCount: 0,
        message: `已成功送達 UVa（Submission #${sid}），正在自動輪詢判題結果…`,
      });
      notify(`已送交 UVa #${sid}，等待判題中…`);
      reportTelemetryEvent('uva_submit', problem.id);

      void pollSubmissionUntilFinal(sid, uid, uname);
    } catch (err) {
      setLiveSub({
        sid: 0,
        verdictId: 10,
        verdictText: 'Network Error',
        isPending: false,
        runtimeMs: 0,
        languageText: '',
        compileError: null,
        pollCount: 0,
        message: err instanceof Error ? err.message : '網路連線失敗',
      });
    } finally {
      setDirectSubmitting(false);
    }
  };

  // Manual Submission ID fallback via uHunt
  const handleTrackSid = async () => {
    const trimmed = sidInput.trim();
    if (!isValidSubmissionId(trimmed)) {
      setTrackingMessage('請輸入有效的正整數 Submission ID（1–16 位數字）。');
      return;
    }

    // Prefer direct UVa polling if user is logged into UVa directly!
    if (uvaDirect.connected && uvaDirect.uvaUid && uvaDirect.username) {
      const sid = Number(trimmed);
      setLiveSub({
        sid,
        verdictId: 20,
        verdictText: 'Checking…',
        isPending: true,
        runtimeMs: 0,
        languageText: '',
        compileError: null,
        pollCount: 0,
        message: `正在從 UVa My Submissions 查詢 #${sid}…`,
      });
      await pollSubmissionUntilFinal(sid, uvaDirect.uvaUid, uvaDirect.username);
      return;
    }

    if (!partition.uvaLink) {
      setTrackingMessage('請先登入上方 UVa 帳號，或至設定頁連結公開 UVa username。');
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
          setTrackingMessage(`尚未找到提交 #${sid}。`);
        } else if (r.state === 'unknown') {
          setTrackingMessage(`未知評測代碼（verdict=${r.verdictId}）。`);
          break;
        } else {
          setTrackingMessage(`#${r.sid} · ${r.label}（${r.runtimeMs} ms）`);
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
        }
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setTrackingMessage(`查詢失敗：${err instanceof Error ? err.message : String(err)}`);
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

  const hasInlinePdf = problem.mapping_status === 'exact' && Boolean(problem.pdf_url);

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
            ...(hasInlinePdf ? ([['pdf', '📄 原題 PDF 站內閱讀']] as const) : []),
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

      {leftTab === 'pdf' && hasInlinePdf ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span style={{ color: 'var(--muted)' }}>
              直接內嵌自 UVa 官方題庫（免跳出視窗）
            </span>
            <a
              href={problem.pdf_url}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold"
            >
              於新分頁放大開啟 PDF ↗
            </a>
          </div>
          <iframe
            src={
              IS_STATIC_EXPORT
                ? problem.pdf_url
                : apiUrl(`/api/uva/pdf/${encodeURIComponent(problem.id)}`)
            }
            title={`UVa ${problem.uva_number} 英文原題 PDF`}
            className="w-full rounded-lg border"
            style={{ height: '740px', borderColor: 'var(--line)', background: '#fff' }}
          />
        </div>
      ) : leftTab === 'statement' || isContestActive ? (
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
              站內閱讀原題與官方資源（免頻繁切換視窗）
            </div>
            <div className="flex flex-wrap gap-2">
              {problem.mapping_status === 'exact' ? (
                <>
                  {hasInlinePdf && (
                    <button
                      type="button"
                      onClick={() => setLeftTab('pdf')}
                      className="cper-btn cper-btn-primary text-xs"
                    >
                      📄 站內直接展開 UVa {problem.uva_number} 英文原題 PDF
                    </button>
                  )}
                  <a
                    href={problem.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="cper-btn text-xs"
                  >
                    UVa 題目原頁 ↗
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

          {/* Original Chinese Summary & Custom Verified Sample */}
          {content && !isContestActive ? (
            <div className="space-y-3">
              <div className="cper-notice cper-notice-warn text-xs">
                <strong>中文導讀與練習測資說明：</strong>
                以下中文題意重點與自編測資為練習輔助草稿（待人工複核，非官方考題原文）；完整英文題敘請點擊上方「📄 原題 PDF 站內閱讀」。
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
              模擬考進行期間預設隱藏中文題意摘要、階段提示與題解；請點擊上方「📄 原題 PDF 站內閱讀」直接在站內閱讀英文原題作答。
            </div>
          ) : (
            <div className="text-xs" style={{ color: 'var(--muted)' }}>
              請點擊上方「📄 站內直接展開 UVa {problem.uva_number} 英文原題 PDF」閱讀完整題敘與範例測資，於右側編輯器編譯測試後前往 UVa 官方提交頁送出評測。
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
                <strong>待人工複核草稿（非官方正式題解）：</strong>以下思路與複雜度整理僅供練習後核對參考。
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
            自動保存於此瀏覽器的本機儲存空間（IndexedDB），可隨時於個人設定頁匯出 JSON 備份。
          </p>
        </div>
      )}
    </section>
  );

  const renderEditorBlock = () => (
    <div className="cper-card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono font-bold text-sm">C++17 編輯器 (Clang WebAssembly)</span>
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
            ? '模擬考獨立草稿 · 自動保存於此瀏覽器（重新整理不遺失）'
            : '已啟用瀏覽器本機自動儲存（重新整理不遺失）'}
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
        <h2 className="text-base font-bold m-0">1. 本機 WASM C++17 測資執行與比對</h2>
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
            placeholder="貼上範例輸入或自訂測試資料…"
            value={currentStdin}
            onChange={(e) => setStdin(e.target.value)}
            className="cper-input w-full font-mono text-xs"
          />
        </div>
        <div>
          <label htmlFor="workspace-expected" className="block text-xs font-bold mb-1">
            預期輸出（選填 · 自動比對 Sample Passed / Failed）
          </label>
          <textarea
            id="workspace-expected"
            rows={4}
            placeholder="填入預期輸出即可自動逐字元比對…"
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
          {isRunning ? '編譯／執行中…' : '▷ Run C++17 測試 (⌘/Ctrl+Enter)'}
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

      {/* Local Execution Result Display */}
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
              執行 {runResult.elapsedMs} ms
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
        </div>
      )}

      {/* 2. Official UVa Submission & Public Verdict Tracking Block */}
      <div className="pt-4 border-t space-y-3" style={{ borderColor: 'var(--line)' }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold m-0">
              {uvaDirect.enabled
                ? '2. UVa Online Judge 站內提交與即時判題'
                : '2. 前往 UVa Online Judge 官方提交'}
            </h2>
            <p className="text-xs m-0 mt-0.5" style={{ color: 'var(--muted)' }}>
              {problem.mapping_status === 'exact'
                ? uvaDirect.enabled
                  ? `對應 UVa ${problem.uva_number} · 登入個人 UVa 帳號即可在站內一鍵送交並即時查看 Accepted / Wrong Answer / Compile Error 結果`
                  : `對應 UVa ${problem.uva_number} · 一鍵複製目前程式碼並開啟已預填題號的 UVa 官方提交頁`
                : '此題為 CPE 獨立變體題，無對應公開 UVa 題號，不計入 UVa 正式 AC'}
            </p>
          </div>

          {uvaDirect.connected && (
            <span className="cper-tag text-xs">✓ UVa 已連線：{uvaDirect.username}</span>
          )}
        </div>

        {problem.mapping_status === 'exact' ? (
          uvaDirect.connected ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="UVa 提交語言"
                  value={uvaLangId}
                  onChange={(e) => setUvaLangId(e.target.value)}
                  disabled={directSubmitting}
                  className="cper-input text-xs py-2 px-2.5"
                >
                  {uvaDirect.languages.map((lang) => (
                    <option key={lang.id} value={lang.id}>
                      {lang.label}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  data-testid="direct-uva-submit-btn"
                  disabled={directSubmitting}
                  onClick={() => void handleDirectSubmitToUva()}
                  className="cper-btn cper-btn-primary text-sm px-4 py-2 font-extrabold"
                >
                  {directSubmitting
                    ? '正在送交至 UVa…'
                    : `🚀 一鍵送交至 UVa ${problem.uva_number}`}
                </button>

                <button
                  type="button"
                  onClick={() => void syncDirectUva()}
                  className="cper-btn text-xs py-2 px-2.5"
                >
                  ↻ 同步紀錄
                </button>

                <button
                  type="button"
                  onClick={() => void logoutDirectUva()}
                  className="cper-btn text-xs py-2 px-2.5"
                >
                  登出
                </button>
              </div>
            </div>
          ) : uvaDirect.enabled ? (
            <div className="space-y-2.5">
              <form
                onSubmit={handleInlineUvaLogin}
                className="rounded-lg border p-3 space-y-2.5"
                style={{ borderColor: 'var(--line)', background: 'var(--bg-subtle)' }}
              >
                <div className="text-xs font-bold">
                  登入個人 UVa Online Judge 帳號，於站內一鍵繳交並即時查看判題結果（連線狀態加密保存於您的瀏覽器 Cookie，伺服器不留存密碼）：
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    autoComplete="username"
                    placeholder="UVa Username 帳號"
                    value={uvaUserForm}
                    onChange={(e) => setUvaUserForm(e.target.value)}
                    disabled={uvaAuthBusy}
                    className="cper-input text-xs w-44"
                  />
                  <input
                    type="password"
                    autoComplete="current-password"
                    placeholder="UVa Password 密碼"
                    value={uvaPassForm}
                    onChange={(e) => setUvaPassForm(e.target.value)}
                    disabled={uvaAuthBusy}
                    className="cper-input text-xs w-44"
                  />
                  <button
                    type="submit"
                    data-testid="inline-uva-login-btn"
                    disabled={uvaAuthBusy}
                    className="cper-btn cper-btn-primary text-xs py-1.5 px-3"
                  >
                    {uvaAuthBusy ? '連線 UVa 中…' : '登入並啟用站內繳交'}
                  </button>
                </div>
                {uvaAuthFeedback && (
                  <div className="text-xs" style={{ color: 'var(--err-ink)' }}>
                    {uvaAuthFeedback}
                  </div>
                )}
              </form>

              {problem.submit_url && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="official-uva-submit-btn"
                    onClick={() => void handleCopyAndOpenUva(problem.submit_url!)}
                    className="cper-btn text-xs py-1.5 px-3"
                  >
                    📋 或複製程式碼並開啟 UVa {problem.uva_number} 官方提交頁 ↗
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-2">
                {problem.submit_url && (
                  <button
                    type="button"
                    data-testid="official-uva-submit-btn"
                    onClick={() => void handleCopyAndOpenUva(problem.submit_url!)}
                    className="cper-btn cper-btn-primary text-sm px-4 py-2 font-extrabold"
                  >
                    📋 複製程式碼並開啟 UVa {problem.uva_number} 官方提交頁 ↗
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyAndOpenUva(
                      'https://onlinejudge.org/index.php?option=com_onlinejudge&Itemid=25'
                    )
                  }
                  className="cper-btn text-xs py-2 px-3"
                >
                  開啟 UVa Quick Submit ↗
                </button>
              </div>
              <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
                一鍵複製目前編輯器程式碼並開啟已預填題號之 UVa 官方提交頁。
              </p>
            </div>
          )
        ) : (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleCopyAndOpenUva(problem.source_url)}
              className="cper-btn text-xs"
            >
              複製程式碼並查看 CPE 官方場次考題頁 ↗
            </button>
          </div>
        )}

        {/* Live Verdict Box (when active) */}
        {liveSub && (
          <div
            data-testid="direct-uva-verdict-box"
            className={`cper-notice space-y-2 ${
              liveSub.isPending
                ? 'cper-notice-warn'
                : liveSub.verdictId === 90
                  ? 'cper-notice-ok'
                  : 'cper-notice-err'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-sm">
                  {liveSub.sid > 0 ? `Submission #${liveSub.sid} · ` : ''}
                  {liveSub.verdictText}
                </strong>
                {!liveSub.isPending && liveSub.sid > 0 && (
                  <span className="text-xs font-mono">
                    {(liveSub.runtimeMs / 1000).toFixed(3)} s
                  </span>
                )}
              </div>

              {liveSub.sid > 0 && uvaDirect.connected && uvaDirect.uvaUid && uvaDirect.username && (
                <button
                  type="button"
                  onClick={() =>
                    void pollSubmissionUntilFinal(
                      liveSub.sid,
                      uvaDirect.uvaUid!,
                      uvaDirect.username!
                    )
                  }
                  className="cper-btn text-xs py-1 px-2"
                >
                  ↻ 重新整理此筆判題狀態
                </button>
              )}
            </div>

            <div className="text-xs">{liveSub.message}</div>

            {liveSub.compileError && (
              <div>
                <div className="text-xs font-bold mb-1">UVa 官方編譯錯誤訊息：</div>
                <pre className="cper-codebox m-0 text-xs">{liveSub.compileError}</pre>
              </div>
            )}
          </div>
        )}

        {/* Recent UVa Submissions for this Problem */}
        {!isContestActive && problemSavedSubs.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="text-xs font-bold" style={{ color: 'var(--muted)' }}>
              此題已同步之 UVa 公開紀錄：
            </div>
            {problemSavedSubs.map((s) => (
              <div
                key={s.submissionId}
                className="text-xs px-2.5 py-1.5 rounded-md flex flex-wrap items-center justify-between gap-2"
                style={{ background: 'var(--bg-subtle)' }}
              >
                <span>
                  #{s.submissionId} ·{' '}
                  <strong
                    style={{
                      color:
                        s.verdictId === 90
                          ? 'var(--ok-ink)'
                          : s.verdictId === 20
                            ? 'var(--warn-ink)'
                            : 'var(--err-ink)',
                    }}
                  >
                    {getVerdictLabel(s.verdictId)}
                  </strong>{' '}
                  · {(s.runtimeMs / 1000).toFixed(3)} s
                </span>
                <span style={{ color: 'var(--muted)' }}>
                  {new Date(s.submittedAt).toLocaleString('zh-TW')}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Single Non-Duplicated Submission ID Public Tracker */}
        {problem.mapping_status === 'exact' && !isContestActive && (
          <details className="text-xs pt-1">
            <summary className="cursor-pointer font-semibold" style={{ color: 'var(--muted)' }}>
              以 Submission ID 查詢指定評測結果
            </summary>
            <div className="pt-2.5 space-y-2">
              {uvaDirect.connected && problem.submit_url && (
                <div className="flex flex-wrap gap-2 pb-1">
                  <button
                    type="button"
                    data-testid="official-uva-submit-btn"
                    onClick={() => void handleCopyAndOpenUva(problem.submit_url!)}
                    className="cper-btn text-xs"
                  >
                    📋 改以複製程式碼開啟 UVa {problem.uva_number} 官方提交頁 ↗
                  </button>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={16}
                  aria-label="UVa Submission ID"
                  placeholder="輸入 Submission ID（例：31402773）"
                  value={sidInput}
                  onChange={(e) => setSidInput(e.target.value)}
                  disabled={trackingBusy}
                  className="cper-input text-xs w-56"
                />
                <button
                  type="button"
                  disabled={trackingBusy}
                  onClick={() => void handleTrackSid()}
                  className="cper-btn text-xs"
                >
                  {trackingBusy ? '查詢中…' : '查詢公開評測'}
                </button>
                <span style={{ color: 'var(--muted)' }}>{trackingMessage}</span>
              </div>
            </div>
          </details>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      {/* Top Workspace Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {isContestMode && contestSession ? (
            <Link href={contestSessionHref(contestSession.id)} className="cper-btn text-xs py-1 px-2.5">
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
              href={problemHref(prevProblemId)}
              className="cper-btn text-xs py-1 px-2.5"
            >
              ← 上一題
            </Link>
          )}
          {nextProblemId && !isContestMode && (
            <Link
              href={problemHref(nextProblemId)}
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
                href={contestSessionHref(contestSession.id, pid)}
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
                ['problem', '題目與 PDF'],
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
