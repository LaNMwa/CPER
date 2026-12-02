# 測試與驗收計畫

完整 T01–T13 尚未通過驗收；v0.1.1 已執行 T06 的部分底層機制驗證，不代表完整測試通過。見 FEASIBILITY.md 與 poc/wasm/browser-results.json。測試 fixture 與真實題庫區分，測試結果須保留命令、日期、環境、實際輸出、失敗項。

| Test | 對應需求 | 操作與預期 |
|---|---|---|
| T01 | CAT-01/02, ADMIN-01 | 官方逐場 manifest 對照，跨場重複題只一 canonical ID；56 題及 14x4 分類核對；缺漏報表；匯入重跑 diff 無意外變動 |
| T02 | CAT-03/04 | 題號、名稱、複合篩選、空狀態；出題次數與 fixture 場次一致 |
| T03 | PRO-01, AI-01/02, NFR-06 | 未授權內容只有合法連結；未審核題解不發布；抽查題意、複雜度與參考解；自製測資用獨立解法交叉驗證 |
| T04 | EDI-01/02 | 不同題編輯後切換、refresh、離線、儲存配額不足；下載檔案與原碼一致 |
| T05 | RUN-01/02 | 真實 compiler PoC：iostream EOF、getline、vector/map、排序、64-bit、DP、GNU header、CE、RE、CRLF、空白差、特殊評判；記錄版本及相容性，不用 mock 充當真實結果 |
| T06 | RUN-03, NFR-04 | 無限迴圈、輸出洪水、超大配置、取消、compile timeout、連續 run；確認 Worker 終止、UI 可用、無網路或宿主資料能力；資源限制實測 |
| T07 | UVA-01/02/03 | 手動提交真實小題（由使用者自行登入）；驗證外部網址；測試 username、錯誤帳號、首次／增量／重複同步、pending rejudge、未知 verdict、API timeout、換 uid；測試資料與真實結果分開 |
| T08 | AUTH-01, SYNC-01 | 訪客登入、匯入確認、兩裝置同步、revision 衝突、登出與重新登入；RLS 用兩個不同帳號測直接 DB 操作及偽造 user id |
| T09 | LEARN-01/02/03 | 收藏筆記保存、AC 去重、進度分母、未映射與 self complete 不算 AC、零資料、推薦理由；不用宣稱能力分數 |
| T10 | EXAM-01/02 | 180 分鐘預設／自訂、refresh、到期、結束；先前 AC、截止後 AC、uid 變更、延遲同步、未映射題目；提示隱藏及本機結果分離 |
| T11 | ADMIN-02 | 匯出內容完整且無 token；刪除確認、本人限制、關聯資料清理及本機清除 |
| T12 | NFR-01/08 | 模擬免費額度用盡、Supabase 暫停、uHunt 失效、runner unavailable；公開題庫及本機資料保持可用；確認沒有自動收費設定 |
| T13 | NFR-02/03/05/07 | Chrome/Edge/Safari 桌面與 360px；鍵盤操作、對比、列表 p95、冷啟時間、編譯器體積、部署檔大小、lint/typecheck/build、乾淨環境安裝與回復 |

測試工具：Vitest（解析、checker、推薦、計時）、Playwright（瀏覽器 E2E）、Supabase 本機／測試專案（RLS）、Python 資料驗證。正式驗收由使用者逐項勾選；P0/P1 尚未通過不可宣告 V1 完成；外部服務或授權造成的受限版本須明示。

### v0.2.0 局部執行
實際結果見 `tests/results.json`，9 組互動檢查通過；測試方法為 Chromium about:blank 注入正式前端資源，localStorage 測試替身，uHunt 故障替身。未完成原始完整驗收計畫，見 IMPLEMENTATION.md。

## v0.2.1 actual tests
`python3 tests/test_remote.py`: 8 tests PASS (disabled mode, reject credentials, unlinked rejection, lifecycle, isolation/disconnect, quota/input, expiration, actual HTTP origin/CSRF and lifecycle). `python3 tests/test_browser.py`: 9 prior regression tests PASS, with injected assets/storage test double; `node --check web/app.js`: PASS. Direct Chromium localhost navigation blocked; see tests/remote-browser-live.log. Actual UVa and deployed browser tests pending. G6 acceptance criteria in REMOTE_JUDGE.md.

### v0.2.2 verdict tests
- `node --test tests/test_verdict.cjs`: 10/10 pass against fixture API; covers exact AC/WA/pending, adjacent AC exclusion, wrong UID/PID, duplicate ID, invalid ID, unknown verdict, HTTP 429 and network failure.
- `python tests/test_browser.py`: 10/10 pass including exact verdict UI and retention of records after network failure. Browser loaded real frontend assets through injection, storage double, fixture fetch. No live deployment or persistence reload test.
- `python tests/test_remote.py`: 8/8 pass, synthetic demo backend only. Real login/submission and live uHunt remain not verified.
