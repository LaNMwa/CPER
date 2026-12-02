import { randomBytes, timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { getCatalogBundle } from '@/features/catalog/server-data';

/**
 * Station-in-Site Remote Judge Adapter (FR-EXT-01, FR-REMOTE-01..03, G6).
 *
 * Production default (`CPER_REMOTE_JUDGE_MODE !== 'demo_loopback'`):
 *   - Explicitly disabled behind Gate G6 (no sanctioned UVa delegated submission API exists;
 *     live inspection of onlinejudge.org confirmed Virtual Judge `cb_excluderank` is a bot-ranking
 *     flag and `mod_loginform` requires dynamic CSRF + personal password/cookies).
 *   - Never accepts, logs, or forwards UVa credentials.
 *
 * Loopback synthetic demo (`CPER_REMOTE_JUDGE_MODE === 'demo_loopback'` on 127.0.0.1 / localhost only):
 *   - Isolated per-cookie synthetic state machine (`DEMO_PENDING` -> `DEMO_COMPLETE`, `official: false`).
 *   - Never compiles, never persists source, never counts as UVa AC.
 */

interface DemoJob {
  id: string;
  problem: string;
  createdAtMs: number;
}

interface DemoSession {
  createdAtMs: number;
  csrf: string;
  linked: boolean;
  lastSubmitMs: number;
  jobs: Map<string, DemoJob>;
}

const sessions = new Map<string, DemoSession>();
const SESSION_TTL_MS = 30 * 60 * 1000;

function isLoopbackHost(hostHeader: string | null): boolean {
  if (!hostHeader) return false;
  const hostname = hostHeader.split(':')[0]?.toLowerCase();
  return hostname === '127.0.0.1' || hostname === 'localhost';
}

function getOrCreateSession(cookieSid: string | undefined): { sid: string; session: DemoSession } {
  const now = Date.now();
  for (const [k, v] of sessions.entries()) {
    if (now - v.createdAtMs > SESSION_TTL_MS) sessions.delete(k);
  }
  if (cookieSid && sessions.has(cookieSid)) {
    return { sid: cookieSid, session: sessions.get(cookieSid)! };
  }
  if (sessions.size >= 100) {
    const firstKey = sessions.keys().next().value;
    if (firstKey) sessions.delete(firstKey);
  }
  const sid = randomBytes(24).toString('base64url');
  const session: DemoSession = {
    createdAtMs: now,
    csrf: randomBytes(18).toString('base64url'),
    linked: false,
    lastSubmitMs: 0,
    jobs: new Map(),
  };
  sessions.set(sid, session);
  return { sid, session };
}

function formatJob(job: DemoJob) {
  return {
    id: job.id,
    problem: job.problem,
    status: Date.now() - job.createdAtMs >= 1800 ? 'DEMO_COMPLETE' : 'DEMO_PENDING',
    official: false,
    mode: 'demo',
  };
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ action: string[] }> }
) {
  const { action } = await context.params;
  const host = req.headers.get('host');
  const demoConfigured =
    process.env.CPER_REMOTE_JUDGE_MODE === 'demo_loopback' && isLoopbackHost(host);

  const cookieSid = req.cookies.get('cper_demo')?.value;
  const { sid, session } = getOrCreateSession(cookieSid);

  const setSessionCookie = (res: NextResponse) => {
    if (demoConfigured) {
      res.cookies.set('cper_demo', sid, {
        httpOnly: true,
        sameSite: 'strict',
        path: '/api/remote',
        maxAge: 1800,
      });
    }
    return res;
  };

  if (action.length === 1 && action[0] === 'status') {
    return setSessionCookie(
      NextResponse.json({
        mode: demoConfigured ? 'demo' : 'disabled',
        linked: demoConfigured ? session.linked : false,
        csrf: demoConfigured ? session.csrf : '',
        jobs: demoConfigured ? Array.from(session.jobs.values()).map(formatJob) : [],
        reason: demoConfigured
          ? undefined
          : 'UVa 官網實測無第三方 OAuth／委派提交 API（Virtual Judge cb_excluderank 為專用機器人欄位，個人帳號登入受動態 cbsecuritym3 與密碼保護）；通過 G6 官方書面授權前預設停用，不蒐集 UVa 密碼。',
      })
    );
  }

  if (!demoConfigured) {
    return NextResponse.json(
      { error: 'UVa remote adapter disabled behind Gate G6; use official UVa submit page.' },
      { status: 503 }
    );
  }

  if (action.length === 2 && action[0] === 'submissions') {
    const job = session.jobs.get(action[1]);
    if (!job) {
      return setSessionCookie(NextResponse.json({ error: 'Submission not found' }, { status: 404 }));
    }
    return setSessionCookie(NextResponse.json(formatJob(job)));
  }

  return NextResponse.json({ error: 'Unknown endpoint' }, { status: 404 });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ action: string[] }> }
) {
  const { action } = await context.params;
  const host = req.headers.get('host');
  const demoConfigured =
    process.env.CPER_REMOTE_JUDGE_MODE === 'demo_loopback' && isLoopbackHost(host);

  if (!demoConfigured) {
    return NextResponse.json(
      { error: 'UVa adapter not authorized or configured (Gate G6); no credentials accepted.' },
      { status: 503 }
    );
  }

  const origin = req.headers.get('origin');
  if (!host || origin !== `http://${host}`) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }

  const cookieSid = req.cookies.get('cper_demo')?.value;
  const { sid, session } = getOrCreateSession(cookieSid);
  const csrfHeader = req.headers.get('x-cper-csrf') ?? '';
  if (!csrfHeader || !safeEqual(csrfHeader, session.csrf)) {
    return NextResponse.json({ error: 'Invalid CSRF token' }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  // Strictly reject any real credential fields even in demo mode
  if ('username' in body || 'password' in body || 'passwd' in body || 'cookie' in body) {
    return NextResponse.json(
      { error: 'Real UVa credentials or cookies are strictly prohibited.' },
      { status: 400 }
    );
  }

  const finish = (status: number, payload: Record<string, unknown>) => {
    const res = NextResponse.json(payload, { status });
    res.cookies.set('cper_demo', sid, {
      httpOnly: true,
      sameSite: 'strict',
      path: '/api/remote',
      maxAge: 1800,
    });
    return res;
  };

  if (action.length === 1 && action[0] === 'link') {
    if (Object.keys(body).length !== 1 || body.demo !== true) {
      return finish(400, { error: 'Only {demo:true} synthetic linkage is supported.' });
    }
    session.linked = true;
    return finish(200, { linked: true, mode: 'demo' });
  }

  if (action.length === 1 && action[0] === 'disconnect') {
    session.linked = false;
    session.jobs.clear();
    session.lastSubmitMs = 0;
    return finish(200, { linked: false });
  }

  if (!session.linked) {
    return finish(401, { error: 'Connect synthetic demo account first.' });
  }

  if (action.length === 1 && action[0] === 'submit') {
    const { problem, source, language } = body;
    const allowedNumbers = new Set(
      getCatalogBundle()
        .problems.filter((p) => p.mapping_status === 'exact' && p.uva_number)
        .map((p) => String(p.uva_number))
    );

    if (
      typeof problem !== 'string' ||
      !allowedNumbers.has(problem) ||
      typeof source !== 'string' ||
      !source.trim() ||
      Buffer.byteLength(source, 'utf8') > 65_536 ||
      language !== 'cpp11'
    ) {
      return finish(400, { error: 'Invalid problem, source size, or language.' });
    }

    const now = Date.now();
    if (now - session.lastSubmitMs < 3000 || session.jobs.size >= 30) {
      return finish(429, { error: 'Demo rate limit exceeded; wait 3s or reconnect.' });
    }

    const jid = `demo-${randomBytes(10).toString('hex')}`;
    const job: DemoJob = { id: jid, problem, createdAtMs: now };
    session.jobs.set(jid, job);
    session.lastSubmitMs = now;
    return finish(202, formatJob(job));
  }

  return finish(404, { error: 'Unknown endpoint' });
}
