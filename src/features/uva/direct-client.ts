/**
 * Direct UVa Online Judge (`https://onlinejudge.org`) client for local CPER usage.
 *
 * Authenticates with the user's own UVa account via `com_comprofiler` login form,
 * keeps session cookies strictly in server memory (never logs or stores passwords),
 * submits solutions via `com_onlinejudge` `save_submission`, polls live verdicts from
 * `My Submissions` (`Itemid=9`), fetches `Compile error` diagnostics, and syncs
 * `Solved problems` (`show_authorstats`) directly from `onlinejudge.org` even when
 * uHunt (`uhunt.onlinejudge.org`) is returning 502 Bad Gateway.
 */

import { createHash } from 'node:crypto';
import type { UvaSubmissionRecord } from '@/lib/storage/idb';

export const UVA_ORIGIN = 'https://onlinejudge.org';

export const UVA_LANGUAGES = [
  { id: '5', label: 'C++11 5.3.0 (UVa 推薦 · 相容標準 C++)' },
  { id: '3', label: 'C++ 5.3.0 (GNU C++98)' },
  { id: '1', label: 'ANSI C 5.3.0' },
  { id: '2', label: 'JAVA 1.8.0' },
  { id: '6', label: 'PYTH3 3.5.1 (Python 3)' },
] as const;

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export class UvaCookieJar {
  private readonly cookies = new Map<string, string>();

  absorb(setCookieHeaders: readonly string[]): void {
    for (const raw of setCookieHeaders) {
      const firstPart = raw.split(';')[0]?.trim();
      if (!firstPart) continue;
      const eq = firstPart.indexOf('=');
      if (eq <= 0) continue;
      const name = firstPart.slice(0, eq).trim();
      const val = firstPart.slice(eq + 1).trim();
      if (
        !val ||
        val === 'deleted' ||
        /max-age=0\b/i.test(raw) ||
        /expires=thu,\s*01[- ]jan[- ]1970/i.test(raw)
      ) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, val);
      }
    }
  }

  toHeader(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  toRecord(): Record<string, string> {
    return Object.fromEntries(this.cookies.entries());
  }

  static fromRecord(record: Record<string, string> | null | undefined): UvaCookieJar {
    const jar = new UvaCookieJar();
    if (record && typeof record === 'object') {
      for (const [k, v] of Object.entries(record)) {
        if (typeof k === 'string' && typeof v === 'string' && k && v) {
          jar.cookies.set(k, v);
        }
      }
    }
    return jar;
  }

  get size(): number {
    return this.cookies.size;
  }

  clear(): void {
    this.cookies.clear();
  }
}

export interface UvaDirectFetchOptions {
  baseUrl?: string;
  fetcher?: typeof fetch;
  timeoutMs?: number;
}

interface UvaResponseData {
  status: number;
  finalUrl: string;
  visitedUrls: string[];
  html: string;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&nbsp;/gi, ' ');
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function extractSetCookies(headers: Headers): string[] {
  const h = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof h.getSetCookie === 'function') {
    const list = h.getSetCookie();
    if (list.length > 0) return list;
  }
  const single = headers.get('set-cookie');
  return single ? [single] : [];
}

function resolveRelativeUrl(target: string, base: string): string {
  return new URL(decodeHtmlEntities(target), base).toString();
}

/**
 * Performs HTTP request with manual redirect following so Joomla's `301`/`302`/`303`
 * `Set-Cookie` headers and `mosmsg` redirect URLs are always preserved across hops.
 */
