# AGENTS.md — CPER

## 維護現況（v0.4.0 — 2026-12-10 Release Polish）
已完成公開網站（`https://cper.vercel.app`）與 GitHub（`https://github.com/LaNMwa/CPER`）之 `v0.4.0` 正式發布整理：
- 建立單一版本來源 `src/lib/version.ts`（對齊 `package.json` `0.4.0`），統一全站頁首、頁尾與文件版本標示。
- 依 `G6` 安全邊界將未獲官方授權之實驗性 UVa 表單直連預設關閉（`CPER_DISABLE_DIRECT_UVA=true`），消除重複提交入口、移除公開網站之 `localhost` 檔案路徑與開發者術語，並依實際環境變數狀態呈現雲端同步與本機儲存說明。
- 重寫面向公開使用者之 `README.md`，並將部署與維護步驟拆分至 `docs/DEPLOYMENT.md`。

## v0.3.2 維護現況（2026-12-04）
v0.3.1 已存在 UVa 直連路由；v0.3.2 修正 SID 辨識、部署金鑰與交付包。直連使用 CPER_DISABLE_DIRECT_UVA 控制，舊 CPER_REMOTE_JUDGE_MODE 只控制 demo 路由；官方 G6 與真實帳號驗收未完成。最新操作與驗證以 README、TEST_PLAN 為準。

## v0.3.0 歷史狀態（2026-12-02）
已依核准規格完成正式可部署版本架構遷移（Next.js 16 App Router + TypeScript strict + 自託管 Monaco Editor + 瀏覽器 `@yowasp/clang` WASM C++17 編譯與隔離 WASI 沙盒 + 2010–2026 完整 64 場歷屆題庫 + Supabase GitHub OAuth / PostgreSQL RLS 遷移腳本 + uHunt 唯讀同步與精確 Submission ID 追蹤）。

尚未完成之外部人工／上游依賴（不得偽造為已通過）：
- `uHunt API`（`https://uhunt.onlinejudge.org/api/*`）於 2026-12-02 本機實測回傳 `HTTP 502 Bad Gateway`，待上游恢復後驗收真實連線；
- `Supabase` 專案與 `GitHub OAuth App` 待使用者填入自有環境變數（`.env.local`）後執行雙帳號線上 RLS 實測與 `Vercel Hobby` 正式網域部署；
- 離線原創中文學習摘要與題解維持 `review_status: draft` 待人工審核；
- 站內直接代理提交至個人 UVa 帳號仍受 Gate `G6`（官方書面授權）阻擋，預設安全停用（`CPER_REMOTE_JUDGE_MODE=disabled`）。

## 開發前必讀
`README.md`、`docs/SPEC.md`、`docs/DECISIONS.md`；依任務再讀 `ARCHITECTURE`、`DATABASE`、`API`、`DESIGN`、`TEST_PLAN`、`ROADMAP`、`REFERENCES`、`REMOTE_JUDGE`、`FEASIBILITY`、`IMPLEMENTATION`。

## 執行規則
1. 任務先對應 requirement ID，說明範圍、依賴及驗收；不自行擴充或刪減核心功能。
2. 採單一 repo、清楚命名、簡單可維護的模組，避免不必要抽象。TypeScript strict、依賴鎖版。繁體中文介面、原始英文題名。
3. 零營運成本為硬限制；無自動付費、無付費 AI Key、無依賴未授權 demo。超限要降級並明示。不得自行打開外部計費。
4. UVa 正式評測與本機測試完全分開；不蒐集 UVa 密碼或 cookie，不擅自代提交；不偽造 AC、使用量、題庫、測試或截圖。
5. 使用者程式碼隔離執行；限制資源、可取消，不在一般 Next serverless process 執行任意程式。RLS 必須以兩帳號驗證；secret 僅服務端且不 commit。
6. 題庫來源、授權、版本與 review 狀態須可追溯，未授權全文不發布；AI 內容經審查才公開。測試 fixture 與正式資料分離。
7. 變更後執行相關 unit/e2e、lint/typecheck/build；記錄實際命令、環境、輸出與失敗。不把未跑測試標成通過。
8. 更新 SPEC 或相關 docs、DECISIONS、TEST_PLAN、CHANGELOG、AI_WORKFLOW；需求或架構變更先提交建議與影響，待使用者確認再實作。
9. 到人工 checkpoint 提供可檢查成果、實際畫面、驗收項與未完成限制，等待審查。不要將課程成果中的人工審查偽造為已發生。
10. Git commits 原子化，訊息包含 requirement/issue ID；不可覆蓋使用者未提交變更；不執行破壞性操作或自行公開私有資料。

## Remote Judge & Verdict Tracking 規範
- 詳讀 `docs/REMOTE_JUDGE.md`。通過 `G6` 前嚴禁新增任何真實 UVa 帳密或 cookie 收集介面。
- 保留 `node --test tests/test_verdict.cjs` 與 `python3 tests/test_remote.py` 迴歸相容，並以 `npm test` 與 `npm run test:e2e` 作為正式 Next.js 套件驗收標準。
