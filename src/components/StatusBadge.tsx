import React from 'react';
import type { PracticeStateLabel } from '@/features/catalog/types';

export function StatusBadge({ state }: { state: PracticeStateLabel }) {
  if (state === 'UVa AC') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold"
        style={{ background: 'var(--ok-bg)', color: 'var(--ok-ink)' }}
      >
        <span aria-hidden="true">✓</span> UVa AC
      </span>
    );
  }
  if (state === '本機標記完成') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
        style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
      >
        <span aria-hidden="true">◎</span> 本機完成
      </span>
    );
  }
  if (state === '練習中') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
        style={{ background: 'var(--warn-bg)', color: 'var(--warn-ink)' }}
      >
        <span aria-hidden="true">◐</span> 練習中
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium"
      style={{ background: 'var(--bg-subtle)', color: 'var(--muted)' }}
    >
      <span aria-hidden="true">○</span> 未練習
    </span>
  );
}