export async function uvaFetch(
  url: string,
  jar: UvaCookieJar,
  init?: {
    method?: 'GET' | 'POST';
    headers?: Record<string, string>;
    body?: BodyInit;
    referer?: string;
  },
  opts?: UvaDirectFetchOptions
): Promise<UvaResponseData> {
  const fetcher = opts?.fetcher ?? globalThis.fetch;
  const allowedOrigin = new URL(opts?.baseUrl ?? UVA_ORIGIN).origin;
  const timeoutMs = opts?.timeoutMs ?? 15_000;

  let currentUrl = url;
  let method: 'GET' | 'POST' = init?.method ?? 'GET';
  let body: BodyInit | undefined = init?.body;
  const extraHeaders = { ...(init?.headers ?? {}) };
  const visitedUrls: string[] = [currentUrl];

  for (let hop = 0; hop < 8; hop++) {
    if (new URL(currentUrl).origin !== allowedOrigin) {
      throw new Error('UVa 回傳非預期的跨站連結，已停止傳送登入資訊。');
    }
    const reqHeaders: Record<string, string> = {
      'User-Agent': USER_AGENT,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      ...(method === 'POST' ? extraHeaders : {}),
    };
    const cookieStr = jar.toHeader();
    if (cookieStr) {
      reqHeaders.Cookie = cookieStr;
    }
    if (init?.referer && hop === 0) {
      reqHeaders.Referer = init.referer;
    }

    const res = await fetcher(currentUrl, {
      method,
      headers: reqHeaders,
      body: method === 'POST' ? body : undefined,
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });

    jar.absorb(extractSetCookies(res.headers));

    const location = res.headers.get('location');
    if (location && [301, 302, 303, 307, 308].includes(res.status)) {
      currentUrl = resolveRelativeUrl(location, currentUrl);
      visitedUrls.push(currentUrl);
      if (res.status === 301 || res.status === 302 || res.status === 303) {
        method = 'GET';
        body = undefined;
      }
      continue;
    }

    if (!res.ok) {
      throw new Error(`UVa 官網回傳 HTTP ${res.status}，無法確認請求結果。`);
    }
    const html = await res.text();
    return {
      status: res.status,
      finalUrl: currentUrl,
      visitedUrls,
      html,
    };
  }

  throw new Error('UVa 官網重導向次數過多，請稍後再試。');
}

export function deriveFallbackUid(username: string): number {
  const digest = createHash('sha256').update(username.trim().toLowerCase()).digest();
  return 900_000_000 + (digest.readUInt32BE(0) % 90_000_000);
}

export function parseLoginFormHtml(
  html: string,
  baseUrl = UVA_ORIGIN
): { actionUrl: string; hiddenFields: Record<string, string> } | null {
  const formMatch = html.match(/<form[^>]*id=["']mod_loginform["'][^>]*>([\s\S]*?)<\/form>/i);
  if (!formMatch) return null;

  const formTagMatch = formMatch[0].match(/<form[^>]*>/i);
  const actionAttr = formTagMatch?.[0].match(/action=["']([^"']+)["']/i)?.[1];
  const actionUrl = actionAttr
    ? resolveRelativeUrl(actionAttr, baseUrl)
    : `${baseUrl}/index.php?option=com_comprofiler&task=login`;

  const hiddenFields: Record<string, string> = {};
  const inputRegex = /<input\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = inputRegex.exec(formMatch[1])) !== null) {
    const tag = m[0];
    const type = tag.match(/type=["']([^"']+)["']/i)?.[1]?.toLowerCase();
    if (type !== 'hidden') continue;
    const name = tag.match(/name=["']([^"']+)["']/i)?.[1];
    const value = tag.match(/value=["']([^"']*)["']/i)?.[1] ?? '';
    if (name) {
      hiddenFields[decodeHtmlEntities(name)] = decodeHtmlEntities(value);
    }
  }

  return { actionUrl, hiddenFields };
}

