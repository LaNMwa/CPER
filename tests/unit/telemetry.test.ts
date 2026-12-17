import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/telemetry/route';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('Anonymous Site Telemetry & Solved-Problem Deduplication', () => {
  it('deduplicates unique visitors and per-user problem completions in local sandbox without affecting production', async () => {
    const visitorA = 'visitor_alpha_1234567890';
    const visitorB = 'visitor_bravo_0987654321';

    const makePost = (body: unknown, origin = 'http://127.0.0.1:3000') =>
      new NextRequest('http://127.0.0.1:3000/api/telemetry', {
        method: 'POST',
        headers: {
          host: '127.0.0.1:3000',
          origin,
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
      });

    // Baseline read
    const baseRes = await GET(
      new NextRequest('http://127.0.0.1:3000/api/telemetry', {
        headers: { host: '127.0.0.1:3000' },
      })
    );
    const baseJson = await baseRes.json();
    expect(baseJson.enabled).toBe(true);
    expect(baseJson.mode).toBe('local');
    const baseVisitors = baseJson.stats.uniqueVisitors;
    const baseAssisted = baseJson.stats.uniqueAssistedSolves;

    // Visitor A visits twice -> uniqueVisitors only increments by 1
    await POST(makePost({ visitorId: visitorA, eventType: 'visit' }));
    const rVisit2 = await (
      await POST(makePost({ visitorId: visitorA, eventType: 'visit' }))
    ).json();
    expect(rVisit2.stats.uniqueVisitors).toBe(baseVisitors + 1);

    // Visitor A runs WASM & passes uva:100 twice -> wasmRuns +1, samplePassRuns +2, uniqueSampleSolves +1, uniqueAssistedSolves +1
    await POST(makePost({ visitorId: visitorA, eventType: 'wasm_run', problemId: 'uva:100' }));
    await POST(makePost({ visitorId: visitorA, eventType: 'sample_pass', problemId: 'uva:100' }));
    const rSample2 = await (
      await POST(makePost({ visitorId: visitorA, eventType: 'sample_pass', problemId: 'uva:100' }))
    ).json();
    expect(rSample2.stats.uniqueSampleSolves).toBe(baseJson.stats.uniqueSampleSolves + 1);
    expect(rSample2.stats.uniqueAssistedSolves).toBe(baseAssisted + 1);

    // Visitor A then gets UVa Official AC on the SAME problem uva:100 -> uniqueUvaAcSolves +1, uniqueAssistedSolves does NOT double-count!
    const rUvaAc = await (
      await POST(makePost({ visitorId: visitorA, eventType: 'uva_ac', problemId: 'uva:100' }))
    ).json();
    expect(rUvaAc.stats.uniqueUvaAcSolves).toBe(baseJson.stats.uniqueUvaAcSolves + 1);
    expect(rUvaAc.stats.uniqueAssistedSolves).toBe(baseAssisted + 1);

    // Visitor B solves uva:100 -> uniqueVisitors +2, uniqueAssistedSolves +2
    const rVisitorB = await (
      await POST(makePost({ visitorId: visitorB, eventType: 'sample_pass', problemId: 'uva:100' }))
    ).json();
    expect(rVisitorB.stats.uniqueVisitors).toBe(baseVisitors + 2);
    expect(rVisitorB.stats.uniqueAssistedSolves).toBe(baseAssisted + 2);
  });

  it('rejects cross-origin POSTs, malformed payloads, and degrades cleanly when disabled', async () => {
    const crossOriginReq = new NextRequest('http://127.0.0.1:3000/api/telemetry', {
      method: 'POST',
      headers: {
        host: '127.0.0.1:3000',
        origin: 'https://evil.example',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ visitorId: 'visitor_alpha_1234567890', eventType: 'visit' }),
    });
    expect((await POST(crossOriginReq)).status).toBe(403);

    const badEventReq = new NextRequest('http://127.0.0.1:3000/api/telemetry', {
      method: 'POST',
      headers: {
        host: '127.0.0.1:3000',
        origin: 'http://127.0.0.1:3000',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ visitorId: 'short', eventType: 'unknown_event' }),
    });
    expect((await POST(badEventReq)).status).toBe(400);

    vi.stubEnv('CPER_DISABLE_TELEMETRY', 'true');
    const disabledRes = await GET(
      new NextRequest('https://cper.example/api/telemetry', {
        headers: { host: 'cper.example' },
      })
    );
    expect(disabledRes.status).toBe(200);
    expect(await disabledRes.json()).toEqual({ enabled: false, stats: null });
  });
});
