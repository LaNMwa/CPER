# Changelog

## v0.1.1 — 2026-12-01（規格已核准；技術驗證中）
- 記錄使用者七項審查決策，更新 SPEC、AGENTS、DECISIONS、ROADMAP、TEST_PLAN。
- 新增 FEASIBILITY.md 與 freestanding WASM runtime PoC，Chromium 5/5 局部測試通過。
- 記錄標準庫缺失、npm DNS、uHunt 請求失敗及外部服務未實測；未開始正式網站程式碼。

## v0.1.0 — 2026-12-01（規格初稿，未核准）
- 納入第一輪七項產品決策及未定期限。
- 新增功能／非功能需求、系統、資料、API、UI、驗收、開發流程與技術來源。
- 提議瀏覽器 WASM 優先驗證、UVa 官方跳轉與唯讀同步、GitHub OAuth 與版本化題庫。
- 記錄免費方案、來源授權、相容性、外部 API 與身份驗證等風險。
- 未開始正式網站實作、部署或整合測試。

## v0.2.0 — 2026-12-01
- 使用者授權正式開發；建立無依賴開發預覽，保留正式規格目標。
- 新舊選集、歷屆日期與三場題目、解題工作區、筆記、收藏、學習總覽、模擬考、手動輸出比對、uHunt adapter。
- 9 項 Chromium 資源注入互動測試通過；測試用儲存與網路故障替身，不是正式部署驗收。
- 依賴下載受限，完整 WASM、Monaco、Next.js、OAuth 與雲端同步未完成。

## v0.2.1 — 2026-12-01
- Added station-in-site Remote Judge UI and explicitly synthetic, local-only backend demo; default disabled.
- Added 8 passing backend tests, 9 passing regression tests; Chromium local URL blocked. No official UVa verdict or credential collection.
- Added G6, documentation and official permission inquiry draft. No new fees or production deployment.

## v0.2.2 — 2026-12-01
- Add exact Submission ID public verdict tracker in problem workspace, bounded polling and local result upsert; reject other UID/PID/SID and ambiguous records.
- Add 10 Node tests and 1 browser fixture flow; regression suite 10 browser + 8 backend pass.
- Direct UVa submit still disabled; upstream DNS/502 and authorization gate unresolved. No new dependency or paid service.
