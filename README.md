# CPER — CPE Practice & Review

**大學程式能力檢定（CPE）歷屆題庫索引、CPE56 選集與瀏覽器 WebAssembly C++17 練習平台**

- **線上公開網站**：https://cper.vercel.app
- **GitHub 儲存庫**：https://github.com/LaNMwa/CPER
- **目前版本**：`v0.4.2`

---

## 1. 開發背景與解決問題

台灣大專院校學生在準備 **大學程式能力檢定（Collegiate Programming Examination, CPE）** 時，常面臨以下學習痛點：

1. **資訊分散於多個舊版網站**：歷屆考題紀錄與新制必考題單公布於 CPE 官網，實際題目 PDF 與線上評測則位於 UVa Online Judge，練習一題往往需要在多個網站與分頁間反覆查找題號與對照版本。
2. **本機 C++ 編譯環境門檻**：在實驗室公用電腦、平板或輕薄筆電上不一定預裝完整的 GCC／Clang 工具鏈，臨時測試範例輸入輸出相當不便。
3. **新舊題單與特殊變體容易混淆**：自 2027 年起 CPE 改採新制 **CPE56（14 類 × 4 題）** 取代舊版 **一顆星選集（49 題）**，且歷屆試題中有少數場次考題與同號 UVa 公開題目名稱及內容不同，若直接以題號合併統計會造成紀錄失真。

**CPER** 將歷屆場次索引、新舊官方選集、站內原題 PDF 閱讀、Monaco 程式碼編輯器、瀏覽器端 WebAssembly C++17 編譯執行、**UVa Online Judge 站內一鍵送交與即時判題追蹤**、180 分鐘限時模擬考與個人複習筆記整合於單一介面，並以 **NT$0 零月費架構** 公開提供使用。

---

## 2. 主要功能與畫面預覽

### 首頁與題庫覆蓋總覽
提供新舊官方選集進度、最新歷屆試卷快速入口，以及嚴格分離計算的「已核對 UVa 正式 AC」與「本機練習題數」。

![CPER 首頁畫面](docs/images/home.png)

### 多條件題庫搜尋與出題頻率分析
支援以題號、英文題名、官方分類、補充演算法標籤、參考星等、年份及個人練習狀態即時複合篩選，並可展開檢視每一題在歷屆 CPE 出現過的所有考試日期。

![CPER 題庫搜尋畫面](docs/images/catalog.png)

### 分割式 C++17 解題工作區與 UVa 站內一鍵繳交
左側整合站內原題 PDF 閱讀器、離線中文導讀草稿、逐層階段提示與安全 Markdown 個人筆記；右側提供自託管 Monaco 編輯器、自訂 `stdin`／預期輸出逐字元比對，並支援**登入個人 UVa 帳號直接在站內一鍵送交、即時輪詢 Accepted／Wrong Answer／Compile Error 編譯錯誤訊息**（亦提供免密碼官方預填題號提交頁入口）。

![CPER 解題工作區畫面](docs/images/workspace.png)

### 其他核心功能
- **180 分鐘歷屆模擬考（`/contest`）**：可任選 64 場歷屆完整試卷或自訂題單進行倒數計時作答；考試期間自動隱藏中文導讀、提示與題解，結束後將考試時間窗內之 UVa 正式 AC 與本機測資通過結果分開列示。
- **14 大題型學習指南（`/learn`）**：對應官方 CPE56 公告之 14 大核心類別，整理觀念摘要、常見邊界與 C++17 範例片段，並明確區分官方分類與補充標籤。
- **個人學習總覽（`/dashboard`）**：提供近 42 天練習活動熱力圖、CPE56 14 類別完成率與可解釋的題目推薦順序（優先排入錯題重練、收藏與未覆蓋類別）。
- **免登入本機儲存與資料可攜（`/profile`）**：所有程式碼草稿、自訂測資、筆記與模擬考皆自動寫入使用者個人瀏覽器的 IndexedDB，並支援一鍵匯出與匯入標準 JSON 備份檔。
- **匿名全站學習與解題實績統計**：以單向 SHA-256 匿名識別去重統計全站累計使用人數、WASM C++17 編譯測試次數、協助完成解題數（將本機測資通過與站內 UVa 正式 AC 分開列示，同人同題不重複計算）與歷屆模擬考場次，不蒐集個資或程式碼內容。

---

## 3. 題庫收錄範圍與資料核對

本專案透過可重現的資料匯入管線（`scripts/import_catalog.py`）交叉比對 CPE 官網與 UVa Online Judge 51 個題庫卷冊（共 4,961 題），收錄範圍如下：

