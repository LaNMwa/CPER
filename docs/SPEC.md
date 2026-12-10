# CPER — Software Requirements Specification

## v0.4.0 Release Polish 補充（2026-12-10）
完成公開部署（`https://cper.vercel.app`）之版本號統一（`v0.4.0`，單一來源 `src/lib/version.ts`）、介面功能狀態一致性修正與文件拆分（`docs/DEPLOYMENT.md`）。公開環境預設維持 `CPER_DISABLE_DIRECT_UVA=true`（不啟用未獲官方授權之第三方代理登入，僅提供預填題號之官方 UVa 提交頁與公開紀錄查詢），且未配置 Supabase 時全站一致標示免登入瀏覽器 IndexedDB 儲存與 JSON 備份。

## v0.3.2 維護補充（2026-12-04）
本次針對 FR-REMOTE-02/03 與 NFR-03/04/07 修正已存在流程，保留原功能目標。
無官方回執的提交狀態必須標為無法確認，不得用鄰近紀錄推測；公開部署 session 必須使用固定金鑰；交付包須排除私人練習資料、secret、套件與建置產物。
v0.3.1 的直連實作與舊版 G6 停用規格有落差；目前實作狀態參閱 README 與 REMOTE_JUDGE。程式碼存在不代表 G6 或真實服務驗收已通過。

版本：v0.2.1（包含 v0.1.1 基準及後續修訂）｜日期：2026-12-01｜狀態：v0.1.0 規格已獲使用者核准；技術 Gate 尚未通過

## 1. 目標與範圍
CPER（CPE Practice & Review）是一個公開、非商業的 CPE 練習平台，整合歷屆題目、新舊官方選集、C++ 練習、UVa 評測紀錄與個人學習管理。目標使用者為準備 CPE 的台灣大學生。以繁體中文介面、英文原題入口與自主撰寫的中文學習資源降低準備門檻。此版是規格，不是已實作成果。

已確認：公開訪客可用、登入同步；營運預算 NT$0/月；UVa 為正式評測來源；AI 離線生成；LeetCode 式分割工作區；所有可取得的歷屆試題、CPE56、舊版選集；不做社群。期限未定。使用者第二輪另核准 WASM 優先驗證、官方 UVa 跳轉＋uHunt、GitHub OAuth、180 分鐘、JSON／Supabase、授權不明原題連結及 SPEC/AGENTS 初稿。其餘實作參數為暫定，見 DECISIONS.md。

非目標：自行重建 UVa 隱藏測資；承諾免費服務無限可用；索取或保存 UVa 密碼；即時付費 AI、公開排行榜、論壇、正式 CPE 考試系統。直接代提交須另有正式授權與驗證才可加入。

## 2. 角色及使用情境
- 訪客：查題、閱讀資源、編輯 C++、執行測試、在本機保存草稿與進度、開啟 UVa；可進行本機模擬考。
- 會員：在訪客功能之外，跨裝置同步草稿、筆記、收藏、模擬考與學習進度；自行連結 UVa 使用者名稱。
- 維護者：以 Git 及受控匯入腳本維護題庫、來源與題解，執行資料驗證及發布；V1 不必建公開後台。

主要流程：首頁→選擇題單／歷屆考試→搜尋／篩選→解題工作區→執行測資→複製程式碼並開啟 UVa→由使用者提交→返回同步→更新學習紀錄。模擬考：選場次→開始→限時作答→結束→同步可核對的 UVa 結果→回顧。訪客登入時先預覽本機資料合併，避免覆蓋雲端版本。

## 3. 功能需求與驗收
P0＝核心閉環；P1＝完整 V1 功能；P2＝需通過可行性門檻的擴充，不承諾在未驗證時開放。完整功能驗收均未執行；局部底層技術 PoC 見 FEASIBILITY.md。

