# 決策紀錄

## D20 — v0.4.0 公開發布整理與介面一致性（2026-12-10）
1. **單一版本來源**：新增 `src/lib/version.ts` 直接讀取 `package.json` 版本（`0.4.0`），消除首頁與頁尾寫死版本號造成的落差。
2. **預設停用未獲授權之實驗性 UVa 直連**：依 `G6` 與 `FR-EXT-01` 原則，`CPER_DISABLE_DIRECT_UVA` 預設為停用（除非受控測試環境明確設定 `CPER_DISABLE_DIRECT_UVA=false`），公開站不呈現 UVa 帳密輸入表單，並合併解題工作區為單一官方 UVa 提交入口。
3. **公開說明與維護手冊分離**：`README.md` 改為面向所有 GitHub 訪客的產品與架構說明，詳細部署、環境變數與維護指令移至 `docs/DEPLOYMENT.md`。
4. **Vercel 無伺服器題庫打包**：`src/features/catalog/server-data.ts` 改採靜態 ES JSON `import`，確保動態路由於 Serverless `/var/task` 環境穩定載入題庫而不依賴執行期檔案路徑。

## D19 — v0.3.2 維護修正（2026-12-04）
使用者要求修正已發現 bug 並整理肥大的交付資料夾。本次保留既有功能與未提交工作，不改換技術棧。
直連路由已在 v0.3.1 實作，與舊版 G6 文件存在落差；本次只修正既有流程，不把官方許可、真實提交、雲端 RLS 或部署標為已驗收。
FR-REMOTE-03 採官方回執的精確 SID，無 SID 不以附近歷史提交推測。公開 session 使用固定環境金鑰，本機使用持久化檔案。
原始碼分享由 allowlist 打包，排除資料與工具產物；保留瀏覽器 WASM 執行架構，因它支援既有離線／零後端運算費用目標。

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

題目、場次與選集詳情頁採 Node 按需伺服器渲染，避免將完整題庫重複預建到數百份 HTML／RSC。網址與資料不變；完整功能仍需 Node 伺服器。
