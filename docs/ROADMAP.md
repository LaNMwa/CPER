# 里程碑

不綁定日期，待課程期限確定再排程。規格核准之前不進正式網站開發。

| 版本 | 內容 | Gate |
|---|---|---|
| v0.1.0-spec | 規格、架構、資料、API、測試與決策文件 | 使用者已確認 |
| v0.1.1 | 來源核對與 Runner/uHunt 小型技術 PoC | 進行中；局部 runtime 5/5，完整 compiler 與 live API 尚未驗證；G1–G4 見 FEASIBILITY |
| v0.2 | Next.js 基礎、UI design、題庫匯入、搜尋 | T01–T03 初步 |
| v0.3 | Monaco、草稿、測試與 UVa 入口 | T04–T07 |
| v0.4 | OAuth、RLS、同步、會員資料 | T08、G4 |
| v0.5 | 個人總覽、推薦、筆記與收藏 | T09 |
| v0.6 | 模擬考與結果 | T10 |
| v0.7 | 離線 AI 學習資源、題庫補齊 | T01/T03、內容審查 |
| v0.9 | 安全、效能、響應式、可攜性及部署測試 | T01–T13、人工 UI/功能審查 |
| v1.0 | 正式發布、README、操作說明、期末成果 | 所有 P0/P1 驗收通過或清楚標記受限版本 |

人工檢查：需求已確認；規格審查已完成；技術 PoC gate（現在）；UI 檢查；功能驗收；部署前總檢。變更以需求 ID、決策、commit、測試連結追蹤。

v0.2.1: station-in-site Submit becomes a P0 target. After official guidance and live network access, implement and verify provider adapter; retain manual official fallback. WASM and OAuth remain pending; no V1 release claim.
