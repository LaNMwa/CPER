import React from 'react';
import { notFound } from 'next/navigation';
import { getCatalogBundle } from '@/features/catalog/server-data';
import { ProblemWorkspaceClient } from '@/features/workspace/ProblemWorkspaceClient';

export default async function ProblemWorkspacePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const decodedId = decodeURIComponent(id);
  const catalog = getCatalogBundle();

  const index = catalog.problems.findIndex((p) => p.id === decodedId);
  if (index === -1) notFound();

  const problem = catalog.problems[index];
  const prevProblemId = index > 0 ? catalog.problems[index - 1].id : null;
  const nextProblemId =
    index + 1 < catalog.problems.length ? catalog.problems[index + 1].id : null;

  return (
    <ProblemWorkspaceClient
      problem={problem}
      content={catalog.content[problem.id] ?? null}
      prevProblemId={prevProblemId}
      nextProblemId={nextProblemId}
    />
  );
}
