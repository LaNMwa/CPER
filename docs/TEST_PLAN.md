# 測試與驗收紀錄（更新至 v0.3.0 — 2026-12-02）

測試 fixture 與正式題庫資料完全分離；本文件如實記錄實際執行之命令、環境、通過項目與尚待外部條件之未驗收項目。

## 1. v0.3.0 實際執行環境與結果總覽（2026-12-02）
- 作業系統與執行環境：macOS (arm64), Node `v22.4.1`, npm `10.8.1`, Python `3.13.2`, Apple `clang++` (C++17), Playwright Chromium Headless Shell `159.0.8154.6`。
- 實測命令與結果：
  1. `python3 scripts/verify_samples.py`：**19 / 19 題自製測資通過**（使用本機 `/usr/bin/clang++ -std=c++17 -O2 -Wall -Wextra -Werror` 編譯獨立參考解並逐題比對輸出）。
  2. `python3 scripts/import_catalog.py`（連續執行兩次後檢查 `git status --short`）：**426 題（413 精確 UVa + 13 CPE 變體 + 7 Special Judge）、64/64 場歷屆試題（444 題次）建置成功，重跑 diff 為零**。
  3. `npm run typecheck`（`tsc --noEmit`, `strict: true`）：**0 錯誤通過**。
  4. `npm run test:unit`（`vitest run`，含 `tests/unit/domain.test.ts` 6 項 + `tests/unit/runner.test.ts` 7 項）：**13 / 13 通過**（約 10.7 秒）。
  5. `node --test tests/test_verdict.cjs`：**10 / 10 通過**（精確 UID/PID/SID 驗證、排除鄰近 AC、未知 verdict、HTTP 429 與網路錯誤）。
  6. `python3 tests/test_remote.py`：**8 / 8 通過**（預設停用、拒絕真實帳密、合成測試工作流、跨 session 隔離、CSRF/Origin 驗證）。
  7. `npm run build`（`rm -rf .next && node scripts/prepare_vendor.mjs && next build --webpack`）：**18 條靜態／動態路由全數建置成功**。
  8. `npm run test:e2e`（`playwright test`，針對正式 `next start -p 3101 -H 127.0.0.1` 伺服器啟動真實 Chromium）：**3 大端對端測試情境全數通過（3/3, 18.4s）**，並產出乾淨狀態截圖 `tests/home.png`、`tests/catalog.png`、`tests/workspace.png` 與報告 `tests/e2e-results.json`。

## 2. T01–T13 對照狀態
| Test | 對應需求 | v0.3.0 實測狀態與說明 |
|---|---|---|
| **T01** | CAT-01/02, ADMIN-01 | **通過**：64 場歷屆 manifest 與官方 `cpe.mcu.edu.tw` 對照一致，列明 `2021-05-25` 停辦；CPE56 核對為 56 題（14×4）、CPE49 為 49 題；13 筆變體獨立隔離；重複匯入零變動。 |
| **T02** | CAT-03/04 | **通過**：題號、英文名稱、中文分類複合篩選、URL 參數保留跨重整、出題次數展開回場次、空結果重設均於 Vitest 與 Chromium E2E 驗證。 |
| **T03** | PRO-01, AI-01/02, NFR-06 | **技術驗證通過／待人工內容審核**：未授權原文與測資零轉載；19 題自製測資經獨立 C++17 解法交叉驗證；所有 AI 草稿標示 `draft` 未冒充已審查題解。 |
| **T04** | EDI-01/02 | **通過**：自託管 Monaco Editor 編輯、收藏、安全 Markdown 筆記與自我狀態於真實瀏覽器 `page.reload()` 後由 IndexedDB 完整保留；登出清除會員分區快取已實作。 |
| **T05** | RUN-01/02 | **通過**：真實 `@yowasp/clang` WASM 編譯器實測通過 `iostream` EOF、`getline`、`vector`/`map`/`sort`、64-bit、DP、`<bits/stdc++.h>`、CE 行號診斷、RE、CRLF 正規化與 Special Judge 標示。 |
| **T06** | RUN-03, NFR-04 | **通過**：實測無窮迴圈 `while(1){}` 於 ~3 秒由主執行緒強制 `worker.terminate()` 回報 `TLE` 且 UI 不卡死；64 KiB 輸出洪水攔截為 `OUTPUT_LIMIT`；180 MiB 配置攔截為 `MEMORY_LIMIT`；`fopen("/etc/passwd")` 阻擋通過。 |
| **T07** | UVA-01/02/03 | **局部通過（受上游 uHunt 502 限制）**：UVa 專屬題號提交連結已對照官網實測確認；去重、pending 更新、精確 SID 與錯誤保留以 fixture 驗證通過；2026-12-02 實測 `uhunt.onlinejudge.org` 回傳 `502 Bad Gateway`，真實線上同步待上游恢復。 |
| **T08** | AUTH-01, SYNC-01 | **程式碼與遷移就緒（待線上雙帳號金鑰）**：GitHub OAuth、訪客合併預覽、CAS 409 衝突雙份保存與 `supabase/migrations/0001_init_cper.sql` 已完成，並附 `scripts/verify_supabase_rls.mjs` 供使用者填入兩個測試帳號 JWT 執行線上實測。 |
| **T09** | LEARN-01/02/03 | **通過**：收藏筆記保存、AC 去重、本機完成不計入 UVa AC、空狀態、錯題／收藏／CPE56 缺口推薦排序均通過測試。 |
| **T10** | EXAM-01/02 | **通過**：180 分鐘預設、賽中工作區即時倒數、隱藏提示與題解、重整不重置計時、結束確認、時間窗內 UVa AC 與本機測試分離計算均已驗證。 |
| **T11** | ADMIN-02 | **本機通過／雲端路由就緒**：訪客匯出 JSON 與清除通過；會員 `/api/account/export`（排除 token）與二次確認 `DELETE /api/account` 已建置並通過型別與生產建置檢查。 |
| **T12** | NFR-01/08 | **通過**：Playwright 實測未設定 Supabase 及 uHunt 回傳 `502 Bad Gateway` 時，完整題庫、WASM C++17 執行與本機草稿完全正常運作且明確提示降級狀態；無任何自動計費服務。 |
| **T13** | NFR-02/03/05/07 | **通過（Chromium 桌面 1440px 與行動 360px）**：首頁與題庫 0 WASM 請求懶載入；1,000 筆篩選 p95 < 5ms（目標 < 200ms）；360px 無水平溢位；`tsc --noEmit` 與 `next build` 乾淨通過。Safari/Edge 實體瀏覽器待人工抽檢。 |
