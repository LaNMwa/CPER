'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import type { ProblemRecord } from '@/features/catalog/types';
import { useCper } from '@/features/progress/CperProvider';
import { problemHref } from '@/lib/paths';

export function ProfileClient({
  problemsById,
}: {
  problemsById: Record<string, ProblemRecord>;
}) {
  const {
    supabaseEnabled,
    user,
    syncState,
    lastCloudSyncError,
    partition,
    uvaDirect,
    notify,
    signInWithGitHub,
    signOut,
    flushCloudSyncNow,
    resolveConflict,
    loginDirectUva,
    logoutDirectUva,
    syncDirectUva,
    linkAndSyncUva,
    unlinkUva,
    exportCurrentDataJson,
    importLocalDataJson,
    clearLocalGuestData,
    deleteMemberAccount,
  } = useCper();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Direct UVa login form state
  const [directUser, setDirectUser] = useState(partition.uvaLink?.username ?? '');
  const [directPass, setDirectPass] = useState('');
  const [directBusy, setDirectBusy] = useState(false);
  const [directFeedback, setDirectFeedback] = useState<string | null>(null);

  // Public uHunt read-only fallback state
  const [uvaInput, setUvaInput] = useState(partition.uvaLink?.username ?? '');
  const [uvaBusy, setUvaBusy] = useState(false);
  const [uvaFeedback, setUvaFeedback] = useState<string | null>(null);

  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleDirectLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directUser.trim() || !directPass) {
      setDirectFeedback('請輸入您的 UVa 帳號與密碼。');
      return;
    }
    setDirectBusy(true);
    setDirectFeedback('正在直接連線至 onlinejudge.org 登入並同步您的解題紀錄…');
    const res = await loginDirectUva(directUser.trim(), directPass);
    setDirectPass('');
    setDirectFeedback(res.message);
    setDirectBusy(false);
  };

  const handleDirectResync = async () => {
    setDirectBusy(true);
    setDirectFeedback('正在從 onlinejudge.org 同步最新已解題目與提交狀態…');
    const res = await syncDirectUva();
    setDirectFeedback(res.message);
    setDirectBusy(false);
  };

  const handleUvaSync = async () => {
    const trimmed = uvaInput.trim();
    if (!trimmed) {
      setUvaFeedback('請輸入公開 UVa username。');
      return;
    }
    if (
      partition.uvaLink &&
      partition.uvaLink.username.toLowerCase() !== trimmed.toLowerCase() &&
      !window.confirm(
        `確定將連結帳號由「${partition.uvaLink.username}」更換為「${trimmed}」？舊帳號的匯入紀錄將被替換，避免跨帳號混計 AC。`
      )
    ) {
      return;
    }

    setUvaBusy(true);
    setUvaFeedback('正在查詢 uHunt 公開 API…');
    const res = await linkAndSyncUva(trimmed);
    setUvaFeedback(res.message);
    setUvaBusy(false);
  };

  const handleExportJson = async () => {
    if (user && supabaseEnabled) {
      try {
        const res = await fetch('/api/account/export', { cache: 'no-store' });
        if (res.ok) {
          const text = await res.text();
          const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
          const u = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = u;
          a.download = `cper-member-export-${new Date().toISOString().slice(0, 10)}.json`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(u), 500);
          notify('已匯出雲端會員完整資料 JSON');
          return;
        }
      } catch {
        // Fallback to local partition export below
      }
    }

    const json = exportCurrentDataJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const u = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = u;
    a.download = `cper-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 500);
    notify('已匯出本機工作區 JSON 備份');
  };

  const savedFavoritesAndNotes = Object.values(partition.workspaces).filter(
    (w) => (w.isBookmarked || w.note.trim().length > 0) && problemsById[w.problemId]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
          UVa 站內直連與本機資料管理
        </h1>
        <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>
          登入您的 UVa Online Judge 帳號後，即可直接在 CPER 站內閱讀原題 PDF、編譯測試 C++ 並一鍵繳交至 UVa 取得即時判題結果；所有草稿、筆記與解題紀錄均自動儲存於本機資料庫。
        </p>
      </div>

      {/* Conflict Resolution Panel (if any) */}
      {partition.conflicts.length > 0 && (
        <section className="cper-card space-y-4 border-2" style={{ borderColor: 'var(--warn-border)' }}>
          <div>
            <h2 className="text-lg font-bold m-0">
              草稿／筆記版本衝突（共 {partition.conflicts.length} 筆待確認）
            </h2>
          </div>

          {partition.conflicts.map((conf) => {
            const prob = problemsById[conf.problemId];
            return (
              <div
                key={conf.id}
                className="rounded-lg border p-4 space-y-3"
                style={{ borderColor: 'var(--line)' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong>
                    {prob ? `UVa ${prob.uva_number ?? prob.listed_number} · ${prob.title}` : conf.problemId}
                  </strong>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void resolveConflict(conf.id, 'keep_local')}
                      className="cper-btn cper-btn-primary text-xs"
                    >
                      保留本機版本
                    </button>
                    <button
                      type="button"
                      onClick={() => void resolveConflict(conf.id, 'keep_remote')}
                      className="cper-btn text-xs"
                    >
                      採用遠端版本（Rev {conf.remoteRevision}）
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Primary Card: Direct UVa Online Judge Login & One-Click In-Site Submission */}
        <section className="cper-card space-y-3 border-2" style={{ borderColor: 'var(--accent)' }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold m-0">🚀 UVa Online Judge 站內直連登入</h2>
            <span className="cper-tag text-xs">
              {uvaDirect.connected
                ? `已連線：${uvaDirect.username}`
                : uvaDirect.enabled
                  ? '直連已就緒'
                  : '未啟用'}
            </span>
          </div>

          <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
            連線至 <code>onlinejudge.org</code> 後，可在每一題工作區直接點擊「站內一鍵繳交至 UVa」並即時查看 Accepted / Wrong Answer / Compile Error 結果，同時自動匯入您在 UVa 官網的歷來 AC 紀錄（不依賴 uHunt API）。密碼僅用於向 UVa 取得當次連線 Cookie，絕不寫入硬碟或資料庫。
          </p>

          {uvaDirect.connected ? (
            <div className="space-y-3">
              <div className="cper-notice cper-notice-ok text-xs">
                目前已連上 UVa 官網帳號：<strong>{uvaDirect.username}</strong> · 已同步{' '}
                <strong>{partition.uvaSubmissions.length}</strong> 筆評測／AC 紀錄。
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={directBusy}
                  onClick={() => void handleDirectResync()}
                  className="cper-btn cper-btn-primary text-xs"
                >
                  {directBusy ? '同步中…' : '↻ 立即從 UVa 官網同步最新紀錄'}
                </button>
                <button
                  type="button"
                  disabled={directBusy}
                  onClick={() => void logoutDirectUva()}
                  className="cper-btn text-xs"
                >
                  登出 UVa 直連連線
                </button>
              </div>
            </div>
          ) : uvaDirect.enabled ? (
            <form onSubmit={handleDirectLogin} className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  autoComplete="username"
                  placeholder="UVa Username 帳號"
                  value={directUser}
                  onChange={(e) => setDirectUser(e.target.value)}
                  disabled={directBusy}
                  className="cper-input text-sm"
                />
                <input
                  type="password"
                  autoComplete="current-password"
                  placeholder="UVa Password 密碼"
                  value={directPass}
                  onChange={(e) => setDirectPass(e.target.value)}
                  disabled={directBusy}
                  className="cper-input text-sm"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={directBusy}
                  className="cper-btn cper-btn-primary text-xs px-4 py-2"
                >
                  {directBusy ? '連線登入 UVa 中…' : '登入 UVa 並同步解題紀錄'}
                </button>
                <a
                  href="https://onlinejudge.org/index.php?option=com_comprofiler&task=registers"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs"
                >
                  還沒有 UVa 帳號？前往官網免費註冊 ↗
                </a>
              </div>
            </form>
          ) : (
            <div className="cper-notice text-xs">
              {uvaDirect.reason ?? 'UVa 直連目前無法使用，可先使用官方提交頁與公開紀錄同步。'}
            </div>
          )}

          {directFeedback && (
            <p role="status" className="text-xs m-0 font-medium" style={{ color: 'var(--accent)' }}>
              {directFeedback}
            </p>
          )}
        </section>

        {/* Local Storage & JSON Backup */}
        <section className="cper-card space-y-3">
          <h2 className="text-lg font-bold m-0">💾 瀏覽器獨立資料庫與 JSON 備份／還原</h2>
          <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
            每位使用者的程式碼草稿、自訂測資、個人筆記、收藏、模擬考與 UVa 紀錄皆獨立儲存在<strong>各自瀏覽器的 IndexedDB</strong> 中（多人同時使用公開網站互不干擾，亦不需設定外部資料庫），並支援一鍵匯出與匯入 JSON 備份檔攜帶至不同電腦。
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleExportJson()}
              className="cper-btn cper-btn-primary text-xs"
            >
              匯出個人資料 JSON 備份
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="cper-btn text-xs"
            >
              匯入 JSON 備份檔
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                const text = await file.text();
                await importLocalDataJson(text);
              }}
            />

            <button
              type="button"
              onClick={() => {
                if (
                  window.confirm(
                    '確定清除此瀏覽器內的儲存資料？建議先點擊「匯出個人資料 JSON 備份」。'
                  )
                ) {
                  void clearLocalGuestData();
                }
              }}
              className="cper-btn cper-btn-danger text-xs"
            >
              清除此瀏覽器資料
            </button>
          </div>
        </section>

        {/* Bookmarks & Notes Quick Index */}
        <section className="cper-card space-y-3">
          <h2 className="text-lg font-bold m-0">
            ★ 收藏與筆記題目（共 {savedFavoritesAndNotes.length} 題）
          </h2>
          {savedFavoritesAndNotes.length === 0 ? (
            <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
              目前尚無收藏或撰寫個人筆記的題目。
            </p>
          ) : (
            <div className="divide-y max-h-64 overflow-y-auto" style={{ borderColor: 'var(--line)' }}>
              {savedFavoritesAndNotes.map((w) => {
                const p = problemsById[w.problemId];
                return (
                  <div
                    key={w.problemId}
                    className="py-2 flex items-center justify-between gap-2 text-sm"
                  >
                    <Link
                      href={problemHref(p.id)}
                      className="font-semibold truncate"
                    >
                      {p.mapping_status === 'exact'
                        ? `UVa ${p.uva_number}`
                        : `CPE (${p.listed_number})`}{' '}
                      · {p.title}
                    </Link>
                    <div className="flex items-center gap-1.5 text-xs shrink-0">
                      {w.isBookmarked && <span className="cper-tag text-[11px]">★ 收藏</span>}
                      {w.note.trim() && (
                        <span className="cper-tag cper-tag-subtle text-[11px]">筆記</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Read-Only Public uHunt Lookup (kept available & tested) */}
        <section className="cper-card space-y-3">
          <h2 className="text-lg font-bold m-0">uHunt 公開唯讀紀錄查詢（免密碼備援）</h2>
          <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
            若僅需以公開帳號名稱查詢 uHunt 歷史紀錄可使用此處（註：若 uHunt 上游維護回傳 502，請直接使用左方「UVa 站內直連登入」即可直接自 UVa 官網同步）。
          </p>

          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              aria-label="UVa 公開帳號名稱"
              placeholder="輸入公開 UVa username"
              maxLength={64}
              value={uvaInput}
              onChange={(e) => setUvaInput(e.target.value)}
              className="cper-input flex-1 min-w-[180px]"
            />
            <button
              type="button"
              data-testid="uva-sync-btn"
              disabled={uvaBusy}
              onClick={() => void handleUvaSync()}
              className="cper-btn text-xs"
            >
              {uvaBusy ? '同步中…' : '查詢 uHunt 公開紀錄'}
            </button>
            {partition.uvaLink && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('確定解除 UVa 帳號關聯並清除已匯入之評測紀錄？')) {
                    void unlinkUva();
                    setUvaInput('');
                    setUvaFeedback(null);
                  }
                }}
                className="cper-btn text-xs"
              >
                清除同步紀錄
              </button>
            )}
          </div>

          <p
            role="status"
            data-testid="uva-sync-status"
            className="text-xs m-0"
            style={{ color: 'var(--muted)' }}
          >
            {uvaFeedback ??
              (partition.uvaLink
                ? `目前記錄帳號：${partition.uvaLink.username}（UID ${partition.uvaLink.uid}）· 共 ${partition.uvaSubmissions.length} 筆紀錄 · 狀態：${partition.uvaLink.lastSyncStatus}`
                : '尚未連結 UVa 帳號。')}
          </p>
        </section>
      </div>

      {/* Optional Cloud Sync Accordion (collapsed by default for simplicity) */}
      <details className="cper-card">
        <summary className="cursor-pointer font-bold text-sm">
          進階選用功能：跨裝置雲端同步（GitHub OAuth / Supabase · 本地專題模式可略過）
        </summary>
        <div className="pt-3 mt-3 border-t space-y-3 text-xs" style={{ borderColor: 'var(--line)' }}>
          {user ? (
            <div className="space-y-2">
              <div>
                已登入雲端會員：<strong>{user.userName ?? user.email ?? user.id}</strong>（狀態：{syncState}
                {lastCloudSyncError ? ` · ${lastCloudSyncError}` : ''}）
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void flushCloudSyncNow()}
                  className="cper-btn cper-btn-primary text-xs"
                >
                  立即同步雲端
                </button>
                <button type="button" onClick={() => void signOut()} className="cper-btn text-xs">
                  登出雲端帳號
                </button>
              </div>
              <div className="pt-2 flex flex-wrap gap-2 items-center">
                <input
                  type="text"
                  placeholder="輸入 DELETE_MY_ACCOUNT 刪除雲端帳號"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  className="cper-input text-xs w-64"
                />
                <button
                  type="button"
                  disabled={deleteConfirmText !== 'DELETE_MY_ACCOUNT' || deletingAccount}
                  onClick={async () => {
                    setDeletingAccount(true);
                    const r = await deleteMemberAccount();
                    if (!r.ok) setDeleteError(r.message);
                    setDeletingAccount(false);
                  }}
                  className="cper-btn cper-btn-danger text-xs"
                >
                  永久刪除雲端資料
                </button>
                {deleteError && <span style={{ color: 'var(--err-ink)' }}>{deleteError}</span>}
              </div>
            </div>
          ) : supabaseEnabled ? (
            <div className="flex flex-wrap items-center gap-3">
              <span style={{ color: 'var(--muted)' }}>
                若需在多台電腦同步草稿，可選用 GitHub 登入：
              </span>
              <button
                type="button"
                onClick={() => void signInWithGitHub()}
                className="cper-btn text-xs"
              >
                使用 GitHub 帳號登入 →
              </button>
            </div>
          ) : (
            <p className="m-0" style={{ color: 'var(--muted)' }}>
              目前採用純本地資料庫模式（IndexedDB + <code>data/local/user_store.json</code>），無須設定雲端環境變數即可完整運作。日後若欲擴充雲端同步，再於 <code>.env.local</code> 設定 Supabase 即可。
            </p>
          )}
        </div>
      </details>
    </div>
  );
}
