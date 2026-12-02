import React from 'react';
import { getCatalogBundle } from '@/features/catalog/server-data';
import { DashboardClient } from '@/features/progress/DashboardClient';

export default function DashboardPage() {
  const catalog = getCatalogBundle();
  return (
    <DashboardClient
      problems={catalog.problems}
      cpe56={catalog.collections.cpe56}
      cpe49={catalog.collections.cpe49}
    />
  );
}
