# AI 開發流程與實際執行紀錄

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
