'use client';

import React from 'react';
import Link from 'next/link';
import type { ExamRecord, ProblemRecord } from './types';
import { useCper } from '@/features/progress/CperProvider';
import { StatusBadge } from '@/components/StatusBadge';

export function ExamDetailClient({
  exam,
  problemsById,
}: {
  exam: ExamRecord;
  problemsById: Record<string, ProblemRecord>;
}) {
  const { getProblemState } = useCper();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/exams" className="text-xs font-semibold">
            ← 返回歷屆試題總覽
          </Link>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-1">
            {exam.label}
          </h1>
          <p className="text-sm" style={{ color: 'var(--muted)' }}>
            官方考試時長 {exam.duration_minutes} 分鐘 · 共 {exam.items.length} 題
            {exam.avg_solved !== null ? ` · 官方統計平均答對 ${exam.avg_solved} 題` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={exam.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="cper-btn text-sm"
          >
            開啟 CPE 官方考題與統計頁 ↗
          </a>
          <Link
            href={`/contest?exam=${encodeURIComponent(exam.date)}`}
            className="cper-btn cper-btn-primary text-sm"
          >
            以此場次開始 180 分鐘模擬考 →
          </Link>
        </div>
      </div>

      <div className="cper-card divide-y" style={{ borderColor: 'var(--line)' }}>
        {exam.items.map((item) => {
          const p = problemsById[item.problem_id];
          return (
            <div
              key={`${exam.id}-${item.position}`}
              className="py-3.5 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="cper-tag font-mono">P{item.position}</span>
                  {p ? (
                    <Link
                      href={`/problems/${encodeURIComponent(p.id)}`}
                      className="font-bold text-base hover:underline"
                      style={{ color: 'var(--ink)' }}
                    >
                      {item.mapping_status === 'exact'
                        ? `UVa ${p.uva_number}`
                        : `CPE 原列 ${item.listed_uva_number}`}{' '}
                      · {p.title}
                    </Link>
                  ) : (
                    <span className="font-bold">{item.listed_title}</span>
                  )}
                  {item.mapping_status === 'variant' && (
                    <span className="cper-tag cper-tag-subtle text-xs">CPE 變體隔離</span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs" style={{ color: 'var(--muted)' }}>
                  {item.stats && (
                    <>
                      <span>考生答對率：{item.stats.examinee_ac_rate ?? '—'}%</span>
                      <span>
                        答對 / 作答人數：{item.stats.ac_users} / {item.stats.attempted_users}
                      </span>
                    </>
                  )}
                  {p && <span>歷屆累計出現：{p.frequency} 次</span>}
                </div>

                {item.mapping_note && (
                  <div className="text-xs" style={{ color: 'var(--warn-ink)' }}>
                    註：{item.mapping_note}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3">
                {p && <StatusBadge state={getProblemState(p.id)} />}
                {p && (
                  <Link href={`/problems/${encodeURIComponent(p.id)}`} className="cper-btn text-xs">
                    進入解題區 →
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
