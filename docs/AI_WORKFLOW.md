# AI 開發流程與實際執行紀錄

採用 Spec-Driven Development + Human-in-the-loop。Prompt → 既有需求整理 → Skills 探索 → 網路查證 → 需求訪談 → 規格草稿 → 人工審查 → 技術 PoC → 實作 → 測試 → 人工驗收 → 部署與維護。

| 日期 | 實際工具／流程 | 結果 |
|---|---|---|
| 2026-12-01 | 對話上下文 | 整理 CPER 既有需求、第一輪使用者明確選擇 |
| 2026-12-01 | Skills Discovery（前一輪） | 檢查可用技能目錄；未發現專用 SDD skill，未聲稱套用文件模板；此專案採自訂規格流程 |
| 2026-12-01 | Web Research（本輪） | 查閱 CPE 官方、uHunt API、UVa submission spec、Vercel/Supabase、Judge0、Piston、WASM C++ 工具鏈；僅文件研究，未做 live integration |
| 2026-12-01 | 容器檔案工具 | 建立 Markdown 專案規格包、檢查檔案及 ZIP；非網站程式碼 |
| 2026-12-01 | Human-in-the-loop | 第一輪決策已確認，規格初稿等待使用者審查 |

本階段未執行：正式網站生成、API 實際串接、WASM PoC、OAuth 設定、題庫完整匯入、轉載授權確認、網站測試與部署。不可將文件研究描述成實作或實測。

下一階段每次任務記錄：prompt/需求 ID、讀取的規格、使用工具、檔案變更、命令與實際測試結果、未完成項與風險、人工確認內容。避免收錄密碼、金鑰、私有程式碼或個人資料。規格有變更先提出理由，人工審查後更新 DECISIONS、SPEC、TEST_PLAN、CHANGELOG。

## v0.1.1 實際紀錄（2026-12-01）
- Human-in-the-loop：使用者確認七項規格，無補充意見。
- Web：查閱 YoWASP、cppwasm、browsercc、uHunt 文件、CPE 官方公告、Vercel/Supabase pricing、GitHub OAuth/RLS；對 uHunt 直接 URL 嘗試未取得資料（timeout／不可存取）。
- Container：實際確認原規格文件；複製到新版本，不覆蓋原始規格。curl 對 npm Registry、uHunt 失敗，錯誤 Could not resolve host。Clang 17 產生 freestanding WASM；包含 iostream 的 WASI C++ 編譯失敗。Playwright + Chromium 144 執行局部測試 5/5。未安裝工具鏈、未部署、不宣稱瀏覽器編譯完成。
- 未新增正式網站程式碼；只新增技術測試原型、真實 log 與規格更新。

## v0.2.0 實際開發紀錄
使用者在核准 v0.1.1 後明確要求直接開發。讀取既有 AGENTS、SPEC、架構、設計、資料模型、API、可行性；查閱 CPE 官網新舊選集、歷屆日期及三場考試；用 shell、Python、Node、Chromium/Playwright 實際建立及測試前端。npm DNS 和瀏覽器導航受限，使用無依賴架構及 Chromium 注入測試。沒有實際開通付費服務或登入，沒有宣稱已完成 WASM。實作與限制詳見 IMPLEMENTATION.md。下一檢查點為人工操作預覽。

## v0.2.1 — Remote Judge
Actual: web research of official UVa registration, submit specification, contact, uHunt API and VJudge support; shell curl DNS failed; source inspection, Python standard library backend, JS/CSS amendments, Node syntax check, unittest and HTTP loopback tests, Chromium regression tests with injection. Direct Chromium localhost blocked. No plugin or new skill claimed; no real login or submission. User initiated direction; default disable and explicit synthetic local mode are engineering decisions disclosed for review.

### v0.2.2
User asked to continue. Read existing source/spec and remote gate, researched official uHunt API and UVa registration/contact, attempted live endpoint via curl and web fetch (DNS/502), edited verdict module/UI and docs, ran Node/Python/Chromium fixture/regression tests, rebuilt preview and packaged. No provider permission or real login/submission obtained; no claim that tests are live. Engineering decision: exact read-only tracking as intermediate progress; not a substitute for direct submit.