| ID | 優先 | 需求 | 驗收標準 |
|---|---|---|---|
| FR-CAT-01 | P0 | 歷屆試題與題目唯一識別 | 顯示每場日期及順序；同一 UVa 題目跨場次共享 canonical ID；非同題的變體不合併；列出缺漏與來源 |
| FR-CAT-02 | P0 | 新舊選集與版本 | CPE56 與舊選集分開；CPE56 經官方逐題核對為 56 題、14 類各 4；缺漏或異動明示 |
| FR-CAT-03 | P0 | 搜尋、篩選與排序 | 題號、英文名稱、中文標籤可搜尋；日期、選集、題型、難度、狀態可組合；空結果可重設；同條件重現相同清單 |
| FR-CAT-04 | P0 | 歷屆出題分析 | 依已匯入 exam_items 計數；顯示覆蓋年份與缺漏；可從頻率點回場次；不以缺漏資料推估完整母體 |
| FR-PRO-01 | P0 | 題目工作區 | 顯示題號、名稱、來源、中文摘要（已審查才發布）、I/O 規格、合法測資或原題入口；來源未授權時顯示連結而非複製內容 |
| FR-EDI-01 | P0 | C++ 編輯器 | Monaco 或經核准替代品；行號、縮排、高亮、括號、快捷鍵、重設需確認、複製與下載 .cpp；桌面可調整左右寬度 |
| FR-EDI-02 | P0 | 草稿本機保存 | 每題獨立、編輯停止後 1 秒內排程寫入，離開頁面前盡力 flush；重新整理後保留；儲存失敗提示；不得在登出後向其他會員顯示私有草稿 |
| FR-RUN-01 | P0 | C++17 自訂測資執行 | 顯示 stdout、stderr、編譯診斷、執行時間（本機參考）；正確區分 CE、RE、TLE、取消、不可用；無免費可用執行器時明示並提供下載／本機編譯指引 |
| FR-RUN-02 | P0 | 公開／自製測資比對 | 逐案例顯示輸入、預期與實際輸出；預設正規化 CRLF 且保留其他空白，只有明示 checker 規則才放寬；special judge 不宣稱可精確判定；只標示 Sample Passed 或 Sample Failed |
| FR-RUN-03 | P0 | 執行資源保護 | Web Worker 可終止；限制源碼、輸入、輸出、編譯及執行時間與記憶體；執行惡意或無限迴圈程式不應讓主介面失去回應；編譯器不可用時清楚說明 |
| FR-UVA-01 | P0 | 官方提交入口 | 複製原始碼、開新分頁至經驗證的 UVa 題目或 Quick Submit；顯示 UVa 題號；不偽裝成功提交、不傳送 UVa 密碼 |
| FR-UVA-02 | P0 | UVa 紀錄匯入 | 查詢公開 username→uid→submissions；保存原始 verdict 與 UTC 時間；重複同步不新增重複紀錄；未知 verdict 保留 unknown；失敗保留舊資料並顯示同步時間 |
| FR-UVA-03 | P1 | UVa 使用者關聯 | 可設定、變更、解除連結；明示公開 username 關聯不等於身份驗證；換帳號不可混用 AC；不得將外部提交推定為某次本機草稿 |
| FR-AUTH-01 | P1 | 會員登入 | 採用 GitHub OAuth；訪客不被強迫登入；登出清除私有畫面；失效 session 有重新登入指引 |
| FR-SYNC-01 | P1 | 跨裝置同步 | 各會員只能讀寫自身資料；登入時選擇是否匯入訪客資料；草稿或筆記 revision 衝突保留兩份並詢問；離線待同步及失敗有狀態 |
| FR-LEARN-01 | P1 | 收藏、筆記與狀態 | 收藏可切換；逐題筆記支援純文字／安全 Markdown；分離未練習、練習中、本機標記完成、UVa AC；本機標記不算 UVa AC |
| FR-LEARN-02 | P1 | 學習總覽 | 依真實不同題目的 UVa AC、題單進度、練習紀錄產生統計；零資料時顯示空狀態；標示資料時間及來源 |
| FR-LEARN-03 | P1 | 題目推薦 | 使用題單完成率、題型覆蓋、錯題及未練習題排序；顯示理由；目標 1/3/5 題只是建議訓練路徑，不能保證考試成績 |
| FR-EXAM-01 | P1 | 歷屆模擬考 | 可挑選完整可用場次或自訂題單；預設 180 分鐘可調；開始／截止時間保存，刷新後計時不重置；提示、題解與既有結果在考試模式預設隱藏 |
| FR-EXAM-02 | P1 | 模擬考結果 | 僅將對應 UVa uid、題號、考試時間窗內的外部 AC 計入 UVa 紀錄分數；先前 AC 不計；本機測試另列；延遲同步可修正結果；非監考、非正式 CPE 成績；未知／變體不可冒充相同題 |
| FR-AI-01 | P1 | 離線 AI 學習內容 | 每題可有獨立中文摘要、階段提示、解法、複雜度；來源與生成／審核狀態記錄；未審核不以正式題解發布；不需線上 AI Key |
| FR-AI-02 | P1 | 演算法學習 | 依官方 CPE56 分類及補充標籤提供原創觀念、範例與關聯題；官方分類與 CPER 自訂標籤明確區分 |
| FR-ADMIN-01 | P0 | 題庫匯入與更新 | Python 匯入產生版本化 JSON 與 coverage report；重跑結果可重現，diff 可檢查；重複、斷鏈、缺漏及授權狀態可查；審查後發布 |
| FR-ADMIN-02 | P1 | 資料可攜及刪除 | 會員能匯出自己的資料 JSON；刪除帳號及私有資料須確認並驗證；可清除訪客本機資料 |
| FR-EXT-01 | P2 | 站內正式代提交 | 僅在存在獲准介面、使用者授權、安全測試及零額外成本時規劃；未達門檻時只提供官方提交入口 |

