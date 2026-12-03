# CPER — CPE Practice & Review

**v0.3.1（2026-12-03）** — 大學程式能力檢定（CPE）一站式練習平台：免切換 CPE 官網與 UVa 網頁，直接在站內**搜尋歷屆考題、內嵌閱讀英文原題 PDF、編譯執行 C++17 測資、一鍵繳交至 UVa Online Judge 並即時查看判題結果**。

預設採用**純本機資料庫架構**（瀏覽器 IndexedDB + 本機自動備份檔 `data/local/user_store.json`），零外部資料庫設定、開箱即用。

---

## 快速啟動（只需兩行指令）

需求：Node.js 20+（本機已實測 `v22.4.1`）。**不需申請或設定任何雲端資料庫金鑰即可直接使用全部功能。**

```bash
# 1. 首次安裝套件（自動準備本機 WASM C++17 編譯器與 Monaco 編輯器）
npm install

# 2. 啟動網站（預設開啟於 http://localhost:3000）
npm run dev
```

若要以正式最佳化模式執行（載入速度最快，適合專題展示 Demo）：

```bash
npm run build
npm start
```

啟動後打開瀏覽器前往 **`http://localhost:3000`**：
1. 點選任一題目（例如 `UVa 100 · The 3n + 1 problem` 或任一場歷屆 CPE 試題）。
2. 左側點擊 **「📄 原題 PDF 站內閱讀」** 即可直接在站內檢視官方英文原題與範例測資。
3. 右上方於 Monaco 編輯器撰寫 C++，按 **「▷ Run C++17 測試」**（或 `⌘/Ctrl + Enter`）於瀏覽器內直接編譯並比對輸出。
4. 右下方於 **「2. 🚀 站內直接繳交至 UVa Online Judge」** 輸入一次您的 UVa 帳號密碼登入後，即可點擊 **「🚀 站內一鍵繳交至 UVa」**，直接在頁面上即時看到 `In judge queue` → `Accepted` / `Wrong answer` / `Compile error`（含 UVa 官方編譯錯誤訊息）！

> [!TIP]
> 您也可以選擇在專案根目錄新增 `.env.local` 填入 `UVA_USERNAME=您的帳號` 與 `UVA_PASSWORD=您的密碼`（`.gitignore` 已排除此檔案），伺服器啟動後即會自動保持 UVa 連線，連輸入登入表單都省去。

---

## 核心功能總覽

- **完整 2010–2026 歷屆試題與選集題庫**：收錄全部 **64 場已舉辦 CPE 考試（444 題次）**、**2027 新制官方 CPE56 必考題單（14 類 × 4 題）**與**一顆星選集 CPE49（49 題）**，支援題號、關鍵字、星等、年份與練習狀態即時篩選。
- **站內內嵌原題 PDF 閱讀器（`/api/uva/pdf/[id]`）**：直接於題目工作區左側內嵌並快取 UVa 官方題目 PDF，免開新視窗。
- **瀏覽器內建 WASM Clang C++17 編譯與執行**：支援標準 STL 與 `<bits/stdc++.h>`，獨立 Web Worker 沙盒隔離執行（內建 3 秒防無窮迴圈 TLE 強制終止、64 KiB 輸出上限、128 MiB 記憶體上限）。
- **站內直連 UVa Online Judge 一鍵繳交與判題追蹤（`/api/uva/direct/*`）**：
  - 直接與 `onlinejudge.org` 完成登入交握（密碼僅用於換取記憶體內連線 Cookie，絕不寫入檔案或資料庫）。
  - 支援 C++11（UVa 推薦）、C++、ANSI C、Java、Python 3 一鍵送交，自動輪詢 `My Submissions` 更新判題結果，若發生 `Compile error` 自動抓取並顯示 UVa 官方編譯器錯誤訊息。
  - 自動從 UVa 官網同步歷來已解題目（`Solved problems`），即使第三方 uHunt API 故障（`502 Bad Gateway`）仍可完整同步 AC 狀態。
- **180 分鐘全真模擬考**：任選歷屆場次或隨機抽題倒數計時，考試期間自動隱藏提示與中文摘要，僅保留站內英文原題 PDF、C++ 測試與 UVa 繳交。
- **純本地雙重儲存（零外部 DB 依賴）**：自動同步保存於瀏覽器 IndexedDB 與專案本機 `data/local/user_store.json`，亦支援一鍵匯出標準 JSON 備份（日後若想擴充跨裝置雲端同步，專案內亦已預留完整 Supabase 遷移檔與設定）。

---

## 測試與驗證指令

```bash
# TypeScript 型別檢查 + 14 項 Vitest 單元測試（含真實 WASM C++17 與 UVa 直連解析）+ 迴歸測試
npm test

# 正式建置 + Chromium 端對端自動化測試
npm run build && npm run test:e2e
```
