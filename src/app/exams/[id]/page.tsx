import React from 'react';
import { notFound } from 'next/navigation';
import { getCatalogBundle } from '@/features/catalog/server-data';
import { ExamDetailClient } from '@/features/catalog/ExamDetailClient';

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