| 項目 | 數量與核對結果 |
|---|---|
| **歷屆 CPE 已舉辦場次** | **64 場**（涵蓋 `2010-06-09` 至 `2026-10-06`，共 **444 題次**；另明列 `2021-05-25` 因疫情停辦） |
| **唯一題目索引總數** | **426 題** |
| **精確對應 UVa 題目** | **413 題**（均已核對 UVa 內部 `problemid` 與 7 題 Special Judge 標記） |
| **獨立隔離 CPE 變體題** | **13 題**（CPE 公布題名與同號 UVa 題目不同，以 `cpe:YYYY-MM-DD:P` 獨立識別，不混計 UVa AC） |
| **官方選集** | **CPE56**（2027 新制必考 14 類 × 4 題 = 56 題）與 **CPE49**（舊版一顆星選集 49 題）分開收錄 |

為尊重著作權，未確認再散布授權之英文原題全文與官方測資均不複製入庫，統一透過官方題目連結與原題 PDF 來源呈現。

---

## 4. 技術特色：瀏覽器端 WebAssembly C++17 編譯與沙盒執行

CPER 不將使用者程式碼傳送至後端伺服器編譯，而是直接在瀏覽器背景執行緒完成編譯與隔離執行：

- **零後端運算成本與懶載入**：採用 `@yowasp/clang`（WebAssembly Clang/LLD 工具鏈），首頁與題庫列表 **0 bytes** 編譯器請求，僅在進入解題工作區點擊執行或預載時才載入並由瀏覽器快取（首次 gzip 傳輸約 25.7 MiB）。
- **相容 `<bits/stdc++.h>` 且不改寫原始碼**：透過虛擬標頭目錄 `-isystem /compat` 提供標準 STL 聚合標頭，保留使用者原始碼精確行號以便對照編譯錯誤訊息。
- **獨立 Web Worker 與受限 WASI Preview 1 沙盒**：
  - 關閉宿主檔案系統開啟（`path_open` 回傳 `EACCES`）與所有網路能力。
  - **執行逾時保護（TLE）**：單次執行超過 **3.0 秒** 由主執行緒強制 `worker.terminate()` 終止背景執行緒，無窮迴圈 `while (1) {}` 不會造成網頁卡死。
  - **輸出與記憶體保護**：標準輸出／錯誤上限各 **64 KiB**（`OUTPUT_LIMIT`）；WASM 線性記憶體上限 **128 MiB** 並攔截 `sbrk` 溢位回報 `MEMORY_LIMIT`。

---

## 5. 系統架構圖

```mermaid
flowchart TB
  subgraph Browser["使用者瀏覽器（Client）"]
    UI["Next.js App Router 前端介面<br/>題庫篩選 · 模擬考 · 學習總覽"]
    Monaco["自託管 Monaco Editor<br/>C++17 語法高亮與快捷執行"]
    IDB[("IndexedDB 本機儲存<br/>草稿 · 筆記 · 收藏 · 模擬考 · JSON 備份")]
    subgraph Worker["隔離 Web Worker"]
      Clang["@yowasp/clang<br/>WASM C++17 編譯與連結"]
      WASI["受限 WASI 沙盒<br/>3s 逾時 · 128 MiB · 64 KiB 輸出上限"]
      Clang --> WASI
    end
    UI --> Monaco
    UI <--> IDB
    Monaco --> Clang
    WASI --> UI
  end

  subgraph NextServer["Next.js 伺服端與無狀態代理"]
    Catalog["版本化題庫與學習草稿 JSON<br/>64 場歷屆 · CPE56 · CPE49"]
    PdfProxy["/api/uva/pdf/[id]<br/>官方題目 PDF 內嵌快取代理"]
    DirectProxy["/api/uva/direct/[...action]<br/>站內直連送交與即時判題（AES-256-GCM HttpOnly Cookie）"]
    UhuntProxy["/api/uva/public-sync & verdict<br/>公開紀錄唯讀查詢與退避保護"]
  end

  subgraph External["外部官方與公開服務"]
    UVa["UVa Online Judge<br/>onlinejudge.org（原題 PDF 與正式評測）"]
    CPE["CPE 官網<br/>cpe.mcu.edu.tw（歷屆題單來源）"]
    uHunt["uHunt Public API<br/>uhunt.onlinejudge.org（唯讀評測紀錄）"]
  end

  Catalog --> UI
  UI --> PdfProxy --> UVa
  UI --> DirectProxy --> UVa
  UI --> UhuntProxy --> uHunt
  CPE -.->|離線匯入核對腳本| Catalog
```

---

## 6. 技術棧與專案目錄結構

