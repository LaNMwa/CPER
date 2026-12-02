# AGENTS.md — CPER

## 目前狀態
使用者已明確核准規格並指示直接開發。v0.2.0 為可操作的開發預覽，因環境 npm DNS 與外部網路受限，暫時採用無依賴前端及本機資料儲存。此為暫時偏差，未取代已核准的 Next.js/Monaco/WASM/Supabase 目標；見 docs/IMPLEMENTATION.md。不可將預覽視為正式 V1、不可開啟付費或冒充外部服務驗收。

## 開發前必讀
README.md、docs/SPEC.md、docs/DECISIONS.md；依任務再讀 ARCHITECTURE、DATABASE、API、DESIGN、TEST_PLAN、ROADMAP、REFERENCES。若文件有衝突，以使用者最新明確決策及經核准的 SPEC 為準；未核准的技術選擇標示提案。

## 執行規則
1. 任務先對應 requirement ID，說明範圍、依賴及驗收；不自行擴充或刪減核心功能。
2. 採單一 repo、清楚命名、簡單可維護的模組，避免不必要抽象。TypeScript strict、依賴鎖版。繁體中文介面、原始英文題名。
3. 零營運成本為硬限制；無自動付費、無付費 AI Key、無依賴未授權 demo。超限要降級並明示。不得自行打開外部計費。
4. UVa 正式評測與本機測試完全分開；不蒐集 UVa 密碼或 cookie，不擅自代提交；不偽造 AC、使用量、題庫、測試或截圖。
5. 使用者程式碼隔離執行；限制資源、可取消，不在一般 Next serverless process 執行任意程式。RLS 必須以兩帳號驗證；secret 僅服務端且不 commit。
6. 題庫來源、授權、版本與 review 狀態須可追溯，未授權全文不發布；AI 內容經審查才公開。測試 fixture 與正式資料分離。
7. 變更後執行相關 unit/e2e、lint/typecheck/build（適用時）；記錄實際命令、環境、輸出與失敗。不把未跑測試標成通過。
8. 更新 SPEC 或相關 docs、DECISIONS、TEST_PLAN、CHANGELOG、AI_WORKFLOW；需求或架構變更先提交建議與影響，待使用者確認再實作。
9. 到人工 checkpoint 提供可檢查成果、實際畫面（如已執行）、驗收項與未完成限制，等待審查。不要將課程成果中的人工審查偽造為已發生。
10. Git commits 原子化，訊息包含 requirement/issue ID；不可覆蓋使用者未提交變更；不執行破壞性操作或自行公開私有資料。

## v0.2.1 Remote Judge amendment
Read docs/REMOTE_JUDGE.md before working on FR-EXT-01/FR-REMOTE-01–03. User wants station-in-site submit, but production adapter is blocked by G6. No real credential input, collection, logging or forwarding until permitted mechanism is verified. Demo mode is loopback-only, explicit, synthetic, never produces official verdicts. Do not deploy this Python development backend publicly or represent it as a production auth system.

## v0.2.2 tracking amendment
`web/verdict.js` is a read-only public API adapter; keep exact UID/PID/SID checks and bounded polling. `node --test tests/test_verdict.cjs` plus browser/backend regression required. Do not treat public username association or fixture verdicts as verified authentication or CPER-issued submission. G6 continues to gate real direct submit.