export function parseSubmitFormHtml(
  html: string,
  baseUrl = UVA_ORIGIN
): {
  actionUrl: string;
  isMultipart: boolean;
  hiddenFields: Record<string, string>;
  hasLocalId: boolean;
  hasCodeUpload: boolean;
} | null {
  const formRegex = /<form\b[^>]*>([\s\S]*?)<\/form>/gi;
  let m: RegExpExecArray | null;
  while ((m = formRegex.exec(html)) !== null) {
    const fullForm = m[0];
    const inner = m[1];
    if (!/save_submission/i.test(fullForm) && !/name=["']code["']/i.test(inner)) {
      continue;
    }
    const openTag = fullForm.match(/<form\b[^>]*>/i)?.[0] ?? '';
    const actionAttr = openTag.match(/action=["']([^"']+)["']/i)?.[1];
    const enctypeAttr = openTag.match(/enctype=["']([^"']+)["']/i)?.[1] ?? '';
    const actionUrl = actionAttr
      ? resolveRelativeUrl(actionAttr, baseUrl)
      : `${baseUrl}/index.php?option=com_onlinejudge&Itemid=25&page=save_submission`;

    const hiddenFields: Record<string, string> = {};
    const inputRegex = /<input\b[^>]*>/gi;
    let im: RegExpExecArray | null;
    let hasLocalId = false;
    let hasCodeUpload = false;

    while ((im = inputRegex.exec(inner)) !== null) {
      const tag = im[0];
      const type = tag.match(/type=["']([^"']+)["']/i)?.[1]?.toLowerCase() ?? 'text';
      const name = tag.match(/name=["']([^"']+)["']/i)?.[1];
      if (!name) continue;
      if (name === 'localid') hasLocalId = true;
      if (name === 'codeupl' || type === 'file') hasCodeUpload = true;
      if (type === 'hidden') {
        const value = tag.match(/value=["']([^"']*)["']/i)?.[1] ?? '';
        hiddenFields[decodeHtmlEntities(name)] = decodeHtmlEntities(value);
      }
    }

    return {
      actionUrl,
      isMultipart: /multipart\/form-data/i.test(enctypeAttr) || hasCodeUpload,
      hiddenFields,
      hasLocalId,
      hasCodeUpload,
    };
  }
  return null;
}

export function mapUvaVerdictString(verdictText: string): {
  verdictId: number;
  isPending: boolean;
} {
  const v = verdictText.trim().toLowerCase();
  if (!v) return { verdictId: 20, isPending: true };
  if (
    v.includes('queue') ||
    v.includes('sent to judge') ||
    v.includes('compiling') ||
    v.includes('linking') ||
    v.includes('running') ||
    v === 'received' ||
    v === '-'
  ) {
    return { verdictId: 20, isPending: true };
  }
  if (v.includes('accepted')) return { verdictId: 90, isPending: false };
  if (v.includes('presentation error')) return { verdictId: 80, isPending: false };
  if (v.includes('wrong answer')) return { verdictId: 70, isPending: false };
  if (v.includes('time limit')) return { verdictId: 50, isPending: false };
  if (v.includes('memory limit')) return { verdictId: 60, isPending: false };
  if (v.includes('output limit')) return { verdictId: 45, isPending: false };
  if (v.includes('runtime error')) return { verdictId: 40, isPending: false };
  if (v.includes('restricted function')) return { verdictId: 35, isPending: false };
  if (v.includes('compile error') || v.includes('compilation error')) {
    return { verdictId: 30, isPending: false };
  }
  if (v.includes("can't be judged") || v.includes('cant be judged')) {
    return { verdictId: 15, isPending: false };
  }
  if (v.includes('submission error')) return { verdictId: 10, isPending: false };
  return { verdictId: 0, isPending: false };
}

function mapLanguageLabelToId(langText: string): number | undefined {
  const u = langText.trim().toUpperCase();
  if (u.includes('C++11')) return 5;
  if (u === 'C++') return 3;
  if (u.includes('ANSI C') || u === 'C') return 1;
  if (u.includes('JAVA')) return 2;
  if (u.includes('PYTH') || u.includes('PYTHON')) return 6;
  if (u.includes('PASCAL')) return 4;
  return undefined;
}

function parseUvaTimestampUtcMs(dateText: string): number {
  const m = dateText.trim().match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})$/);
  if (!m) return Date.now();
  const parsed = Date.parse(`${m[1]}T${m[2]}Z`);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

export interface ParsedDirectSubmission {
  submissionId: number;
  uvaPid: number;
  uvaNumber: number | null;
  problemTitle: string;
  verdictText: string;
  verdictId: number;
  isPending: boolean;
  languageText: string;
  languageId?: number;
  runtimeMs: number;
  submittedAt: number;
  hasCompileErrorLink: boolean;
}

/**
 * Parses `My Submissions` (`Itemid=9`) or `Last 50 Submissions` (`Itemid=19`) HTML tables.
 */
