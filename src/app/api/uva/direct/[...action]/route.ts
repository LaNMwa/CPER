import { randomBytes } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { getCatalogBundle } from '@/features/catalog/server-data';
import {
  loginUvaDirect,
  pollDirectSubmissionVerdict,
  submitToUvaDirect,
  syncUvaDirect,
  UVA_LANGUAGES,
  type UvaCookieJar,
} from '@/features/uva/direct-client';

interface DirectSessionEntry {
  sid: string;
  username: string;
  uvaUid: number;
  onlineJudgeUserId: number | null;
  jar: UvaCookieJar;
  createdAtMs: number;
  lastActiveMs: number;
  lastSubmitMs: number;
}

const SESSION_COOKIE = 'cper_uva_sid';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

const globalForUva = globalThis as unknown as {
  __cperUvaDirectSessions?: Map<string, DirectSessionEntry>;
};

function getSessionStore(): Map<string, DirectSessionEntry> {
  if (!globalForUva.__cperUvaDirectSessions) {
    globalForUva.__cperUvaDirectSessions = new Map();
  }
  const store = globalForUva.__cperUvaDirectSessions;
  const now = Date.now();
  for (const [k, v] of store.entries()) {
    if (now - v.lastActiveMs > SESSION_TTL_MS) {
      v.jar.clear();
      store.delete(k);
    }
  }
  return store;
}

function isDirectAllowed(hostHeader: string | null): boolean {
  if (process.env.CPER_ALLOW_DIRECT_UVA === 'true') return true;
  if (!hostHeader) return false;
  const hostname = hostHeader.split(':')[0]?.toLowerCase();
  return hostname === 'localhost' || hostname === '127.0.0.1';
}

function buildPidMap(): Map<number, string> {
  const map = new Map<number, string>();
  for (const p of getCatalogBundle().problems) {
    if (p.mapping_status === 'exact' && p.uva_pid) {
      map.set(p.uva_pid, p.id);
    }
  }
  return map;
}

async function getActiveOrEnvSession(req: NextRequest): Promise<DirectSessionEntry | null> {
  const store = getSessionStore();
  const cookieSid = req.cookies.get(SESSION_COOKIE)?.value;
  if (cookieSid && store.has(cookieSid)) {
    const entry = store.get(cookieSid)!;
    entry.lastActiveMs = Date.now();
    return entry;
  }

  // Optional auto-connect if user set UVA_USERNAME & UVA_PASSWORD in .env.local
  const envUser = process.env.UVA_USERNAME?.trim();
  const envPass = process.env.UVA_PASSWORD;
  if (envUser && envPass) {
    try {
      const auth = await loginUvaDirect(envUser, envPass);
      const newSid = randomBytes(24).toString('base64url');
      const entry: DirectSessionEntry = {
        sid: newSid,
        username: auth.username,
        uvaUid: auth.uvaUid,
        onlineJudgeUserId: auth.onlineJudgeUserId,
        jar: auth.jar,
        createdAtMs: Date.now(),
        lastActiveMs: Date.now(),
        lastSubmitMs: 0,
      };
      store.set(newSid, entry);
      return entry;
    } catch {
      return null;
    }
  }

  return null;
}