### 技術棧
- **前端與全端框架**：Next.js `16.4.6`（App Router）、React `19.2.0`、TypeScript `5.8`（`strict: true`）、Tailwind CSS `3.4`
- **編輯器與瀏覽器編譯器**：`monaco-editor@0.58.0`、`@yowasp/clang@22.0.0-git20695-13`、Web Worker + 自訂 WASI Preview 1 執行器
- **資料儲存與選用雲端架構**：瀏覽器 IndexedDB（預設啟用）、JSON 匯出／匯入；另備有選用之 Supabase Auth（GitHub OAuth）與 PostgreSQL RLS SQL 遷移檔
- **資料管線與自動化測試**：Python 3 資料核對管線、Vitest 單元測試、Playwright（Chromium）端對端測試、GitHub Actions CI

### 目錄結構
```text
CPER/
├── data/
│   ├── catalog/             # 版本化題庫 JSON（manifest, problems, exams, collections）
│   ├── content/             # 14 大題型指南與 19 題自編測資學習草稿
│   └── sources/             # 上游公開索引核對快照
├── docs/                    # 規格書、架構、資料庫、API、測試計畫、部署指南與截圖
├── public/
│   ├── data/catalog/        # 公開題庫靜態副本
│   └── workers/             # 隔離執行之 C++17 WASM Web Worker
├── scripts/                 # 題庫匯入、測資驗證、vendor 資源準備與原始碼打包腳本
├── src/
│   ├── app/                 # Next.js App Router 頁面與 API 路由
│   ├── components/          # 全域導覽殼層與狀態標籤元件
│   ├── features/
│   │   ├── auth/            # 個人設定、JSON 備份匯出入與同步介面
│   │   ├── catalog/         # 首頁、題庫搜尋篩選、選集與歷屆試卷檢視
│   │   ├── contest/         # 180 分鐘模擬考計時與時間窗結算
│   │   ├── progress/        # IndexedDB 狀態管理、學習總覽與推薦演算法
│   │   ├── runner/          # WASM C++17 編譯器介面、WASI 沙盒與輸出比對器
│   │   ├── uva/             # UVa 站內直連提交輪詢與 uHunt 公開紀錄驗證模組
│   │   └── workspace/       # 分割式解題工作區與 Monaco 編輯器封裝
│   └── lib/                 # IndexedDB 儲存層、安全 Markdown 渲染、路徑與單一版本號來源
├── supabase/migrations/     # 選用之 PostgreSQL 資料表與 RLS 遷移腳本
└── tests/                   # Vitest 單元測試、Playwright E2E 測試與舊版迴歸測試
```

---

## 7. 本機快速啟動

```bash
npm ci
npm run dev
```

啟動後開啟 `http://localhost:3000` 即可使用（無須設定雲端資料庫環境變數）。執行自動化測試與生產建置驗證：

```bash
npm test          # TypeScript 型別檢查 + Vitest 單元測試 + 迴歸測試
npm run build     # Next.js 正式生產建置
npm run test:e2e  # Playwright Chromium 端對端瀏覽器測試
```

完整的環境變數、Vercel 部署、靜態匯出與選用 Supabase 設定步驟請參閱 [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)。

---

## 8. 生成式 AI 輔助開發與 Spec-Driven Development 流程

本專案為生成式 AI 課程期末專題，採用 **規格驅動開發（Spec-Driven Development, SDD）** 搭配 **Human-in-the-loop** 驗證流程，避免無規格約束的隨機生成（Vibe Coding）：

1. **需求訪談與邊界定義**：在撰寫正式應用程式碼前，先確立目標使用者、零月費限制（`NT$0/月`）、著作權邊界（不轉載未授權原文與測資）及安全性要求，產出 [docs/SPEC.md](docs/SPEC.md) 與 [docs/DECISIONS.md](docs/DECISIONS.md)。
2. **Release Gates 可行性實測**：針對高風險技術項目（WASM 編譯器體積與沙盒限制、64 場題庫交叉核對、UVa 官網提交機制查證、外部 API 故障降級）建立明確門檻（`G1`–`G6`），先以實測數據驗證可行性再整合入主幹（詳見 [docs/FEASIBILITY.md](docs/FEASIBILITY.md)）。
3. **獨立工具鏈交叉驗證**：離線撰寫之 19 組自編範例測資均透過獨立 C++17 參考解答與本機 `clang++ -std=c++17` 實跑比對（`scripts/verify_samples.py`），不單憑語言模型文字推論決定預期輸出；所有 AI 輔助撰寫之中文導讀與題解均明確標示為「待人工複核草稿」。
4. **自動化測試與真實瀏覽器驗收**：每輪迭代均以 TypeScript strict 型別檢查、Vitest 單元測試（含真實 WASM C++17 編譯與記憶體／輸出上限測試）及 Playwright Chromium 瀏覽器端對端測試驗證，並於 [docs/AI_WORKFLOW.md](docs/AI_WORKFLOW.md) 與 [docs/TEST_PLAN.md](docs/TEST_PLAN.md) 如實記錄通過項目與未完成限制。

