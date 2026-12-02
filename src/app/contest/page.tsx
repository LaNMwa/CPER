import React, { Suspense } from 'react';
import { getCatalogBundle } from '@/features/catalog/server-data';
import { ContestHubClient } from '@/features/contest/ContestHubClient';

export default function ContestPage() {
  const catalog = getCatalogBundle();
  return (
    <Suspense fallback={<div className="cper-card">載入模擬考系統中…</div>}>
      <ContestHubClient
        exams={catalog.exams}
        problems={catalog.problems}
        catalogVersion={catalog.manifest.catalogVersion}
      />
    </Suspense>
  );
}
