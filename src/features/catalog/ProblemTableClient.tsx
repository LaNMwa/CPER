'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { problemHref } from '@/lib/paths';
import {
  DEFAULT_CATALOG_FILTER,
  filterAndSortProblems,
  parseCatalogFilterFromParams,
  serializeCatalogFilterToParams,
  type CatalogFilterState,
  type CatalogSortKey,
} from './filter';
import type { PracticeStateLabel, ProblemRecord } from './types';
import { useCper } from '@/features/progress/CperProvider';
import { StatusBadge } from '@/components/StatusBadge';

const PAGE_SIZE = 25;
const STATUS_OPTIONS: PracticeStateLabel[] = ['未練習', '練習中', '本機標記完成', 'UVa AC'];

export function ProblemTableClient({
  problems,
  title,
  description,
  lockedCollection,
}: {
  problems: readonly ProblemRecord[];
  title: string;
  description: string;
  lockedCollection?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { getProblemState, partition } = useCper();

  const initialFilter = useMemo(() => {
    const parsed = parseCatalogFilterFromParams(searchParams);
    if (lockedCollection) parsed.collection = lockedCollection;
    return parsed;
  }, [lockedCollection, searchParams]);

  const [filter, setFilter] = useState<CatalogFilterState>(initialFilter);
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [expandedFreqId, setExpandedFreqId] = useState<string | null>(null);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const p of problems) {
      for (const t of p.tags) set.add(t);
    }
    return Array.from(set);
  }, [problems]);

  const allYears = useMemo(() => {
    const set = new Set<string>();
    for (const p of problems) {
      for (const d of p.exam_dates) set.add(d.slice(0, 4));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [problems]);

  const syncUrl = (next: CatalogFilterState) => {
    const toSerialize = lockedCollection ? { ...next, collection: '' } : next;
    const sp = serializeCatalogFilterToParams(toSerialize);
    const qs = sp.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const updateFilter = <K extends keyof CatalogFilterState>(key: K, val: CatalogFilterState[K]) => {
    const next: CatalogFilterState = { ...filter, [key]: val };
    setFilter(next);
    setPage(0);
    syncUrl(next);
  };

  const resetFilters = () => {
    const clean: CatalogFilterState = {
      ...DEFAULT_CATALOG_FILTER,
      collection: lockedCollection ?? '',
    };
    setFilter(clean);
    setBookmarkedOnly(false);
    setPage(0);
    router.replace(pathname, { scroll: false });
  };

  const filtered = useMemo(() => {
    const list = filterAndSortProblems(problems, filter, getProblemState);
    if (!bookmarkedOnly) return list;
    return list.filter((p) => Boolean(partition.workspaces[p.id]?.isBookmarked));
  }, [bookmarkedOnly, filter, getProblemState, partition.workspaces, problems]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const visibleSlice = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">{title}</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>
          {description}
        </p>
      </div>

      {/* Filter Toolbar */}
      <div className="cper-card p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <input
            type="search"
            aria-label="搜尋題目"
            placeholder="搜尋題號、英文題名、中文分類標籤…"
            value={filter.q}
            onChange={(e) => updateFilter('q', e.target.value)}
            className="cper-input sm:col-span-2"
          />

          {!lockedCollection && (
            <select
              aria-label="選集篩選"
              value={filter.collection}
              onChange={(e) => updateFilter('collection', e.target.value)}
              className="cper-input"
            >
              <option value="">所有選集</option>
              <option value="cpe56">CPE56（2027 新制）</option>
              <option value="cpe49">CPE49（歷史一顆星）</option>
            </select>
          )}

          <select
            aria-label="題型分類篩選"
            value={filter.tag}
            onChange={(e) => updateFilter('tag', e.target.value)}
            className="cper-input"
          >
            <option value="">所有題型標籤</option>
            {allTags.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            aria-label="參考難度篩選"
            value={filter.difficulty}
            onChange={(e) => updateFilter('difficulty', e.target.value)}
            className="cper-input"
          >
            <option value="">所有參考難度</option>
            <option value="1★">1★（基礎 / 選集）</option>
            <option value="2★">2★（進階 P3–P4）</option>
            <option value="3★">3★（中高 P5–P6）</option>
            <option value="4★+">4★+（挑戰 P6–P7）</option>
          </select>

          <select
            aria-label="練習狀態篩選"
            value={filter.status}
            onChange={(e) => updateFilter('status', e.target.value)}
            className="cper-input"
          >
            <option value="">所有練習狀態</option>
            {STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="出題年份篩選"
              value={filter.year}
              onChange={(e) => updateFilter('year', e.target.value)}
              className="cper-input text-xs py-1.5"
            >
              <option value="">所有年份（2010–2026）</option>
              {allYears.map((y) => (
                <option key={y} value={y}>
                  {y} 年考題
                </option>
              ))}
            </select>

            <select
              aria-label="排序方式"
              value={filter.sort}
              onChange={(e) => updateFilter('sort', e.target.value as CatalogSortKey)}
              className="cper-input text-xs py-1.5"
            >
              <option value="number">依題號排序</option>
              <option value="frequency">依歷屆出現次數排序</option>
              <option value="difficulty">依參考難度排序</option>
              <option value="title">依英文題名排序</option>
            </select>

            <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer px-2 py-1">
              <input
                type="checkbox"
                checked={bookmarkedOnly}
                onChange={(e) => {
                  setBookmarkedOnly(e.target.checked);
                  setPage(0);
                }}
              />
              只看收藏
            </label>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              符合條件：<strong>{filtered.length}</strong> 題（出題統計涵蓋 2010–2026 全部 64 場）
            </span>
            <button type="button" onClick={resetFilters} className="cper-btn text-xs py-1.5 px-3">
              重設篩選
            </button>
          </div>
        </div>
      </div>

      {/* Results Table */}
      <div
        className="overflow-x-auto rounded-xl border"
        style={{ background: 'var(--bg-elevated)', borderColor: 'var(--line)' }}
      >
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr style={{ background: 'var(--bg-subtle)', color: 'var(--muted)' }}>
              <th className="py-3 px-4 font-semibold whitespace-nowrap">狀態</th>
              <th className="py-3 px-4 font-semibold whitespace-nowrap">題號與英文原名</th>
              <th className="py-3 px-4 font-semibold whitespace-nowrap">參考難度</th>
              <th className="py-3 px-4 font-semibold whitespace-nowrap">題型標籤</th>
              <th className="py-3 px-4 font-semibold whitespace-nowrap">選集</th>
              <th className="py-3 px-4 font-semibold whitespace-nowrap">歷屆出現（點擊看場次）</th>
            </tr>
          </thead>
          <tbody className="divide-y" style={{ borderColor: 'var(--line)' }}>
            {visibleSlice.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-12 text-center space-y-3">
                  <p className="m-0 font-medium" style={{ color: 'var(--muted)' }}>
                    沒有符合目前搜尋與篩選條件的題目。
                  </p>
                  <button type="button" onClick={resetFilters} className="cper-btn text-xs">
                    清除所有篩選條件
                  </button>
                </td>
              </tr>
            ) : (
              visibleSlice.map((p) => {
                const isBookmarked = Boolean(partition.workspaces[p.id]?.isBookmarked);
                const isFreqOpen = expandedFreqId === p.id;
                return (
                  <React.Fragment key={p.id}>
                    <tr className="hover:bg-black/[0.015] dark:hover:bg-white/[0.02]">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusBadge state={getProblemState(p.id)} />
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isBookmarked && (
                            <span title="已收藏" aria-label="已收藏" className="text-amber-500">
                              ★
                            </span>
                          )}
                          <Link
                            href={problemHref(p.id)}
                            className="font-bold hover:underline"
                            style={{ color: 'var(--ink)' }}
                          >
                            {p.mapping_status === 'exact'
                              ? `UVa ${p.uva_number}`
                              : `CPE (${p.listed_number})`}{' '}
                            · {p.title}
                          </Link>
                          {p.mapping_status === 'variant' && (
                            <span className="cper-tag cper-tag-subtle text-[11px]">
                              CPE 變體
                            </span>
                          )}
                          {p.special_judge && (
                            <span className="cper-tag cper-tag-subtle text-[11px]" title="UVa Special Judge">
                              SPJ
                            </span>
                          )}
                          {p.content_status !== 'none' && (
                            <span className="cper-tag text-[11px]">含解析草稿</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {p.difficulty ? (
                          <span
                            className="text-xs font-semibold"
                            title={p.difficulty_source ?? '參考難度'}
                          >
                            {p.difficulty}
                          </span>
                        ) : (
                          <span className="text-xs" style={{ color: 'var(--muted)' }}>
                            —
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1">
                          {p.official_tags.map((t) => (
                            <span key={`off-${t}`} className="cper-tag text-[11px]">
                              {t}
                            </span>
                          ))}
                          {p.custom_tags.slice(0, 2).map((t) => (
                            <span
                              key={`cus-${t}`}
                              className="cper-tag cper-tag-subtle text-[11px]"
                            >
                              {t}
                            </span>
                          ))}
                          {p.tags.length === 0 && (
                            <span className="text-xs" style={{ color: 'var(--muted)' }}>
                              —
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs font-semibold">
                        {p.collections.length > 0
                          ? p.collections.map((c) => c.toUpperCase()).join(' / ')
                          : '歷屆考題'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {p.frequency > 0 ? (
                          <button
                            type="button"
                            onClick={() => setExpandedFreqId(isFreqOpen ? null : p.id)}
                            aria-expanded={isFreqOpen}
                            className="cper-btn px-2.5 py-1 text-xs"
                          >
                            {p.frequency} 次 {isFreqOpen ? '▲' : '▼'}
                          </button>
                        ) : (
                          <span className="text-xs" style={{ color: 'var(--muted)' }}>
                            0 次（選集題）
                          </span>
                        )}
                      </td>
                    </tr>
                    {isFreqOpen && p.exam_dates.length > 0 && (
                      <tr style={{ background: 'var(--bg-subtle)' }}>
                        <td colSpan={6} className="py-2.5 px-5 text-xs">
                          <span className="font-semibold mr-2">歷屆出題場次（點擊直達該場試卷）：</span>
                          <span className="inline-flex flex-wrap gap-2">
                            {p.exam_dates.map((date) => (
                              <Link
                                key={date}
                                href={`/exams/${date}`}
                                className="cper-tag hover:underline"
                              >
                                {date} CPE
                              </Link>
                            ))}
                          </span>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          disabled={safePage === 0}
          onClick={() => setPage((p) => Math.max(0, p - 1))}
          className="cper-btn text-xs"
        >
          ← 上一頁
        </button>
        <span className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
          第 {safePage + 1} / {totalPages} 頁
        </span>
        <button
          type="button"
          disabled={safePage >= totalPages - 1}
          onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
          className="cper-btn text-xs"
        >
          下一頁 →
        </button>
      </div>
    </div>
  );
}
