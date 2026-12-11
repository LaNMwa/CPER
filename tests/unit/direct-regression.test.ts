import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { submitToUvaDirect, uvaFetch, UvaCookieJar } from '@/features/uva/direct-client';
import { getSessionEncryptionKey } from '@/features/uva/session-key';
import { GET, POST } from '@/app/api/uva/direct/[...action]/route';

afterEach(() => vi.unstubAllEnvs());

describe('Direct submission identity and HTTP regressions', () => {
  it('never reports an earlier same-problem submission as the current attempt', async () => {
    const date = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const recent = `<table><tr><td>31409999</td><td><a href="?problem=36">100</a></td><td>Title</td><td>Accepted</td><td>C++11</td><td>0.020</td><td>${date}</td></tr></table>`;
    const fetcher = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('submit_problem')) {
        return new Response('<form action="/index.php?page=save_submission" method="post"><textarea name="code"></textarea></form>');
      }
      return new Response(recent);
    });
    await expect(submitToUvaDirect({
      jar: new UvaCookieJar(), uvaNumber: 100, uvaPid: 36,
      source: 'int main(){}', languageId: '5', opts: { fetcher },
    })).rejects.toThrow('無法確認此次提交');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('rejects cross-origin redirects before forwarding a cookie or password', async () => {
    const jar = UvaCookieJar.fromRecord({ session: 'fixture' });
    const fetcher = vi.fn(async () => new Response(null, {
      status: 307, headers: { location: 'https://unexpected.invalid/login' },
    }));
    await expect(uvaFetch('https://onlinejudge.org/login', jar, {
      method: 'POST', body: 'passwd=fixture',
    }, { fetcher })).rejects.toThrow('跨站');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('preserves POST body and content type on same-origin 307 redirects', async () => {
    const fetcher = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response('OK'));
    fetcher.mockResolvedValueOnce(new Response(null, { status: 307, headers: { location: '/next' } }));
    await uvaFetch('https://onlinejudge.org/login', new UvaCookieJar(), {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'code=fixture',
    }, { fetcher });
    expect(fetcher.mock.calls[1][1]).toMatchObject({
      method: 'POST', body: 'code=fixture', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
  });

  it('does not parse a failed upstream response as a successful submission', async () => {
    await expect(uvaFetch('https://onlinejudge.org/index.php', new UvaCookieJar(), undefined, {
      fetcher: async () => new Response('Submission received with ID 123', { status: 502 }),
    })).rejects.toThrow('HTTP 502');
  });
});

describe('Stable session keys and route validation', () => {
  it('requires a stable public secret and rejects a short configured value', () => {
    expect(() => getSessionEncryptionKey({})).toThrow('CPER_SESSION_SECRET');
    expect(() => getSessionEncryptionKey({ configuredSecret: 'short' })).toThrow('32');
  });

  it('derives the same key across configurations and handles secret rotation', () => {
    const first = getSessionEncryptionKey({ configuredSecret: 'a'.repeat(64) });
    expect(getSessionEncryptionKey({ configuredSecret: 'b'.repeat(64) })).not.toEqual(first);
    expect(getSessionEncryptionKey({ configuredSecret: 'a'.repeat(64) })).toEqual(first);
  });

  it('persists a local key and rejects corruption without overwriting it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cper-key-'));
    const file = join(dir, '.session_secret');
    try {
      const first = getSessionEncryptionKey({ localSecretPath: file });
      expect(getSessionEncryptionKey({ localSecretPath: file })).toEqual(first);
      writeFileSync(file, 'z'.repeat(64));
      expect(() => getSessionEncryptionKey({ localSecretPath: file })).toThrow('格式錯誤');
      expect(readFileSync(file, 'utf8')).toBe('z'.repeat(64));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('enables direct UVa by default when CPER_SESSION_SECRET is set and supports explicit CPER_DISABLE_DIRECT_UVA=true opt-out', async () => {
    vi.stubEnv('CPER_SESSION_SECRET', 'a'.repeat(64));
    const reqEnabled = new NextRequest('https://cper.example/api/uva/direct/status', { headers: { host: 'cper.example' } });
    const resEnabled = await GET(reqEnabled, { params: Promise.resolve({ action: ['status'] }) });
    expect(await resEnabled.json()).toMatchObject({ enabled: true, connected: false });

    vi.stubEnv('CPER_DISABLE_DIRECT_UVA', 'true');
    const reqDisabled = new NextRequest('https://cper.example/api/uva/direct/status', { headers: { host: 'cper.example' } });
    const resDisabled = await GET(reqDisabled, { params: Promise.resolve({ action: ['status'] }) });
    expect(await resDisabled.json()).toMatchObject({ enabled: false, connected: false });
  });

  it('returns a visible disabled status on public deployment without a secret', async () => {
    vi.stubEnv('CPER_SESSION_SECRET', '');
    vi.stubEnv('CPER_DISABLE_DIRECT_UVA', 'false');
    const req = new NextRequest('https://cper.example/api/uva/direct/status', { headers: { host: 'cper.example' } });
    const response = await GET(req, { params: Promise.resolve({ action: ['status'] }) });
    expect(await response.json()).toMatchObject({ enabled: false, connected: false, reason: expect.stringContaining('CPER_SESSION_SECRET') });
  });

  it.each(['null', '[]', 'invalid'])('rejects malformed request %s without a server error', async (body) => {
    vi.stubEnv('CPER_SESSION_SECRET', 'a'.repeat(64));
    vi.stubEnv('CPER_DISABLE_DIRECT_UVA', 'false');
    const req = new NextRequest('https://cper.example/api/uva/direct/login', {
      method: 'POST', headers: { host: 'cper.example', origin: 'https://cper.example', 'content-type': 'application/json' }, body,
    });
    const response = await POST(req, { params: Promise.resolve({ action: ['login'] }) });
    expect(response.status).toBe(400);
  });
});
