'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { ExamRecord, ProblemRecord } from '@/features/catalog/types';
import { useCper } from '@/features/progress/CperProvider';
import { reportTelemetryEvent } from '@/features/telemetry/client';
import { contestSessionHref } from '@/lib/paths';

export function ContestHubClient({
  exams,
  problems,
  catalogVersion,
}: {
  exams: readonly ExamRecord[];
  problems: readonly ProblemRecord[];
  catalogVersion: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { ready, partition, startContest, notify } = useCper();

  const preselectedExam = searchParams.get('exam') ?? '';
  const initialChoice = exams.some((e) => e.date === preselectedExam)
    ? preselectedExam
    : exams[0]?.date ?? 'custom';

  const [modeChoice, setModeChoice] = useState<string>(initialChoice);
  const [durationMinutes, setDurationMinutes] = useState<number>(180);
  const [customFilter, setCustomFilter] = useState('');
  const [selectedCustomIds, setSelectedCustomIds] = useState<string[]>([]);

  const filteredCustomProblems = useMemo(() => {
    const q = customFilter.trim().toLowerCase();
    if (!q) return problems.slice(0, 80);
    return problems
      .filter((p) =>
        `${p.uva_number ?? p.listed_number} ${p.title} ${p.tags.join(' ')}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 80);
  }, [customFilter, problems]);

  const toggleCustomProblem = (id: string) => {
    setSelectedCustomIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleStart = () => {
    if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 600) {
      notify('請輸入有效的考試時間（1–600 分鐘）。');
      return;
    }

    let problemIds: string[] = [];
    let examId: string | null = null;
    let label = '自訂模擬考';

    if (modeChoice === 'custom') {
      if (selectedCustomIds.length === 0 || selectedCustomIds.length > 15) {
        notify('自訂模擬考請選擇 1 至 15 道題目。');
        return;
      }
      problemIds = selectedCustomIds;
    } else {
      const targetExam = exams.find((e) => e.date === modeChoice);
      if (!targetExam) {
        notify('找不到指定歷屆場次。');
        return;
      }
      examId = targetExam.id;
      label = `${targetExam.date} CPE`;
      problemIds = targetExam.items.map((i) => i.problem_id);
    }

    const created = startContest({
      examId,
      label,
      problemIds,
      durationMinutes,
      catalogVersion,
    });
    reportTelemetryEvent('contest_start');
    router.push(contestSessionHref(created.id));
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
          CPE 歷屆模擬考系統
        </h1>
        <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>
          預設 180 分鐘限時作答，獨立保存模擬考草稿，考試期間自動隱藏提示、題解與既有紀錄。非監考環境，不等同正式 CPE 成績。
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-5 items-start">
        <section className="cper-card space-y-4">
          <h2 className="text-lg font-bold m-0">建立新模擬考</h2>

          <div className="space-y-1.5">
            <label htmlFor="contest-source-select" className="block text-sm font-bold">
              選擇歷屆試卷或自訂題單
            </label>
            <select
              id="contest-source-select"
              value={modeChoice}
              onChange={(e) => setModeChoice(e.target.value)}
              className="cper-input w-full"
            >
              <option value="custom">自訂題單（自由勾選題目）</option>
              {exams.map((e) => (
                <option key={e.id} value={e.date}>
                  {e.date} CPE（{e.items.length} 題完整試卷）
                </option>
              ))}
            </select>
          </div>

          {modeChoice === 'custom' && (
            <div className="space-y-2 rounded-lg border p-3" style={{ borderColor: 'var(--line)' }}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold">
                  已選 {selectedCustomIds.length} 題（上限 15 題）
                </span>
                {selectedCustomIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedCustomIds([])}
                    className="text-xs underline border-0 bg-transparent cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  >
                    清空已選
                  </button>
                )}
              </div>
              <input
                type="search"
                placeholder="搜尋要加入的題號或英文題名…"
                value={customFilter}
                onChange={(e) => setCustomFilter(e.target.value)}
                className="cper-input w-full text-xs"
              />
              <div className="max-h-56 overflow-y-auto space-y-1 pt-1">
                {filteredCustomProblems.map((p) => (
                  <label
                    key={p.id}
                    className="flex items-center gap-2 text-xs py-1 px-1.5 rounded cursor-pointer hover:bg-black/5"
                  >
                    <input
                      type="checkbox"
                      checked={selectedCustomIds.includes(p.id)}
                      onChange={() => toggleCustomProblem(p.id)}
                    />
                    <span>
                      {p.mapping_status === 'exact'
                        ? `UVa ${p.uva_number}`
                        : `CPE (${p.listed_number})`}{' '}
                      · {p.title}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="contest-duration-input" className="block text-sm font-bold">
              作答時限（分鐘，預設 180 分鐘）
            </label>
            <input
              id="contest-duration-input"
              type="number"
              min={1}
              max={600}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              className="cper-input w-40"
            />
          </div>

          <div className="cper-notice text-xs">
            <strong>模擬考計分規則說明：</strong>{' '}
            {partition.uvaLink ? (
              <span>
                將鎖定目前連結之公開 UVa 帳號 <strong>{partition.uvaLink.username}</strong>（UID{' '}
                {partition.uvaLink.uid}）。僅計入「考試開始至結束時間窗內」該 UID 於 UVa 取得之新 AC；先前既有 AC 與本機 WASM 測試結果均分開列出。
              </span>
            ) : (
              <span>
                您目前尚未連結公開 UVa 帳號，仍可完整使用本機 WASM C++17 進行限時作答，但無法核對外部 UVa 時間窗 AC（可先至{' '}
                <Link href="/profile">個人設定</Link> 連結）。
              </span>
            )}
          </div>

          <button
            type="button"
            data-testid="start-contest-btn"
            disabled={!ready}
            onClick={handleStart}
            className="cper-btn cper-btn-primary px-5 py-2.5"
          >
            立即開始計時作答 →
          </button>
        </section>

        <section className="cper-card space-y-3">
          <h2 className="text-lg font-bold m-0">模擬考歷史紀錄</h2>
          {partition.contests.length === 0 ? (
            <p className="text-sm m-0" style={{ color: 'var(--muted)' }}>
              尚無模擬考紀錄。選擇左側場次即可開始第一場模擬練習。
            </p>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--line)' }}>
              {partition.contests.map((c) => {
                const ended = Boolean(c.finishedAt) || Date.now() >= c.endAt;
                return (
                  <div
                    key={c.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <Link href={contestSessionHref(c.id)} className="font-bold text-sm">
                        {c.label}（{c.problemIds.length} 題）
                      </Link>
                      <div className="text-xs" style={{ color: 'var(--muted)' }}>
                        開始時間：{new Date(c.startAt).toLocaleString('zh-TW')} ·{' '}
                        {Math.round(c.durationSeconds / 60)} 分鐘
                      </div>
                    </div>
                    <Link href={contestSessionHref(c.id)} className="cper-btn text-xs py-1 px-2.5">
                      {ended ? '檢視結果' : '繼續作答 →'}
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
