import React from 'react';
import { notFound } from 'next/navigation';
import { getCatalogBundle } from '@/features/catalog/server-data';
import { ProblemWorkspaceClient } from '@/features/workspace/ProblemWorkspaceClient';
import { fromProblemSlug } from '@/lib/paths';

// Render requested pages instead of duplicating the catalog in hundreds of build files.
export const dynamic = 'force-dynamic';

export default async function ProblemWorkspacePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const canonicalId = fromProblemSlug(id);
  const catalog = getCatalogBundle();

  const index = catalog.problems.findIndex((p) => p.id === canonicalId);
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
