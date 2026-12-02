import React from 'react';
import { notFound } from 'next/navigation';
import { getCatalogBundle } from '@/features/catalog/server-data';
import { CollectionDetailClient } from '@/features/catalog/CollectionDetailClient';

export default async function CollectionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const catalog = getCatalogBundle();
  const collection = catalog.collections[id];
  if (!collection) notFound();

  const problemsById = Object.fromEntries(catalog.problems.map((p) => [p.id, p]));
  return <CollectionDetailClient collection={collection} problemsById={problemsById} />;
}
