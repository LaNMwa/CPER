# CPER 實作與驗收紀錄

## v0.4.0 Release Polish 現況（2026-12-10）
- 公開部署網址：`https://cper.vercel.app`（GitHub：`https://github.com/LaNMwa/CPER`）。
- 修正 Vercel Serverless 執行期 `server-data.ts` 題庫讀取方式（改為靜態 ES JSON `import`），所有動態題目、選集、歷屆試卷與 PDF 代理路由均正常運作。
- 建立單一版本來源 `src/lib/version.ts`（`v0.4.0`），修復 TLE 後執行狀態文字殘留與模擬考重整初始閃爍，移除公開介面中的 `localhost` 檔案路徑、重複提交入口與內部需求代碼，並預設停用未獲官方授權之 UVa 代理登入。
- 詳細部署與選用雲端同步步驟已移至 `docs/DEPLOYMENT.md`。

## v0.3.2 現況（2026-12-04）
目前以完整 Node / Next.js 模式交付。既有題號 slug 與模擬考 query 路由保留；不宣稱純靜態部署具備後端 PDF、磁碟備份或 UVa 直連。
直連與精簡交付修正見 CHANGELOG；測試依本次 TEST_PLAN 實測紀錄判定，舊版通過紀錄不代表新版本全功能已驗收。

## 1. 架構升級與完成範圍
本版已消除 v0.2.0–v0.2.2 因離線環境限制所採用的暫時無依賴預覽偏差，完整實作核准規格書（`docs/SPEC.md`、`docs/ARCHITECTURE.md`、`docs/DATABASE.md`、`docs/API.md`、`docs/DESIGN.md`）：

| 模組／需求 ID | v0.3.0 實作內容 |
|---|---|
| **FR-CAT-01..04 / FR-ADMIN-01** | `scripts/import_catalog.py` 自 `cpe.mcu.edu.tw` 與 `onlinejudge.org`（51 卷冊 4,961 題）產出可重現版本化 JSON：涵蓋 2010–2026 **全部 64 場歷屆試題（444 題次）**、1 場停辦紀錄、**CPE56（14×4）**、**CPE49（49 題）**、413 題精確 UVa 對應（含內部 `uva_pid` 與 7 題 Special Judge 標記）及 13 題獨立隔離之 CPE 變體。支援複合篩選、URL 參數保留與出題次數展開回場次。 |
| **FR-EDI-01..02** | 自託管 **Monaco Editor**（`/vendor/monaco/vs` 懶載入），支援 C++ 語法高亮、行號、括號配對、`⌘/Ctrl+Enter` 快捷執行、重設二次確認、複製與下載 `.cpp`、桌面左右可拖曳調整分割寬度、360px 行動版三欄分頁；草稿儲存於 **IndexedDB**（依 `guest` 與 `user:<uuid>` 嚴格分區，1 秒內自動寫入、`beforeunload` 離頁保護、登出自動清除會員私有快取）。 |
| **FR-RUN-01..03** | 瀏覽器 **WebAssembly Clang C++17**（`@yowasp/clang@22.0.0-git20695-13`）與獨立 ES Module Web Worker（`public/workers/cpp-runner.worker.js`）＋零網路／零宿主檔案之 `wasi_snapshot_preview1` 沙盒。透過虛擬 `-isystem /compat` 原生支援 `#include <bits/stdc++.h>` 而不改寫使用者原始碼；嚴格區分 `OK`、`CE`、`RE`、`TLE`（3 秒強制終止 Worker）、`OUTPUT_LIMIT`（64 KiB）、`MEMORY_LIMIT`（128 MiB + `sbrk` 攔截）、`CANCELLED`、`UNAVAILABLE`；預設僅正規化 CRLF 並支援 Special Judge 非精確提示。 |
| **FR-UVA-01..03 / FR-REMOTE-01..03 / FR-EXT-01** | 提供預填 `uva_pid` 之 **UVa 題目專屬提交頁直達入口** 與 Quick Submit；實作 uHunt 唯讀同步（`/api/uva/link`、`/api/uva/sync`、`/api/uva/public-sync`）與精確 Submission ID 追蹤（`/api/uva/verdict`，最多輪詢 4 次）。完成 UVa 官網註冊與登入機制實測調查（詳見 `docs/REMOTE_JUDGE.md`），確認無公開委派提交 API，故 `/api/remote/[...action]` 預設安全停用（Gate `G6`）。 |
| **FR-AUTH-01 / FR-SYNC-01 / FR-ADMIN-02** | 實作 Supabase GitHub OAuth（`/auth/callback`）、訪客資料登入合併預覽、跨裝置 Revision CAS 儲存（`/api/workspace/save`，`409` 自動雙份保存於 `workspace_conflicts` 並提供並排解決介面）、離線待同步佇列、會員匯出（`GET /api/account/export`）與二次確認刪除帳號（`DELETE /api/account`），並附完整 SQL 遷移檔 `supabase/migrations/0001_init_cper.sql`、`0002_seed_problem_index.sql` 與雙帳號 RLS 測試腳本 `scripts/verify_supabase_rls.mjs`。 |
| **FR-LEARN-01..03 / FR-EXAM-01..02 / FR-AI-01..02** | 安全無 XSS Markdown 個人筆記、學習總覽 42 天活動圖、CPE56 14 類別覆蓋率與可解釋推薦路徑（1/3/5 題目標）；180 分鐘模擬考（含工作區內即時倒數、隱藏提示題解、時間窗內 UVa AC 嚴格計分）；14 大題型學習指南與 19 題經 `clang++ -std=c++17` 驗證之自製測資（維持 `draft` 待人工審核）。 |

## 2. 需要使用者協助或人工確認的部署項目
1. **設定雲端環境變數（啟用 GitHub OAuth 與跨裝置同步）**：
   - 建立免費 [Supabase](https://supabase.com/) 專案（確認關閉付費超額），在 SQL Editor 依序執行 `supabase/migrations/0001_init_cper.sql` 與 `supabase/migrations/0002_seed_problem_index.sql`。
   - 於 GitHub Developer Settings 建立 OAuth App，Callback URL 設為 Supabase 提供的 `https://<project-ref>.supabase.co/auth/v1/callback`，並在 Supabase Auth URL Configuration 加入網站網址 `/auth/callback`。
   - 複製 `.env.example` 為 `.env.local`（或設定於 Vercel Hobby 環境變數），填入 `NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_ANON_KEY` 與服務端專用 `SUPABASE_SERVICE_ROLE_KEY`。
   - 可使用兩個測試會員帳號 JWT 執行 `node scripts/verify_supabase_rls.mjs` 驗證線上 RLS 隔離。
2. **等待 uHunt 公開 API 恢復後驗收線上評測同步**：
   - 本輪（2026-12-02）實測 `https://uhunt.onlinejudge.org/api/*` 回傳 `502 Bad Gateway`；待 uHunt 恢復正常後，可直接於「個人設定」測試公開 UVa 帳號同步與 Submission ID 精確追蹤。
3. **人工審查離線學習草稿**：
   - `data/content/learning_content.json`（19 題）與 `data/content/topics.json`（14 類）維持 `review_status: "draft"`，經人工審閱確認無誤後再改為 `"reviewed"`。

題目、場次與選集詳情頁採 Node 按需伺服器渲染，避免將完整題庫重複預建到數百份 HTML／RSC。網址與資料不變；完整功能仍需 Node 伺服器。
