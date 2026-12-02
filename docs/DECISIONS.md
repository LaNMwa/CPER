# 決策紀錄

## 已確認產品與技術決策
- **D01–D08（第一輪訪談）**：公開訪客可用、登入跨裝置同步；固定營運費 NT$0/月；UVa 為正式評測來源；離線預建中文學習資源；LeetCode 式分割工作區；收錄所有可取得歷屆試題、CPE56、舊版 CPE49；純個人學習不做社群；以可正式部署品質為目標。
- **D09–D17（第二輪審查確認）**：
  - **D09**：採用瀏覽器內 WebAssembly Clang/LLD（`@yowasp/clang`）+ 獨立 Web Worker + 受限 WASI 沙盒執行 C++17，零後端運算費用且程式碼不離開瀏覽器。
  - **D10**：採用 UVa 官方專屬題目提交頁跳轉（預填驗證後之 `uva_pid`）＋ uHunt 唯讀公開紀錄同步；不索取 UVa 密碼。
  - **D11**：會員登入採用 Supabase Auth + GitHub OAuth。
  - **D12**：公開題庫採 Git 版本化靜態 JSON（`data/catalog/*`、`public/data/catalog/*`），會員私有資料存於 Supabase Postgres（啟用嚴格 RLS 與防偽造策略）。
  - **D13**：模擬考預設 180 分鐘可調，賽中隱藏提示／題解與既有紀錄，賽後僅計考試時間窗內且同一 UID 之精確對應 UVa AC，本機測試另列。
  - **D14**：本機執行器採 C++17（`-std=c++17 -O2 -fno-exceptions -DONLINE_JUDGE`），並以虛擬 `-isystem /compat` 提供 `<bits/stdc++.h>` 相容標頭而不靜默改寫使用者程式碼。
  - **D15**：未確認再散布授權之原題英文全文與官方測資一律不複製入庫，僅保存事實索引與官方連結。
  - **D16**：正式架構遷移至 **Next.js 16 (App Router) + TypeScript strict + Tailwind CSS + 自託管 Monaco Editor**，相容 Vercel Hobby 與本機部署；編譯器與 Monaco 靜態資源由 `postinstall`（`scripts/prepare_vendor.mjs`）複製至 `public/vendor/`，保持 Git 倉庫輕量。
  - **D18（站內代理提交研究與安全閘門 G6）**：經 2026-12-02 實測 UVa 官網確認無第三方 OAuth／委派提交 API（`Virtual Judge` `cb_excluderank` 為機器人排榜排除欄位），故正式環境預設停用站內代提交（`CPER_REMOTE_JUDGE_MODE=disabled`），保留精確 Submission ID 追蹤（`FR-REMOTE-03`）與官方直達提交頁。
