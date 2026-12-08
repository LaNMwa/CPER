'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import type { CollectionRecord, ProblemRecord } from '@/features/catalog/types';
import { problemHref } from '@/lib/paths';
import { useCper } from '@/features/progress/CperProvider';
import { buildRecommendations } from './recommendations';

export function DashboardClient({
  problems,
  cpe56,
  cpe49,
}: {
  problems: readonly ProblemRecord[];
  cpe56: CollectionRecord;
  cpe49: CollectionRecord;
}) {
  const { partition, acProblemIds, setDailyGoal } = useCper();

  const localCompletedCount = useMemo(
    () => Object.values(partition.workspaces).filter((w) => w.selfStatus === 'done').length,
    [partition.workspaces]
  );

  const practicedCount = useMemo(
    () => Object.values(partition.workspaces).filter((w) => w.selfStatus !== 'new').length,
    [partition.workspaces]
  );

  const cpe56AcCount = useMemo(
    () => cpe56.items.filter((i) => acProblemIds.has(i.problem_id)).length,
    [acProblemIds, cpe56.items]
  );

  const cpe49AcCount = useMemo(
    () => cpe49.items.filter((i) => acProblemIds.has(i.problem_id)).length,
    [acProblemIds, cpe49.items]
  );

  const recommendations = useMemo(
    () =>
      buildRecommendations({
        problems,
        cpe56,
        partition,
        acProblemIds,
        goal: partition.dailyGoal,
      }),
    [acProblemIds, cpe56, partition, problems]
  );

  // 42-day Asia/Taipei activity heatmap (FR-LEARN-02)
  const heatmapDays = useMemo(() => {
    const countsByDay = new Map<string, number>();
    for (const ev of partition.practiceEvents) {
      const dayKey = new Date(ev.occurredAt).toLocaleDateString('sv-SE', {
        timeZone: 'Asia/Taipei',
      });
      countsByDay.set(dayKey, (countsByDay.get(dayKey) ?? 0) + 1);
    }
    return Array.from({ length: 42 }, (_, idx) => {
      const d = new Date(Date.now() - (41 - idx) * 86_400_000);
      const key = d.toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });
      return { date: key, count: countsByDay.get(key) ?? 0 };
    });
  }, [partition.practiceEvents]);

  const cpe56Categories = useMemo(
    () => Array.from(new Set(cpe56.items.map((i) => i.official_category))),
    [cpe56.items]
  );

  const isZeroState =
    acProblemIds.size === 0 && practicedCount === 0 && partition.practiceEvents.length === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">個人學習總覽</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>
            統計資料僅依據真實已同步之 UVa 公開紀錄與本機實際練習事件計算，絕不產生模擬數據。
          </p>
        </div>

        <div className="text-xs" style={{ color: 'var(--muted)' }}>
          {partition.uvaLink ? (
            <span>
              UVa 資料來源：<code>{partition.uvaLink.username}</code>（上次同步：
              {partition.uvaLink.lastSyncAt
                ? new Date(partition.uvaLink.lastSyncAt).toLocaleString('zh-TW')
                : '尚未完成'}
              ）
            </span>
          ) : (
            <span>
              UVa 公開帳號尚未連結 · <Link href="/profile">前往連結 →</Link>
            </span>
          )}
        </div>
      </div>

      {isZeroState && (
        <div className="cper-notice">
          <strong>目前尚無練習或同步資料（空狀態）：</strong> 您可以先從{' '}
          <Link href="/collections/cpe56">CPE56 選集</Link> 挑選第一道題目執行 WASM C++17 測試，或至{' '}
          <Link href="/profile">個人設定</Link> 匯入公開 UVa 提交紀錄。
        </div>
      )}

      {/* Top Metrics */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="cper-card">
          <div className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
            不同題目 UVa 正式 AC
          </div>
          <div data-testid="stat-uva-ac" className="text-3xl font-extrabold mt-1">
            {acProblemIds.size}
          </div>
          <div className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
            已依唯一 canonical 題號去重
          </div>
        </div>

        <div className="cper-card">
          <div className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
            本機自我標記完成
          </div>
          <div data-testid="stat-local-done" className="text-3xl font-extrabold mt-1">
            {localCompletedCount}
          </div>
          <div className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
            不計入上方 UVa 正式 AC
          </div>
        </div>

        <div className="cper-card">
          <div className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
            CPE56 新制選集進度
          </div>
          <div className="text-3xl font-extrabold mt-1">
            {cpe56AcCount} / {cpe56.items.length}
          </div>
          <div className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
            {Math.round((cpe56AcCount / cpe56.items.length) * 100)}% UVa AC
          </div>
        </div>

        <div className="cper-card">
          <div className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
            CPE49 歷史選集進度
          </div>
          <div className="text-3xl font-extrabold mt-1">
            {cpe49AcCount} / {cpe49.items.length}
          </div>
          <div className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
            已開始練習總題數：{practicedCount}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.25fr] gap-5">
        {/* 42-Day Practice Activity */}
        <section className="cper-card space-y-3">
          <h2 className="text-lg font-bold m-0">近 42 天練習活動（Asia/Taipei）</h2>
          <div
            className="grid gap-1.5"
            style={{ gridTemplateColumns: 'repeat(14, minmax(0, 1fr))' }}
          >
            {heatmapDays.map((d) => (
              <span
                key={d.date}
                title={`${d.date}：${d.count} 次練習事件`}
                aria-label={`${d.date}：${d.count} 次練習事件`}
                className="aspect-square rounded-sm border"
                style={{
                  borderColor: 'var(--line)',
                  background:
                    d.count === 0
                      ? 'var(--bg-subtle)'
                      : d.count < 3
                        ? 'var(--accent-soft)'
                        : '#076e60',
                }}
              />
            ))}
          </div>
          <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
            統計範圍保留最近 90 天內最多 2,000 筆編輯、WASM 執行與測資通過事件（不含測資輸出內容）。
          </p>
        </section>

        {/* Explainable Recommendations (FR-LEARN-03) */}
        <section className="cper-card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold m-0">訓練路徑與題目推薦</h2>
            <label className="inline-flex items-center gap-1.5 text-xs font-bold">
              <span>建議訓練目標：</span>
              <select
                aria-label="目標題數路徑"
                value={partition.dailyGoal}
                onChange={(e) => setDailyGoal(Number(e.target.value) as 1 | 3 | 5)}
                className="cper-input py-1 px-2 text-xs"
              >
                <option value={1}>目標 1 題（穩拿基礎選集）</option>
                <option value={3}>目標 3 題（選集 + 進階題型）</option>
                <option value={5}>目標 5 題（完整題型挑戰）</option>
              </select>
            </label>
          </div>

          <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
            依錯題重練、收藏清單、CPE56 14 類別缺口與歷屆出題頻率排序；僅為建議訓練順序，不保證正式考試成績。
          </p>

          <div className="divide-y" style={{ borderColor: 'var(--line)' }}>
            {recommendations.map((rec) => (
              <div
                key={rec.problem.id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <Link
                    href={problemHref(rec.problem.id)}
                    className="font-bold text-sm hover:underline"
                    style={{ color: 'var(--ink)' }}
                  >
                    UVa {rec.problem.uva_number} · {rec.problem.title}
                  </Link>
                  <div className="text-xs" style={{ color: 'var(--muted)' }}>
                    推薦理由：{rec.reason}
                  </div>
                </div>
                <span className="cper-tag text-xs">{rec.category}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* CPE56 14-Category Coverage Breakdown */}
      <section className="cper-card space-y-3">
        <h2 className="text-lg font-bold m-0">CPE56 官方 14 大題型覆蓋率</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {cpe56Categories.map((cat) => {
            const catItems = cpe56.items.filter((i) => i.official_category === cat);
            const solved = catItems.filter((i) => acProblemIds.has(i.problem_id)).length;
            return (
              <div
                key={cat}
                className="rounded-lg border p-3 space-y-1.5"
                style={{ borderColor: 'var(--line)' }}
              >
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>{cat}</span>
                  <span>
                    {solved} / {catItems.length} AC
                  </span>
                </div>
                <div
                  className="h-1.5 rounded-full overflow-hidden"
                  style={{ background: 'var(--bg-subtle)' }}
                >
                  <div
                    className="h-full"
                    style={{
                      width: `${Math.round((solved / catItems.length) * 100)}%`,
                      background: '#076e60',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
