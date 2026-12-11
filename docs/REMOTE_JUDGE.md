# Remote Judge & UVa Submission Investigation (v0.4.1 — 2026-12-11)

## v0.4.1 站內直連恢復與安全邊界對齊（2026-12-11）
- 依專案作者明確需求（站內一站式閱讀原題 PDF、測試 C++17 並直接送交至個人 UVa 帳號），自 `v0.4.1` 起當環境具備有效加密金鑰（本機自動產生 `.session_secret`、公開 HTTPS 部署設定 `CPER_SESSION_SECRET`）且未設定 `CPER_DISABLE_DIRECT_UVA=true` 時，預設啟用 `/api/uva/direct/*` 站內直連功能。
- **無狀態多人隔離與零密碼留存**：使用者主動輸入帳號登入後，伺服端僅將取得的 UVa 工作階段 Cookie 以 `AES-256-GCM` 加密壓縮寫入使用者瀏覽器之 `HttpOnly; Secure; SameSite=Lax` Cookie（有效期 12 小時），伺服器不儲存任何明文密碼或共用工作階段；送交後僅憑當次官方回傳之精確 `Submission ID` 核對判題結果，絕不猜測鄰近提交，同時並存免密碼之官方預填題號提交頁入口。

## v0.4.0 發布預設與介面校正（2026-12-10）
- 依 Gate `G6` 與憑證安全原則，`/api/uva/direct/*` 實驗性直連路由自 `v0.4.0` 起**預設全面停用**（僅當伺服端明確設定 `CPER_DISABLE_DIRECT_UVA=false` 且備妥 `CPER_SESSION_SECRET` 時才允許啟用）。
- 公開部署站（`https://cper.vercel.app`）完全隱藏實驗性密碼表單與重複提交按鈕，統一採用單一官方直達提交入口（自動複製 C++17 程式碼並開啟預填 `problemid` 之 `onlinejudge.org` 提交頁）搭配唯讀公開評測查詢（uHunt / Submission ID）。
- 以下保留 `v0.3.2` 與 `v0.3.0` 歷史調查紀錄供稽核參考。

## v0.3.2 現況校正（2026-12-04）
以下 v0.3.0 內容為歷史調查，不能用來聲稱目前程式仍只有 demo。
v0.3.1 已新增 `/api/uva/direct/*` 直連路由；它與 `/api/remote/*` 示範端點分開，使用 `CPER_DISABLE_DIRECT_UVA=true` 停用。
本次修正既有直連的 SID、HTTP 與 session 處理，但 G6 官方許可與真實帳號流程未驗收。
公開 HTTPS 部署須設定固定 CPER_SESSION_SECRET；缺少金鑰時回報停用。localhost 自動建立持久化金鑰。
只能用此次提交的官方回執確認 SID；無回執時請使用者到 My Submissions 核對，不能用時間鄰近的同題 AC 代替。

## 1. Background & Scope (`FR-EXT-01`, `FR-REMOTE-01..03`, Gate `G6`)
使用者希望評估並支援站內直接提交程式碼至個人 UVa 帳號。依據 `SPEC.md` 與 `AGENTS.md` 第 3、4 條及 v0.2.1/v0.2.2 修訂，在確認官方允許之整合方式、使用者明確授權、精確 Submission ID 核對及零額外費用（Gate `G6`）前，**嚴禁蒐集、記錄或轉送真實 UVa 帳號密碼與 session cookie**，並必須保留官方手動提交入口與唯讀評測追蹤。

## 2. 2026-12-02 UVa 官網實測查證結果（Live HTTP 200）
本輪於本機直接連線 `https://onlinejudge.org/` 取得真實網頁與表單結構，查證結果如下：

1. **註冊頁 `Virtual Judge` 欄位真實用途（非第三方 OAuth API）**
   - 來源：`https://onlinejudge.org/index.php?option=com_comprofiler&task=registers`
   - 實測 HTML 結構：
     ```html
     <input type="checkbox" name="cb_excluderank" id="cb_excluderank" value="1"
       title="Virtual Judge:Check this box if this user is intended to be used as a virtual judge (do not check it if you do not know what this is)." />
     ```
   - 結論：欄位名稱為 `cb_excluderank`，用途是將專用評測機器人帳號（如 VJudge 的公用 bot 帳號）自人類排行榜排除，並非提供第三方網站代理一般使用者登入或 OAuth 委派授權介面。

