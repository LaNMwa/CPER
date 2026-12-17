# 測試與驗收紀錄（v0.4.2 — 2026-12-17）

## v0.4.2 全站匿名使用與解題統計回歸驗收（2026-12-17）
- **Supabase PostgreSQL 遷移與安全檢查**：套用 `0003_site_telemetry.sql`，以交易回滾實測同人同題去重（`sample_pass` 與 `uva_ac` 分離統計且 `uniqueAssistedSolves` 不重複灌水），並通過 Supabase Security / Performance Advisors 檢查（`cper_telemetry` 私有 schema 直連表權限全數撤銷且開啟 RLS）。
- `npm run typecheck`：0 錯誤通過。
- `npm run test:unit`：28 / 28 項 Vitest 單元測試通過（新增 `tests/unit/telemetry.test.ts` 去重、跨站拒絕與停用降級測試，既有 WASM C++17、領域邏輯與 UVa 直連測試全數維持通過）。
- `npm run test:legacy`：Node 10 / 10 + Python 8 / 8 通過。
- `npm run build`：Next.js 生產建置通過。
- `npm run test:e2e`：4 / 4 Playwright Chromium 端對端情境全數通過，驗證全站既有功能零受影響且首頁統計橫幅正常運作。

---

## v0.4.1 恢復站內直連提交後之完整回歸驗收（2026-12-11）
- `npm run typecheck`：0 錯誤通過。
- `npm run test:unit`：26 / 26 項 Vitest 單元測試通過（新增直連預設啟用與 `CPER_DISABLE_DIRECT_UVA=true` 停用覆寫驗證，以及真實 WASM C++17 編譯與 WASI 沙盒限制驗證）。
- `npm run test:legacy`：Node 10 / 10 + Python 8 / 8 通過。
- `npm run build`：20 / 20 靜態頁與所有動態路由正式建置通過。
- `npm run test:e2e`：4 / 4 Playwright Chromium 端對端情境通過（涵蓋 `v0.4.1` 版本號一致性、解題頁站內 UVa 登入表單與單一無重複官方備援按鈕、真實 WASM C++17 執行與 TLE 終止、180 分鐘模擬考、以及站內一鍵送交 UVa 輪詢判題更新 `UVa AC` 狀態，並同步更新 `docs/images/*.png` 最新截圖）。
- 公開網站 `https://cper.vercel.app` 真實瀏覽器驗收：確認 `v0.4.1` 上線後解題工作區與設定頁均正常顯示並可使用「UVa Online Judge 站內直連登入與一鍵繳交」，且與 `/about` 及全站說明完全一致、零 Console Error。

---

## v0.4.0 正式發布驗收結果（2026-12-10）

- **測試環境**：macOS (arm64), Node `v22.4.1`, npm `10.8.1`, Python `3.13.2`, Next.js `16.4.6` (webpack), Playwright Chromium `1440×960` 桌面與 `360×780` 行動寬度。
- **實際執行指令與結果**：
  1. `npm run typecheck`（`tsc --noEmit`, `strict: true`）：**0 錯誤通過**。
  2. `npm run test:unit`（`vitest run`，3 測試檔共 **25 / 25 項通過**，20.17 秒）：
     - `tests/unit/domain.test.ts`（7 項）：題庫篩選排序、安全 Markdown XSS 消毒、輸出比對器、推薦引擎、模擬考時間窗評分。
     - `tests/unit/runner.test.ts`（7 項）：真實 `@yowasp/clang` WASM C++17 編譯與執行（`iostream` EOF、`getline`、STL、64-bit、DP、`<bits/stdc++.h>` 虛擬標頭、CE 精確行號、64 KiB 輸出洪水攔截、128 MiB 記憶體上限與禁止開啟宿主檔案）。
     - `tests/unit/direct-regression.test.ts`（11 項）：預設停用與明確環境變數覆寫、Cookie 加解密金鑰衍生、Origin/CSRF 驗證與精確 SID 回執解析。
  3. `npm run test:legacy`：**Node 10 / 10 通過**（`tests/test_verdict.cjs`）＋ **Python 8 / 8 通過**（`tests/test_remote.py`）。
  4. `npm run build`（`node scripts/prepare_vendor.mjs && next build --webpack`）：**20 / 20 靜態頁與全部動態路由建置成功**。
  5. `npm run test:e2e`（`playwright test`，針對正式生產伺服器 `next start -p 3101 -H 127.0.0.1` 啟動真實 Chromium）：**4 / 4 端對端測試情境全數通過（46.5 秒）**，涵蓋：
     - 首頁與題庫 `0` WASM 懶載入、`v0.4.0` 單一版本號一致性、URL 複合篩選狀態保留、出題次數展開與空搜尋重設。
     - 解題工作區單一官方 UVa 提交入口（無重複按鈕、無密碼輸入框、無 `user_store.json` 或 `review_status` 開發字串）、Monaco Editor 編輯、真實 WASM C++17 編譯執行 `Sample Passed`、無窮迴圈 `while(1){}` 3 秒 `TLE` 硬體終止且進度文字正確清除、IndexedDB 跨重新整理保存程式碼／收藏／Markdown 筆記。
     - 180 分鐘歷屆模擬考建立（含非同步掛載競爭防護）、賽中倒數計時與隱藏提示／題解、跨重新整理保留計時與結算、uHunt `502 Bad Gateway` 優雅降級保留既有紀錄、`360px` 手機寬度零水平捲軸溢位。
     - 受控測試伺服器下的站內提交／輪詢回歸驗證，並自動輸出最新 `v0.4.0` 網站截圖至 `docs/images/{home,catalog,workspace}.png` 與 `tests/{home,catalog,workspace}.png`。
  6. **公開網站真實瀏覽器驗收（`https://cper.vercel.app`）**：於修正前後皆以真實瀏覽器實際操作核對公開部署站各頁面、PDF 站內閱讀、深淺色切換、JSON 匯出匯入與零 Console Error。

