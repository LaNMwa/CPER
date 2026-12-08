import React from 'react';
import { notFound } from 'next/navigation';
import { getCatalogBundle } from '@/features/catalog/server-data';
import { ExamDetailClient } from '@/features/catalog/ExamDetailClient';

// Render requested pages instead of duplicating the catalog in hundreds of build files.
export const dynamic = 'force-dynamic';

export default async function ExamDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const catalog = getCatalogBundle();
  const normalizedDate = id.replace(/^cpe-/, '');
  const exam = catalog.exams.find((e) => e.date === normalizedDate || e.id === id);
  if (!exam) notFound();

  const problemsById = Object.fromEntries(catalog.problems.map((p) => [p.id, p]));
  return <ExamDetailClient exam={exam} problemsById={problemsById} />;
}
