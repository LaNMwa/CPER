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

  // Public uHunt read-only lookup state
  const [uvaInput, setUvaInput] = useState(partition.uvaLink?.username ?? '');
  const [uvaBusy, setUvaBusy] = useState(false);
  const [uvaFeedback, setUvaFeedback] = useState<string | null>(null);

  // Optional experimental direct login state (only rendered if operator explicitly enabled uvaDirect)
  const [directUser, setDirectUser] = useState(partition.uvaLink?.username ?? '');
  const [directPass, setDirectPass] = useState('');
  const [directBusy, setDirectBusy] = useState(false);
  const [directFeedback, setDirectFeedback] = useState<string | null>(null);

  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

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
        `確定將關聯帳號由「${partition.uvaLink.username}」更換為「${trimmed}」？舊帳號已匯入的公開紀錄將被替換，避免跨帳號混計 AC。`
      )
    ) {
      return;
    }

    setUvaBusy(true);
    setUvaFeedback('正在向 uHunt 公開服務查詢提交紀錄…');
    const res = await linkAndSyncUva(trimmed);
    setUvaFeedback(res.message);
    setUvaBusy(false);
  };

  const handleDirectLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directUser.trim() || !directPass) {
      setDirectFeedback('請輸入 UVa 帳號與密碼。');
      return;
    }
    setDirectBusy(true);
    setDirectFeedback('正在連線至 onlinejudge.org…');
    const res = await loginDirectUva(directUser.trim(), directPass);
    setDirectPass('');
    setDirectFeedback(res.message);
    setDirectBusy(false);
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
          notify('已匯出會員完整資料 JSON');
          return;
        }
      } catch {
        // Fallback to local export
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
    notify('已匯出個人學習資料 JSON 備份');
  };

  const savedFavoritesAndNotes = Object.values(partition.workspaces).filter(
    (w) => (w.isBookmarked || w.note.trim().length > 0) && problemsById[w.problemId]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
          個人設定與資料管理
        </h1>
        <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>
          管理此瀏覽器的學習資料備份、公開 UVa 帳號紀錄關聯，以及收藏與個人筆記清單。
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
                      採用雲端版本
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Browser Local Storage & JSON Portability */}
        <section className="cper-card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold m-0">瀏覽器本機儲存與 JSON 備份</h2>
            <span className="cper-tag text-xs">免登入自動儲存</span>
          </div>
          <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
            您的程式碼草稿、自訂測資、個人筆記、收藏、模擬考與已同步紀錄皆獨立保存在<strong>此瀏覽器的 IndexedDB</strong> 中，不同使用者互不干擾。若需更換電腦或瀏覽器，可隨時匯出與匯入 JSON 備份檔。
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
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

        {/* 2. Read-Only Public UVa Account Sync via uHunt */}
        <section className="cper-card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold m-0">UVa 公開帳號關聯與評測同步</h2>
            <span className="cper-tag cper-tag-subtle text-xs">唯讀公開查詢 · 免密碼</span>
          </div>
          <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
            輸入您的 UVa Online Judge 公開使用者名稱，即可透過 uHunt 公開唯讀服務同步歷來 AC 紀錄與模擬考時間窗成績（公開帳號關聯非身分驗證，本站不索取 UVa 密碼；若遇 uHunt 外部服務維護，既有紀錄與本機練習進度皆完整保留）。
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
              className="cper-btn cper-btn-primary text-xs"
            >
              {uvaBusy ? '同步中…' : '查詢／同步公開紀錄'}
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
                解除關聯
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
                ? `已關聯帳號：${partition.uvaLink.username}（UID ${partition.uvaLink.uid}）· 共 ${partition.uvaSubmissions.length} 筆公開紀錄`
                : '尚未關聯公開 UVa 帳號。')}
          </p>
        </section>

        {/* 3. Bookmarks & Notes Quick Index */}
        <section className="cper-card space-y-3">
          <h2 className="text-lg font-bold m-0">
            收藏與筆記題目（共 {savedFavoritesAndNotes.length} 題）
          </h2>
          {savedFavoritesAndNotes.length === 0 ? (
            <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
              目前尚無收藏或撰寫個人筆記的題目。可在任一題目工作區點擊「☆ 收藏」或切換至「個人筆記」分頁開始記錄。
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

        {/* 4. Cloud Account Sync Status */}
        <section className="cper-card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold m-0">跨裝置雲端同步</h2>
            <span className="cper-tag cper-tag-subtle text-xs">
              {user ? '已登入' : supabaseEnabled ? '選用功能' : '公開站未啟用'}
            </span>
          </div>

          {user ? (
            <div className="space-y-3 text-xs">
              <div className="cper-notice cper-notice-ok">
                已登入會員：<strong>{user.userName ?? user.email ?? user.id}</strong>（狀態：{syncState}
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
                  登出帳號
                </button>
              </div>
              <div className="pt-2 border-t flex flex-wrap gap-2 items-center" style={{ borderColor: 'var(--line)' }}>
                <input
                  type="text"
                  placeholder="輸入 DELETE_MY_ACCOUNT 確認刪除"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  className="cper-input text-xs w-60"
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
                  永久刪除雲端帳號
                </button>
                {deleteError && <span style={{ color: 'var(--err-ink)' }}>{deleteError}</span>}
              </div>
            </div>
          ) : supabaseEnabled ? (
            <div className="space-y-3">
              <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
                登入 GitHub 帳號後可於不同裝置間同步程式碼草稿、個人筆記、收藏與模擬考紀錄。
              </p>
              <button
                type="button"
                onClick={() => void signInWithGitHub()}
                className="cper-btn cper-btn-primary text-xs"
              >
                使用 GitHub 帳號登入 →
              </button>
            </div>
          ) : (
            <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
              目前公開網站預設採用免登入瀏覽器本機儲存模式，未啟用雲端帳號同步服務，個人資料不會上傳至本站資料庫。如需跨電腦攜帶練習進度，請使用左方「匯出／匯入 JSON 備份檔」功能。
            </p>
          )}
        </section>
      </div>

      {/* Optional experimental direct UVa panel — hidden on public site where uvaDirect.enabled is false */}
      {uvaDirect.enabled && (
        <section className="cper-card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold m-0">實驗性 UVa 直連測試（僅供受控本機環境）</h2>
            <span className="cper-tag cper-tag-subtle text-xs">
              {uvaDirect.connected ? `已連線：${uvaDirect.username}` : '實驗模式'}
            </span>
          </div>
          {uvaDirect.connected ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={directBusy}
                onClick={async () => {
                  setDirectBusy(true);
                  const res = await syncDirectUva();
                  setDirectFeedback(res.message);
                  setDirectBusy(false);
                }}
                className="cper-btn text-xs"
              >
                同步紀錄
              </button>
              <button
                type="button"
                disabled={directBusy}
                onClick={() => void logoutDirectUva()}
                className="cper-btn text-xs"
              >
                登出
              </button>
            </div>
          ) : (
            <form onSubmit={handleDirectLogin} className="flex flex-wrap gap-2">
              <input
                type="text"
                autoComplete="username"
                placeholder="UVa Username"
                value={directUser}
                onChange={(e) => setDirectUser(e.target.value)}
                disabled={directBusy}
                className="cper-input text-xs w-44"
              />
              <input
                type="password"
                autoComplete="current-password"
                placeholder="UVa Password"
                value={directPass}
                onChange={(e) => setDirectPass(e.target.value)}
                disabled={directBusy}
                className="cper-input text-xs w-44"
              />
              <button type="submit" disabled={directBusy} className="cper-btn text-xs">
                登入
              </button>
            </form>
          )}
          {directFeedback && <p className="text-xs m-0">{directFeedback}</p>}
        </section>
      )}
    </div>
  );
}
