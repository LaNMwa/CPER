import { describe, expect, it } from 'vitest';
import { getCatalogBundle } from '@/features/catalog/server-data';
import {
  DEFAULT_CATALOG_FILTER,
  filterAndSortProblems,
  parseCatalogFilterFromParams,
  serializeCatalogFilterToParams,
} from '@/features/catalog/filter';
import type { ProblemRecord } from '@/features/catalog/types';
import { buildRecommendations } from '@/features/progress/recommendations';
import {
  lookupExactSubmissionVerdict,
  syncPublicUserSubmissions,
} from '@/features/uva/uhunt';
import { renderSafeMarkdown } from '@/lib/markdown';
import { createEmptyPartition } from '@/lib/storage/idb';

describe('Catalog Integrity, Filtering & NFR-03 Benchmark (T01, T02, NFR-03)', () => {
  const catalog = getCatalogBundle();

  it('verifies all 64 historical CPE exams, CPE56 (14x4), CPE49 (49), and isolated variants', () => {
    expect(catalog.exams.length).toBe(64);
    expect(
      catalog.exams.every(
        (e) => e.status === 'complete' && e.items.length >= 5 && e.items.length <= 7
      )
    ).toBe(true);
    expect(catalog.cancelledExams).toEqual([{ date: '2021-05-25', reason: '因肺炎疫情停辦' }]);

    const cpe56 = catalog.collections.cpe56;
    expect(cpe56.items.length).toBe(56);
    const byCat = new Map<string, number>();
    for (const item of cpe56.items) {
      byCat.set(item.official_category, (byCat.get(item.official_category) ?? 0) + 1);
    }
    expect(byCat.size).toBe(14);
    expect(Array.from(byCat.values()).every((n) => n === 4)).toBe(true);

    expect(catalog.collections.cpe49.items.length).toBe(49);

    // Exact UVa canonical IDs are unique; variants do not share uva: IDs
    const variants = catalog.problems.filter((p) => p.mapping_status === 'variant');
    expect(variants.length).toBe(13);
    expect(variants.every((v) => v.id.startsWith('cpe:') && v.uva_number === null)).toBe(true);
  });

  it('supports deterministic multi-criteria filtering and URL query serialization', () => {
    const f = {
      ...DEFAULT_CATALOG_FILTER,
      q: 'minesweeper',
      collection: 'cpe56',
      sort: 'frequency' as const,
    };
    const sp = serializeCatalogFilterToParams(f);
    const parsed = parseCatalogFilterFromParams(sp);
    expect(parsed).toEqual(f);

    const out = filterAndSortProblems(catalog.problems, parsed, () => '未練習');
    expect(out.length).toBe(1);
    expect(out[0].id).toBe('uva:10189');
  });

  it('filters 1,000-problem fixture well within NFR-03 p95 < 200ms target', () => {
    const fixture1000: ProblemRecord[] = Array.from({ length: 1000 }, (_, i) => {
      const base = catalog.problems[i % catalog.problems.length];
      return {
        ...base,
        id: `uva:${100000 + i}`,
        uva_number: 100000 + i,
        listed_number: 100000 + i,
      };
    });

    const durations: number[] = [];
    for (let run = 0; run < 25; run++) {
      const t0 = performance.now();
      const res = filterAndSortProblems(
        fixture1000,
        {
          q: 'sort',
          collection: '',
          tag: '',
          difficulty: '1★',
          status: '未練習',
          year: '202',
          sort: 'frequency',
        },
        () => '未練習'
      );
      durations.push(performance.now() - t0);
      expect(res.length).toBeGreaterThan(0);
    }
    durations.sort((a, b) => a - b);
    const p95 = durations[Math.floor(durations.length * 0.95)];
    expect(p95).toBeLessThan(200);
  });
});

describe('Safe Markdown XSS Protection (FR-LEARN-01, NFR-04)', () => {
  it('escapes script tags, event handlers, and javascript: URIs while rendering safe Markdown', () => {
    const malicious = `# 標題\n<script>alert(1)</script>\n<img src=x onerror=alert(2)>\n[bad](javascript:alert(3))\n[ok](https://onlinejudge.org/)\n- **重點** \`O(n log n)\``;
    const html = renderSafeMarkdown(malicious);

    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('href="javascript:');
    expect(html).toContain('href="https://onlinejudge.org/"');
    expect(html).toContain('<strong>重點</strong>');
    expect(html).toContain('<code>O(n log n)</code>');
  });
});

