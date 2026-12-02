# v0.2.0 實作與驗收紀錄

## 決策與限制
使用者已要求直接開發。環境 `npm view next version` 未取得版本；`curl -I --max-time 5 https://registry.npmjs.org/next` 回報 Could not resolve host。沒有完整 WASI C++ sysroot。Chromium 導航到 localhost 和 file URL 回報 ERR_BLOCKED_BY_ADMINISTRATOR。因而先實作可獨立運作的 HTML/CSS/JS 預覽，使用 hash routes、原生 textarea 編輯器、localStorage，未宣稱符合原定框架。後續仍須遷移至原規格的 Next.js/Monaco/IndexedDB 或經使用者確認修改規格。未公開部署，未建立外部帳號或花費。

## 需求對照
| Requirement | 實作狀態 |
|---|---|
| CAT-01/02/03/04 | 部分：官方 56/49 題與 64 場日期、三場題目；搜尋分類狀態排序；完整歷年逐題、難度與 URL 保留篩選待做。出題頻率只基於三場。 |
| PRO-01 / AI-01/02 | 部分：來源連結、五題原創草稿、自製測資、分類資源。正式內容須人工審查。 |
| EDI-01/02 | 部分：原生 textarea、行號、Tab/自動縮排、複製下載、重設確認、本機儲存；Monaco、高亮、可調分割、IndexedDB 待做。 |
| RUN-01/02/03 | 未完成完整編譯；提供本機下載與手動輸出比對，嚴格比較 CRLF 正規化。Run 停用。禁止假結果。 |
| UVA-01/02/03 | 部分：外部入口及公開 API adapter，帳號更換/解除、sid 去重、保留錯誤舊資料；外部實際請求、認證代理、節流與分批上限待驗證/實作。CPE 變體不計 UVa AC。 |
| AUTH-01 / SYNC-01 | 未實作；登入顯示尚未設定。 |
| LEARN-01/02/03 | 部分：收藏筆記、本機狀態、實際活動、選集 AC 覆蓋及簡易未完成題推薦；進階弱點與雲端待做。 |
| EXAM-01/02 | 部分：180 分鐘、自訂題單、起訖時間、獨立草稿、隱藏題解、已連結 UID 時間窗計分；live AC 未驗證，考試工作區不顯示正式倒數（到期跳回）。 |
| ADMIN-01/02 | 部分：可重建的人工核對快照，非完整自動抓取；本機匯出與清除；雲端帳號匯出/刪除待做。 |
| EXT-01 | 不開放代提交。 |

## 題庫核對來源（2026-12-01）
- https://cpe.mcu.edu.tw/cpelist.php — 14 類各 4 題。
- https://cpe.mcu.edu.tw/environment.php — 原 49 題及類別。
- https://cpe.mcu.edu.tw/history.php — 64 場日期（停辦不計）。
- https://cpe.mcu.edu.tw/cpe/test_data/2026-10-06、2026-05-26、2026-03-24 — 逐題索引。四個題名與 UVa 對應不一致者保留 CPE 變體，仍需確認映射；不把 UVa AC 計入。未下載官方全文與測資。
- `scripts/build_catalog.py` 是本版人工核對索引可重建腳本，不是全場爬蟲。

## 測試方法
`node --check web/app.js`；`python3 tests/test_browser.py`。初次實際 localhost 與 file URI 導航均被環境管理策略阻擋；改為將真實 HTML/CSS/JS/JSON 注入 Chromium about:blank，localStorage 使用測試替身。uHunt 錯誤測試使用故意失敗的 fetch 替身，不代表真實連線。瀏覽器畫面與互動實際執行；真實 browser-origin reload、網路、OAuth、RLS、編譯器、完整 V1 release gate 皆未通過驗收。詳見 tests/results.json。截圖使用乾淨資料，無虛構 AC。

## 待人工驗收
在本機實際開啟預覽，檢查工作區排版、搜尋、保存、模擬考。下一步優先完成正式 C++ WASM、uHunt live、完整題庫及 GitHub/Supabase；再遷移架構、整合安全及正式發布測試。

## v0.2.1
Added Remote Judge UI and loopback Python backend with explicit demo workflow (FR-REMOTE-01/02 partial). Eight backend tests passed, including actual loopback HTTP status/link/submit/poll/disconnect with CSRF checks. Nine prior frontend regression tests passed using prior test-double environment. Actual Chromium localhost navigation blocked; no browser-to-live-backend end-to-end result. No real UVA submission or credentials; FR-EXT-01 and FR-REMOTE-03 production gate pending. No additional original V1 feature declared complete.

### v0.2.2
FR-REMOTE-03: exact public verdict tracking implemented and fixture tested, not live validated. FR-EXT-01 direct UVa submit stays disabled. No new payment or dependencies. Remaining WASM, OAuth, cloud sync, full catalog and deployment gates unchanged.
