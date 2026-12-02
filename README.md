# CPER — CPE Practice & Review

v0.2.2 開發預覽版（2026-12-01）。非官方、免費優先的 CPE 學習平台。此版不是正式 V1。已獲使用者指示開始開發；原定 Next.js、Monaco、完整 WASM、Supabase 尚未完成。這版採用無依賴 HTML/CSS/JS 讓使用者能先驗收互動及資料架構。

## 開啟

1. 解壓縮，直接雙擊 `CPER-preview.html`（單一 HTML，內含資料及程式碼）。一般瀏覽器支援本機儲存時，草稿可保留；若瀏覽器限制 file URL 的儲存，使用下列方式。
2. 推薦在終端機進入解壓縮後的 CPER-v0.2.2 資料夾，執行 `python3 -m http.server 8000 --bind 127.0.0.1 --directory web`，瀏覽 `http://127.0.0.1:8000`。停止服務用 Ctrl+C。無 npm、API Key 或帳號需求。
3. 公開部署可將 `web/` 的內容上傳至支援純靜態網站的免費服務（例如 GitHub Pages）；尚未實際部署，請勿將此版宣稱為 V1。

## 功能與狀態

- 115 筆真實題目索引（包括 CPE 變體），官方 CPE56 56 題/14 類、CPE49 49 題。歷屆 64 場日期索引，3 場逐題收錄；其餘僅來源連結，不宣稱完整考古題庫。題庫由 `scripts/build_catalog.py` 重建。
- 題目搜尋、分類、選集、狀態、排序、分頁；收藏、筆記、逐題草稿、本機標記、學習總覽、活動與簡易推薦。
- 分割式解題區、原生編輯器、行號、Tab/縮排、複製及下載、自製範例、手動輸出比對、UVa/CPE 外部入口。不是 Monaco，沒有語法高亮或完整 WASM 編譯；不在後端執行任意程式。
- 三小時預設模擬考、自訂題單、獨立草稿、時間窗內 UVa 紀錄計算；不提供監考或正式 CPE 評分。
- uHunt 公開帳號同步 adapter 已實作；外部 API live 尚未測通，瀏覽器 CORS 尚未確認。錯誤保留既有資料。沒有 UVa 密碼輸入。
- GitHub OAuth／Supabase 同步未整合，登入按鈕明確停用。所有個人資料現為本機訪客資料，不應在共用裝置儲存私密內容。
- 五題 AI 學習資源草稿與自製範例供人工審查，非正式題解。原題全文與官方測資不轉載。

## 開發文件
`AGENTS.md`、`docs/SPEC.md` 是原核准產品規格；`docs/IMPLEMENTATION.md` 記錄此次偏差與未完成需求，`docs/TEST_PLAN.md` 保留原驗收要求。`tests/results.json` 為此次測試結果，`tests/*.png` 是實際渲染畫面。執行 `python3 scripts/build_catalog.py` 更新快照，再執行 `python3 scripts/build_preview.py` 產生單檔版。

## 測試
`node --check web/app.js`；`python3 tests/test_browser.py`（需 Python Playwright 與 Chromium；預設 /usr/bin/chromium，測試將實際資源注入 about:blank，使用測試儲存替身）。不代表 live API、真實儲存、WASM 或 OAuth 已驗收。

## v0.2.1 — Remote Judge local test
From project root, run `python3 backend/server.py --demo`, open http://127.0.0.1:8000/#problem/uva%3A100, click 連結測試帳號 then 站內 Submit. The synthetic state changes from pending to complete; no compilation, official AC or UVa account is involved. For normal disabled mode use `python3 backend/server.py`. Never deploy this loopback prototype publicly. The standalone CPER-preview.html still works for frontend-only exploration, but cannot run the backend workflow. Test with `python3 tests/test_remote.py`; actual browser direct-navigation test blocked in this development environment. See docs/REMOTE_JUDGE.md. All v0.2.0 limitations remain unless explicitly resolved.

## v0.2.2：UVa 評測追蹤
在「個人設定」連結公開 UVa username，於 UVa 手動提交，再回到相同題目的「UVa 正式評測追蹤」輸入 My Submissions 中的 Submission ID。最多自動查詢四次。此功能需要 uHunt API 正常回應；尚未通過真實 API 驗收。CPER 站內直接提交尚未啟用，且不收 UVa 密碼。

測試：`node --test tests/test_verdict.cjs`、`python3 tests/test_remote.py`、`python3 tests/test_browser.py`（最後一項需要 Playwright 與 Chromium）。Python 測試後端可用 `python3 backend/server.py --demo` 啟動；僅本機 synthetic demo。
