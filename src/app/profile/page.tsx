import React from 'react';
import { getCatalogBundle } from '@/features/catalog/server-data';
import { ProfileClient } from '@/features/auth/ProfileClient';

export default function ProfilePage() {
  const catalog = getCatalogBundle();
  const problemsById = Object.fromEntries(catalog.problems.map((p) => [p.id, p]));
  return <ProfileClient problemsById={problemsById} />;
}
