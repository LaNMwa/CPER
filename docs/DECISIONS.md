# 決策紀錄

## 已確認（使用者第一輪需求訪談）
D01 公開訪客可用、登入同步。D02 固定營運費 NT$0。D03 UVa 為正式評測、CPER 執行測試與結果同步。D04 AI 預先生成中文題意、提示、題解。D05 LeetCode 式 UI。D06 所有可取得歷屆題、CPE56、舊選集。D07 個人學習、不做社群。D08 期末截止日尚未確定。

## 第二輪審查結果及技術決策
2026-12-01：使用者明確確認 D09、D10、D11、D12（JSON／Supabase）、D13（180 分鐘）、D15，並接受 SPEC.md 與 AGENTS.md 初稿，無補充意見。D14、D16、D17 細部實作與下表未被單獨確認的參數保留暫定；D07/D04 等原有產品限制繼續有效。
| ID | 決策 | 理由／替代 |
|---|---|---|
| D09 | 先 PoC 瀏覽器 WASM 編譯器 | 零每次運算 API 費、程式碼不離開瀏覽器；工具鏈下載、標準庫與裝置相容性是風險；若不通過，合規免費遠端 adapter 或明示降級 |
| D10 | UVa 官方跳轉＋uHunt 同步 | 官方提交規格未提供已確認第三方代提交 API；不收 UVa 密碼；公開 username 關聯非驗證 |
| D11 | GitHub OAuth 初版 | 簡化寄信／密碼重設與成本；若使用者偏好 Google OAuth 可在定稿調整；未設置 OAuth credentials |
| D12 | Git 版本化題庫＋Supabase 私有資料 | 降低公共查詢成本及方便 review；索引同步需檢查；V1 維護透過 scripts/PR，不另做公開後台 |
| D13 | 模擬考採 180 分鐘預設、外部 AC 按時間窗計分 | 支援考試練習但不可聲稱正式 CPE 等價；對既有 AC、外部延遲、題目變體明確處理 |
| D14 | C++17 為本機初版 | 常見學習環境，與 UVa 實際可選語言分開；GNU 標頭與版本差異待實測 |
| D15 | 未確認授權只發布必要題目索引與連結 | 公開可下載不等於可再散布；中文摘要與自製測資也需檢查權利來源；不大量複製原文 |
| D16 | Next.js / Vercel Hobby / Supabase Free | 個人非商業免費架構；實際條款、限額、部署及帳號需驗證，無 SLA |
| D17 | 不需即時 AI、社群與公開後台 | 遵循成本及個人學習目標；管理由 Git 及 scripts 完成；AI 離線批次生成、逐題審查 |

## 需先完成的技術 Gate
G1 題庫：官方範圍、來源及授權核查，coverage report。G2 Runner：實際編譯／執行與資源隔離、相容性、部署大小測試。G3 UVa：唯讀 API 真實回應、帳號關聯、正式提交流程由使用者驗證。G4 Auth/部署：OAuth、RLS、免費額度、停用計費。G5 使用者規格審查已完成（七項確認）；G1 待完成、G2 局部通過但完整工具鏈阻塞、G3 實際 API 回應未取得、G4 文件查證完成但帳號及部署未測。詳見 FEASIBILITY.md。未確認不宣稱完成，不自動購買服務。

### v0.2.0 暫時工程決策（待使用者審查）
因 npm DNS 與外部連線限制，以 HTML/CSS/JS 預覽替代本輪 Next.js 實作；localStorage 與原生 textarea 為暫時替代，並非修改原核准產品目標。uHunt adapter 未通 live 驗收；Run 與 OAuth 明確停用。真實資料優先，不用展示假題庫或 AC。

### D18 — v0.2.1 station-in-site submission
User requested per-user UVa proxy submission and asked to continue. Promote research to P0; do not enable real credentials or forwarding without approved integration. Implement loopback-only, explicit demo, official fallback, no official verdict fabrication. No third-party permission or actual UVa submission has been confirmed.

- v0.2.2 engineering decision: add exact read-only uHunt tracking as interim workflow rather than enabling a speculative login proxy. User requested continued direct-submit development; no new approval of a changed final product scope inferred. G6 remains blocked; no credentials collected, no account ownership inferred from username.