export function parseSubmissionsTableHtml(html: string): ParsedDirectSubmission[] {
  const results: ParsedDirectSubmission[] = [];
  const tableRegex = /<table\b[^>]*>([\s\S]*?)<\/table>/gi;
  let tm: RegExpExecArray | null;

  while ((tm = tableRegex.exec(html)) !== null) {
    const tableBody = tm[1];
    if (!/<tr[^>]*class=["']sectiontableheader["']/i.test(tableBody)) continue;
    if (!/Verdict/i.test(tableBody)) continue;

    const headerMatch = tableBody.match(
      /<tr[^>]*class=["']sectiontableheader["'][^>]*>([\s\S]*?)<\/tr>/i
    );
    const hasUserColumn = headerMatch ? /<t[dh][^>]*>\s*User\s*<\/t[dh]>/i.test(headerMatch[1]) : false;

    const rowRegex = /<tr\b([^>]*)>([\s\S]*?)<\/tr>/gi;
    let rm: RegExpExecArray | null;
    while ((rm = rowRegex.exec(tableBody)) !== null) {
      const trAttrs = rm[1];
      if (/sectiontableheader/i.test(trAttrs)) continue;

      const rowHtml = rm[2].replace(/<!--[\s\S]*?-->/g, '');
      const cells: string[] = [];
      const tdRegex = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
      let cm: RegExpExecArray | null;
      while ((cm = tdRegex.exec(rowHtml)) !== null) {
        cells.push(cm[1]);
      }

      const minCols = hasUserColumn ? 8 : 7;
      if (cells.length < minCols) continue;

      const sid = Number(stripTags(cells[0]));
      if (!Number.isSafeInteger(sid) || sid <= 0) continue;

      const pidMatch =
        cells[1].match(/problem=(\d+)/i) ?? cells[2].match(/problem=(\d+)/i);
      const uvaPid = pidMatch ? Number(pidMatch[1]) : 0;
      const numCandidate = Number(stripTags(cells[1]));
      const uvaNumber =
        Number.isSafeInteger(numCandidate) && numCandidate > 0 ? numCandidate : null;
      const problemTitle = stripTags(cells[2]);

      const verdictCellIdx = hasUserColumn ? 4 : 3;
      const langCellIdx = hasUserColumn ? 5 : 4;
      const runtimeCellIdx = hasUserColumn ? 6 : 5;
      const dateCellIdx = hasUserColumn ? 7 : 6;

      const rawVerdictCell = cells[verdictCellIdx] ?? '';
      const verdictText = stripTags(rawVerdictCell);
      const { verdictId, isPending } = mapUvaVerdictString(verdictText);
      const hasCompileErrorLink = /show_compilationerror/i.test(rawVerdictCell);

      const languageText = stripTags(cells[langCellIdx] ?? '');
      const runtimeSec = Number.parseFloat(stripTags(cells[runtimeCellIdx] ?? '0'));
      const runtimeMs = Number.isFinite(runtimeSec) && runtimeSec >= 0 ? Math.round(runtimeSec * 1000) : 0;
      const submittedAt = parseUvaTimestampUtcMs(stripTags(cells[dateCellIdx] ?? ''));

      results.push({
        submissionId: sid,
        uvaPid,
        uvaNumber,
        problemTitle,
        verdictText,
        verdictId,
        isPending,
        languageText,
        languageId: mapLanguageLabelToId(languageText),
        runtimeMs,
        submittedAt,
        hasCompileErrorLink,
      });
    }
  }

  return results;
}

/**
 * Parses `Solved problems` table from `page=show_authorstats&userid={userid}`
 * so historical UVa ACs sync directly from `onlinejudge.org` even while uHunt is down.
 */
export function parseSolvedProblemsHtml(
  html: string,
  pidToCanonicalProblemId: ReadonlyMap<number, string>,
  uvaUid: number
): UvaSubmissionRecord[] {
  const solved: UvaSubmissionRecord[] = [];
  const headingIdx = html.indexOf('Solved problems');
  if (headingIdx === -1) return solved;

  const subHtml = html.slice(headingIdx);
  const tableMatch = subHtml.match(/<table\b[^>]*>([\s\S]*?)<\/table>/i);
  if (!tableMatch) return solved;

  // Note: UVa's show_authorstats HTML omits closing </tr> tags between rows, so split on <tr
  const rowChunks = tableMatch[1].split(/<tr\b[^>]*>/i).slice(1);
  for (const chunk of rowChunks) {
    if (/sectiontableheader/i.test(chunk) || /<th\b/i.test(chunk)) continue;
    const cells: string[] = [];
    const tdRegex = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
    let cm: RegExpExecArray | null;
    while ((cm = tdRegex.exec(chunk)) !== null) {
      cells.push(cm[1]);
    }
    if (cells.length < 5) continue;

    const pidMatch = cells[0].match(/problem=(\d+)/i);
    const uvaPid = pidMatch ? Number(pidMatch[1]) : 0;
    const sid = Number(stripTags(cells[2]));
    if (!uvaPid || !Number.isSafeInteger(sid) || sid <= 0) continue;

    const submittedAt = parseUvaTimestampUtcMs(stripTags(cells[3]));
    const runtimeSec = Number.parseFloat(stripTags(cells[4]));
    const runtimeMs = Number.isFinite(runtimeSec) && runtimeSec >= 0 ? Math.round(runtimeSec * 1000) : 0;

    solved.push({
      submissionId: sid,
      uvaUid,
      uvaPid,
      problemId: pidToCanonicalProblemId.get(uvaPid) ?? null,
      verdictId: 90,
      runtimeMs,
      submittedAt,
      source: 'uva-direct',
    });
  }

  return solved;
}

export function extractCompilationErrorHtml(html: string): string | null {
  const preMatch = html.match(/<pre\b[^>]*>([\s\S]*?)<\/pre>/i);
  if (!preMatch) return null;
  return decodeHtmlEntities(preMatch[1]).trim() || null;
}

function isLoggedOutHtml(html: string): boolean {
  return (
    /id=["']mod_loginform["']/i.test(html) ||
    /You are not authorised to view this resource/i.test(html) ||
    /You need to login/i.test(html)
  );
}

function extractUserIdFromHtml(html: string): number | null {
  const m =
    html.match(/userid=(\d+)/i) ??
    html.match(/images\/comprofiler\/(\d+)_/i) ??
    html.match(/task=userProfile&(?:amp;)?user=(\d+)/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export async function loginUvaDirect(
  username: string,
  password: string,
  opts?: UvaDirectFetchOptions
): Promise<{
  jar: UvaCookieJar;
  username: string;
  uvaUid: number;
  onlineJudgeUserId: number | null;
  mySubmissionsHtml: string;
}> {
  const baseUrl = (opts?.baseUrl ?? UVA_ORIGIN).replace(/\/+$/, '');
  const cleanUser = username.trim();
  if (!cleanUser || !password) {
    throw new Error('請輸入 UVa 帳號與密碼。');
  }

  const jar = new UvaCookieJar();
  const homeRes = await uvaFetch(`${baseUrl}/index.php`, jar, undefined, opts);
  const loginForm = parseLoginFormHtml(homeRes.html, baseUrl);
  if (!loginForm) {
    throw new Error('無法解析 UVa 官網登入表單，請確認網路可連線至 onlinejudge.org。');
  }

  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(loginForm.hiddenFields)) {
    params.set(k, v);
  }
  params.set('username', cleanUser);
  params.set('passwd', password);
  params.set('remember', 'yes');
  params.set('Submit', 'Login');

  const postRes = await uvaFetch(
    loginForm.actionUrl,
    jar,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
      referer: `${baseUrl}/index.php`,
    },
    opts
  );

  if (/Incorrect username or password/i.test(postRes.html)) {
    throw new Error('UVa 帳號或密碼錯誤，請重新確認。');
  }

  // Verify authenticated access via My Submissions (Itemid=9)
  const mySubsRes = await uvaFetch(
    `${baseUrl}/index.php?option=com_onlinejudge&Itemid=9`,
    jar,
    { referer: `${baseUrl}/index.php` },
    opts
  );

  if (isLoggedOutHtml(mySubsRes.html)) {
    throw new Error('UVa 登入未成功（帳號密碼不正確，或該帳號尚未完成信箱驗證）。');
  }

  // Try to discover UVa internal userid (for show_authorstats full AC history sync)
  let ojUserId =
    extractUserIdFromHtml(postRes.html) ?? extractUserIdFromHtml(mySubsRes.html);

  if (!ojUserId) {
    const profileRes = await uvaFetch(
      `${baseUrl}/index.php?option=com_comprofiler`,
      jar,
      undefined,
      opts
    ).catch(() => null);
    if (profileRes) {
      ojUserId = extractUserIdFromHtml(profileRes.html);
    }
  }

  const uvaUid = ojUserId ?? deriveFallbackUid(cleanUser);

  return {
    jar,
    username: cleanUser,
    uvaUid,
    onlineJudgeUserId: ojUserId,
    mySubmissionsHtml: mySubsRes.html,
  };
}

export async function syncUvaDirect(params: {
  jar: UvaCookieJar;
  username: string;
  uvaUid: number;
  onlineJudgeUserId: number | null;
  pidToCanonicalProblemId: ReadonlyMap<number, string>;
  prefetchedMySubsHtml?: string;
  opts?: UvaDirectFetchOptions;
}): Promise<{
  uvaUid: number;
  submissions: UvaSubmissionRecord[];
}> {
  const baseUrl = (params.opts?.baseUrl ?? UVA_ORIGIN).replace(/\/+$/, '');
  let mySubsHtml = params.prefetchedMySubsHtml;
  if (!mySubsHtml) {
    const r = await uvaFetch(
      `${baseUrl}/index.php?option=com_onlinejudge&Itemid=9&limit=50&limitstart=0`,
      params.jar,
      undefined,
      params.opts
    );
    if (isLoggedOutHtml(r.html)) {
      throw new Error('UVa 連線工作階段已過期，請重新登入 UVa。');
    }
    mySubsHtml = r.html;
  }

  const bySid = new Map<number, UvaSubmissionRecord>();

  // 1) If we know onlinejudge userid, pull complete Solved Problems history first!
  if (params.onlineJudgeUserId) {
    const statsRes = await uvaFetch(
      `${baseUrl}/index.php?option=com_onlinejudge&Itemid=19&page=show_authorstats&userid=${params.onlineJudgeUserId}`,
      params.jar,
      undefined,
      params.opts
    ).catch(() => null);

    if (statsRes && statsRes.status === 200) {
      const solvedRecords = parseSolvedProblemsHtml(
        statsRes.html,
        params.pidToCanonicalProblemId,
        params.uvaUid
      );
      for (const rec of solvedRecords) {
        bySid.set(rec.submissionId, rec);
      }
    }
  }

  // 2) Overlay latest 50 submissions from My Submissions (Itemid=9)
  const recentRows = parseSubmissionsTableHtml(mySubsHtml);
  for (const row of recentRows) {
    if (!row.uvaPid) continue;
    bySid.set(row.submissionId, {
      submissionId: row.submissionId,
      uvaUid: params.uvaUid,
      uvaPid: row.uvaPid,
      problemId: params.pidToCanonicalProblemId.get(row.uvaPid) ?? null,
      verdictId: row.verdictId,
      runtimeMs: row.runtimeMs,
      submittedAt: row.submittedAt,
      languageId: row.languageId,
      source: 'uva-direct',
    });
  }

  const submissions = Array.from(bySid.values()).sort((a, b) => b.submissionId - a.submissionId);
  return { uvaUid: params.uvaUid, submissions };
}

export async function submitToUvaDirect(params: {
  jar: UvaCookieJar;
  uvaNumber: number;
  uvaPid: number;
  source: string;
  languageId: string;
  opts?: UvaDirectFetchOptions;
}): Promise<{
  submissionId: number;
  message: string;
}> {
  const baseUrl = (params.opts?.baseUrl ?? UVA_ORIGIN).replace(/\/+$/, '');
  const submitPageUrl = `${baseUrl}/index.php?option=com_onlinejudge&Itemid=8&page=submit_problem&problemid=${params.uvaPid}&category=0`;

  const pageRes = await uvaFetch(submitPageUrl, params.jar, undefined, params.opts);
  if (isLoggedOutHtml(pageRes.html)) {
    throw new Error('SESSION_EXPIRED');
  }

  const parsedForm = parseSubmitFormHtml(pageRes.html, baseUrl);
  const actionUrl =
    parsedForm?.actionUrl ??
    `${baseUrl}/index.php?option=com_onlinejudge&Itemid=8&page=save_submission`;

  let body: BodyInit;
  const headers: Record<string, string> = {};

  if (!parsedForm || parsedForm.isMultipart) {
    const fd = new FormData();
    if (parsedForm) {
      for (const [k, v] of Object.entries(parsedForm.hiddenFields)) {
        fd.set(k, v);
      }
    }
    fd.set('problemid', String(params.uvaPid));
    fd.set('category', parsedForm?.hiddenFields.category ?? '0');
    if (parsedForm?.hasLocalId) {
      fd.set('localid', String(params.uvaNumber));
    }
    fd.set('language', params.languageId);
    fd.set('code', params.source);
    fd.set('codeupl', new Blob([''], { type: 'application/octet-stream' }), '');
    body = fd;
  } else {
    const urlForm = new URLSearchParams();
    for (const [k, v] of Object.entries(parsedForm.hiddenFields)) {
      urlForm.set(k, v);
    }
    urlForm.set('problemid', String(params.uvaPid));
    urlForm.set('category', parsedForm.hiddenFields.category ?? '0');
    if (parsedForm.hasLocalId) {
      urlForm.set('localid', String(params.uvaNumber));
    }
    urlForm.set('language', params.languageId);
    urlForm.set('code', params.source);
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = urlForm.toString();
  }

  const submitRes = await uvaFetch(
    actionUrl,
    params.jar,
    {
      method: 'POST',
      headers,
      body,
      referer: submitPageUrl,
    },
    params.opts
  );

  // Extract Submission ID from mosmsg URL parameter or page HTML
  for (const visited of submitRes.visitedUrls) {
    try {
      const u = new URL(visited);
      const mosmsg = u.searchParams.get('mosmsg') ?? '';
      const idMatch = mosmsg.match(/ID\s+(\d+)/i);
      if (idMatch) {
        const sid = Number(idMatch[1]);
        return {
          submissionId: sid,
          message: `已成功送交至 UVa Online Judge（Submission #${sid}）`,
        };
      }
      if (mosmsg && /error|select|empty|fast|wait/i.test(mosmsg)) {
        throw new Error(`UVa 拒絕此次提交：${mosmsg}`);
      }
    } catch (e) {
      if (e instanceof Error && e.message.startsWith('UVa 拒絕')) throw e;
    }
  }

  const htmlIdMatch = submitRes.html.match(/Submission received with ID\s*(\d+)/i);
  if (htmlIdMatch) {
    const sid = Number(htmlIdMatch[1]);
    return {
      submissionId: sid,
      message: `已成功送交至 UVa Online Judge（Submission #${sid}）`,
    };
  }

  // A nearby submission can belong to an earlier attempt or another tab.
  // Only an explicit receipt from this POST establishes submission identity.
  throw new Error('送出後未取得官方 Submission ID，無法確認此次提交。請先到 UVa 的 My Submissions 核對，避免重複繳交。');
}

export async function pollDirectSubmissionVerdict(params: {
  jar: UvaCookieJar;
  sid: number;
  uvaUid: number;
  pidToCanonicalProblemId: ReadonlyMap<number, string>;
  opts?: UvaDirectFetchOptions;
}): Promise<{
  found: boolean;
  row?: ParsedDirectSubmission;
  record?: UvaSubmissionRecord;
  compileError?: string | null;
}> {
  const baseUrl = (params.opts?.baseUrl ?? UVA_ORIGIN).replace(/\/+$/, '');
  const res = await uvaFetch(
    `${baseUrl}/index.php?option=com_onlinejudge&Itemid=9&limit=30&limitstart=0`,
    params.jar,
    undefined,
    params.opts
  );
  if (isLoggedOutHtml(res.html)) {
    throw new Error('SESSION_EXPIRED');
  }

  const rows = parseSubmissionsTableHtml(res.html);
  const match = rows.find((r) => r.submissionId === params.sid);
  if (!match) {
    return { found: false };
  }

  let compileError: string | null = null;
  if (match.verdictId === 30) {
    const ceRes = await uvaFetch(
      `${baseUrl}/index.php?option=com_onlinejudge&Itemid=9&page=show_compilationerror&submission=${params.sid}`,
      params.jar,
      undefined,
      params.opts
    ).catch(() => null);
    if (ceRes && ceRes.status === 200) {
      compileError = extractCompilationErrorHtml(ceRes.html);
    }
  }

  const record: UvaSubmissionRecord = {
    submissionId: match.submissionId,
    uvaUid: params.uvaUid,
    uvaPid: match.uvaPid,
    problemId: params.pidToCanonicalProblemId.get(match.uvaPid) ?? null,
    verdictId: match.verdictId,
    runtimeMs: match.runtimeMs,
    submittedAt: match.submittedAt,
    languageId: match.languageId,
    source: 'uva-direct',
  };

  return {
    found: true,
    row: match,
    record,
    compileError,
  };
}
