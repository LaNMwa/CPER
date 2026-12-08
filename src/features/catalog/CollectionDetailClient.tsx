'use client';

import React from 'react';
import Link from 'next/link';
import type { CollectionRecord, ProblemRecord } from './types';
import { problemHref } from '@/lib/paths';
import { useCper } from '@/features/progress/CperProvider';
import { StatusBadge } from '@/components/StatusBadge';

export function CollectionDetailClient({
  collection,
  problemsById,
}: {
  collection: CollectionRecord;
  problemsById: Record<string, ProblemRecord>;
}) {
  const { acProblemIds, getProblemState } = useCper();

  const categories = Array.from(new Set(collection.items.map((i) => i.official_category)));
  const totalAc = collection.items.filter((i) => acProblemIds.has(i.problem_id)).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="cper-tag">版本 {collection.version}</span>
            <span className="text-xs" style={{ color: 'var(--muted)' }}>
              生效起日：{collection.effective_from}
              {collection.deprecated_at ? ` · 停用日期：${collection.deprecated_at}` : ''}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">{collection.name}</h1>
          <p className="text-sm" style={{ color: 'var(--muted)' }}>
            {collection.description}（
            <a href={collection.source_url} target="_blank" rel="noopener noreferrer">
              核對官方來源頁面 ↗
            </a>
            ）
          </p>
        </div>

        <div className="cper-card py-3 px-5 text-right min-w-[200px]">
          <div className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
            UVa 正式 AC 完成度
          </div>
          <div className="text-2xl font-extrabold">
            {totalAc} / {collection.items.length}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {categories.map((cat) => {
          const items = collection.items.filter((i) => i.official_category === cat);
          const solved = items.filter((i) => acProblemIds.has(i.problem_id)).length;
          return (
            <section key={cat} className="cper-card space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold m-0">{cat}</h2>
                <span className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
                  {solved} / {items.length} UVa AC
                </span>
              </div>
              <div className="divide-y" style={{ borderColor: 'var(--line)' }}>
                {items.map((item) => {
                  const p = problemsById[item.problem_id];
                  if (!p) return null;
                  return (
                    <div
                      key={item.problem_id}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-mono" style={{ color: 'var(--muted)' }}>
                            #{item.position}
                          </span>
                          <Link
                            href={problemHref(p.id)}
                            className="font-semibold text-sm hover:underline"
                            style={{ color: 'var(--ink)' }}
                          >
                            UVa {p.uva_number} · {p.title}
                          </Link>
                        </div>
                        <div className="flex items-center gap-3 text-xs" style={{ color: 'var(--muted)' }}>
                          <span>代碼：{item.cpe_code}</span>
                          <span>歷屆出現：{p.frequency} 次</span>
                          {item.video_url && (
                            <a href={item.video_url} target="_blank" rel="noopener noreferrer">
                              官方解答影片 ↗
                            </a>
                          )}
                        </div>
                      </div>
                      <StatusBadge state={getProblemState(p.id)} />
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
