# Changelog

## v0.3.0 — 2026-12-02（正式 Next.js 架構遷移與核心功能完成）
- **架構與編輯器（FR-EDI-01/02, NFR-03）**：遷移至 Next.js 16 (App Router) + TypeScript strict + Tailwind CSS；整合自託管 Monaco Editor（支援 C++ 語法高亮、快捷鍵執行、桌面可調左右分割寬度、360px 行動版分頁）與依訪客／會員分區之 IndexedDB 本機儲存（含登出自動清除私有快取）。
- **瀏覽器 WASM C++17 編譯與執行（FR-RUN-01..03）**：整合 `@yowasp/clang` 與隔離 Web Worker + 自建受限 WASI Preview 1 沙盒；支援標準 STL 與虛擬 `<bits/stdc++.h>`（不改寫使用者原始碼），實測通過 CE 行號診斷、RE、3 秒無窮迴圈 TLE 終止、64 KiB 輸出洪水與 128 MiB 記憶體上限。
- **完整歷屆題庫與自製測資（FR-CAT-01..04, FR-AI-01/02, FR-ADMIN-01）**：完整匯入並核對 2010–2026 全部 64 場歷屆 CPE 試題（444 題次）、1 場疫情停辦紀錄、CPE56（14×4）與 CPE49（49 題），對照官方 UVa 51 卷冊分離 13 題 CPE 變體並標記 Special Judge；新增 14 類演算法指南與 19 題經 `clang++ -std=c++17` 驗證之自製測資草稿。
- **GitHub OAuth、Supabase 同步與模擬考（FR-AUTH-01, FR-SYNC-01, FR-EXAM-01/02, FR-LEARN-01..03, FR-ADMIN-02）**：完成 GitHub OAuth callback、訪客登入合併預覽、Revision CAS 409 衝突雙份保存與解決 UI、離線同步佇列、會員匯出／刪除路由、PostgreSQL 9 表 Schema 與防偽造 RLS SQL（`supabase/migrations/`），以及 180 分鐘模擬考與可解釋推薦引擎。
- **UVa 提交與代理調查（FR-UVA-01..03, FR-EXT-01, FR-REMOTE-01..03）**：升級官方入口為預填驗證後 `uva_pid` 之題目專屬提交頁；完成 UVa 官網表單與 `cb_excluderank` 實測分析（維持 `G6` 預設停用站內代提交）；完整處理 uHunt 上游 `502 Bad Gateway` 錯誤保留。
- **測試驗收**：通過 `tsc --noEmit`、`next build`、13 項 Vitest 單元測試、18 項舊版迴歸測試與 3 大項真實 Chromium Playwright 端對端測試。

## v0.2.2 — 2026-12-01
- Add exact Submission ID public verdict tracker in problem workspace, bounded polling and local result upsert; reject other UID/PID/SID and ambiguous records.
- Add 10 Node tests and 1 browser fixture flow; regression suite 10 browser + 8 backend pass.

## v0.2.1 — 2026-12-01
- Added station-in-site Remote Judge UI and explicitly synthetic, local-only backend demo; default disabled.

## v0.2.0 — 2026-12-01
- 建立無依賴開發預覽，保留正式規格目標。

## v0.1.0 – v0.1.1 — 2026-12-01
- 完成需求規格審查（G5）與 freestanding WASM runtime PoC。