---

## 9. 已知限制、未完成項目與未來方向

本專案如實區分已上線驗證功能與受外部條件限制之項目：

- **UVa 站內直連機制與安全邊界**：因 UVa Online Judge 官網未提供第三方 OAuth 授權 API，站內直連功能由使用者主動輸入個人 UVa 帳號登入後建立連線，並將工作階段 Cookie 以 `AES-256-GCM` 加密存放於使用者自身瀏覽器的 `HttpOnly; Secure; SameSite=Lax` Cookie（有效期 12 小時，伺服器不留存密碼或跨人共用狀態），且僅在取得當次官方精確 `Submission ID` 回執後才計入正式 AC。不希望於站內登入者亦可隨時改用預填題號之官方提交頁自行送出。
- **uHunt 公開 API 上游狀態依賴**：免密碼公開紀錄查詢依賴第三方 `uhunt.onlinejudge.org` 服務；當上游發生 `HTTP 502 Bad Gateway` 維護時，系統會保留既有紀錄而不偽造 AC，使用者亦可透過站內 UVa 直連直接向 `onlinejudge.org` 同步歷來已通過題目。
- **跨裝置雲端同步預設未於公開站開啟**：程式碼庫已包含完整的 Supabase GitHub OAuth 認證與 9 張 PostgreSQL RLS 資料表遷移腳本，但目前公開示範站（`cper.vercel.app`）採用免登入瀏覽器本機儲存模式（搭配 JSON 匯出／匯入），尚未執行線上雙帳號雲端同步開放。
- **離線中文學習草稿涵蓋範圍**：目前共 19 道高頻代表題附有自編範例測資與中文導讀（皆標示為待人工複核草稿），其餘題目透過站內原題 PDF 閱讀器檢視官方題敘；未來可逐步擴充經人工審閱定稿之中文解析。
- **瀏覽器 WASI 編譯環境差異**：WebAssembly WASI 標準庫目前不支援 C++ 例外處理（`-fno-exceptions`）與多執行緒，且本機執行時間僅供參考，正式結果仍以 UVa Online Judge 評判為準。

---

## 10. 資料來源、授權與第三方致謝

- **考題場次與選集索引來源**：[CPE 大學程式能力檢定官網](https://cpe.mcu.edu.tw/)、[UVa Online Judge](https://onlinejudge.org/)（本站為非官方學術專題，與 CPE 及 UVa 官方無隸屬關係）。
- **公開評測查詢介面**：[uHunt API](https://uhunt.onlinejudge.org/)（Felix Halim）。
- **核心開源元件**：
  - [`@yowasp/clang`](https://github.com/YoWASP/clang)（WebAssembly LLVM/Clang 工具鏈，Apache-2.0 / ISC）
  - [`monaco-editor`](https://github.com/microsoft/monaco-editor)（MIT License）
  - [`Next.js`](https://nextjs.org/) 與 [`React`](https://react.dev/)（MIT License）

---

## 11. 專案文件索引

- [需求規格書（`docs/SPEC.md`）](docs/SPEC.md)
- [系統架構設計（`docs/ARCHITECTURE.md`）](docs/ARCHITECTURE.md)
- [資料庫與儲存結構（`docs/DATABASE.md`）](docs/DATABASE.md)
- [API 路由契約（`docs/API.md`）](docs/API.md)
- [介面與體驗設計（`docs/DESIGN.md`）](docs/DESIGN.md)
- [技術可行性與 Gate 報告（`docs/FEASIBILITY.md`）](docs/FEASIBILITY.md)
- [站內提交調查與安全邊界（`docs/REMOTE_JUDGE.md`）](docs/REMOTE_JUDGE.md)
- [部署與維護指南（`docs/DEPLOYMENT.md`）](docs/DEPLOYMENT.md)
- [測試計畫與實測紀錄（`docs/TEST_PLAN.md`）](docs/TEST_PLAN.md)
- [AI 輔助開發流程紀錄（`docs/AI_WORKFLOW.md`）](docs/AI_WORKFLOW.md)
- [架構與產品決策紀錄（`docs/DECISIONS.md`）](docs/DECISIONS.md)
- [版本更新日誌（`CHANGELOG.md`）](CHANGELOG.md)
