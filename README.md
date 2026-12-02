# CPER — CPE Practice & Review

**v0.3.0（2026-12-02）** — 公開、非商業、NT$0 免費架構的大學程式能力檢定（CPE）練習與複習平台。

整合 **2010–2026 全部 64 場歷屆試題**、**2027 新制官方 CPE56 必考題單（14 類 × 4 題）**、**自託管 Monaco C++17 編輯器**、**瀏覽器內隔離執行的 WebAssembly Clang C++17 編譯器**、**180 分鐘模擬考**、**uHunt 公開評測同步／精確 Submission ID 追蹤**，以及 **Supabase GitHub OAuth 跨裝置同步**。

---

## 快速啟動（本機開發與正式建置）

需求：Node.js 20+（已實測 `v22.4.1`）、npm 10+、Python 3.10+（重建題庫時使用）。**不設定任何環境變數即可完整使用訪客模式、64 場題庫、Monaco 編輯器、WASM C++17 編譯執行與模擬考。**

```bash
# 1. 安裝鎖版依賴（postinstall 會自動將 WASM Clang 與 Monaco 複製至 public/vendor/）
npm install

# 2. 啟動開發伺服器（http://localhost:3000）
npm run dev

# 3. 正式生產建置與啟動
npm run build
npm start
```

> [!NOTE]
> 若專案目錄位於 macOS iCloud Drive（`Mobile Documents`）內，`npm run build` 已內建自動清理舊 `.next` 快取，避免 iCloud 同步造成靜態分塊遺失；亦建議於編輯器將此專案資料夾設為獨立工作區。

---

## 核心功能狀態

- **完整歷屆與選集題庫（`FR-CAT-01..04`）**：完整核對 2010-06-09 至 2026-10-06 共 **64 場已舉辦 CPE 考試（444 題次）**（另明列 2021-05-25 疫情停辦）、**CPE56（56 題）**與**舊版 CPE49（49 題）**。經對照 UVa 官方 51 個題庫卷冊（4,961 題），精確映射 413 題 UVa 題目（含內部 `uva_pid` 與 7 題 Special Judge 標記），並將 13 題題名相異之考題隔離為 `cpe:YYYY-MM-DD:P` 變體，不混計 UVa AC。未經授權之原題英文全文與官方測資均不轉載。
- **Monaco Editor 與本機分區儲存（`FR-EDI-01..02`）**：自託管載入 Monaco Editor，支援桌面左右拖曳分割與 360px 行動版分頁；草稿自動寫入 IndexedDB（依 `guest` 與 `user:<uuid>` 隔離，登出即清除會員本機快取）。
- **瀏覽器 WASM C++17 編譯與執行（`FR-RUN-01..03`）**：採用 `@yowasp/clang` 於獨立 Web Worker 編譯 C++17（支援標準 STL 與虛擬 `<bits/stdc++.h>` 且不改寫使用者原始碼），搭配零網路／零宿主檔案之 WASI 沙盒執行，嚴格限制 3 秒執行逾時（強制終止 Worker）、64 KiB 輸出上限與 128 MiB 記憶體上限。首頁與題庫頁 0 bytes 懶載入。
- **UVa 官方直達提交與評測同步（`FR-UVA-01..03`, `FR-REMOTE-03`）**：一鍵複製程式碼並開啟預填 `problemid` 之 UVa 官方專屬提交頁或 Quick Submit；支援 uHunt 公開紀錄同步與精確 Submission ID 追蹤（當 uHunt 回傳 `502 Bad Gateway` 時自動保留既有紀錄並提示上游狀態）。
- **站內代理提交研究結論（`FR-EXT-01`, Gate `G6`）**：經實測 UVa 官網確認無公開 OAuth／委派提交 API（`Virtual Judge` `cb_excluderank` 為專用機器人排榜排除欄位），故預設停用正式站內代提交（`CPER_REMOTE_JUDGE_MODE=disabled`），絕不蒐集使用者 UVa 密碼。詳見 `docs/REMOTE_JUDGE.md`。
- **GitHub OAuth 與 Supabase 跨裝置同步（`FR-AUTH-01`, `FR-SYNC-01`, `FR-ADMIN-02`）**：支援訪客本機資料合併預覽、跨裝置 Revision CAS 衝突雙份保存與解決介面、JSON 資料匯出與二次確認刪除帳號。

---

## 雲端環境設定與 Vercel 部署步驟（選用）

1. 複製 `.env.example` 為 `.env.local`（切勿將真實密鑰 commit 入庫）。
2. 建立免費 Supabase 專案（確認停用付費超額），於 SQL Editor 依序執行：
   - `supabase/migrations/0001_init_cper.sql`（建立 9 張資料表與防偽造 RLS 政策）
   - `supabase/migrations/0002_seed_problem_index.sql`（匯入 426 筆題庫外鍵索引）
3. 於 Supabase Authentication → Providers → GitHub 填入您的 GitHub OAuth App Client ID / Secret，並將網站網址 `/auth/callback` 加入 Redirect URLs。
4. 於 `.env.local` 或 Vercel Hobby 專案環境變數填入 `NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_ANON_KEY`、`SUPABASE_SERVICE_ROLE_KEY` 與 `NEXT_PUBLIC_SITE_URL` 即可正式部署。

---

## 測試與資料驗證命令

```bash
# TypeScript 嚴格型別檢查 + 13 項 Vitest 單元測試（含真實 WASM C++17）+ 舊版迴歸測試
npm test

# 執行真實 Chromium 端對端測試（針對正式生產建置伺服器）
npm run build && npm run test:e2e

# 重建版本化題庫 JSON 並以 clang++ -std=c++17 驗證 19 題自製測資
npm run catalog:verify-samples
npm run catalog:build

# 雙帳號線上 Supabase RLS 隔離實測（需先配置測試環境變數）
node scripts/verify_supabase_rls.mjs
```

規格與設計文件請參閱 `AGENTS.md`、`docs/SPEC.md`、`docs/IMPLEMENTATION.md`、`docs/FEASIBILITY.md`、`docs/REMOTE_JUDGE.md` 與 `docs/TEST_PLAN.md`。
