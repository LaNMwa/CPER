import { createHash } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import type {
  SiteTelemetryStats,
  TelemetryApiResponse,
  TelemetryEventType,
} from '@/features/telemetry/types';

// Default public publishable endpoint for CPER anonymous aggregate telemetry.
// Protected in Postgres via non-exposed `cper_telemetry` schema, RLS, input regex checks,
// and per-visitor 60/min rate limits. Contains zero private user data.
const DEFAULT_TELEMETRY_SUPABASE_URL = 'https://smaqgtzojbuqqyjimtzy.supabase.co';
const DEFAULT_TELEMETRY_PUBLISHABLE_KEY =
  'sb_publishable_LVeNfoSXdfXHgHJ9XIVvrQ_GSOd37xw';

const VALID_EVENTS = new Set<TelemetryEventType>([
  'visit',
  'wasm_run',
  'sample_pass',
  'uva_submit',
  'uva_ac',
  'contest_start',
]);

const BOT_UA_PATTERN =
  /bot|crawler|spider|headlesschrome|playwright|puppeteer|lighthouse|vercel-screenshot|curl|wget|python-urllib|go-http-client/i;

interface LoopbackTelemetryStore {
  visitors: Map<string, { lastSessionAt: number }>;
  solves: Set<string>;
  stats: SiteTelemetryStats;
}

const globalState = globalThis as unknown as {
  __cperLoopbackTelemetry?: LoopbackTelemetryStore;
  __cperTelemetryIpBuckets?: Map<string, { count: number; resetAt: number }>;
};

function getLoopbackStore(): LoopbackTelemetryStore {
  if (!globalState.__cperLoopbackTelemetry) {
    globalState.__cperLoopbackTelemetry = {
      visitors: new Map(),
      solves: new Set(),
      stats: {
        uniqueVisitors: 0,
        activeSessions: 0,
        wasmRuns: 0,
        samplePassRuns: 0,
        uniqueSampleSolves: 0,
        uvaDirectSubmissions: 0,
        uniqueUvaAcSolves: 0,
        uniqueAssistedSolves: 0,
        contestsStarted: 0,
        updatedAt: new Date().toISOString(),
      },
    };
  }
  return globalState.__cperLoopbackTelemetry;
}

function isLoopbackHost(hostHeader: string | null): boolean {
  if (!hostHeader) return false;
  const hostname = hostHeader.split(':')[0]?.toLowerCase();
  return hostname === 'localhost' || hostname === '127.0.0.1';
}

function getTelemetryConfig(): { url: string; key: string } | null {
  if (process.env.CPER_DISABLE_TELEMETRY === 'true') return null;
  const url = (
    process.env.CPER_TELEMETRY_SUPABASE_URL || DEFAULT_TELEMETRY_SUPABASE_URL
  ).replace(/\/+$/, '');
  const key =
    process.env.CPER_TELEMETRY_PUBLISHABLE_KEY || DEFAULT_TELEMETRY_PUBLISHABLE_KEY;
  if (!url.startsWith('https://') || !key) return null;
  return { url, key };
}

function hashVisitorToken(rawToken: string): string {
  return createHash('sha256').update(`cper-anon-v1:${rawToken}`).digest('hex');
}

function checkIpRateLimit(req: NextRequest): boolean {
  if (!globalState.__cperTelemetryIpBuckets) {
    globalState.__cperTelemetryIpBuckets = new Map();
  }
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    'local';
  const now = Date.now();
  const cur = globalState.__cperTelemetryIpBuckets.get(ip);
  if (!cur || now >= cur.resetAt) {
    globalState.__cperTelemetryIpBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (cur.count >= 90) return false;
  cur.count += 1;
  return true;
}

function normalizeStats(raw: unknown): SiteTelemetryStats | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const num = (k: string) => {
    const v = Number(obj[k] ?? 0);
    return Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
  };
  return {
    uniqueVisitors: num('uniqueVisitors'),
    activeSessions: num('activeSessions'),
    wasmRuns: num('wasmRuns'),
    samplePassRuns: num('samplePassRuns'),
    uniqueSampleSolves: num('uniqueSampleSolves'),
    uvaDirectSubmissions: num('uvaDirectSubmissions'),
    uniqueUvaAcSolves: num('uniqueUvaAcSolves'),
    uniqueAssistedSolves: num('uniqueAssistedSolves'),
    contestsStarted: num('contestsStarted'),
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
  };
}

