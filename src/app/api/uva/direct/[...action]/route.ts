import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import path from 'node:path';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { NextResponse, type NextRequest } from 'next/server';
import { getCatalogBundle } from '@/features/catalog/server-data';
import {
  loginUvaDirect,
  pollDirectSubmissionVerdict,
  submitToUvaDirect,
  syncUvaDirect,
  UVA_LANGUAGES,
  UvaCookieJar,
} from '@/features/uva/direct-client';
import { getSessionEncryptionKey } from '@/features/uva/session-key';

interface VaultPayload {
  u: string;
  uid: number;
  oj: number | null;
  ls: number;
  exp: number;
  c: Record<string, string>;
}

const VAULT_COOKIE = 'cper_uva_vault';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const globalVaultState = globalThis as unknown as {
  __cperRateBuckets?: Map<string, { count: number; resetAt: number }>;
};

function isLoopback(hostHeader: string | null): boolean {
  if (!hostHeader) return false;
  const hostname = hostHeader.split(':')[0]?.toLowerCase();
  return hostname === 'localhost' || hostname === '127.0.0.1';
}

function isHttpsRequest(req: NextRequest): boolean {
  const xfProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  if (xfProto === 'https') return true;
  return req.nextUrl.protocol === 'https:';
}

function isAllowedTransport(req: NextRequest): boolean {
  // Disabled by default per Gate G6 (no official UVa third-party OAuth/delegated submission API).
  // Must be explicitly opted in via CPER_DISABLE_DIRECT_UVA=false in controlled testing.
  if (process.env.CPER_DISABLE_DIRECT_UVA !== 'false') return false;
  return isHttpsRequest(req) || isLoopback(req.headers.get('host'));
}

function resolveEncryptionKey(loopback: boolean): { key?: Buffer; reason?: string } {
  try {
    const key = getSessionEncryptionKey({
      configuredSecret: process.env.CPER_SESSION_SECRET,
      localSecretPath: loopback
        ? path.join(process.cwd(), 'data', 'local', '.session_secret')
        : undefined,
    });
    return { key };
  } catch (err) {
    return {
      reason:
        err instanceof Error
          ? err.message
          : '公開部署需設定至少 32 字元的 CPER_SESSION_SECRET 環境變數。',
    };
  }
}

