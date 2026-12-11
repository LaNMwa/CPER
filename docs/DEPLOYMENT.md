# 部署與維護指南（Deployment & Maintenance Guide）

本文件供專案維護者與自架設開發者參考，涵蓋本機啟動、Vercel 部署、選用環境變數、選用 Supabase 雲端資料庫設定、靜態匯出與題庫更新流程。

---

## 1. 系統環境需求

- **Node.js**：`20.x` 以上（開發與測試環境為 `v22.4.1`）
- **npm**：`10.x` 以上
- **Python 3**：`3.10+`（僅執行題庫匯入腳本、自製測資驗證或原始碼打包腳本時需要）

---

## 2. 本機開發與正式伺服器啟動

```bash
# 安裝鎖版套件（postinstall 會自動將 Monaco 與 @yowasp/clang 準備至 public/vendor/）
npm ci

# 啟動開發伺服器（http://localhost:3000）
npm run dev

# 正式生產建置與啟動
npm run build
npm start
```

- 未設定任何 `.env.local` 環境變數時，系統預設以免登入瀏覽器本機儲存模式運作（題庫、Monaco 編輯器、瀏覽器 WASM C++17 編譯與執行、原題 PDF 檢視、模擬考、JSON 匯出／匯入皆可完整使用）。
- 本機 `localhost` 執行時，`/api/local-store` 會額外於 `data/local/user_store.json`（已列入 `.gitignore`）寫入一份本機備份；公開網域部署時此端點自動停用，每位訪客資料獨立保存在各自瀏覽器的 IndexedDB。

---

## 3. Vercel 部署設定（推薦公開部署方式）

本專案包含 [vercel.json](../vercel.json)，可直接連結 GitHub Repository 自動建置部署：

1. 於 Vercel 匯入 GitHub 儲存庫，Framework Preset 選擇 **Next.js**。
2. 於 Vercel 專案 **Settings → Environment Variables** 新增 `CPER_SESSION_SECRET`（至少 32 字元隨機字串，可用 `openssl rand -hex 32` 產生），即可啟用公開多人無狀態隔離的 **UVa Online Judge 站內直連登入與一鍵提交**（若未設定此變數，網站仍可正常部署並自動降級為跳轉官方提交頁模式）。
3. Build Command 維持 `npm run build`。每次推送至 `main` 分支時，GitHub Actions（[.github/workflows/ci.yml](../.github/workflows/ci.yml)）會自動執行型別檢查、單元測試與建置驗證，Vercel 亦會同步更新線上版本。

---

## 4. 環境變數參考（`.env.local`）

可複製 [.env.example](../.env.example) 為 `.env.local`（切勿將真實密鑰提交至版本控制）：

| 變數名稱 | 預設值 | 用途說明 |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` | 網站公開網址（供 OAuth Callback 驗證使用） |
| `UHUNT_API_BASE_URL` | `https://uhunt.onlinejudge.org/api` | uHunt 唯讀公開 API 上游網址 |
| `NEXT_PUBLIC_CLANG_BUNDLE_URL` | `/vendor/yowasp-clang/bundle.js` | 瀏覽器 WASM Clang 編譯器入口路徑 |
| `NEXT_PUBLIC_SUPABASE_URL` | 空（未啟用） | 選用：啟用 Supabase Auth / PostgreSQL 跨裝置同步 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 空（未啟用） | 選用：Supabase 公開匿名／Publishable 金鑰 |
| `SUPABASE_SERVICE_ROLE_KEY` | 空（未啟用） | 選用（僅伺服端）：供會員自助刪除 `auth.users` 帳號路由使用 |
| `CPER_REMOTE_JUDGE_MODE` | `disabled` | 舊版合成狀態機測試開關（僅 `demo_loopback` 於本機測試有效） |
| `CPER_SESSION_SECRET` | 本機自動產生 / 公開必填 | 用於 `AES-256-GCM` 加密瀏覽器 `HttpOnly` UVa 連線 Cookie 之 32 字元以上隨機金鑰（公開 HTTPS 部署設定後即啟用站內直連提交） |
| `CPER_DISABLE_DIRECT_UVA` | 空（預設啟用） | 選用：設為 `true` 可強制停用站內 UVa 直連登入，僅保留官方跳轉提交入口 |
| `NEXT_PUBLIC_BASE_PATH` | 空 | 子路徑部署前綴（如 GitHub Pages `/CPER`） |

---

## 5. 選用：啟用 Supabase 跨裝置同步與 GitHub OAuth

公開網站預設不啟用帳號系統；若自架環境希望開啟 GitHub OAuth 跨裝置同步：

1. 建立免費 Supabase 專案（確認關閉付費超額選項）。
2. 於 Supabase SQL Editor 依序執行：
   - [supabase/migrations/0001_init_cper.sql](../supabase/migrations/0001_init_cper.sql)（建立 9 張資料表與 Row-Level Security 政策）
   - [supabase/migrations/0002_seed_problem_index.sql](../supabase/migrations/0002_seed_problem_index.sql)（匯入 426 筆題庫索引）
3. 於 GitHub Developer Settings 建立 OAuth App，Callback URL 設為 `https://<project-ref>.supabase.co/auth/v1/callback`，並於 Supabase Authentication → Providers → GitHub 填入 Client ID 與 Secret。
4. 設定 `NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_ANON_KEY`（及選用 `SUPABASE_SERVICE_ROLE_KEY`）後重新建置，並使用兩個測試帳號執行 `node scripts/verify_supabase_rls.mjs` 驗證跨帳號 RLS 隔離。

---

## 6. 選用：靜態匯出（GitHub Pages）

若需產出無 Node 伺服器的純靜態版本（`out/`），可手動觸發 [.github/workflows/deploy-pages.yml](../.github/workflows/deploy-pages.yml) 或於本機執行：

```bash
NEXT_PUBLIC_BASE_PATH=/CPER npm run build:pages
```

注意：純靜態環境不含 `/api/*` 路由，原題 PDF 將改由瀏覽器直接嵌入 `onlinejudge.org` 公開 PDF 網址，亦不具備伺服端代理功能。

---

## 7. 題庫更新、快取清理與原始碼打包

```bash
# 重新驗證 19 題自編範例測資（需本機具備 clang++）
npm run catalog:verify-samples

# 重新執行題庫匯入管線並檢查輸出差異
npm run catalog:build

# 清理 .next/cache 可重建建置快取
npm run clean:cache

# 產出不含 node_modules、建置產物與私密資料之乾淨原始碼壓縮包
npm run package:source
```
