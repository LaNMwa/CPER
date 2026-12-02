import React, { Suspense } from 'react';
import { getCatalogBundle } from '@/features/catalog/server-data';
import { ProblemTableClient } from '@/features/catalog/ProblemTableClient';

export default function ProblemsPage() {
  const catalog = getCatalogBundle();

  return (
    <Suspense fallback={<div className="cper-card">載入題庫索引中…</div>}>
      <ProblemTableClient
        problems={catalog.problems}
        title="完整題庫索引"
        description={`收錄 ${catalog.manifest.coverage.canonicalProblemsTotal} 題（含 CPE56、CPE49 與 2010–2026 全部 64 場歷屆考題；13 筆題名與 UVa 不符者已獨立隔離為 CPE 變體）。`}
      />
    </Suspense>
  );
}
