# 里程碑與版本進度

| 版本 | 內容 | Gate 與實際狀態 |
|---|---|---|
| v0.1.0–v0.1.1 | 規格、架構、資料、API、測試與底層 freestanding WASM PoC | 規格審查通過（G5） |
| v0.2.0–v0.2.2 | 無依賴開發預覽、站內合成 Remote Judge 原型、精確 Submission ID 追蹤模組 | 過渡預覽完成 |
| v0.3.0–v0.3.4 | 正式遷移 Next.js 16 + TypeScript strict + 自託管 Monaco + `@yowasp/clang` WASM C++17 編譯與 WASI 沙盒 + 2010–2026 完整 64 場歷屆題庫 + GitHub OAuth / Supabase 9 表 RLS SQL + UVa 官網調查與 Vercel Serverless 打包修正 | G1/G2 技術通過；本機與 Vercel 公開建置完成 |
| **v0.4.0（目前版本）** | **期末專題正式公開版 Release Polish：單一版本來源、公開介面狀態一致性整理、預設停用未授權代理登入、TLE／模擬考互動細節修復、公開 `README.md` 與 `docs/DEPLOYMENT.md` 拆分、GitHub Actions CI 與線上真實瀏覽器驗收** | **公開網站 `https://cper.vercel.app` 穩定上線；待 uHunt 上游 502 恢復（G3）、選用雲端雙帳號 RLS 開放（G4）與學習草稿人工複核** |
| v1.0 | 正式雲端環境變數配置、雙帳號線上 RLS 驗收、uHunt 實測連線與人工審查定稿發布 | 所有 P0/P1 線上驗收完成（G6 未獲 UVa 官方授權前維持官方直達提交頁） |
