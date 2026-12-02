import React from 'react';
import { getCatalogBundle } from '@/features/catalog/server-data';
import { ExamsListClient } from '@/features/catalog/ExamsListClient';

export default function ExamsPage() {
  const catalog = getCatalogBundle();
  return <ExamsListClient exams={catalog.exams} cancelledExams={catalog.cancelledExams} />;
}