2. **個人帳號登入機制（Joomla Community Builder `com_comprofiler`）**
   - 來源：`https://onlinejudge.org/` 首頁 `#mod_loginform`
   - 實測表單：`POST https://onlinejudge.org/index.php?option=com_comprofiler&task=login`，除 `username` 與 `passwd` 外，每次請求均附帶動態 anti-CSRF token（`cbsecuritym3="cbm_..."` 及隨機 32 碼 hex hidden 欄位 `j...="1"`）並寫入 `.onlinejudge.org` session cookie。
   - 結論：UVa 並未提供 OAuth2、Personal Access Token、CORS API 或受範圍限制（scoped）之提交憑證。若第三方網站欲以使用者個人帳號代提交，只能代收使用者明文密碼或擷取登入 session cookie 並模擬表單爬蟲，這在未獲 UVa 官方許可下違反憑證安全最小化原則與 CPER 規格禁令。

3. **官方允許之提交端點與直達題號預填網址**
   - 來源：`https://onlinejudge.org/index.php?option=com_content&task=view&id=15&Itemid=30`（Submission Specification）與題目頁 `page=show_problem&problem=36`
   - 官方規格明載：`Currently, only the submussions via the "Quick Submit" link or the "Submit" icon for each problem is possible.`；且編譯環境固定定義 `ONLINE_JUDGE` 巨集，禁止開啟任何檔案。
   - 未登入存取 `Quick Submit`（`Itemid=25`）時回傳：`You are not authorised to view this resource. You need to login.`
   - **重要可用優化**：本輪已自 UVa 官方 51 個題庫卷冊核對全部 413 道精確對應題目的內部 `uva_pid`（例如 UVa 100 為 `problemid=36`），因此 CPER 工作區可直接導向該題專屬提交頁：
     `https://onlinejudge.org/index.php?option=com_onlinejudge&Itemid=8&page=submit_problem&problemid={uva_pid}&category=0`
     使用者點擊「複製程式碼並開啟 UVa 專屬提交頁」後，UVa 會自動預填題號，貼上即可送出，完全不需將 UVa 密碼交予 CPER。

4. **uHunt 公開評測查詢上游狀態（2026-12-02 實測）**
   - `curl -i https://uhunt.onlinejudge.org/api/p/num/100` 實測回傳 `HTTP/1.1 502 Bad Gateway`（`nginx/1.15.2`）；鏡像網域 `uhunt.felix-halim.net` 憑證主體不符且指向同一上游。
   - CPER 已於 Next.js 路由（`/api/uva/link`、`/api/uva/sync`、`/api/uva/public-sync`、`/api/uva/verdict`）及前端完整處理 502／逾時／429 退避，失敗時保留既有評測紀錄並清楚顯示上游狀態，絕不偽造 AC。

## 3. CPER v0.3.0 已實作架構與安全邊界
- **Next.js 路由 `/api/remote/[...action]`**（取代原僅限 Python 原型之孤立端點，同時保留 `backend/server.py` 供舊版迴歸測試）：
  - 預設正式模式（`CPER_REMOTE_JUDGE_MODE=disabled`）：`GET /api/remote/status` 回傳 `mode: "disabled"` 與上述實測原因說明；所有提交請求回傳 `503`，任何包含 `username`、`password`、`passwd`、`cookie` 之請求一律以 `400` 拒絕。
  - 本機合成測試模式（僅當 `CPER_REMOTE_JUDGE_MODE=demo_loopback` 且 Host 為 `127.0.0.1`/`localhost`）：強制檢查 `Origin`、`X-CPER-CSRF` 與 `HttpOnly; SameSite=Strict` cookie，工作狀態標示 `DEMO_PENDING` → `DEMO_COMPLETE`（`official: false`），不編譯、不留存原始碼、絕不計入正式 AC。
- **精確 Submission ID 公開評測追蹤（`FR-REMOTE-03`）**：
  - 實作於 `src/features/uva/uhunt.ts`、`/api/uva/verdict` 與解題工作區（並保留 `web/verdict.js` 10/10 單元測試相容），嚴格驗證同一 `UID`、內部 `PID` 與 `SID`，最多自動輪詢 4 次（間隔 5 秒），導頁或切換帳號即刻中止。

## 4. 解除 G6 所需之人工步驟（供維護者向 UVa 詢問）
若未來希望啟用站內自動代提交，請透過官方聯絡表單 `https://onlinejudge.org/index.php?Itemid=4&option=com_contact` 向 UVa 管理團隊確認：
1. 是否允許非商業教學平台申請專用 Virtual Judge 帳號（勾選 `cb_excluderank`）或代理已授權學生提交？
2. 是否有官方建議之頻率限制（Rate Limit）與表單提交規範？
未取得明確書面許可前，請維持 `CPER_REMOTE_JUDGE_MODE=disabled`。
