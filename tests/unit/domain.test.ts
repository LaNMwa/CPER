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
import {
  loginUvaDirect,
  parseLoginFormHtml,
  parseSolvedProblemsHtml,
  parseSubmissionsTableHtml,
  pollDirectSubmissionVerdict,
  submitToUvaDirect,
} from '@/features/uva/direct-client';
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

describe('Direct UVa Online Judge Client: Login, Submit, Verdict & Solved Sync', () => {
  it('parses Joomla login form, follows 303 Set-Cookie redirects, submits C++11, and polls verdicts + CE logs', async () => {
    const loginHtml = `
      <form action="https://onlinejudge.org/index.php?option=com_comprofiler&amp;task=login" method="post" id="mod_loginform">
        <input type="hidden" name="op2" value="login" />
        <input type="hidden" name="cbsecuritym3" value="cbm_test_token" />
        <input type="hidden" name="j3729721c4804d02db228e2d90b53da94" value="1" />
      </form>`;
    const parsedLogin = parseLoginFormHtml(loginHtml);
    expect(parsedLogin?.hiddenFields.cbsecuritym3).toBe('cbm_test_token');
    expect(parsedLogin?.hiddenFields.j3729721c4804d02db228e2d90b53da94).toBe('1');

    const mySubsHtml = `
      <table width="100%">
        <tr class="sectiontableheader">
          <td>#</td><td/><td>Problem</td><td>Verdict</td><td>Language</td><td>Run Time</td><td>Submission Date</td>
        </tr>
        <tr style="background-color:#ccffcc;">
          <td>31409999</td>
          <td><a href="index.php?option=com_onlinejudge&amp;Itemid=8&amp;page=show_problem&amp;problem=36">100</a></td>
          <td><a href="index.php?option=com_onlinejudge&amp;Itemid=8&amp;page=show_problem&amp;problem=36">The 3n + 1 problem</a></td>
          <td>Accepted</td>
          <td>C++11</td>
          <td>0.020</td>
          <td>2026-12-03 01:10:00</td>
        </tr>
        <tr class="sectiontableentry1">
          <td>31409998</td>
          <td><a href="index.php?option=com_onlinejudge&amp;Itemid=8&amp;page=show_problem&amp;problem=982">10041</a></td>
          <td><a href="index.php?option=com_onlinejudge&amp;Itemid=8&amp;page=show_problem&amp;problem=982">Vito's Family</a></td>
          <td><a href="index.php?option=com_onlinejudge&amp;Itemid=9&amp;page=show_compilationerror&amp;submission=31409998">Compile error</a></td>
          <td>C++11</td>
          <td>0.000</td>
          <td>2026-12-03 01:08:00</td>
        </tr>
      </table>`;

    const rows = parseSubmissionsTableHtml(mySubsHtml);
    expect(rows.length).toBe(2);
    expect(rows[0].submissionId).toBe(31409999);
    expect(rows[0].verdictId).toBe(90);
    expect(rows[0].runtimeMs).toBe(20);
    expect(rows[1].verdictId).toBe(30);
    expect(rows[1].hasCompileErrorLink).toBe(true);

    const authorStatsHtml = `
      <div class="contentheading">Solved problems</div>
      <table>
        <tr class="sectiontableheader"><th>Problem</th><th>Ranking</th><th>Submission</th><th>Date</th><th>Run time</th></tr>
        <tr class="sectiontableentry1">
          <td><a href="index.php?option=com_onlinejudge&amp;Itemid=8&amp;page=show_problem&amp;problem=36">100</a></td>
          <td>100</td><td>5692185</td><td>2026-10-01 00:00:00</td><td>0.010</td>
        <tr class="sectiontableentry2">
          <td><a href="index.php?option=com_onlinejudge&amp;Itemid=8&amp;page=show_problem&amp;problem=982">10041</a></td>
          <td>200</td><td>5692999</td><td>2026-10-02 00:00:00</td><td>0.000</td>
      </table>`;
    const pidMap = new Map<number, string>([
      [36, 'uva:100'],
      [982, 'uva:10041'],
    ]);
    const solved = parseSolvedProblemsHtml(authorStatsHtml, pidMap, 2357);
    expect(solved.length).toBe(2);
    expect(solved.map((s) => s.problemId)).toEqual(['uva:100', 'uva:10041']);

    // Full login -> submit -> verdict + compile error mock flow
    const mockUvaServer = (async (url: string | URL | Request, init?: RequestInit) => {
      const s = String(url);
      if (s.endsWith('/index.php') && (!init?.method || init.method === 'GET')) {
        return new Response(loginHtml, {
          status: 200,
          headers: { 'set-cookie': 'joomla_init=1; Path=/' },
        });
      }
      if (s.includes('task=login') && init?.method === 'POST') {
        return new Response('', {
          status: 303,
          headers: {
            location: 'https://onlinejudge.org/index.php',
            'set-cookie': 'uva_auth_session=ok_cookie; Path=/',
          },
        });
      }
      if (s.includes('page=submit_problem')) {
        return new Response(
          `<form enctype="multipart/form-data" action="index.php?option=com_onlinejudge&amp;Itemid=8&amp;page=save_submission" method="post">
            <input type="hidden" name="problemid" value="36" />
            <input type="hidden" name="category" value="0" />
            <input type="file" name="codeupl" />
            <textarea name="code"></textarea>
          </form>`,
          { status: 200 }
        );
      }
      if (s.includes('page=save_submission') && init?.method === 'POST') {
        return new Response('', {
          status: 302,
          headers: {
            location:
              'https://onlinejudge.org/index.php?option=com_onlinejudge&Itemid=9&mosmsg=Submission+received+with+ID+31409999',
          },
        });
      }
      if (s.includes('show_compilationerror')) {
        return new Response("<pre>code.cpp:4:5: error: expected ';' before 'return'</pre>", {
          status: 200,
        });
      }
      if (s.includes('Itemid=9')) {
        const cookieHdr = (init?.headers as Record<string, string> | undefined)?.Cookie ?? '';
        if (!cookieHdr.includes('uva_auth_session=ok_cookie')) {
          return new Response('You need to login.', { status: 200 });
        }
        return new Response(`<a href="userid=2357">profile</a>${mySubsHtml}`, { status: 200 });
      }
      return new Response('OK', { status: 200 });
    }) as typeof fetch;

    const auth = await loginUvaDirect('demo_student', 'secret_pw', { fetcher: mockUvaServer });
    expect(auth.uvaUid).toBe(2357);

    const submitted = await submitToUvaDirect({
      jar: auth.jar,
      uvaNumber: 100,
      uvaPid: 36,
      source: '#include <iostream>\nint main(){return 0;}',
      languageId: '5',
      opts: { fetcher: mockUvaServer },
    });
    expect(submitted.submissionId).toBe(31409999);

    const acPoll = await pollDirectSubmissionVerdict({
      jar: auth.jar,
      sid: 31409999,
      uvaUid: auth.uvaUid,
      pidToCanonicalProblemId: pidMap,
      opts: { fetcher: mockUvaServer },
    });
    expect(acPoll.found).toBe(true);
    expect(acPoll.record?.verdictId).toBe(90);

    const cePoll = await pollDirectSubmissionVerdict({
      jar: auth.jar,
      sid: 31409998,
      uvaUid: auth.uvaUid,
      pidToCanonicalProblemId: pidMap,
      opts: { fetcher: mockUvaServer },
    });
    expect(cePoll.row?.verdictId).toBe(30);
    expect(cePoll.compileError).toContain("expected ';'");
  });
});
