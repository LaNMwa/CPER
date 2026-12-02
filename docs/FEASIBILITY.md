# 技術可行性驗證 v0.1.1 — 2026-12-01

## Gate 總覽
| Gate | 結果 | 依據及下一步 |
|---|---|---|
| G1 題庫 | 文件確認、未完成 | CPE 官方公告 2027 起選自 CPE56，公開測資制度存在；逐場 manifest、56 題分類核對、轉載權利仍未驗證。|
| G2 Runner | 局部通過／完整編譯阻塞 | Chromium 五項 runtime 測試通過；native Clang 產生 WASM，不是瀏覽器內編譯；缺 WASI sysroot，npm DNS 失敗。|
| G3 UVa/uHunt | 文件確認／live blocked | API 文件存在，實際 GET 未取回 JSON。不能推論服務全球故障或已成功。|
| G4 Auth/部署 | 文件確認／未實測 | Supabase GitHub OAuth、RLS、Vercel Hobby 免費限制有文件；尚未建立帳號／專案，未測 callback、RLS 或 deploy。|
| G5 規格審查 | 完成 | 使用者七項明確確認。|

## WASM runtime PoC
環境：Clang 17.0.0、Chromium 144.0.7559.96、Node 22.16.0（僅確認存在）、Python Playwright。程式 arithmetic.cpp 不使用 libc++ 或 stdin；由宿主 Clang 編譯成 578 bytes WASM。Chromium 執行實際 WASM；記憶體上限由 linker 設為 128 MiB。Web Worker 在收到 started 後由主頁 250 ms 計時器發出 terminate；不是精確耗時量測。

| 測試 | 真實結果 |
|---|---|
| sum(100) | 5050 PASS |
| trap | WebAssembly.RuntimeError PASS |
| spin | terminated，主頁計時器 13 ticks PASS |
| timeout 後 sum(10) | 55 PASS |
| memory.grow(2048) | RangeError PASS |

原始測試、binary、JSON 輸出位於 poc/wasm/。這只覆蓋部分 T06；記憶體測試僅限此 WASM module，不能保證整個編譯器或 worker 的記憶體上限。未測完整 sandbox／CSP、輸出洪水、真實 stdin/stdout、CE/RE/TLE 分類、瀏覽器內編譯或跨瀏覽器相容性。

標準函式庫探測：`clang++ --target=wasm32-wasi -std=c++17 standard.cpp -o standard.wasm`，實際錯誤 `fatal error: 'iostream' file not found`。不表示 WASM 不支援 iostream，只表示此環境缺少可用 sysroot。

候選：優先實測 @yowasp/clang + WASI browser runtime；cppwasm、browsercc 作為候選替代，先核對版本、license、依賴與實際大小。GNU `bits/stdc++.h` 非標準 C++ 頭檔，需相容 header 或明示改用標準 includes；WASM ABI 與 UVa GCC 不同，不以本機結果代表正式 AC。下一步下載固定版本、瀏覽器內測 iostream/EOF、getline、STL、sort、64-bit、DP、GNU header、診斷及資源限制；測冷啟下載、Safari、Chrome、Edge，評估 Vercel 免費大小及流量。無免費可行方案時依規格明示降級（下載 .cpp 本機執行），未經人工批准不視為完整 V1。

## uHunt live attempt
容器 `curl -L --max-time 8 https://uhunt.onlinejudge.org/api/p/num/100`：Could not resolve host。網路查詢工具分別開啟 `/api/p/num/100`（timeout）、`/api/uname2uid/try`、`/api/subs-user-last/2223/2`（不可存取）。未取得任何真實 API JSON，亦未實測 CORS。官方文件 https://uhunt.onlinejudge.org/api 支援查詢；後續用正常網路驗證 HTTP、schema、CORS、timeout、uid mapping、去重和 rejudge。只讀取公開資料，不使用 UVa 憑證或代提交。

## Auth、免費部署與內容
GitHub OAuth 官方文件明確需建立 GitHub OAuth App 並配置 Supabase callback/secret；尚未建立。RLS 必須兩帳號實測。Vercel Hobby 用量有硬上限，CLI 上傳 source 100 MB，不能將此數字當作單檔或 CDN 保證；實際 compiler artifact 需量測。Supabase Free 支援 social OAuth，500 MB DB；免費服務可能暫停或限額，發佈時重新確認，不開通自動計費。CPE 官方資料可查不代表可轉載；未確認授權以必要索引與來源連結為主。

## 下一步
在有正常網路的開發環境先跑 G2/G3 完整技術驗證；G1 分場核對與授權；G4 免費帳號及雙帳號 RLS／部署測試。未生成正式網站，未宣稱任何 Gate 全數通過。核心問題未經確認不可假裝已解決。

## G6 (v0.2.1)
Remote Judge: existing Virtual Judge support identified, but CPER permission and current login/form contract unverified. DNS failure prevents obtaining live raw forms. Local prototype tested; production blocked. See REMOTE_JUDGE.md and tests/remote-results.log.