## 4. 非功能需求
| ID | 要求／驗收 |
|---|---|
| NFR-01 | 固定支出 NT$0/月；僅啟用不會自動計費的方案；限額或供應商失效時功能降級，不要求使用者支付費用；免費額度不是 SLA。 |
| NFR-02 | 桌面優先，360px 手機可瀏覽及基本編輯；Chrome、Edge、Safari 最新穩定版為目標；執行器相容性須獨立列出，不支持時有提示。 |
| NFR-03 | 題庫／首頁不載入編譯器；分割程式碼、懶載入；驗收目標在指定測試機與網路下 warm navigation p95 2s、列表篩選 p95 200ms（1,000 筆 fixture），記錄環境；編譯器冷啟另量測。 |
| NFR-04 | 私有資料 RLS、認證、輸入限制、XSS 防護、無公開 secret；外部同步具節流及退避；不在一般 serverless function 執行任意 C++。 |
| NFR-05 | 鍵盤可操作、焦點可見、表單標籤、狀態不只用顏色；文字對比目標 WCAG AA；不宣稱已認證。 |
| NFR-06 | 題目與測資的來源、授權、版本及審查狀態可稽核；未證實可轉載者僅保存必要索引及連結；AI 不作為授權替代。 |
| NFR-07 | 可在本機啟動及測試；依賴鎖版、環境變數範例、資料 migration、匯入流程、備份與回復文件；外部供應商可替換。 |
| NFR-08 | 外部服務失效時維持可讀題庫與本機草稿；離線完整 PWA 非必要；已載入內容的本機保存應可用。 |

## 5. 系統與畫面
技術初案：Next.js + TypeScript + Tailwind + Monaco；Git 版本化題庫；Supabase Auth/Postgres；Vercel Hobby；瀏覽器 WASM C++ 編譯器優先做 PoC；uHunt 唯讀同步；Python 資料管線；Vitest、Playwright。各模組細節、Schema、API 及 UI 參閱 ARCHITECTURE.md、DATABASE.md、API.md、DESIGN.md。

## 6. 發布門檻
v0.1.0 規格已經使用者核准。正式開發尚未開始；核心技術驗證與人工檢查點仍須處理。執行器相容性、UVa 同步、來源授權及免費部署均為 release gate；尚未通過時可展示降級版但必須標明差異，不能稱全部 V1 規格完成。發布前完成 P0/P1 驗收、隱私安全與真實資料覆蓋報告，列出實際支援環境及未完成項目。測試見 TEST_PLAN.md、版本見 ROADMAP.md、待決策見 DECISIONS.md。

## v0.2.0 開發狀態補充
使用者已指示直接開始網站實作。正式產品需求不變；當前交付的是降級的無依賴預覽，實作偏差、測試證據及未完成項目見 IMPLEMENTATION.md。尚未完成 V1 release gate。

## v0.2.1 Remote Judge amendment
FR-EXT-01 is promoted to P0 development/verification target following user's in-site submission request. Production activation requires G6: explicit permitted integration, verified account authorization, exact submission ID, true provider verdict, security and zero-cost validation. Existing noncollection of UVa passwords remains active until these gates pass; only a transient provider-permitted credential exchange is a proposed future option. Official fallback remains required. FR-REMOTE-01: UI must clearly indicate disabled/test/real status; test statuses never count as AC. FR-REMOTE-02: validated submissions, isolated sessions, polling, timeout and disconnect. FR-REMOTE-03: real verdict must be associated with exact provider submission ID; ambiguous submission remains unresolved. See REMOTE_JUDGE.md for boundaries and test evidence.

## v0.2.2 FR-REMOTE-03 interim acceptance
Workspace may accept a user-provided official Submission ID after manual UVa submission. Public username must already be linked; verify exact UID/PID/SID from uHunt, explicitly label records as public imports, show pending/not found/network failure separately, bound polling, preserve prior data on failure, never substitute a different submission. This interim path is implemented against fixtures, not an approved change eliminating the P0 direct-submit goal. Production G6 remains blocked.

## v0.3.0 正式架構實作狀態補充（2026-12-02）
已完成正式目標技術棧遷移（Next.js 16 + TypeScript strict + 自託管 Monaco Editor + `@yowasp/clang` 瀏覽器 WASM C++17 編譯與隔離 WASI 沙盒 + IndexedDB 分區儲存 + 2010–2026 全部 64 場歷屆題庫與 UVa 官方 51 卷冊核對 + Supabase Auth GitHub OAuth 與 9 表 PostgreSQL RLS 遷移檔）。經實測 UVa 官網確認無公開委派提交 API（`Virtual Judge` `cb_excluderank` 為機器人排榜排除欄位），故 `G6` 維持預設停用站內代提交，並升級官方入口為預填驗證後 `uva_pid` 之題目專屬提交頁。目前待外部完成項目為：(1) uHunt 上游 `502 Bad Gateway` 恢復後執行真實帳號連線驗收；(2) 使用者配置自有 GitHub OAuth 與 Supabase 專案金鑰後執行線上雙帳號 RLS 驗證與 Vercel 部署；(3) 維護者人工審查 `draft` 學習草稿。詳見 `IMPLEMENTATION.md` 與 `TEST_PLAN.md`。