function attachCookie(res: NextResponse, sid: string): NextResponse {
  res.cookies.set(SESSION_COOKIE, sid, {
    httpOnly: true,
    sameSite: 'strict',
    path: '/',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
  return res;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ action: string[] }> }
) {
  const { action } = await context.params;
  const host = req.headers.get('host');
  const enabled = isDirectAllowed(host);

  if (action.length === 1 && action[0] === 'status') {
    if (!enabled) {
      return NextResponse.json({
        enabled: false,
        connected: false,
        username: null,
        uvaUid: null,
        languages: UVA_LANGUAGES,
      });
    }

    const entry = await getActiveOrEnvSession(req);
    const res = NextResponse.json({
      enabled: true,
      connected: Boolean(entry),
      username: entry?.username ?? null,
      uvaUid: entry?.uvaUid ?? null,
      languages: UVA_LANGUAGES,
    });
    return entry ? attachCookie(res, entry.sid) : res;
  }

  if (!enabled) {
    return NextResponse.json(
      { error: '僅限本機環境（localhost / 127.0.0.1）使用直連 UVa 提交。' },
      { status: 403 }
    );
  }

  if (action.length === 1 && action[0] === 'verdict') {
    const entry = await getActiveOrEnvSession(req);
    if (!entry) {
      return NextResponse.json(
        { error: '尚未登入 UVa 帳號，請先於站內登入 UVa。' },
        { status: 401 }
      );
    }
    const sidParam = Number(req.nextUrl.searchParams.get('sid') ?? '');
    if (!Number.isSafeInteger(sidParam) || sidParam <= 0) {
      return NextResponse.json({ error: '無效的 Submission ID。' }, { status: 400 });
    }

    try {
      const pidMap = buildPidMap();
      const result = await pollDirectSubmissionVerdict({
        jar: entry.jar,
        sid: sidParam,
        uvaUid: entry.uvaUid,
        pidToCanonicalProblemId: pidMap,
      });
      return attachCookie(NextResponse.json({ ok: true, ...result }), entry.sid);
    } catch (err) {
      if (err instanceof Error && err.message === 'SESSION_EXPIRED') {
        getSessionStore().delete(entry.sid);
        return NextResponse.json(
          { error: 'UVa 登入連線已逾時，請重新登入 UVa 帳號。' },
          { status: 401 }
        );
      }
      return NextResponse.json(
        { error: err instanceof Error ? err.message : '查詢 UVa 評測狀態失敗' },
        { status: 502 }
      );
    }
  }

  return NextResponse.json({ error: 'Unknown endpoint' }, { status: 404 });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ action: string[] }> }
) {
  const { action } = await context.params;
  const host = req.headers.get('host');
  if (!isDirectAllowed(host)) {
    return NextResponse.json(
      { error: '僅限本機環境（localhost / 127.0.0.1）使用直連 UVa 功能。' },
      { status: 403 }
    );
  }

  const origin = req.headers.get('origin');
  if (origin && host && origin !== `http://${host}` && origin !== `https://${host}`) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const store = getSessionStore();

  // 1) Login directly to onlinejudge.org & sync AC history
  if (action.length === 1 && action[0] === 'login') {
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!username || !password) {
      return NextResponse.json({ error: '請輸入 UVa 帳號與密碼。' }, { status: 400 });
    }

    try {
      const auth = await loginUvaDirect(username, password);
      const pidMap = buildPidMap();
      const syncData = await syncUvaDirect({
        jar: auth.jar,
        username: auth.username,
        uvaUid: auth.uvaUid,
        onlineJudgeUserId: auth.onlineJudgeUserId,
        pidToCanonicalProblemId: pidMap,
        prefetchedMySubsHtml: auth.mySubmissionsHtml,
      });

      const oldSid = req.cookies.get(SESSION_COOKIE)?.value;
      if (oldSid && store.has(oldSid)) {
        store.get(oldSid)?.jar.clear();
        store.delete(oldSid);
      }

      const newSid = randomBytes(24).toString('base64url');
      store.set(newSid, {
        sid: newSid,
        username: auth.username,
        uvaUid: auth.uvaUid,
        onlineJudgeUserId: auth.onlineJudgeUserId,
        jar: auth.jar,
        createdAtMs: Date.now(),
        lastActiveMs: Date.now(),
        lastSubmitMs: 0,
      });

      const solvedCount = new Set(
        syncData.submissions
          .filter((s) => s.verdictId === 90 && s.problemId)
          .map((s) => s.problemId)
      ).size;

      return attachCookie(
        NextResponse.json({
          ok: true,
          connected: true,
          username: auth.username,
          uvaUid: auth.uvaUid,
          submissions: syncData.submissions,
          solvedCount,
        }),
        newSid
      );
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : '連線至 UVa 失敗' },
        { status: 401 }
      );
    }
  }

  // 2) Logout & purge server-memory UVa cookies
  if (action.length === 1 && action[0] === 'logout') {
    const oldSid = req.cookies.get(SESSION_COOKIE)?.value;
    if (oldSid && store.has(oldSid)) {
      store.get(oldSid)?.jar.clear();
      store.delete(oldSid);
    }
    const res = NextResponse.json({ ok: true, connected: false });
    res.cookies.delete(SESSION_COOKIE);
    return res;
  }

  const entry = await getActiveOrEnvSession(req);
  if (!entry) {
    return NextResponse.json(
      { error: '尚未登入 UVa 帳號，請先於站內輸入 UVa 帳號密碼登入。' },
      { status: 401 }
    );
  }

  // 3) Re-sync solved problems & recent submissions directly from onlinejudge.org
  if (action.length === 1 && action[0] === 'sync') {
    try {
      const pidMap = buildPidMap();
      const syncData = await syncUvaDirect({
        jar: entry.jar,
        username: entry.username,
        uvaUid: entry.uvaUid,
        onlineJudgeUserId: entry.onlineJudgeUserId,
        pidToCanonicalProblemId: pidMap,
      });
      const solvedCount = new Set(
        syncData.submissions
          .filter((s) => s.verdictId === 90 && s.problemId)
          .map((s) => s.problemId)
      ).size;

      return attachCookie(
        NextResponse.json({
          ok: true,
          username: entry.username,
          uvaUid: entry.uvaUid,
          submissions: syncData.submissions,
          solvedCount,
        }),
        entry.sid
      );
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : '同步 UVa 紀錄失敗' },
        { status: 502 }
      );
    }
  }

  // 4) Direct Submit to onlinejudge.org!
  if (action.length === 1 && action[0] === 'submit') {
    const uvaNumber = Number(body.uvaNumber);
    const uvaPid = Number(body.uvaPid);
    const source = typeof body.source === 'string' ? body.source : '';
    const languageId = typeof body.languageId === 'string' ? body.languageId : '5';

    const validLangIds = new Set<string>(UVA_LANGUAGES.map((l) => l.id));
    if (
      !Number.isSafeInteger(uvaNumber) ||
      uvaNumber <= 0 ||
      !Number.isSafeInteger(uvaPid) ||
      uvaPid <= 0 ||
      !source.trim() ||
      Buffer.byteLength(source, 'utf8') > 65_536 ||
      !validLangIds.has(languageId)
    ) {
      return NextResponse.json(
        { error: '題號、程式碼長度（上限 64 KiB）或語言選項不合法。' },
        { status: 400 }
      );
    }

    const now = Date.now();
    if (now - entry.lastSubmitMs < 5000) {
      const waitSec = Math.ceil((5000 - (now - entry.lastSubmitMs)) / 1000);
      return NextResponse.json(
        { error: `為保護您的 UVa 帳號，請間隔 ${waitSec} 秒後再送出下一份程式碼。` },
        { status: 429 }
      );
    }

    try {
      const subRes = await submitToUvaDirect({
        jar: entry.jar,
        uvaNumber,
        uvaPid,
        source,
        languageId,
      });
      entry.lastSubmitMs = Date.now();

      return attachCookie(
        NextResponse.json({
          ok: true,
          submissionId: subRes.submissionId,
          uvaUid: entry.uvaUid,
          uvaPid,
          username: entry.username,
          message: subRes.message,
        }),
        entry.sid
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'SESSION_EXPIRED') {
        store.delete(entry.sid);
        return NextResponse.json(
          { error: 'UVa 登入連線已過期，請重新登入後再提交。' },
          { status: 401 }
        );
      }
      return NextResponse.json(
        { error: err instanceof Error ? err.message : '提交至 UVa 失敗' },
        { status: 502 }
      );
    }
  }

  return NextResponse.json({ error: 'Unknown endpoint' }, { status: 404 });
}
