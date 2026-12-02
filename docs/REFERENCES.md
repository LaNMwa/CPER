# 技術研究來源（2026-12-01）

本輪確認文件存在及其公開描述，未保證服務運作或授權；下列網址供開發階段再核查。

| 來源 | 支持的決策／限制 |
|---|---|
| https://cpe.mcu.edu.tw/ | 官方資訊與歷屆索引；2027 起 CPE56 制度，完整資料逐場待核 |
| https://cpe.mcu.edu.tw/index.php | 2027 起選自 CPE56 的公告 |
| https://cpe.mcu.edu.tw/linker.php | 官方 UVa 連結與學習資源 |
| https://cpeoj.com/ | 直接競品，瀏覽器內編寫、測試與提交 |
| https://docs.codecat.tw/cpe-guide | CPE Guide 專案參考 |
| https://uhunt.onlinejudge.org/api | 題目 metadata、username/uid、submissions、verdict、增量同步 |
| https://onlinejudge.org/index.php?Itemid=30&id=15&option=com_content&task=view | 官方 Quick Submit/題目 Submit 表單；未確認第三方代提交 API |
| https://ce.judge0.com/docs | Judge0 API 支援編譯執行；不是永久免費承諾 |
| https://judge0.com/ | Judge0 自架／雲端方案 |
| https://github.com/judge0/judge0/blob/master/docs/api/docs.md | 試用額度不代表永久免費 |
| https://github.com/engineer-man/piston/blob/master/readme.md | 2026-02-15 起公開 API 不再自由開放，需授權 |
| https://github.com/YoWASP/clang | WASM LLVM 工具鏈候選 |
| https://github.com/YoWASP/clang/blob/develop/npmjs/README.md | 瀏覽器編譯具可行性，WASI 相容性仍需測試 |
| https://github.com/nothing12-glitch/cpp-forge | 既有瀏覽器 C++ 編譯與執行案例；非 CPER 已完成實作 |
| https://vercel.com/docs/plans/hobby | 個人非商業免費方案及限制 |
| https://vercel.com/pricing | 費用與限額 |
| https://supabase.com/pricing | Free 方案，需發布時重查額度與暫停條件 |
| https://supabase.com/docs/guides/auth/social-sign-in/auth-github | GitHub OAuth 設定 |
| https://supabase.com/docs/guides/database/postgres/row-level-security | RLS 存取控制 |

公開存取不等於再散布授權。任何完整題目、測資、圖片、翻譯或衍生內容須另確認來源權利。工具鏈及依賴需查明授權、版本與第三方 notices。

## v0.1.1 新增查證
- https://github.com/DVWang2001/cppwasm （第三方瀏覽器 C++ 編譯案例，尚未審核依賴及實測）
- https://github.com/BertalanD/browsercc （候選工具鏈；WASI 例外與執行緒限制）
- https://vercel.com/docs/limits （Hobby CLI source upload 100 MB；非單檔或 CDN 無限額保證）
- https://supabase.com/docs/guides/auth/social-sign-in/auth-github （需建立 OAuth App 及 callback 設定）

Remote Judge v0.2.1 (2026-12-01): official registration https://onlinejudge.org/index.php?option=com_comprofiler&task=registers ; official contact https://onlinejudge.org/index.php?Itemid=4&option=com_contact ; official submission specification https://onlinejudge.org/index.php?id=15&itemid=30&option=com_content&task=view ; uHunt https://uhunt.onlinejudge.org/api ; VJudge list https://vjudge.net/article/create?from=9181 . These do not establish CPER-specific permission.

- 2026-12-01 uHunt API https://uhunt.onlinejudge.org/api — documented cross-origin JSON, problem number lookup, exact submission fields, UID/PID filtering and minimum SID. Live example endpoints returned 502 through web fetch; container DNS failed.
- UVa registration https://onlinejudge.org/index.php?option=com_comprofiler&task=registers and contact https://onlinejudge.org/index.php?Itemid=4&option=com_contact — Virtual Judge field exists but does not establish general permission.
