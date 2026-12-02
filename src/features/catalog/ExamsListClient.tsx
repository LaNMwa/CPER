'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import type { CancelledExamRecord, ExamRecord } from './types';
import { useCper } from '@/features/progress/CperProvider';

export function ExamsListClient({
  exams,
  cancelledExams,
}: {
  exams: readonly ExamRecord[];
  cancelledExams: readonly CancelledExamRecord[];
}) {
  const { acProblemIds } = useCper();
  const [selectedYear, setSelectedYear] = useState('');

  const years = useMemo(
    () => Array.from(new Set(exams.map((e) => e.date.slice(0, 4)))).sort((a, b) => b.localeCompare(a)),
    [exams]
  );

  const visibleExams = useMemo(
    () => (selectedYear ? exams.filter((e) => e.date.startsWith(selectedYear)) : exams),
    [exams, selectedYear]
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
          歷屆試題總覽（2010–2026）
        </h1>
        <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>
          完整收錄官方已舉辦之全部 {exams.length} 場 CPE 試題索引與順序；停辦場次亦明確標註，不以推估數據填補。
        </p>
      </div>

      {cancelledExams.length > 0 && (
        <div className="cper-notice text-xs">
          <strong>官方停辦紀錄（不計入舉辦場次）：</strong>{' '}
          {cancelledExams.map((c) => `${c.date}（${c.reason}）`).join('；')}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="exam-year-filter" className="text-sm font-semibold">
            年份篩選：
          </label>
          <select
            id="exam-year-filter"
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="cper-input text-sm"
          >
            <option value="">全部年份（{exams.length} 場）</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y} 年
              </option>
            ))}
          </select>
        </div>
        <span className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
          顯示 {visibleExams.length} 場完整試題
        </span>
      </div>

      <div
        className="overflow-x-auto rounded-xl border"
        style={{ background: 'var(--bg-elevated)', borderColor: 'var(--line)' }}
      >
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr style={{ background: 'var(--bg-subtle)', color: 'var(--muted)' }}>
              <th className="py-3 px-4 font-semibold">考試日期</th>
              <th className="py-3 px-4 font-semibold">收錄狀態與題數</th>
              <th className="py-3 px-4 font-semibold">全體平均答對</th>
              <th className="py-3 px-4 font-semibold">個人 UVa AC</th>
              <th className="py-3 px-4 font-semibold">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y" style={{ borderColor: 'var(--line)' }}>
            {visibleExams.map((exam) => {
              const exactCount = exam.items.filter((i) => i.mapping_status === 'exact').length;
              const solvedCount = exam.items.filter((i) => acProblemIds.has(i.problem_id)).length;
              const variantCount = exam.items.length - exactCount;
              return (
                <tr key={exam.id}>
                  <td className="py-3 px-4 font-bold whitespace-nowrap">
                    <Link href={`/exams/${exam.date}`}>{exam.label}</Link>
                  </td>
                  <td className="py-3 px-4">
                    <span className="cper-tag text-xs">完整收錄 · {exam.items.length} 題</span>
                    {variantCount > 0 && (
                      <span className="ml-2 text-xs" style={{ color: 'var(--muted)' }}>
                        （含 {variantCount} 題 CPE 變體）
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium">
                    {exam.avg_solved !== null ? `${exam.avg_solved} 題` : '未公布'}
                  </td>
                  <td className="py-3 px-4 text-xs font-semibold">
                    {solvedCount} / {exactCount} 題
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <Link href={`/exams/${exam.date}`} className="cper-btn text-xs py-1 px-2.5">
                        查看試題
                      </Link>
                      <Link
                        href={`/contest?exam=${encodeURIComponent(exam.date)}`}
                        className="cper-btn cper-btn-primary text-xs py-1 px-2.5"
                      >
                        180 分鐘模擬考
                      </Link>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
