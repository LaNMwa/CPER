# 技術可行性與 Release Gate 驗證報告（v0.4.0 — 2026-12-10）

## v0.4.0 公開部署與收斂狀態（2026-12-10）
- **公開網站部署**：已部署至 Vercel 公開站 `https://cper.vercel.app`（對應 GitHub `https://github.com/LaNMwa/CPER`），並將題庫伺服器資料層改為靜態 ES Module JSON 匯入，徹底解決 Serverless Runtime `ENOENT` 問題。
- **版本與功能狀態一致化**：建立單一版本來源 `src/lib/version.ts`（`v0.4.0`）；未設定 Supabase 環境變數時自動運作於瀏覽器本地 IndexedDB + JSON 匯出／匯入模式，介面如實標示「雲端同步未啟用」；實驗性 UVa 直連預設停用（`CPER_DISABLE_DIRECT_UVA` 預設不開啟），保留官方預填題號提交頁與本機／官方 AC 嚴格分離。
- 以下保留 `v0.3.0` 原始 Gate 量測基準供對照。

## Gate 總覽（v0.3.0 基準）
| Gate | 狀態 | 2026-12-02 實測依據與剩餘人工項目 |
|---|---|---|
| **G1 題庫與來源** | **技術通過（待人工內容審查）** | 已自 CPE 官網與 UVa 官網（51 卷冊共 4,961 題）完成 2010–2026 全部 **64 場**歷屆試題（444 題次）、CPE56（14×4=56 題）與 CPE49（49 題）核對；分離 13 題 CPE 變體與標註 7 題 Special Judge；19 題自製測資全數通過本機 `clang++ -std=c++17` 交叉驗證。依 `AGENTS.md` 第 9 條，AI 原創摘要草稿維持 `draft` 待人工審核。 |
| **G2 WASM Runner** | **通過（Node + Chromium 實測）** | 整合 `@yowasp/clang@22.0.0-git20695-13`（gzip 傳輸總計 **25.69 MiB**，首頁與題庫 0 bytes 懶載入）與自建隔離 WASI Preview 1 沙盒；冷啟動含 `<bits/stdc++.h>` 編譯約 2.3–3.6 秒、熱編譯約 1.0–1.7 秒；64 KiB 輸出上限、128 MiB 記憶體上限（`-Wl,--max-memory=134217728` + `-Wl,--wrap=sbrk`）、3 秒無窮迴圈 Worker 強制終止與檔案存取阻擋全數實測通過。Safari 實體瀏覽器建議由使用者人工抽檢。 |
| **G3 UVa / uHunt** | **UVa 官網通過／uHunt 上游 502** | `https://onlinejudge.org/` 實測 HTTP 200，已取得全部精確 `uva_pid` 與題目專屬提交網址。`https://uhunt.onlinejudge.org/api/p/num/100` 於 2026-12-02 實測回傳 `HTTP 502 Bad Gateway`（`nginx/1.15.2`）；CPER 前後端均已實測 502 優雅降級並保留舊資料，待 uHunt 恢復後即可直接進行真實帳號連線驗收。 |
| **G4 Auth / RLS / 部署** | **程式碼與建置完成（待設定帳號金鑰）** | Next.js 16 正式建置通過；GitHub OAuth callback、PostgreSQL 9 表 Schema 與防偽造 RLS SQL（`supabase/migrations/0001_init_cper.sql`、`0002_seed_problem_index.sql`）及雙帳號驗證腳本（`scripts/verify_supabase_rls.mjs`）均已備妥。待使用者填入自有 Supabase 專案與 GitHub OAuth App 環境變數後執行線上雙帳號實測與 Vercel Hobby 部署。 |
| **G5 規格審查** | **完成** | 使用者已核准規格並指示直接完成正式可部署版本。 |
| **G6 站內代提交** | **官網調查完成／受限停用** | 已取回 UVa 註冊表單 `cb_excluderank`、登入表單 `mod_loginform`（含動態 `cbsecuritym3`）與提交規範實證；確認無公開 OAuth／token API，預設安全停用，改以預填 `problemid` 之官方直達提交頁與精確 SID 追蹤支援完整練習閉環。 |

## WASM C++17 工具鏈量測數據（macOS arm64, Node v22.4.1 & Chromium 159）
- 套件：`@yowasp/clang@22.0.0-git20695-13`（Apache-2.0 / ISC）
- 靜態資源體積（`public/vendor/yowasp-clang/`，於 `postinstall` 自動複製，不計入 Git 原始碼上傳大小）：
  - `bundle.js`: 0.24 MiB raw / **0.02 MiB gzip**
  - `llvm-resources.tar`（libc++ / WASI sysroot）: 28.26 MiB raw / **4.10 MiB gzip**
  - `llvm.core.wasm` + `core2..4.wasm`: 71.07 MiB raw / **21.56 MiB gzip**
  - **合計首次冷啟動網路傳輸（gzip）**：**25.69 MiB**（設定 `Cache-Control: public, max-age=31536000, immutable` 快取）
- 編譯旗標：`clang++ -std=c++17 -O2 -fno-exceptions -Wall -Wextra -DONLINE_JUDGE -isystem /compat -Wl,--max-memory=134217728 -Wl,--wrap=sbrk`
- 已知環境差異：WASI 標準庫不支援 C++ `try/catch` 例外與多執行緒；計時為本機參考耗時，不等同 UVa 伺服器執行時間。
