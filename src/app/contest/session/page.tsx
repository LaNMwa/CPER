import React, { Suspense } from 'react';
import { getCatalogBundle } from '@/features/catalog/server-data';
import { ContestSessionClient } from '@/features/contest/ContestSessionClient';

export default function StaticContestSessionPage() {
  const catalog = getCatalogBundle();
  const problemsById = Object.fromEntries(catalog.problems.map((p) => [p.id, p]));

  return (
    <Suspense fallback={<div className="cper-card">載入模擬考工作區中…</div>}>
      <ContestSessionClient
        problemsById={problemsById}
        contentById={catalog.content}
      />
    </Suspense>
  );
}