- **誠實揭露尚未驗收／受外部條件限制之項目**：
  - **uHunt 公開 API 上游狀態**：當外部 `uhunt.onlinejudge.org` 處於 `502 Bad Gateway` 維護時，真實帳號線上同步需待上游恢復；本站已驗證 502 降級且不覆蓋既有資料。
  - **跨裝置雲端同步（Supabase + GitHub OAuth）**：公開示範站未設定 Supabase 環境變數，預設運行於瀏覽器本機 IndexedDB + JSON 備份模式；自架部署者依 `docs/DEPLOYMENT.md` 填入自有專案環境變數後即可執行雙帳號 RLS 線上驗收（`scripts/verify_supabase_rls.mjs`）。
  - **UVa 站內代理登入／直連提交（Gate `G6`）**：因 UVa 官方無 OAuth／委派 Token API 且未獲官方代理登入許可，預設全面停用，不蒐集使用者 UVa 密碼。
  - **AI 輔助學習內容人工複核（Gate `G1`）**：19 題中文題意摘要與階段提示維持練習草稿定位，待人工逐題複核。

---

## v0.3.2 歷史驗證紀錄（2026-12-04 執行，12-05 整理）

- `npm run typecheck`：通過。
- `npm run test:unit`：25/25 通過，其中新增 11 項直連回歸測試；包含真實 WASM C++17 編譯與執行，不是以文字輸出模擬編譯。
- `npm run test:legacy`：Node 10/10、Python 8/8 通過。
- `npm run lint`：通過；此指令明確執行 TypeScript 靜態檢查，未配置獨立風格 linter。
- `npm run build`：修正後通過，靜態頁數從 512 減至 20；題目、場次與選集詳情改為按需渲染。當次完整 build 的 `.next` 從 952032 KiB 降至 176488 KiB（含快取）。
- `npm run test:e2e`：**未通過環境啟動階段，不計為功能通過**。4 個案例均在 Chromium 啟動時被 macOS MachPortRendezvous 權限限制中止，尚未執行頁面斷言。另嘗試內建瀏覽器，工具回傳 continuation 過期，未完成操作抽查。
- 正式伺服器 HTTP 抽查：首頁、題庫、新舊題號網址、歷屆頁、選集、模擬考 session 頁、Monaco loader 與 Clang bundle 均 HTTP 200；未知題目 404；明確停用的 disk store 與 direct status 均回報 disabled。這只驗證路由及資源可達，不代替瀏覽器互動驗收。
- 原始碼打包：ZIP CRC 檢查通過，包含目前未提交的路由／helper 與 package-lock，排除 node_modules、.next、public/vendor、.git、.env.local、data/local。
- Vendor 準備腳本：連跑兩次不重寫相同檔案；隔離 fixture 驗證內容更新、移除多餘副本及依賴缺少時明確失敗；正式 vendor 逐檔 SHA-256 與 node_modules 來源一致。
- `git diff --check`：通過。

尚未驗收：真實 UVa 帳號登入／提交、G6 官方許可、公開部署、多帳號雲端 RLS，以及本版本的瀏覽器互動 E2E。以下歷史通過紀錄不代表本次已重現。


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
