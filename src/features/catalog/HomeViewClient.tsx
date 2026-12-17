'use client';

import React from 'react';
import Link from 'next/link';
import type {
  CatalogManifest,
  CollectionRecord,
  ExamRecord,
} from '@/features/catalog/types';
import { useCper } from '@/features/progress/CperProvider';
import { SiteImpactBanner } from '@/components/SiteImpactBanner';
import { APP_VERSION_TAG } from '@/lib/version';

export function HomeViewClient({
  manifest,
  cpe56,
  cpe49,
  recentExams,
}: {
  manifest: CatalogManifest;
  cpe56: CollectionRecord;
  cpe49: CollectionRecord;
  recentExams: ExamRecord[];
}) {
  const { acProblemIds, partition, supabaseEnabled, uvaDirect } = useCper();

  const cpe56Solved = cpe56.items.filter((i) => acProblemIds.has(i.problem_id)).length;
  const cpe49Solved = cpe49.items.filter((i) => acProblemIds.has(i.problem_id)).length;

  return (
    <div className="space-y-8">
      <section className="cper-card grid grid-cols-1 lg:grid-cols-[1.55fr_1fr] gap-6 items-center p-6 sm:p-9">
        <div className="space-y-4">
          <span
            className="inline-block text-xs font-extrabold uppercase tracking-widest"
            style={{ color: 'var(--accent)' }}
          >
            CPE Practice &amp; Review · {APP_VERSION_TAG}
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">
            完整歷屆考古題與瀏覽器 C++17 工作區，一站式備戰 CPE。
          </h1>
          <p className="text-base" style={{ color: 'var(--muted)' }}>
            收錄 2010–2026 全部 {manifest.coverage.heldExamsTotal} 場歷屆試題索引、2027 新制官方 CPE56 必考題單、站內原題 PDF 閱讀與瀏覽器內隔離執行的 WebAssembly Clang C++17 編譯器
            {uvaDirect.enabled
              ? '，並支援登入個人 UVa 帳號於站內一鍵送交與即時判題追蹤。'
              : '。'}
            {supabaseEnabled
              ? '個人進度支援本機儲存與 GitHub 帳號跨裝置同步。'
              : '個人程式碼、筆記與紀錄獨立保存於此瀏覽器本機，並支援 JSON 備份匯出與匯入。'}
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <Link href="/problems" className="cper-btn cper-btn-primary px-5 py-2.5">
              進入完整題庫 →
            </Link>
            <Link href="/collections/cpe56" className="cper-btn px-5 py-2.5">
              練習 CPE56 必考選集
            </Link>
            <Link href="/contest" className="cper-btn px-4 py-2.5">
              180 分鐘模擬考
            </Link>
          </div>
        </div>

        <div className="cper-codebox p-5 text-xs sm:text-sm">
          <div className="text-emerald-400 mb-2">
            // Browser-local Clang C++17 (WASM + WASI Sandbox)
          </div>
          <pre className="m-0 font-mono leading-relaxed">{`#include <iostream>
#include <algorithm>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    cout << "Ready for CPE!\\n";
    return 0;
}`}</pre>
        </div>
      </section>

      {/* Coverage & Personal Progress Metrics */}
      <section
        aria-label="題庫覆蓋與個人進度摘要"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <div className="cper-card">
          <div className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
            唯一題目索引（含變體）
          </div>
          <div className="text-3xl font-extrabold mt-1">
            {manifest.coverage.canonicalProblemsTotal}
          </div>
          <div className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
            {manifest.coverage.exactUvaProblemsCount} 題 UVa 精確對應 ·{' '}
            {manifest.coverage.variantProblemsCount} 題 CPE 變體隔離
          </div>
        </div>

        <div className="cper-card">
          <div className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
            歷屆試題完整覆蓋
          </div>
          <div className="text-3xl font-extrabold mt-1">
            {manifest.coverage.completeExamsCount} / {manifest.coverage.heldExamsTotal}
          </div>
          <div className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
            {manifest.coverage.yearsCovered} 共 {manifest.coverage.examItemsTotal} 道考題關聯（另 1 場停辦）
          </div>
        </div>

        <div className="cper-card">
          <div className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
            已核對 UVa 正式 AC
          </div>
          <div className="text-3xl font-extrabold mt-1">{acProblemIds.size}</div>
          <div className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
            {partition.uvaLink
              ? `公開帳號：${partition.uvaLink.username}（非身分驗證）`
              : '尚未連結公開 UVa username'}
          </div>
        </div>

        <div className="cper-card">
          <div className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
            本機練習題數
          </div>
          <div className="text-3xl font-extrabold mt-1">
            {Object.values(partition.workspaces).filter((w) => w.selfStatus !== 'new').length}
          </div>
          <div className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
            本機標記完成與 UVa 正式 AC 嚴格分離計算
          </div>
        </div>
      </section>

      {/* Site-Wide Anonymous Usage & Solved-Problem Impact Metrics */}
      <SiteImpactBanner />

      {/* Official Collections */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold m-0">官方選集（新舊版本分離）</h2>
          <Link href="/learn" className="text-sm font-semibold">
            依 14 大題型學習 →
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="cper-card space-y-3">
            <div className="flex items-center justify-between">
              <span className="cper-tag">2027 年起新制必考</span>
              <span className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
                14 類 × 4 題 = 56 題
              </span>
            </div>
            <h3 className="text-lg font-bold m-0">{cpe56.name}</h3>
            <p className="text-sm m-0" style={{ color: 'var(--muted)' }}>
              {cpe56.description}
            </p>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span>UVa 正式 AC 進度</span>
                <span className="font-semibold">
                  {cpe56Solved} / {cpe56.items.length}
                </span>
              </div>
              <div
                className="h-2 rounded-full overflow-hidden"
                style={{ background: 'var(--bg-subtle)' }}
              >
                <div
                  className="h-full"
                  style={{
                    width: `${Math.round((cpe56Solved / cpe56.items.length) * 100)}%`,
                    background: '#076e60',
                  }}
                />
              </div>
            </div>
            <Link href="/collections/cpe56" className="cper-btn text-sm">
              檢視 CPE56 完整題單 →
            </Link>
          </div>

          <div className="cper-card space-y-3">
            <div className="flex items-center justify-between">
              <span className="cper-tag cper-tag-subtle">歷史官方選集（至 2026 年底）</span>
              <span className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
                9 類 · 共 49 題
              </span>
            </div>
            <h3 className="text-lg font-bold m-0">{cpe49.name}</h3>
            <p className="text-sm m-0" style={{ color: 'var(--muted)' }}>
              {cpe49.description}
            </p>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span>UVa 正式 AC 進度</span>
                <span className="font-semibold">
                  {cpe49Solved} / {cpe49.items.length}
                </span>
              </div>
              <div
                className="h-2 rounded-full overflow-hidden"
                style={{ background: 'var(--bg-subtle)' }}
              >
                <div
                  className="h-full"
                  style={{
                    width: `${Math.round((cpe49Solved / cpe49.items.length) * 100)}%`,
                    background: '#076e60',
                  }}
                />
              </div>
            </div>
            <Link href="/collections/cpe49" className="cper-btn text-sm">
              檢視 CPE49 歷史題單 →
            </Link>
          </div>
        </div>
      </section>

      {/* Recent Historical Exams */}
      <section className="cper-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold m-0">最新匯入歷屆試題</h2>
            <p className="text-xs m-0 mt-0.5" style={{ color: 'var(--muted)' }}>
              2010-06-09 至 2026-10-06 全部 64 場均已逐題核對完成
            </p>
          </div>
          <Link href="/exams" className="cper-btn text-sm">
            瀏覽全部 64 場試題 →
          </Link>
        </div>

        <div className="divide-y" style={{ borderColor: 'var(--line)' }}>
          {recentExams.map((exam) => (
            <div
              key={exam.id}
              className="py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <div>
                <Link href={`/exams/${exam.date}`} className="font-bold text-base">
                  {exam.label}
                </Link>
                <span className="ml-3 text-xs" style={{ color: 'var(--muted)' }}>
                  {exam.items.length} 題完整索引
                  {exam.avg_solved !== null ? ` · 全體考生平均答對 ${exam.avg_solved} 題` : ''}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Link href={`/exams/${exam.date}`} className="cper-btn text-xs">
                  查看題目
                </Link>
                <Link
                  href={`/contest?exam=${encodeURIComponent(exam.date)}`}
                  className="cper-btn cper-btn-primary text-xs"
                >
                  開始模擬考
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Source & Non-official Notice */}
      <section className="cper-notice text-xs space-y-1">
        <strong>資料來源與授權聲明：</strong>
        <span>
          本站為非官方學術練習平台，題目索引核對自{' '}
          <a href="https://cpe.mcu.edu.tw/" target="_blank" rel="noopener noreferrer">
            CPE 大學程式能力檢定官網 ↗
          </a>{' '}
          與{' '}
          <a href="https://onlinejudge.org/" target="_blank" rel="noopener noreferrer">
            UVa Online Judge ↗
          </a>
          。未經授權之原題英文全文與官方測資均不轉載，僅提供經核對之官方直達連結與 CPER 原創學習草稿。本機 WASM 測試結果不等同於 UVa 正式評判。
        </span>
      </section>
    </div>
  );
}
