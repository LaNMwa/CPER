'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import type { ProblemRecord } from '@/features/catalog/types';
import { useCper } from '@/features/progress/CperProvider';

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
    notify,
    signInWithGitHub,
    signOut,
    flushCloudSyncNow,
    resolveConflict,
    linkAndSyncUva,
    unlinkUva,
    exportCurrentDataJson,
    clearLocalGuestData,
    deleteMemberAccount,
  } = useCper();

  const [uvaInput, setUvaInput] = useState(partition.uvaLink?.username ?? '');
  const [uvaBusy, setUvaBusy] = useState(false);
  const [uvaFeedback, setUvaFeedback] = useState<string | null>(null);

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
        `確定將連結帳號由「${partition.uvaLink.username}」更換為「${trimmed}」？舊帳號的公開匯入紀錄將被替換，避免跨帳號混計 AC。`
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
    notify('已匯出目前工作區 JSON 資料');
  };

  const savedFavoritesAndNotes = Object.values(partition.workspaces).filter(
    (w) => (w.isBookmarked || w.note.trim().length > 0) && problemsById[w.problemId]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
          個人設定、同步與帳號管理
        </h1>
        <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>
          管理 GitHub 會員登入、跨裝置同步衝突、公開 UVa 帳號關聯、收藏筆記與資料匯出／刪除。
        </p>
      </div>

      {/* Conflict Resolution Panel (FR-SYNC-01) */}
      {partition.conflicts.length > 0 && (
        <section className="cper-card space-y-4 border-2" style={{ borderColor: 'var(--warn-border)' }}>
          <div>
            <h2 className="text-lg font-bold m-0">
              跨裝置草稿／筆記版本衝突（共 {partition.conflicts.length} 筆待確認）
            </h2>
            <p className="text-xs m-0 mt-1" style={{ color: 'var(--muted)' }}>
              系統已同時完整保留本機版本與雲端版本，請逐筆選擇要採用的版本：
            </p>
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
                      保留本機版本並同步
                    </button>
                    <button
                      type="button"
                      onClick={() => void resolveConflict(conf.id, 'keep_remote')}
                      className="cper-btn text-xs"
                    >
                      採用雲端版本（Rev {conf.remoteRevision}）
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <div className="text-xs font-bold mb-1">本機草稿版本：</div>
                    <pre className="cper-codebox text-xs max-h-44 overflow-y-auto m-0">
                      {conf.localSource}
                    </pre>
                  </div>
                  <div>
                    <div className="text-xs font-bold mb-1">
                      雲端現有版本（Revision {conf.remoteRevision}）：
                    </div>
                    <pre className="cper-codebox text-xs max-h-44 overflow-y-auto m-0">
                      {conf.remoteSource}
                    </pre>
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* GitHub OAuth & Cloud Sync (FR-AUTH-01, FR-SYNC-01) */}
        <section className="cper-card space-y-3">
          <h2 className="text-lg font-bold m-0">會員登入與跨裝置同步（GitHub OAuth）</h2>

          {user ? (
            <div className="space-y-3">
              <div className="cper-notice cper-notice-ok text-xs">
                已登入會員：<strong>{user.userName ?? user.email ?? user.id}</strong> · 同步狀態：
                <strong>{syncState}</strong>
                {lastCloudSyncError ? `（錯誤：${lastCloudSyncError}）` : ''}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void flushCloudSyncNow()}
                  className="cper-btn cper-btn-primary text-xs"
                >
                  立即同步雲端資料
                </button>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="cper-btn text-xs"
                >
                  登出（清除此裝置會員快取）
                </button>
              </div>
            </div>
          ) : supabaseEnabled ? (
            <div className="space-y-3">
              <p className="text-sm m-0" style={{ color: 'var(--muted)' }}>
                訪客不需登入即可完整練習。登入 GitHub 後可跨裝置同步草稿、Markdown 筆記、收藏與模擬考紀錄。
              </p>
              <button
                type="button"
                onClick={() => void signInWithGitHub()}
                className="cper-btn cper-btn-primary text-sm"
              >
                使用 GitHub 帳號登入 →
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="cper-notice cper-notice-warn text-xs">
                <strong>本機訪客模式（尚未設定 Supabase 環境變數）：</strong>
                GitHub OAuth 與 PostgreSQL RLS 程式碼及遷移檔已完整實作，待於 <code>.env.local</code> 填入{' '}
                <code>NEXT_PUBLIC_SUPABASE_URL</code> 與 <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> 後自動啟用。本站絕不偽造假登入狀態。
              </div>
              <button type="button" disabled className="cper-btn text-xs">
                使用 GitHub 登入（需設定 Supabase 環境變數）
              </button>
            </div>
          )}
        </section>

        {/* UVa Public Username Link & Read-Only Sync (FR-UVA-02, FR-UVA-03) */}
        <section className="cper-card space-y-3">
          <h2 className="text-lg font-bold m-0">UVa 公開帳號關聯與評測同步</h2>
          <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
            查詢 uHunt 公開唯讀紀錄以統計 AC 與模擬考時間窗得分。
            <strong>公開 username 關聯不等於所有權驗證，本站絕不索取 UVa 密碼。</strong>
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
              {uvaBusy ? '同步中…' : '連結／同步公開紀錄'}
            </button>
            {partition.uvaLink && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('確定解除 UVa 公開帳號連結並清除已匯入之評測紀錄？')) {
                    void unlinkUva();
                    setUvaInput('');
                    setUvaFeedback(null);
                  }
                }}
                className="cper-btn text-xs"
              >
                解除連結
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
                ? `已連結：${partition.uvaLink.username}（UID ${partition.uvaLink.uid}）· 共 ${partition.uvaSubmissions.length} 筆公開紀錄 · 上次同步：${partition.uvaLink.lastSyncAt ? new Date(partition.uvaLink.lastSyncAt).toLocaleString('zh-TW') : '無'}`
                : '尚未連結公開 UVa username。')}
          </p>
        </section>

        {/* Data Portability & Deletion (FR-ADMIN-02) */}
        <section className="cper-card space-y-3">
          <h2 className="text-lg font-bold m-0">資料可攜與清除（FR-ADMIN-02）</h2>
          <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
            隨時將您的程式草稿、個人筆記、收藏、模擬考與同步紀錄匯出為標準 JSON 備份（不含任何內部 token 或密鑰）。
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleExportJson()}
              className="cper-btn text-xs"
            >
              匯出個人資料 JSON
            </button>

            <button
              type="button"
              onClick={() => {
                if (
                  window.confirm(
                    '確定清除此瀏覽器內的訪客本機資料？建議先點擊「匯出個人資料 JSON」備份。'
                  )
                ) {
                  void clearLocalGuestData();
                }
              }}
              className="cper-btn cper-btn-danger text-xs"
            >
              清除訪客本機資料
            </button>
          </div>

          {user && (
            <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--line)' }}>
              <div className="text-xs font-bold" style={{ color: 'var(--err-ink)' }}>
                危險操作：永久刪除會員雲端帳號與所有私有資料
              </div>
              <div className="flex flex-wrap gap-2 items-center">
                <input
                  type="text"
                  placeholder="輸入 DELETE_MY_ACCOUNT 確認"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  className="cper-input text-xs w-56"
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
                  {deletingAccount ? '刪除中…' : '確認永久刪除帳號'}
                </button>
              </div>
              {deleteError && (
                <p className="text-xs m-0" style={{ color: 'var(--err-ink)' }}>
                  {deleteError}
                </p>
              )}
            </div>
          )}
        </section>

        {/* Bookmarks & Notes Quick Index */}
        <section className="cper-card space-y-3">
          <h2 className="text-lg font-bold m-0">
            收藏與筆記題目（共 {savedFavoritesAndNotes.length} 題）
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
                      href={`/problems/${encodeURIComponent(p.id)}`}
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
      </div>
    </div>
  );
}
