# CPER 系統架構（已核准方向；實作參數待驗證）

## 元件
```mermaid
flowchart TD
  U[Browser] --> W[Next.js UI on Vercel]
  W --> C[Versioned catalog JSON]
  W --> L[IndexedDB local workspace]
  W --> R[Runner adapter / isolated worker]
  R --> B[WASM Clang / WASI candidate]
  W --> A[Supabase Auth / Postgres via RLS]
  W --> S[Server sync endpoint]
  S --> H[uHunt read-only API]
  S --> A
  W --> J[UVa official submit page]
  P[Python import + review] --> C
```
題庫以 Git 內的版本化資料為主，避免所有公開瀏覽均依賴資料庫；私有進度使用 Supabase。資料庫保存 canonical problem ID 索引供關聯驗證。部署初案 Vercel Hobby，限個人非商業用途；若公開使用方式超出條款先調整部署方案。免費服務額度或暫停時顯示降級狀態；禁止開啟付費超額。

## 執行器選型
- 首選 PoC：Clang/LLD 編譯為 WebAssembly，搭配 WASI host，在瀏覽器獨立 Worker 編譯並執行 C++17。候選 @yowasp/clang、相關 browser WASI runtime；需確認版本、授權、可部署靜態檔大小、手機/Safari、首次下載、記憶體、C++ STL 及 GNU 專用 bits/stdc++.h 相容性。優先標準 headers；不靜默改寫使用者程式。不得把 WASM 環境時間當 UVa runtime。
- 備案：只有提供方書面條款及免費上限明確、允許公開整合、硬性阻止付費時才啟用受控 Judge0 類 API；金鑰 server-only，不用未授權 demo。Piston 公開 API 已不再自由開放，不列預設方案。自架須另有免費主機與管理授權，非預設。
- 無通過驗證的 Runner：保留下載、複製、外部正式提交，顯示 Run 不可用；不得捏造結果。
- Runner interface：initialize(), run({source,stdin,language,limits},signal), dispose()；回傳 status,stdout,stderr,compileOutput,elapsedMs,provider,environment。首選純本機，程式碼不傳到伺服器。初案源碼 64KiB、stdin 64KiB、stdout/stderr 各 64KiB、compile 30s、run 3s、WASM 記憶體上限目標 128MiB，實際工具鏈初始化另設資源限制，PoC 調整。單次一個 active worker，取消或超限 terminate；受限 WASI imports 不開網路、宿主檔案、cookie/token；獨立 origin/CSP 若可行，測試後才開放。Worker 本身不是完整安全保證。

## 同步與身份
採用 GitHub OAuth，使用 Supabase Auth。UVa username 僅為公開統計關聯，不代表驗證所有權。同步由 authenticated route 呼叫 uHunt 固定 host，驗證 uid、JSON schema、pagination/cursor；每 uid 初案每分鐘一次，錯誤退避，不無限輪詢。增量同步以 submission id 去重並重疊抓取 pending/rejudge；無可用增量資料則提示重新全量，設回應上限。連結變更清除或隔離舊帳號關聯，無法把 uHunt 結果關聯到原始碼時標示來源。

## 本機與雲端
IndexedDB 存訪客 workspace，會員私有 workspace 依 user id 分區；登出清除或鎖住會員快取，不共享。雲端更新用 revision CAS，衝突保存兩份；登入匯入需確認。公開 JSON 可直接瀏覽，不經服務端存取私有資料。

## 資料管線
收錄範圍先由官方檔案索引建立 manifest，再對應 UVa 題號；不確定題目保留 CPE variant ID。匯入→清理→驗證→產生 diff/coverage→人工審查→Git merge→部署。未授權內容不入公開 repo，僅保留必要索引及合法連結。AI 摘要、測資、題解分開存審查狀態，不自動發布。

## 建議 repo 目錄（目前未建程式碼）
`src/app` routes、`src/features/{catalog,workspace,runner,auth,progress,contest}`、`src/lib`、`data/{catalog,content,sources}`、`scripts/`、`supabase/migrations/`、`tests/{unit,e2e,fixtures}`、`docs/`。以單一 Next.js repo 為主，避免多服務過度設計。