describe('uHunt Sync, 502 Resilience, and Exact Verdict Verification (T07, FR-REMOTE-03)', () => {
  it('deduplicates submissions, updates pending rejudges, and handles HTTP 502 cleanly', async () => {
    const pidMap = new Map<number, string>([[36, 'uva:100']]);

    const mockFetcher = (async (url: string | URL | Request) => {
      const s = String(url);
      if (s.includes('uname2uid/alice')) return new Response(JSON.stringify(42), { status: 200 });
      if (s.includes('subs-user/42')) {
        return new Response(
          JSON.stringify({
            uname: 'alice',
            subs: [
              [1001, 36, 70, 15, 1700000000, 5],
              [1001, 36, 90, 12, 1700000000, 5], // rejudged to AC
              [1002, 999999, 90, 8, 1700000010, 5], // unmapped problem -> problemId: null
            ],
          }),
          { status: 200 }
        );
      }
      return new Response('Bad Gateway', { status: 502 });
    }) as typeof fetch;

    const synced = await syncPublicUserSubmissions({
      username: 'alice',
      pidToCanonicalProblemId: pidMap,
      opts: { fetcher: mockFetcher },
    });

    expect(synced.uid).toBe(42);
    expect(synced.submissions.length).toBe(2);
    expect(synced.submissions.find((x) => x.submissionId === 1001)?.verdictId).toBe(90);
    expect(synced.submissions.find((x) => x.submissionId === 1002)?.problemId).toBeNull();

    // 502 Bad Gateway surfaces clear diagnostic
    await expect(
      syncPublicUserSubmissions({
        username: 'bob_502',
        pidToCanonicalProblemId: pidMap,
        opts: { fetcher: mockFetcher },
      })
    ).rejects.toThrow(/502/);

    // Exact Submission ID lookup rejects adjacent AC and matches only exact SID
    const exactFetcher = (async (url: string | URL | Request) => {
      const s = String(url);
      if (s.endsWith('/p/num/100')) {
        return new Response(JSON.stringify({ pid: 36, num: 100 }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          '42': [
            [5000, 36, 90, 10, 1700000100, 5],
            [5002, 36, 90, 10, 1700000200, 5],
          ],
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const miss = await lookupExactSubmissionVerdict({
      uid: 42,
      uvaNumber: 100,
      expectedUvaPid: 36,
      sid: 5001,
      opts: { fetcher: exactFetcher },
    });
    expect(miss.state).toBe('not_found');
  });
});

describe('Explainable Recommendations (T09, FR-LEARN-03)', () => {
  it('prioritizes failed UVa attempts and bookmarks while excluding variants and solved problems', () => {
    const catalog = getCatalogBundle();
    const part = createEmptyPartition();
    part.workspaces['uva:673'] = {
      problemId: 'uva:673',
      source: '',
      language: 'cpp17',
      note: '',
      isBookmarked: true,
      selfStatus: 'doing',
      stdin: '',
      expectedOutput: '',
      revision: 1,
      updatedAt: Date.now(),
    };
    part.uvaSubmissions.push({
      submissionId: 888,
      uvaUid: 7,
      uvaPid: 208,
      problemId: 'uva:272',
      verdictId: 70, // WA
      runtimeMs: 10,
      submittedAt: Date.now(),
      source: 'uhunt-sync',
    });

    const recs = buildRecommendations({
      problems: catalog.problems,
      cpe56: catalog.collections.cpe56,
      partition: part,
      acProblemIds: new Set(['uva:100']),
      goal: 3,
    });

    expect(recs[0].problem.id).toBe('uva:272');
    expect(recs[0].reason).toContain('錯題優先複習');
    expect(recs[1].problem.id).toBe('uva:673');
    expect(recs[1].reason).toContain('收藏');
    expect(recs.some((r) => r.problem.id === 'uva:100')).toBe(false);
    expect(recs.some((r) => r.problem.mapping_status === 'variant')).toBe(false);
  });
});
