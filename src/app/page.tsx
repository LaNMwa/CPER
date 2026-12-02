import React from 'react';
import { getCatalogBundle } from '@/features/catalog/server-data';
import { HomeViewClient } from '@/features/catalog/HomeViewClient';

export default function HomePage() {
  const catalog = getCatalogBundle();
  return (
    <HomeViewClient
      manifest={catalog.manifest}
      cpe56={catalog.collections.cpe56}
      cpe49={catalog.collections.cpe49}
      recentExams={catalog.exams.slice(0, 5)}
    />
  );
}
