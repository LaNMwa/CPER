import type { DifficultyTier, PracticeStateLabel, ProblemRecord } from './types';

export type CatalogSortKey = 'number' | 'frequency' | 'difficulty' | 'title';

export interface CatalogFilterState {
  q: string;
  collection: string;
  tag: string;
  difficulty: string;
  status: string;
  year: string;
  sort: CatalogSortKey;
}

export const DEFAULT_CATALOG_FILTER: CatalogFilterState = {
  q: '',
  collection: '',
  tag: '',
  difficulty: '',
  status: '',
  year: '',
  sort: 'number',
};

const DIFFICULTY_RANK: Record<DifficultyTier, number> = {
  '1★': 1,
  '2★': 2,
  '3★': 3,
  '4★+': 4,
};

export function parseCatalogFilterFromParams(
  params: URLSearchParams | Record<string, string | string[] | undefined>
): CatalogFilterState {
  const read = (key: string): string => {
    if (params instanceof URLSearchParams) {
      return params.get(key) ?? '';
    }
    const raw = params[key];
    return Array.isArray(raw) ? (raw[0] ?? '') : (raw ?? '');
  };
  const rawSort = read('sort');
  const sort: CatalogSortKey =
    rawSort === 'frequency' || rawSort === 'difficulty' || rawSort === 'title'
      ? rawSort
      : 'number';

  return {
    q: read('q'),
    collection: read('collection'),
    tag: read('tag'),
    difficulty: read('difficulty'),
    status: read('status'),
    year: read('year'),
    sort,
  };
}

export function serializeCatalogFilterToParams(state: CatalogFilterState): URLSearchParams {
  const sp = new URLSearchParams();
  if (state.q.trim()) sp.set('q', state.q.trim());
  if (state.collection) sp.set('collection', state.collection);
  if (state.tag) sp.set('tag', state.tag);
  if (state.difficulty) sp.set('difficulty', state.difficulty);
  if (state.status) sp.set('status', state.status);
  if (state.year) sp.set('year', state.year);
  if (state.sort && state.sort !== 'number') sp.set('sort', state.sort);
  return sp;
}

export function filterAndSortProblems(
  problems: readonly ProblemRecord[],
  filter: CatalogFilterState,
  getStatus: (problemId: string) => PracticeStateLabel
): ProblemRecord[] {
  const q = filter.q.trim().toLowerCase();

  const matched = problems.filter((p) => {
    if (q) {
      const haystack = `${p.id} ${p.uva_number ?? ''} ${p.listed_number} ${p.title} ${p.tags.join(' ')}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    if (filter.collection && !p.collections.includes(filter.collection)) {
      return false;
    }
    if (filter.tag && !p.tags.includes(filter.tag)) {
      return false;
    }
    if (filter.difficulty && p.difficulty !== filter.difficulty) {
      return false;
    }
    if (filter.year && !p.exam_dates.some((d) => d.startsWith(filter.year))) {
      return false;
    }
    if (filter.status && getStatus(p.id) !== filter.status) {
      return false;
    }
    return true;
  });

  return matched.slice().sort((a, b) => {
    if (filter.sort === 'frequency') {
      if (b.frequency !== a.frequency) return b.frequency - a.frequency;
    } else if (filter.sort === 'difficulty') {
      const da = a.difficulty ? DIFFICULTY_RANK[a.difficulty] : 99;
      const db = b.difficulty ? DIFFICULTY_RANK[b.difficulty] : 99;
      if (da !== db) return da - db;
    } else if (filter.sort === 'title') {
      const cmp = a.title.localeCompare(b.title, 'en');
      if (cmp !== 0) return cmp;
    }
    // Deterministic tie-breaker: exact UVa before variants, then listed_number, then canonical ID
    const ma = a.mapping_status === 'exact' ? 0 : 1;
    const mb = b.mapping_status === 'exact' ? 0 : 1;
    if (ma !== mb) return ma - mb;
    if (a.listed_number !== b.listed_number) return a.listed_number - b.listed_number;
    return a.id.localeCompare(b.id, 'en');
  });
}