function recordLoopbackEvent(
  visitorHash: string,
  eventType: TelemetryEventType,
  problemId: string | null
): SiteTelemetryStats {
  const store = getLoopbackStore();
  const now = Date.now();
  const existing = store.visitors.get(visitorHash);
  if (!existing) {
    store.visitors.set(visitorHash, { lastSessionAt: now });
    store.stats.uniqueVisitors += 1;
    store.stats.activeSessions += 1;
  } else if (now - existing.lastSessionAt >= 30 * 60_000) {
    existing.lastSessionAt = now;
    store.stats.activeSessions += 1;
  }

  const cleanPid =
    problemId && /^[a-z0-9:_-]{3,48}$/.test(problemId) ? problemId : null;

  if (eventType === 'wasm_run') {
    store.stats.wasmRuns += 1;
  } else if (eventType === 'sample_pass') {
    store.stats.samplePassRuns += 1;
    if (cleanPid) {
      const kSample = `${visitorHash}:${cleanPid}:sample_pass`;
      if (!store.solves.has(kSample)) {
        store.solves.add(kSample);
        store.stats.uniqueSampleSolves += 1;
      }
      const kAny = `${visitorHash}:${cleanPid}:any`;
      if (!store.solves.has(kAny)) {
        store.solves.add(kAny);
        store.stats.uniqueAssistedSolves += 1;
      }
    }
  } else if (eventType === 'uva_submit') {
    store.stats.uvaDirectSubmissions += 1;
  } else if (eventType === 'uva_ac') {
    if (cleanPid) {
      const kAc = `${visitorHash}:${cleanPid}:uva_ac`;
      if (!store.solves.has(kAc)) {
        store.solves.add(kAc);
        store.stats.uniqueUvaAcSolves += 1;
      }
      const kAny = `${visitorHash}:${cleanPid}:any`;
      if (!store.solves.has(kAny)) {
        store.solves.add(kAny);
        store.stats.uniqueAssistedSolves += 1;
      }
    }
  } else if (eventType === 'contest_start') {
    store.stats.contestsStarted += 1;
  }

  store.stats.updatedAt = new Date(now).toISOString();
  return { ...store.stats };
}

async function fetchRemoteStats(cfg: {
  url: string;
  key: string;
}): Promise<SiteTelemetryStats | null> {
  const res = await fetch(`${cfg.url}/rest/v1/rpc/cper_get_site_stats`, {
    method: 'POST',
    headers: {
      apikey: cfg.key,
      'Content-Type': 'application/json',
    },
    body: '{}',
    cache: 'no-store',
    signal: AbortSignal.timeout(2500),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as unknown;
  return normalizeStats(json);
}

export async function GET(req: NextRequest): Promise<NextResponse<TelemetryApiResponse>> {
  try {
    const cfg = getTelemetryConfig();
    if (!cfg) {
      return NextResponse.json({ enabled: false, stats: null });
    }

    const useLocalSandbox =
      isLoopbackHost(req.headers.get('host')) &&
      process.env.CPER_TELEMETRY_FORCE_REMOTE !== 'true';

    if (useLocalSandbox) {
      return NextResponse.json({
        enabled: true,
        mode: 'local',
        stats: { ...getLoopbackStore().stats },
      });
    }

    const stats = await fetchRemoteStats(cfg);
    if (!stats) {
      return NextResponse.json({ enabled: false, stats: null });
    }
    return NextResponse.json({ enabled: true, mode: 'production', stats });
  } catch {
    return NextResponse.json({ enabled: false, stats: null });
  }
}

export async function POST(req: NextRequest): Promise<NextResponse<TelemetryApiResponse>> {
  try {
    const cfg = getTelemetryConfig();
    if (!cfg) {
      return NextResponse.json({ enabled: false, stats: null });
    }

    // Same-origin check when Origin header is present
    const origin = req.headers.get('origin');
    const host = req.headers.get('host');
    if (origin && host) {
      try {
        if (new URL(origin).host.toLowerCase() !== host.toLowerCase()) {
          return NextResponse.json({ enabled: false, stats: null }, { status: 403 });
        }
      } catch {
        return NextResponse.json({ enabled: false, stats: null }, { status: 400 });
      }
    }

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ enabled: false, stats: null }, { status: 400 });
    }

    const visitorId = typeof body.visitorId === 'string' ? body.visitorId.trim() : '';
    const eventType = typeof body.eventType === 'string' ? body.eventType.trim() : '';
    const problemId =
      typeof body.problemId === 'string' ? body.problemId.trim().toLowerCase() : null;

    if (
      !/^[a-zA-Z0-9_-]{16,80}$/.test(visitorId) ||
      !VALID_EVENTS.has(eventType as TelemetryEventType)
    ) {
      return NextResponse.json({ enabled: false, stats: null }, { status: 400 });
    }

    const visitorHash = hashVisitorToken(visitorId);
    const useLocalSandbox =
      isLoopbackHost(host) && process.env.CPER_TELEMETRY_FORCE_REMOTE !== 'true';

    if (useLocalSandbox) {
      const stats = recordLoopbackEvent(
        visitorHash,
        eventType as TelemetryEventType,
        problemId
      );
      return NextResponse.json({ enabled: true, mode: 'local', stats });
    }

    // Filter out bots, crawlers, and headless test automation on production so only real human visitors count
    const ua = req.headers.get('user-agent') ?? '';
    const noTrack = req.headers.get('x-cper-no-track') === '1';
    if (noTrack || !ua || BOT_UA_PATTERN.test(ua) || !checkIpRateLimit(req)) {
      const stats = await fetchRemoteStats(cfg);
      return NextResponse.json({
        enabled: Boolean(stats),
        mode: 'production',
        stats,
      });
    }

    const res = await fetch(`${cfg.url}/rest/v1/rpc/cper_record_telemetry_event`, {
      method: 'POST',
      headers: {
        apikey: cfg.key,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_visitor_hash: visitorHash,
        p_event_type: eventType,
        p_problem_id: problemId,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(2500),
    });

    if (!res.ok) {
      return NextResponse.json({ enabled: false, stats: null });
    }
    const stats = normalizeStats(await res.json());
    return NextResponse.json({
      enabled: Boolean(stats),
      mode: 'production',
      stats,
    });
  } catch {
    return NextResponse.json({ enabled: false, stats: null });
  }
}
