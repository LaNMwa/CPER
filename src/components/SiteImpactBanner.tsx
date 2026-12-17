'use client';

import React from 'react';
import { useSiteTelemetry } from '@/features/telemetry/client';

export function SiteImpactBanner() {
  const stats = useSiteTelemetry();

  if (!stats) return null;

  return (
    <section
      aria-label="全站累計使用與解題統計"
      data-testid="site-impact-banner"
      className="cper-card space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="inline-block w-2 h-2 rounded-full"
            style={{ background: '#10b981' }}
          />
          <h2 className="text-sm sm:text-base font-bold m-0">
            全站累計學習與解題實績（即時匿名統計）
          </h2>
        </div>
        <span className="text-xs" style={{ color: 'var(--muted)' }}>
          匿名瀏覽器去重 · 不蒐集個人身分或程式碼內容
        </span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div
          className="rounded-lg border px-3.5 py-2.5"
          style={{ borderColor: 'var(--line)', background: 'var(--bg-subtle)' }}
        >
          <div className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
            累計不重複使用人數
          </div>
          <div className="text-2xl font-extrabold mt-0.5" data-testid="stat-unique-visitors">
            {stats.uniqueVisitors.toLocaleString('en-US')}
            <span className="text-xs font-semibold ml-1" style={{ color: 'var(--muted)' }}>
              人
            </span>
          </div>
          <div className="text-[11px] mt-0.5" style={{ color: 'var(--muted)' }}>
            累計 {stats.activeSessions.toLocaleString('en-US')} 練習人次
          </div>
        </div>

        <div
          className="rounded-lg border px-3.5 py-2.5"
          style={{ borderColor: 'var(--line)', background: 'var(--bg-subtle)' }}
        >
          <div className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
            累計 C++17 編譯測試
          </div>
          <div className="text-2xl font-extrabold mt-0.5" data-testid="stat-wasm-runs">
            {stats.wasmRuns.toLocaleString('en-US')}
            <span className="text-xs font-semibold ml-1" style={{ color: 'var(--muted)' }}>
              次
            </span>
          </div>
          <div className="text-[11px] mt-0.5" style={{ color: 'var(--muted)' }}>
            瀏覽器 WASM 沙盒實測
          </div>
        </div>

        <div
          className="rounded-lg border px-3.5 py-2.5"
          style={{ borderColor: 'var(--line)', background: 'var(--bg-subtle)' }}
        >
          <div className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
            累計協助完成解題
          </div>
          <div className="text-2xl font-extrabold mt-0.5" data-testid="stat-assisted-solves">
            {stats.uniqueAssistedSolves.toLocaleString('en-US')}
            <span className="text-xs font-semibold ml-1" style={{ color: 'var(--muted)' }}>
              題次
            </span>
          </div>
          <div className="text-[11px] mt-0.5" style={{ color: 'var(--muted)' }}>
            測資通過 {stats.uniqueSampleSolves.toLocaleString('en-US')} · 站內 UVa AC{' '}
            {stats.uniqueUvaAcSolves.toLocaleString('en-US')}
          </div>
        </div>

        <div
          className="rounded-lg border px-3.5 py-2.5"
          style={{ borderColor: 'var(--line)', background: 'var(--bg-subtle)' }}
        >
          <div className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
            累計歷屆模擬考
          </div>
          <div className="text-2xl font-extrabold mt-0.5" data-testid="stat-contests-started">
            {stats.contestsStarted.toLocaleString('en-US')}
            <span className="text-xs font-semibold ml-1" style={{ color: 'var(--muted)' }}>
              場
            </span>
          </div>
          <div className="text-[11px] mt-0.5" style={{ color: 'var(--muted)' }}>
            180 分鐘限時實戰演練
          </div>
        </div>
      </div>
    </section>
  );
}
