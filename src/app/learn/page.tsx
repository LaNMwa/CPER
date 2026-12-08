import React from 'react';
import Link from 'next/link';
import { getCatalogBundle } from '@/features/catalog/server-data';
import { problemHref } from '@/lib/paths';

export default function LearnPage() {
  const catalog = getCatalogBundle();
  const cpe56 = catalog.collections.cpe56;
  const problemsById = new Map(catalog.problems.map((p) => [p.id, p]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
          演算法與 CPE56 題型學習指南
        </h1>
        <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>
          依官方 CPE56 公告之 14 大核心題型編排原創 C++17 實作重點；「官方分類」與「CPER 自訂補充標籤」明確區分，所有離線撰寫內容標註草稿狀態供人工審查。
        </p>
      </div>

      <div className="cper-notice cper-notice-warn text-xs">
        <strong>內容審查狀態說明（FR-AI-01 / FR-AI-02）：</strong>
        本頁觀念摘要與 C++17 範例為離線原創學習草稿（<code>review_status: draft</code>），不含任何線上付費 AI API 呼叫，亦不轉載官方書籍或考題原文。
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {catalog.topics.map((topic, idx) => {
          const relatedItems = cpe56.items.filter(
            (item) => item.official_category === topic.official_name
          );
          return (
            <article key={topic.id} className="cper-card space-y-3 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="cper-tag">官方 CPE56 第 {idx + 1} 類</span>
                    <h2 className="text-xl font-bold m-0">{topic.official_name}</h2>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {topic.custom_tags.map((ct) => (
                      <span key={ct} className="cper-tag cper-tag-subtle text-[11px]">
                        CPER 補充：{ct}
                      </span>
                    ))}
                  </div>
                </div>

                <p className="text-sm m-0" style={{ color: 'var(--muted)' }}>
                  {topic.summary}
                </p>

                <ul className="list-disc pl-5 text-xs space-y-1 m-0">
                  {topic.key_points.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>

                <pre className="cper-codebox text-xs m-0">{topic.cpp_snippet}</pre>
              </div>

              <div className="pt-3 border-t space-y-1.5" style={{ borderColor: 'var(--line)' }}>
                <div className="text-xs font-bold" style={{ color: 'var(--muted)' }}>
                  官方對應代表題（4 題）：
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {relatedItems.map((it) => {
                    const p = problemsById.get(it.problem_id);
                    if (!p) return null;
                    return (
                      <Link
                        key={p.id}
                        href={problemHref(p.id)}
                        className="text-xs px-2.5 py-1.5 rounded-md border flex items-center justify-between hover:no-underline"
                        style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}
                      >
                        <span className="truncate font-medium">
                          UVa {p.uva_number} · {p.title}
                        </span>
                        {catalog.content[p.id] && (
                          <span className="text-[10px] font-bold ml-1" style={{ color: 'var(--accent)' }}>
                            含測資
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
