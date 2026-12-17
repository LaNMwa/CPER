'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCper } from '@/features/progress/CperProvider';
import { useSiteTelemetry } from '@/features/telemetry/client';
import { APP_VERSION_TAG } from '@/lib/version';

const NAV_ITEMS = [
  { href: '/problems', label: '題庫搜尋' },
  { href: '/collections/cpe56', label: 'CPE56 選集' },
  { href: '/collections/cpe49', label: '一顆星選集' },
  { href: '/exams', label: '歷屆試題' },
  { href: '/contest', label: '模擬考' },
  { href: '/learn', label: '演算法學習' },
  { href: '/dashboard', label: '學習總覽' },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const siteStats = useSiteTelemetry();
  const {
    user,
    syncState,
    uvaDirect,
    theme,
    toggleTheme,
    toastMessage,
    guestMergePreview,
    confirmGuestMerge,
    dismissGuestMerge,
    sessionExpiredNotice,
    signInWithGitHub,
  } = useCper();

  const isWorkspaceRoute =
    pathname.startsWith('/problems/') ||
    (pathname.startsWith('/contest/') && pathname.split('/').length >= 3);

  const syncLabel =
    syncState === 'guest_local'
      ? uvaDirect.connected
        ? `本機儲存 · UVa (${uvaDirect.username})`
        : '本機儲存已啟用'
      : syncState === 'synced'
        ? '雲端已同步'
        : syncState === 'syncing'
          ? '同步中…'
          : syncState === 'pending_offline'
            ? '離線待同步'
            : syncState === 'conflict'
              ? '有版本衝突'
              : '同步異常';

  return (
    <div className="min-h-screen flex flex-col">
      <header
        className="sticky top-0 z-30 border-b px-4 md:px-7 py-2.5"
        style={{ background: 'var(--bg-elevated)', borderColor: 'var(--line)' }}
      >
        <div className="max-w-[1640px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="flex items-center gap-2.5 font-extrabold text-lg tracking-tight hover:no-underline"
              style={{ color: 'var(--ink)' }}
            >
              <span
                className="inline-grid place-items-center w-8 h-8 rounded-lg font-mono text-sm font-bold text-white"
                style={{ background: '#076e60' }}
              >
                &lt;/&gt;
              </span>
              <span>CPER</span>
              <span
                className="hidden sm:inline text-xs font-medium"
                style={{ color: 'var(--muted)' }}
              >
                CPE Practice &amp; Review
              </span>
            </Link>

            <nav
              aria-label="主要導覽"
              className="hidden lg:flex items-center gap-1 overflow-x-auto"
            >
              {NAV_ITEMS.map((item) => {
                const active =
                  pathname === item.href ||
                  (item.href !== '/' && pathname.startsWith(item.href + '/'));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors hover:no-underline"
                    style={{
                      background: active ? 'var(--accent-soft)' : 'transparent',
                      color: active ? 'var(--accent)' : 'var(--muted)',
                    }}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className="hidden sm:inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border"
              style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}
              title="目前資料儲存與同步狀態"
            >
              <span
                aria-hidden="true"
                className="inline-block w-2 h-2 rounded-full"
                style={{
                  background:
                    syncState === 'synced' || syncState === 'guest_local'
                      ? '#10b981'
                      : syncState === 'conflict' || syncState === 'error'
                        ? '#ef4444'
                        : '#f59e0b',
                }}
              />
              {syncLabel}
            </span>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? '切換為淺色模式' : '切換為深色模式'}
              className="cper-btn px-2.5 py-1.5 text-xs"
            >
              {theme === 'dark' ? '☀ 淺色' : '☾ 深色'}
            </button>

            <Link
              href="/profile"
              className="cper-btn px-3 py-1.5 text-xs font-semibold"
            >
              {uvaDirect.connected
                ? `UVa：${uvaDirect.username}`
                : user
                  ? `會員：${user.userName ?? '已登入'}`
                  : uvaDirect.enabled
                    ? 'UVa 帳號 / 設定'
                    : '個人設定'}
            </Link>
          </div>

          {/* Mobile & Tablet Horizontal Nav */}
          <nav
            aria-label="行動版主要導覽"
            className="flex lg:hidden w-full items-center gap-1.5 overflow-x-auto pt-1 pb-0.5 border-t"
            style={{ borderColor: 'var(--line)' }}
          >
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap hover:no-underline"
                  style={{
                    background: active ? 'var(--accent-soft)' : 'transparent',
                    color: active ? 'var(--accent)' : 'var(--muted)',
                  }}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>

      {sessionExpiredNotice && (
        <div className="max-w-[1440px] w-full mx-auto px-4 pt-3">
          <div className="cper-notice cper-notice-warn flex flex-wrap items-center justify-between gap-3">
            <span>{sessionExpiredNotice}</span>
            <button type="button" onClick={signInWithGitHub} className="cper-btn text-xs">
              重新以 GitHub 登入
            </button>
          </div>
        </div>
      )}

      {guestMergePreview && (
        <div className="max-w-[1440px] w-full mx-auto px-4 pt-3">
          <div
            role="region"
            aria-label="訪客本機資料合併預覽"
            className="cper-notice flex flex-wrap items-center justify-between gap-3"
          >
            <div>
              <strong>偵測到訪客本機學習紀錄（合併預覽）：</strong>
              <span>
                共 {guestMergePreview.drafts} 份程式草稿、{guestMergePreview.notes} 則筆記、
                {guestMergePreview.bookmarks} 題收藏、{guestMergePreview.contests} 場模擬考。是否合併至目前會員雲端帳號？（若與雲端同題內容不同，將自動同時保留兩份於衝突清單，絕不靜默覆寫。）
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void confirmGuestMerge()}
                className="cper-btn cper-btn-primary text-xs"
              >
                確認合併至雲端
              </button>
              <button type="button" onClick={dismissGuestMerge} className="cper-btn text-xs">
                暫不匯入
              </button>
            </div>
          </div>
        </div>
      )}

      <main
        id="main-content"
        tabIndex={-1}
        className={
          isWorkspaceRoute
            ? 'flex-1 w-full max-w-[1720px] mx-auto px-3 sm:px-5 py-4'
            : 'flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 py-7'
        }
      >
        {children}
      </main>

      <footer
        className="border-t py-4 px-4 text-center text-xs"
        style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}
      >
        CPER {APP_VERSION_TAG} · 公開非商業 CPE 練習平台 · NT$0 免費架構
        {siteStats
          ? ` · 全站累計 ${siteStats.uniqueVisitors.toLocaleString('en-US')} 人使用 / 協助解題 ${siteStats.uniqueAssistedSolves.toLocaleString('en-US')} 題次`
          : ''}{' '}
        · <Link href="/about">資料來源、授權與服務限制說明</Link>
      </footer>

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-sm rounded-lg px-4 py-2.5 text-sm font-medium shadow-lg"
          style={{ background: 'var(--ink)', color: 'var(--bg-elevated)' }}
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
