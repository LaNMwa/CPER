# 里程碑與版本進度

| 版本 | 內容 | Gate 與實際狀態 |
|---|---|---|
| v0.1.0–v0.1.1 | 規格、架構、資料、API、測試與底層 freestanding WASM PoC | 規格審查通過（G5） |
| v0.2.0–v0.2.2 | 無依賴開發預覽、站內合成 Remote Judge 原型、精確 Submission ID 追蹤模組 | 過渡預覽完成 |
| **v0.3.0（目前版本）** | **正式遷移 Next.js 16 + TypeScript strict + 自託管 Monaco + `@yowasp/clang` WASM C++17 編譯與 WASI 沙盒 + 2010–2026 完整 64 場歷屆題庫 + GitHub OAuth / Supabase 9 表 RLS SQL + UVa 官網代理提交調查** | **G1/G2 技術通過；本機生產建置、單元測試與真實 Chromium E2E 全數通過；待 uHunt 502 恢復（G3）、使用者填入 Supabase/GitHub OAuth 金鑰完成線上雙帳號 RLS 與 Vercel 部署（G4），以及人工內容審查** |
| v1.0 | 正式雲端環境變數配置、雙帳號線上 RLS 驗收、uHunt 實測連線與人工審查定稿發布 | 所有 P0/P1 線上驗收完成（G6 未獲 UVa 官方授權前維持官方直達提交頁） |
