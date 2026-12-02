# API 與外部服務契約

此為擬定介面，不代表已架設。公開題庫由靜態 JSON 提供，私人資料由 Supabase SDK + RLS 存取；只有需要可信端操作的功能使用 Next.js route handlers。輸入使用 schema validation，錯誤回傳 `{error:{code,message,retryAfter?}}`，不得洩漏密鑰或原始 stack trace。

| 介面 | 權限與行為 |
|---|---|
| GET /data/catalog/manifest.json | 公開；catalogVersion、generatedAt、sources、coverage、分檔路徑；版本化快取 |
| GET /data/catalog/problems*.json | 公開；依 DATABASE.md schema；不含私有資料或未授權內容 |
| GET /data/catalog/exams.json / collections.json | 公開；場次、選集及關聯 |
| POST /api/uva/link | 會員；{username}，查詢 uid 並驗證；回傳 uid、username、ownershipVerified:false；設定變更需確認 |
| POST /api/uva/sync | 會員；以 session 取得 user、從資料庫取 uid（不接受任意 target URL）；回傳 added,updated,lastSyncAt,partial；去重、節流、退避 |
| DELETE /api/uva/link | 會員；解除關聯及依確認清理其匯入資料 |
| POST /api/workspace/save | 會員；{problemId,source?,note?,baseRevision}；原子 CAS；409 回傳現有 revision，保存衝突內容；其餘欄位可用 RLS CRUD |
| GET /api/account/export | 會員；匯出自身資料 JSON，排除內部 token/secret |
| DELETE /api/account | 會員；二次確認及近期認證；清理關聯資料，登出；失敗回報可重試 |

狀態碼：200/201 成功、400 validation、401 未登入、403 無權限、404 不存在、409 衝突、413 too large、429 quota/rate limit、502/503 upstream unavailable。同步 timeout 初案 10s，對 429/5xx 退避，不自動無限重試；大量紀錄應分批或標明 partial。

## uHunt 唯讀
文件 https://uhunt.onlinejudge.org/api；`/api/uname2uid/{uname}`、`/api/p`、`/api/p/num/{number}`、`/api/subs-user/{uid}`、`/api/subs-user/{uid}/{min-sid}`、`/api/subs-user-last/{uid}/{count}`。JSON 陣列順序按文件解析；verdict 90=AC、70=WA、50=TLE、40=RE、30=CE；其他保留原始代碼。以 Unix seconds 轉 UTC；記錄 pending/rejudge 狀態並允許更新。首次同步需驗證大資料量處理。來源未承諾 SLA。

## UVa 提交
https://onlinejudge.org/ 官方網站及題目連結；使用者自行登入、貼上程式碼並送出。官方提交規格 https://onlinejudge.org/index.php?Itemid=30&id=15&option=com_content&task=view 。不自動代登入、不儲存 UVa cookie、密碼或擷取受限 endpoint。站內直接 submit 尚無已確認公開 API；另案驗證。

## Runner 本機契約
`run({source, stdin, language:'cpp17', limits}, AbortSignal)` → `{status,stdout,stderr,compileOutput,elapsedMs,provider,environment}`。status: OK, CE, RE, TLE, OUTPUT_LIMIT, MEMORY_LIMIT, CANCELLED, UNAVAILABLE；Sample Passed 由 checker 另算。編譯／執行限額、能力與實測結果記入架構與測試文件。若未來開通遠端 adapter，獨立 opt-in、告知程式碼傳送、server quota/circuit breaker，無付費超額。

## v0.2.1 Local prototype API (not production)
Same origin on loopback only. GET /api/remote/status returns mode, linked, csrf and demo jobs. POST /api/remote/link accepts only {demo:true}; POST /api/remote/submit accepts {problem,source,language:'cpp11'}; GET /api/remote/submissions/{demo-id} returns synthetic status; POST /api/remote/disconnect accepts {}. POST requires JSON, exact Origin and X-CPER-CSRF from status; opaque HttpOnly SameSite=Strict cookie expires in 30 minutes. Demo rate limit 3 seconds / 30 jobs per session. No source persistence, credentials or real UVa verdict. Default mode rejects remote operations with 503; production integration remains unimplemented.
