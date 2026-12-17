import React from 'react';
import { getCatalogBundle } from '@/features/catalog/server-data';
import { APP_VERSION_TAG } from '@/lib/version';

export default function AboutPage() {
  const { manifest } = getCatalogBundle();

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
          關於 CPER（{APP_VERSION_TAG}）：資料來源、授權邊界與功能說明
        </h1>
        <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>
          CPER（CPE Practice &amp; Review）為公開、非商業、零收費的大學程式能力檢定練習平台。本站非 CPE 或 UVa Online Judge 官方服務。
        </p>
      </div>

      <section className="cper-card space-y-3">
        <h2 className="text-lg font-bold m-0">1. 題庫覆蓋範圍與核對方式</h2>
        <ul className="list-disc pl-5 text-sm space-y-1.5">
          <li>
            <strong>歷屆試題：</strong>完整核對 2010-06-09 至 2026-10-06 共{' '}
            <strong>{manifest.coverage.heldExamsTotal} 場</strong>已舉辦考試（共{' '}
            {manifest.coverage.examItemsTotal} 道考題關聯），並明列 2021-05-25 因疫情停辦紀錄。
          </li>
          <li>
            <strong>官方選集：</strong>完整收錄 2027 新制 <strong>CPE56（14 類 × 4 題）</strong> 與歷史選集{' '}
            <strong>CPE49（49 題）</strong>，新舊版本分開統計。
          </li>
          <li>
            <strong>UVa 對應與變體隔離：</strong>對照官方 UVa Online Judge 51 個題庫卷冊（4,961 題）交叉比對題號與英文標題。其中{' '}
            {manifest.coverage.exactUvaProblemsCount} 題確認為精確對應（含 7 題 Special Judge 標記）；另有{' '}
            <strong>{manifest.coverage.variantProblemsCount} 題</strong>因 CPE 公布題名與同號 UVa 題目不同（例如 2026-10-06 P3 Even Parity），已獨立隔離為 CPE 變體題，不與 UVa 正式 AC 混計。
          </li>
          <li>
            <strong>著作權保護：</strong>未確認再散布授權之英文原題全文與官方測資均不複製入庫，統一透過官方連結或原題 PDF 來源呈現。
          </li>
        </ul>
      </section>

      <section className="cper-card space-y-3">
        <h2 className="text-lg font-bold m-0">2. 瀏覽器 WebAssembly C++17 編譯與執行限制</h2>
        <ul className="list-disc pl-5 text-sm space-y-1.5">
          <li>
            採用瀏覽器端 WebAssembly Clang/LLD 編譯器搭配獨立 Web Worker 與受限 WASI 沙盒，程式碼完全在使用者自己的瀏覽器中編譯與執行，不會傳送至後端伺服器執行。
          </li>
          <li>
            資源保護上限：原始碼 64 KiB、自訂輸入 64 KiB、標準輸出／錯誤各 64 KiB、編譯逾時 30 秒、單次執行逾時 3 秒、記憶體上限 128 MiB，並關閉檔案系統開啟與外部網路存取。
          </li>
          <li>
            環境差異：瀏覽器 WASI 標準庫不支援 C++ 例外處理（<code>try / catch</code>）與多執行緒；已內建虛擬標頭路徑相容 <code>#include &lt;bits/stdc++.h&gt;</code>。本機測試通過與執行耗時僅供練習參考，不等同於 UVa 正式評判（AC）。
          </li>
        </ul>
      </section>

      <section className="cper-card space-y-3">
        <h2 className="text-lg font-bold m-0">3. UVa 站內直連提交與公開紀錄同步機制</h2>
        <ul className="list-disc pl-5 text-sm space-y-1.5">
          <li>
            <strong>站內直連一鍵提交（使用者主動登入）：</strong>因 UVa Online Judge 目前未提供第三方 OAuth 委派 API，當使用者主動於站內登入個人 <code>onlinejudge.org</code> 帳號時，CPER 僅代為建立該使用者的 UVa 連線工作階段，並將連線 Cookie 以 <code>AES-256-GCM</code> 加密後獨立存放於使用者自身瀏覽器的 <code>HttpOnly; Secure; SameSite=Lax</code> Cookie（有效期 12 小時，可隨時登出清除），伺服器資料庫與檔案系統<strong>絕不留存任何明文密碼或跨使用者共用狀態</strong>。
          </li>
          <li>
            <strong>精確判題核對與成績分離：</strong>站內直連提交僅在取得當次官方回傳之精確 <code>Submission ID</code> 並核對 <code>My Submissions</code> 判題結果後，才將通過紀錄計入「UVa 正式 AC」；本機 WASM 測資通過（<code>Sample Passed</code>）與自我標記完成永遠與 UVa 正式 AC 分開統計，絕不猜測鄰近提交或產生模擬評測結果。
          </li>
          <li>
            <strong>免密碼官方提交與公開查詢：</strong>不希望於站內登入 UVa 的使用者，可隨時點擊「複製程式碼並開啟預填題號之 UVa 官方提交頁」自行送出，並透過第三方公開唯讀服務 uHunt API 查詢紀錄（若遇 uHunt 上游維護如 HTTP 502，系統會完整保留既有紀錄，亦可改由站內直連直接向 UVa 同步已通過題目）。
          </li>
        </ul>
      </section>

      <section className="cper-card space-y-3">
        <h2 className="text-lg font-bold m-0">4. 資料儲存、隱私與學習內容說明</h2>
        <ul className="list-disc pl-5 text-sm space-y-1.5">
          <li>
            <strong>瀏覽器本機儲存：</strong>公開網站預設採用免註冊本機儲存模式，每位使用者的程式碼草稿、自訂測資、個人筆記、收藏與模擬考紀錄皆獨立保存在各自瀏覽器的 IndexedDB 中，多人使用互不干擾，並可隨時於設定頁匯出或匯入 JSON 備份檔。（跨裝置雲端同步模組僅於自架並配置雲端資料庫服務時啟用。）
          </li>
          <li>
            <strong>匿名全站統計：</strong>首頁與頁尾之累計使用人數與協助解題數僅以瀏覽器本機隨機識別碼經單向 SHA-256 雜湊後去重累計（同人同題不重複灌水，並將本機測資通過與站內 UVa 正式 AC 分開列示），不蒐集個人身分、IP 位址或使用者程式碼內容。
          </li>
          <li>
            <strong>學習輔助草稿標示：</strong>站內提供之中文題意導讀、階段提示、演算法觀念整理與自編範例測資皆為離線撰寫之學習輔助草稿（待人工複核），不宣稱為官方正式題解。
          </li>
        </ul>
      </section>
    </div>
  );
}
