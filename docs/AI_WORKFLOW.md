# AI 開發流程與實際執行紀錄

## v0.4.2 匿名全站使用人數與解題實績統計（2026-12-17）
- 為支援期末跨校展演（TAICA Gather Town Showcase）與後續作品集／履歷量化實績，於不更動任何既有核心狀態與儲存層的前提下，新增獨立且具備錯誤降級保護的 `/api/telemetry` 與 Supabase 私有 schema `cper_telemetry` 匿名去重統計模組，並通過全套單元測試、生產建置與 Playwright 瀏覽器 E2E 回歸驗證。

## v0.4.1 恢復 UVa 站內直連一鍵提交與全站文案對齊（2026-12-11）
- **需求校正**：使用者明確指出「站內直接提交至 UVa」為本專題解決跨網站繁瑣切換的核心功能，要求恢復此功能。
- **修正與一致性保障**：恢復 `/api/uva/direct/*` 於具備 `CPER_SESSION_SECRET`（或本機環境）時預設啟用，同時更新首頁、解題工作區、個人設定頁、`/about`、`README.md` 與 `docs/DEPLOYMENT.md`，如實呈現 `AES-256-GCM` `HttpOnly` 加密 Cookie 無狀態隔離機制與單一無重複的官方備援按鈕，避免舊版 `/about` 宣稱停用而實際開啟的前後矛盾；重新通過全套單元測試、正式建置、Playwright E2E 與公開網站真實瀏覽器驗收。

## v0.4.0 期末專題正式公開版 Release Polish（2026-12-10）
- **真實瀏覽器稽核（Audit Before Fix）**：先以真實瀏覽器逐頁檢查 `https://cper.vercel.app` 與 `https://github.com/LaNMwa/CPER`，確認版本號不一致（`v0.3.0` / `v0.3.2` / `v0.3.4`）、未配置 Supabase 時首頁與設定頁之雲端同步描述矛盾、UVa 直連預設狀態與 `/about` 規範矛盾、解題頁重複官方提交入口、公開站出現 `data/local/user_store.json` 與內部規格代碼，以及兩項互動小瑕疵（TLE 終止後狀態提示文字未更新、模擬考頁面重整時 IndexedDB 載入前短暫顯示找不到紀錄）。
- **修正與介面統一**：
  - 建立 `src/lib/version.ts` 統一全站版本為 `v0.4.0`。
  - 依 `G6` 預設停用未獲官方授權之 UVa 代理登入（`CPER_DISABLE_DIRECT_UVA` 預設不開啟），合併官方 UVa 提交入口並移除所有誤導性直連宣傳與本機檔案路徑。
  - 修復 `src/features/runner/client.ts` 與 `public/workers/cpp-runner.worker.js` 於 TLE／取消時的狀態回呼與首次冷啟動編譯進度提示，以及 `ContestSessionClient.tsx` / `CperProvider.tsx` 的非同步掛載合併保護（`mergeBootPartition`），避免模擬考建立或重整時的競爭閃爍問題。
  - 新增 `.github/workflows/ci.yml` 自動化驗證工作流，並將 `README.md` 重寫為面向公開訪客之完整專案介紹，部署細節移至 `docs/DEPLOYMENT.md`。
- **完整驗收**：通過 `npm test`（型別檢查 + 25 項 Vitest + 18 項迴歸測試）、`npm run build`、Playwright Chromium E2E（4/4 通過並更新真實截圖 `docs/images/*.png`），推送至 GitHub 並於 `https://cper.vercel.app` 真實瀏覽器覆核通過。

## v0.3.2 維護紀錄（2026-12-04）
- 使用者要求依專案檢查結果重新整理並修正 bug；範圍對應 FR-REMOTE-02/03、NFR-03/04/07。
- 修改前備份目前 source working tree，保留既有未提交修改；不重新初始化 Git，不刪私人資料，不代登入或真實送交 UVa。
- 修正提交 ID 猜測、HTTP redirect／狀態處理、部署金鑰與錯誤輸入；新增可重現 fixture 回歸測試。
- 更新版本、部署說明、原始碼包與可重建快取清理；實際測試結果另記 TEST_PLAN.md。

採用 Spec-Driven Development + Human-in-the-loop。完整保留歷次研究、實作與測試真實紀錄，不偽造外部服務狀態或人工審查。

## v0.1.0 – v0.2.2 歷史紀錄摘要（2026-12-01）
- **v0.1.0–v0.1.1**：完成需求訪談、規格核准（G5）與 freestanding WASM 局部 PoC；當時容器受限於 npm/uHunt/UVa DNS 無法解析。
- **v0.2.0–v0.2.2**：建立無依賴 HTML/CSS/JS 過渡預覽、本機合成 Remote Judge 原型（`backend/server.py`）與精確 Submission ID 唯讀查詢模組（`web/verdict.js`）。

## v0.3.0 正式架構遷移與全功能實作紀錄（2026-12-02）
- **任務目標**：依據使用者指示接續開發至可正式部署版本，優先完成 WASM C++17 編譯與執行、Monaco Editor、完整歷屆題庫、GitHub OAuth、Supabase 同步，以及研究 UVa 允許的站內代理提交方式。
- **讀取規格**：完整檢閱 `AGENTS.md`、`README.md`、`CHANGELOG.md` 與 `docs/` 下全部 12 份規格／架構／資料庫／API／設計／測試／遠端評測文件及既有程式碼。
- **真實外部網路查證**：
  - `npm Registry`：連線正常，安裝並實測 Next.js `16.4.6`、Monaco Editor `0.58.0`、`@yowasp/clang@22.0.0-git20695-13`、`@supabase/ssr@0.12.7`、`@supabase/supabase-js@2.120.0`、Vitest `3.0.9`、Playwright `1.65.2`。
  - `cpe.mcu.edu.tw`：連線正常（HTTP 200），擷取並核對 `history.php`、`cpelist.php`、`environment.php` 與 `/cpe/test_data/problems` 全部 64 場歷屆考題索引。
  - `onlinejudge.org`：連線正常（HTTP 200），核對全部 51 個題庫卷冊（4,961 題）取得官方英文題名、內部 `uva_pid`、Special Judge 標記與專屬題號提交頁格式；並實測查明註冊表單 `Virtual Judge` 實為 `cb_excluderank` 排榜排除欄位、登入表單 `mod_loginform` 具動態 `cbsecuritym3` CSRF 保護且無第三方委派 API。
  - `uhunt.onlinejudge.org`：實測回傳 `HTTP 502 Bad Gateway`（`nginx/1.15.2`），如實記錄並實作前後端 502 降級保護。
- **實作與測試驗證**：
  - 建立 Git 版本控制基準 commit 與原子化提交紀錄。
  - 以本機 `/usr/bin/clang++ -std=c++17` 交叉驗證全部 19 題自製測資（`scripts/verify_samples.py`）。
  - 執行 `npm run typecheck`、Vitest 13 項單元測試（含真實 WASM C++17 編譯執行、`<bits/stdc++.h>`、CE、RE、64 KiB 輸出上限、128 MiB `sbrk` 記憶體上限與 1,000 筆篩選效能）、舊版 `tests/test_verdict.cjs`（10/10）與 `tests/test_remote.py`（8/8）、`npm run build` 正式建置，以及 Playwright 真實 Chromium 端對端測試（3/3 通過，含瀏覽器 Worker 內真實 WASM C++17 執行與 3 秒無窮迴圈 TLE 終止）。
