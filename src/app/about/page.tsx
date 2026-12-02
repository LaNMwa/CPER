import React from 'react';
import { getCatalogBundle } from '@/features/catalog/server-data';

export default function AboutPage() {
  const { manifest } = getCatalogBundle();

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
          關於 CPER：資料來源、授權邊界與技術限制
        </h1>
        <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>
          CPER（CPE Practice &amp; Review）為公開、非商業、NT$0 營運成本的大學程式能力檢定練習平台。本站非 CPE 或 UVa 官方服務。
        </p>
      </div>

      <section className="cper-card space-y-3">
        <h2 className="text-lg font-bold m-0">1. 題庫覆蓋率與核對方法（G1）</h2>
        <ul className="list-disc pl-5 text-sm space-y-1.5">
          <li>
            <strong>歷屆試題：</strong>完整核對 2010-06-09 至 2026-10-06 共{' '}
            <strong>{manifest.coverage.heldExamsTotal} 場</strong>已舉辦考試（共{' '}
            {manifest.coverage.examItemsTotal} 道考題關聯），並明列 2021-05-25 因疫情停辦紀錄。
          </li>
          <li>
            <strong>官方選集：</strong>完整收錄 2027 新制 <strong>CPE56（14 類 × 4 題）</strong> 與舊版{' '}
            <strong>CPE49（49 題）</strong>，新舊版本嚴格分離。
          </li>
          <li>
            <strong>UVa 對應與變體隔離：</strong>以官方 UVa Online Judge 51 個題庫卷冊（4,961 題）交叉比對題號與英文標題。其中{' '}
            {manifest.coverage.exactUvaProblemsCount} 題確認為精確對應（含内部 <code>uva_pid</code> 與 Special Judge 標記）；另有{' '}
            <strong>{manifest.coverage.variantProblemsCount} 題</strong>因 CPE 公布題名與同號 UVa 題目不同（如 2026-10-06 P3 Even Parity 等），已獨立標記為{' '}
            <code>cpe:YYYY-MM-DD:P</code> 變體，絕不與 UVa AC 混計。
          </li>
          <li>
            <strong>著作權保護：</strong>未經授權之原題英文全文與官方測資均不複製散布，統一導向 UVa 與 CPE 官方原始頁面。
          </li>
        </ul>
      </section>

      <section className="cper-card space-y-3">
        <h2 className="text-lg font-bold m-0">2. 瀏覽器 WASM C++17 編譯與執行限制（G2）</h2>
        <ul className="list-disc pl-5 text-sm space-y-1.5">
          <li>
            採用 <code>@yowasp/clang</code>（Clang/LLD WebAssembly）搭配獨立 Web Worker 與受限 WASI Preview 1 沙盒，程式碼完全在使用者瀏覽器內編譯與執行，不會傳送至後端執行。
          </li>
          <li>
            資源上限：原始碼 64 KiB、自訂 stdin 64 KiB、stdout/stderr 各 64 KiB、編譯逾時 30 秒、執行逾時 3 秒、WASM 線性記憶體上限 128 MiB。不開放檔案系統開啟與網路連線。
          </li>
          <li>
            環境差異：WASI 標準庫預設停用 C++ 例外處理（<code>-fno-exceptions</code>）與多執行緒；透過虛擬系統標頭路徑支援 <code>#include &lt;bits/stdc++.h&gt;</code> 且不改寫使用者程式碼。本機耗時與通過範例僅供參考，不等於 UVa 正式 AC。
          </li>
        </ul>
      </section>

      <section className="cper-card space-y-3">
        <h2 className="text-lg font-bold m-0">3. UVa 評測同步與站內代理提交門檻（G3 / G6）</h2>
        <ul className="list-disc pl-5 text-sm space-y-1.5">
          <li>
            <strong>官方手動提交與公開同步：</strong>提供一鍵複製程式碼並直達該題 UVa 官方專屬提交頁（預填内部 <code>problemid</code>）或 Quick Submit；評測結果透過 uHunt 唯讀公開 API 查詢（當 uHunt 發生 HTTP 502 等上游異常時，完整保留既有紀錄並明示錯誤，絕不偽造結果）。
          </li>
          <li>
            <strong>站內直接代提交研究結論（G6）：</strong>經實測核查 UVa 官網，其註冊表單中之 <code>Virtual Judge (cb_excluderank)</code> 欄位係供專用評測機器人帳號排除排行榜之用，且登入表單（Joomla Community Builder <code>com_comprofiler</code>）依賴動態 anti-CSRF token（<code>cbsecuritym3</code>）與個人密碼／cookie，並無公開 OAuth 或第三方授權提交 API。在取得 UVa 官方管理員明確書面授權前，CPER 預設停用正式站內代理提交，且絕不向使用者索取或儲存 UVa 密碼。
          </li>
        </ul>
      </section>

      <section className="cper-card space-y-3">
        <h2 className="text-lg font-bold m-0">4. 隱私、免費方案與離線內容審查（G4 / NFR-01）</h2>
        <ul className="list-disc pl-5 text-sm space-y-1.5">
          <li>
            訪客資料僅儲存在本機瀏覽器 IndexedDB；登入 GitHub OAuth 後使用 Supabase PostgreSQL + Row-Level Security（RLS）隔離各會員私有資料，登出時自動清除此瀏覽器的會員快取。
          </li>
          <li>
            所有預建中文題意草稿與 19 組經 <code>clang++ -std=c++17</code> 驗證之自製測資均標示為 <code>draft</code>（待人工審查），未經人工審核不宣稱為正式題解。
          </li>
        </ul>
      </section>
    </div>
  );
}
