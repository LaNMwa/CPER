import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getCatalogBundle } from '@/features/catalog/server-data';
import { syncPublicUserSubmissions } from '@/features/uva/uhunt';

const PublicSyncSchema = z.object({
  username: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_.-]+$/),
  minSid: z.number().int().positive().optional(),
});

// Simple per-username in-memory backoff map for public read-only proxy
const recentLookups = new Map<string, number>();

export async function POST(req: NextRequest) {
  const parsed = PublicSyncSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: 'VALIDATION_ERROR', message: '請輸入合法的 UVa username。' } },
      { status: 400 }
    );
  }

  const key = parsed.data.username.toLowerCase();
  const prevAt = recentLookups.get(key) ?? 0;
  if (Date.now() - prevAt < 10_000) {
    return NextResponse.json(
      { error: { code: 'RATE_LIMITED', message: '查詢過於頻繁，請稍候 10 秒再試。', retryAfter: 10 } },
      { status: 429 }
    );
  }
  recentLookups.set(key, Date.now());
  if (recentLookups.size > 500) {
    const oldest = recentLookups.keys().next().value;
    if (oldest) recentLookups.delete(oldest);
  }

  const catalog = getCatalogBundle();
  const pidMap = new Map<number, string>();
  for (const p of catalog.problems) {
    if (p.mapping_status === 'exact' && p.uva_pid) {
      pidMap.set(p.uva_pid, p.id);
    }
  }

  try {
    const result = await syncPublicUserSubmissions({
      username: parsed.data.username,
      pidToCanonicalProblemId: pidMap,
      minSid: parsed.data.minSid,
    });
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'uHunt 查詢失敗';
    const isNotFound = msg.includes('找不到');
    return NextResponse.json(
      {
        error: {
          code: isNotFound ? 'NOT_FOUND' : 'UPSTREAM_UNAVAILABLE',
          message: msg,
        },
      },
      { status: isNotFound ? 404 : 502 }
    );
  }
}
