# CPER 資料模型

已核准：Git JSON 為公開題庫真實來源，Postgres `problem_index` 為外鍵索引。全表時間 UTC、展示 Asia/Taipei；UUID 為 user-owned 主鍵或複合鍵；以 migration 建表與 RLS。下列為 logical schema，尚未執行 SQL。

| 資料 | 欄位／約束 |
|---|---|
| problems (JSON) | id `uva:100` 或 `cpe:YYYY-MM-DD:A`、uva_number nullable、uva_pid nullable、title、source_id、source_url、mapping_status exact/variant/unknown、difficulty nullable、tags[]、statement_mode link/original/authorized、content_status、availability、updated_at |
| exams (JSON) | id、date、label、source_id、duration_minutes、status complete/partial、expected_problem_count nullable |
| exam_items (JSON) | exam_id、position、problem_id、source_id；unique(exam_id,position) |
| collections (JSON) | id、name、version、effective_from、source_id；collection_items(collection_id,position,problem_id,official_category)；同選集同題不可重複，歷史版本保留 |
| sources (JSON) | id、url、retrieved_at、origin、license_status unknown/authorized/original/link_only、license_evidence、notes；不得把 unknown 資料全文發布 |
| content (JSON) | problem_id、locale、summary、hints[]、solution、complexity、test_cases[]、review_status draft/reviewed/rejected、reviewed_at、source_ids[]、generator_note、content_version；test case 含 origin、checker、input、expected_output、license_status |
| problem_index | id text PK、uva_pid nullable、uva_number nullable、catalog_version、is_active；exact UVa mapping unique；只由可信匯入者寫 |
| profiles | user_id UUID PK FK auth.users on delete cascade、display_name nullable、created_at、settings JSON |
| uva_links | user_id PK FK auth.users、uva_uid、username、linked_at、last_sync_at、cursor、last_sync_status；關聯非所有權認證 |
| workspaces | user_id + problem_id PK、source text、language、note text、is_bookmarked bool、self_status enum、revision int、updated_at；限制長度；刪除帳號 cascade |
| workspace_conflicts | id UUID PK、user_id、problem_id、base_revision、source/note、created_at、resolved_at；保存冲突草稿 |
| uva_submissions | user_id + uva_uid + submission_id PK、uva_pid、problem_id nullable、verdict_id、runtime_ms、submitted_at、language_id、last_seen_at；index(user_id,uva_uid,submitted_at)、index(user_id,problem_id,verdict_id) |
| practice_events | id UUID PK、user_id、problem_id、type run/sample_pass/self_complete、occurred_at；不保存測資 stdout；初案保留 90 天、最多 2,000 筆/人，明示統計範圍 |
| contest_sessions | id UUID PK、user_id、exam_id nullable、problem_ids_snapshot、catalog_version、duration_seconds、start_at、end_at、finished_at nullable、uva_uid_snapshot nullable、status active/finished/expired；index(user_id,start_at) |
| contest_drafts | session_id + problem_id PK、user_id、source、revision、updated_at；owner 與 session owner 一致（複合 FK 或 trigger），帳號刪除 cascade |

## 衍生資料
AC：只統計已連結 uid 的 verdict=90 且 exact mapping，依 problem_id 去重；未知映射另列。進度：集合交集/集合實際題數；缺漏明示。狀態：本機標記與外部結果分開。推薦依未 AC、收藏、錯題、官方題單類別缺口，可解釋且穩定排序；不宣稱能力測驗。模擬考從 session 時間窗、uid snapshot、exact 題目計算，先前 AC 不計，顯示待同步與資料延遲；本機活動不是正式 AC。

## 權限
所有私有表啟用 RLS：auth.uid() = user_id 的 read/write；服務端同步寫入限制為可信路由，禁止普通客戶端偽造 uva_submissions；service role 不得在 browser。problem_index 允許公開 read，僅維護者 write。管理者使用 Git 審查而非公開 admin endpoint。SQL 約束加 server validation，避免跨 user_id/contest 關聯；刪除帳號與匯出須 server 驗證本人。每個帳號實際容量測試後設定限額；本機可匯出，不默默刪草稿。
