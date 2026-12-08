# CPER — CPE Practice & Review

**v0.3.2（2026-12-04）**。CPE 題庫搜尋、C++17 練習、筆記及模擬考平台。
本機核心功能已實作；真實 UVa 直連、雲端雙帳號隔離及公開部署仍需各自驗收，不能以模擬測試代替。

## 啟動

需求：Node.js 20+、npm；原始碼打包及舊版測試另需 Python 3。

```bash
npm ci
npm run dev
```

開啟 http://localhost:3000。正式模式：

```bash
npm run build
npm start
```

`npm ci` 的 postinstall 會準備自託管 Monaco 與 WASM Clang 資源。後續 build 只更新有變動的資源，避免反覆複製整包編譯器。
不需設定雲端資料庫即可使用題庫、瀏覽器編譯、筆記與模擬考。

## 已實作功能

- 本機題庫快照：64 場歷屆考試、444 題次、426 筆題目（包含 13 筆獨立 CPE 變體），另含 CPE56、CPE49 選集。這是匯入版本的覆蓋數量，不保證未來考試自動更新。
- Monaco C++ 編輯器、瀏覽器 Web Worker 內 WASM C++17 編譯與受限 WASI 執行。
- IndexedDB 草稿、筆記、收藏、練習狀態與 180 分鐘模擬考；本機測資通過與官方 UVa AC 分開記錄。
- 本機 localhost 訪客資料另備份至 `data/local/user_store.json`。這是同一部電腦的備份，不等於跨裝置雲端同步；請定期匯出 JSON。
- 官方提交入口、公開紀錄同步、英文題目 PDF 閱讀器，以及既有的實驗性 UVa 直連功能。
- Supabase / GitHub OAuth 程式與 SQL 遷移已具備，須另設環境變數並驗收。

## 上傳至 GitHub 並部署為公開網站（大家都能用）

本專案已同時備妥 **GitHub 連動 Vercel 免費全功能部署**（含 `vercel.json`）與 **GitHub Pages 自動靜態部署工作流**（`.github/workflows/deploy-pages.yml`）。

### 第一步：將專案推送至你的 GitHub Repository

1. 前往 [GitHub 建立新 Repository](https://github.com/new)（例如命名為 `CPER`，設為 Public，**不要**勾選 Add README）。
2. 在本專案目錄執行：

```bash
git add -A
git commit -m "chore: prepare CPER public deployment"
git remote add origin https://github.com/<你的GitHub帳號>/<你的Repo名稱>.git
git branch -M main
git push -u origin main
```

### 第二步：選擇公開部署方式（兩者皆為 NT$0 免費）

#### 方案 A（最推薦）：GitHub 連動 Vercel 免費部署（完整支援「站內直連繳交 UVa」）
適合希望**全班同學或所有人打開網址就能直接在站內看 PDF、跑 C++17，並各自登入自己的 UVa 帳號一鍵繳交**：
1. 前往 [Vercel](https://vercel.com/) 使用你的 **GitHub 帳號登入**（免費 Hobby 方案）。
2. 點擊 **Add New... → Project**，選擇剛剛上傳的 `CPER` Repository 並按 **Import**。
3. 展開 **Environment Variables**，新增一筆私密金鑰（用於 AES-256-GCM 加密每位使用者的個人 UVa 連線 Cookie，讓多人同時使用互不干擾）：
   - **Name**：`CPER_SESSION_SECRET`
   - **Value**：貼上任意 32 字元以上隨機字串（可在本機終端機執行 `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` 產生）。
4. 點擊 **Deploy**，約 1 分鐘即可獲得 `https://<專案名>.vercel.app` 公開網址；此後每次 `git push` 至 GitHub 都會自動更新網站！

#### 方案 B：純 GitHub Pages 部署（免註冊第三方平台，`https://<帳號>.github.io/<Repo>/`）
若只想單純放在 GitHub Pages：
1. 推送至 GitHub 後，進入該 Repo 的 **Settings → Pages**。
2. 將 **Build and deployment → Source** 改為 **GitHub Actions**。
3. GitHub Actions（`.github/workflows/deploy-pages.yml`）會自動執行 `npm run build:pages` 並發布至 `https://<你的GitHub帳號>.github.io/<Repo名稱>/`。
4. **功能差異說明**：純靜態 GitHub Pages 沒有 Node 後端伺服器，因此**題庫搜尋、站內原題 PDF 閱讀、瀏覽器 WASM C++17 編譯測試、筆記與 180 分鐘模擬考皆可完整運作**，而提交至 UVa 會自動切換為「一鍵複製程式碼並開啟 UVa 專屬題號提交頁」（若同時在 Repo Settings → Secrets and variables → Actions → Variables 設定 `NEXT_PUBLIC_API_ORIGIN` 指向你的後端網址，亦可串接直連）。

## UVa 直連與部署設定

既有 `/api/uva/direct/*` 路由使用 UVa 網頁登入與提交表單；沒有官方委派 API 的保證。
自動化測試使用 fixture 驗證解析與介面，**尚未以真實帳號驗收這個版本**。官方整合許可與 G6 不因修正程式而視為通過。
未確認提交回執時，介面會要求前往 UVa 核對，不再把附近的歷史紀錄當作這次成功提交。

- `CPER_DISABLE_DIRECT_UVA=true` 可停用直連；仍可使用官方提交頁。
- localhost 自動建立本機持久化金鑰 `data/local/.session_secret`，不需手動設定。
- 公開 HTTPS 的 Node 部署必須設定固定且至少 32 字元的 `CPER_SESSION_SECRET`，所有實例使用相同值；未設定時直連停用並顯示原因。可用下列指令產生隨機值，保存於部署平台的私密環境變數：

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

應用程式只在登入請求期間使用密碼；UVa session cookie 會加密存於瀏覽器 HttpOnly cookie。本機金鑰位於 `data/local/`；不要分享該目錄。
舊的 `CPER_REMOTE_JUDGE_MODE` 只控制 `/api/remote/*` 合成示範，不控制直連路由。
環境變數範本見 `.env.example`。完整功能需要 Node 伺服器，不能把純靜態 GitHub Pages 當成等價部署。

## 容量與分享

開發資料夾的大部分空間來自 `node_modules/`、`.next/` 與 `public/vendor/`。
瀏覽器編譯器資源約 100 MiB，Monaco 約 21 MiB；只有進入編輯／執行流程才需要這些資源。
請使用原始碼交付包，不要把整個開發目錄一起壓縮：

```bash
npm run package:source
```

輸出 `releases/CPER-v0.3.2-source.zip`，包含目前未提交的程式修改與鎖定檔，排除套件、建置產物、Git 歷史、真實環境變數及 `data/local` 私人資料。接收者解壓後執行 `npm ci`。

停止開發／建置程序後，可清除可重建快取：

```bash
npm run clean:cache
```

此指令只清除 `.next/cache`，保留正式建置、套件及練習資料；下一次建置可能較慢。

## 驗證

```bash
npm test
npm run lint
npm run build
npm run test:e2e
```

`lint` 目前執行 TypeScript 靜態檢查，尚未配置獨立風格 linter，不再用失敗後備援冒充 lint 通過。
測試結果、範圍與尚未驗收項目見 `docs/TEST_PLAN.md`。

題目、場次與選集詳情頁採 Node 按需伺服器渲染，避免將完整題庫重複預建到數百份 HTML／RSC。網址與資料不變；完整功能仍需 Node 伺服器。