function sealVault(payload: VaultPayload, key: Buffer): string {
  const raw = Buffer.from(JSON.stringify(payload), 'utf8');
  const compressed = deflateRawSync(raw);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

function openVault(token: string | undefined, key: Buffer): VaultPayload | null {
  if (!token) return null;
  try {
    const buf = Buffer.from(token, 'base64url');
    if (buf.byteLength < 29) return null;
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const ciphertext = buf.subarray(28);
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const json = inflateRawSync(compressed).toString('utf8');
    const parsed = JSON.parse(json) as VaultPayload;
    if (
      !parsed ||
      typeof parsed.u !== 'string' ||
      typeof parsed.uid !== 'number' ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function checkRateLimit(bucketKey: string, maxRequests: number, windowMs: number): boolean {
  if (!globalVaultState.__cperRateBuckets) {
    globalVaultState.__cperRateBuckets = new Map();
  }
  const buckets = globalVaultState.__cperRateBuckets;
  const now = Date.now();
  if (buckets.size > 500) {
    for (const [k, v] of buckets.entries()) {
      if (now > v.resetAt) buckets.delete(k);
    }
  }
  const existing = buckets.get(bucketKey);
  if (!existing || now > existing.resetAt) {
    buckets.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= maxRequests) return false;
  existing.count += 1;
  return true;
}

function getClientIp(req: NextRequest): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    'local'
  );
}

function attachVaultCookie(
  res: NextResponse,
  payload: VaultPayload,
  key: Buffer,
  secure: boolean
): NextResponse {
  const token = sealVault(payload, key);
  res.cookies.set(VAULT_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
  return res;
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

async function resolveSession(
  req: NextRequest,
  key: Buffer,
  loopback: boolean
): Promise<{ vault: VaultPayload; jar: UvaCookieJar; freshlyCreated: boolean } | null> {
  const existing = openVault(req.cookies.get(VAULT_COOKIE)?.value, key);
  if (existing) {
    return {
      vault: existing,
      jar: UvaCookieJar.fromRecord(existing.c),
      freshlyCreated: false,
    };
  }

  if (loopback) {
    const envUser = process.env.UVA_USERNAME?.trim();
    const envPass = process.env.UVA_PASSWORD;
    if (envUser && envPass) {
      try {
        const auth = await loginUvaDirect(envUser, envPass);
        const vault: VaultPayload = {
          u: auth.username,
          uid: auth.uvaUid,
          oj: auth.onlineJudgeUserId,
          ls: 0,
          exp: Date.now() + SESSION_TTL_MS,
          c: auth.jar.toRecord(),
        };
        return { vault, jar: auth.jar, freshlyCreated: true };
      } catch {
        return null;
      }
    }
  }

  return null;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ action: string[] }> }
) {
  const { action } = await context.params;
  const host = req.headers.get('host');
  const loopback = isLoopback(host);
  const secure = isHttpsRequest(req);
  const transportAllowed = isAllowedTransport(req);
  const keyInfo = transportAllowed ? resolveEncryptionKey(loopback) : { reason: '已停用 UVa 直連功能。' };

  if (action.length === 1 && action[0] === 'status') {
    if (!transportAllowed || !keyInfo.key) {
      return NextResponse.json({
        enabled: false,
        connected: false,
        username: null,
        uvaUid: null,
        languages: UVA_LANGUAGES,
        reason: keyInfo.reason,
      });
    }

    const session = await resolveSession(req, keyInfo.key, loopback);
    const res = NextResponse.json({
      enabled: true,
      connected: Boolean(session),
      username: session?.vault.u ?? null,
      uvaUid: session?.vault.uid ?? null,
      languages: UVA_LANGUAGES,
    });
    return session && session.freshlyCreated
      ? attachVaultCookie(res, session.vault, keyInfo.key, secure)
      : res;
  }

  if (!transportAllowed || !keyInfo.key) {
    return NextResponse.json(
      { error: keyInfo.reason ?? 'UVa 直連功能尚未啟用。' },
      { status: 503 }
    );
  }

  if (action.length === 1 && action[0] === 'verdict') {
    const session = await resolveSession(req, keyInfo.key, loopback);
    if (!session) {
      return NextResponse.json(
        { error: '尚未登入 UVa 帳號，請先於站內輸入您的 UVa 帳號密碼登入。' },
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
        jar: session.jar,
        sid: sidParam,
        uvaUid: session.vault.uid,
        pidToCanonicalProblemId: pidMap,
      });
      const updatedVault: VaultPayload = {
        ...session.vault,
        c: session.jar.toRecord(),
      };
      return attachVaultCookie(
        NextResponse.json({ ok: true, ...result }),
        updatedVault,
        keyInfo.key,
        secure
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'SESSION_EXPIRED') {
        const res = NextResponse.json(
          { error: 'UVa 登入連線已過期，請重新登入您的 UVa 帳號。' },
          { status: 401 }
        );
        res.cookies.delete(VAULT_COOKIE);
        return res;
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
  const loopback = isLoopback(host);
  const secure = isHttpsRequest(req);

  if (!isAllowedTransport(req)) {
    return NextResponse.json(
      { error: '僅限 HTTPS 公開網址或本機 localhost 使用 UVa 站內直連功能。' },
      { status: 403 }
    );
  }

  const origin = req.headers.get('origin');
  if (origin && host && origin !== `http://${host}` && origin !== `https://${host}`) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }

  const keyInfo = resolveEncryptionKey(loopback);
  if (!keyInfo.key) {
    return NextResponse.json(
      { error: keyInfo.reason ?? '尚未設定 CPER_SESSION_SECRET。' },
      { status: 503 }
    );
  }

  const actionName = action.length === 1 ? action[0] : '';

  let body: Record<string, unknown> = {};
  if (actionName === 'login' || actionName === 'submit') {
    let parsed: unknown;
    try {
      parsed = await req.json();
    } catch {
      return NextResponse.json({ error: '無效的 JSON 請求內容。' }, { status: 400 });
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ error: '請求主體必須為 JSON 物件。' }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  }

  const clientIp = getClientIp(req);

  if (actionName === 'login') {
    if (!checkRateLimit(`login:${clientIp}`, 10, 60_000)) {
      return NextResponse.json(
        { error: '登入嘗試過於頻繁，請稍候 1 分鐘再試。' },
        { status: 429 }
      );
    }

    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!username || !password || username.length > 64 || password.length > 128) {
      return NextResponse.json({ error: '請輸入有效的 UVa 帳號與密碼。' }, { status: 400 });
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

      const vault: VaultPayload = {
        u: auth.username,
        uid: auth.uvaUid,
        oj: auth.onlineJudgeUserId,
        ls: 0,
        exp: Date.now() + SESSION_TTL_MS,
        c: auth.jar.toRecord(),
      };

      const solvedCount = new Set(
        syncData.submissions
          .filter((s) => s.verdictId === 90 && s.problemId)
          .map((s) => s.problemId)
      ).size;

      return attachVaultCookie(
        NextResponse.json({
          ok: true,
          connected: true,
          username: auth.username,
          uvaUid: auth.uvaUid,
          submissions: syncData.submissions,
          solvedCount,
        }),
        vault,
        keyInfo.key,
        secure
      );
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : '連線至 UVa 失敗' },
        { status: 401 }
      );
    }
  }

  if (actionName === 'logout') {
    const res = NextResponse.json({ ok: true, connected: false });
    res.cookies.delete(VAULT_COOKIE);
    return res;
  }

  const session = await resolveSession(req, keyInfo.key, loopback);
  if (!session) {
    return NextResponse.json(
      { error: '尚未登入 UVa 帳號，請先於站內輸入您的 UVa 帳號密碼登入。' },
      { status: 401 }
    );
  }

  if (actionName === 'sync') {
    try {
      const pidMap = buildPidMap();
      const syncData = await syncUvaDirect({
        jar: session.jar,
        username: session.vault.u,
        uvaUid: session.vault.uid,
        onlineJudgeUserId: session.vault.oj,
        pidToCanonicalProblemId: pidMap,
      });
      const solvedCount = new Set(
        syncData.submissions
          .filter((s) => s.verdictId === 90 && s.problemId)
          .map((s) => s.problemId)
      ).size;

      const updatedVault: VaultPayload = {
        ...session.vault,
        c: session.jar.toRecord(),
      };

      return attachVaultCookie(
        NextResponse.json({
          ok: true,
          username: session.vault.u,
          uvaUid: session.vault.uid,
          submissions: syncData.submissions,
          solvedCount,
        }),
        updatedVault,
        keyInfo.key,
        secure
      );
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : '同步 UVa 紀錄失敗' },
        { status: 502 }
      );
    }
  }

  if (actionName === 'submit') {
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
    if (now - session.vault.ls < 5000 || !checkRateLimit(`submit:${clientIp}`, 12, 60_000)) {
      const waitSec = Math.max(1, Math.ceil((5000 - (now - session.vault.ls)) / 1000));
      return NextResponse.json(
        { error: `為保護您的 UVa 帳號，請間隔 ${waitSec} 秒後再送出下一份程式碼。` },
        { status: 429 }
      );
    }

    try {
      const subRes = await submitToUvaDirect({
        jar: session.jar,
        uvaNumber,
        uvaPid,
        source,
        languageId,
      });

      const updatedVault: VaultPayload = {
        ...session.vault,
        ls: Date.now(),
        c: session.jar.toRecord(),
      };

      return attachVaultCookie(
        NextResponse.json({
          ok: true,
          submissionId: subRes.submissionId,
          uvaUid: session.vault.uid,
          uvaPid,
          username: session.vault.u,
          message: subRes.message,
        }),
        updatedVault,
        keyInfo.key,
        secure
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'SESSION_EXPIRED') {
        const res = NextResponse.json(
          { error: 'UVa 登入連線已過期，請重新登入後再提交。' },
          { status: 401 }
        );
        res.cookies.delete(VAULT_COOKIE);
        return res;
      }
      return NextResponse.json(
        { error: err instanceof Error ? err.message : '提交至 UVa 失敗' },
        { status: 502 }
      );
    }
  }

  return NextResponse.json({ error: 'Unknown endpoint' }, { status: 404 });
}
