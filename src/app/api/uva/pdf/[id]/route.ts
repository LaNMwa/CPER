import { NextResponse, type NextRequest } from 'next/server';
import { getCatalogBundle } from '@/features/catalog/server-data';
import { fromProblemSlug } from '@/lib/paths';

const pdfMemoryCache = new Map<string, { bytes: Uint8Array; cachedAt: number }>();
const MAX_CACHE_ITEMS = 40;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const canonicalId = fromProblemSlug(id);
  const problem = getCatalogBundle().problems.find((p) => p.id === canonicalId);

  if (!problem || problem.mapping_status !== 'exact' || !problem.pdf_url) {
    return NextResponse.json(
      { error: '此題無對應之公開 UVa PDF 題目檔。' },
      { status: 404 }
    );
  }

  if (!problem.pdf_url.startsWith('https://onlinejudge.org/external/')) {
    return NextResponse.json({ error: 'Invalid upstream PDF URL' }, { status: 400 });
  }

  const cached = pdfMemoryCache.get(problem.id);
  if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
    return new NextResponse(Buffer.from(cached.bytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="uva-${problem.uva_number}.pdf"`,
        'Cache-Control': 'public, max-age=86400',
        'X-Frame-Options': 'SAMEORIGIN',
      },
    });
  }

  try {
    const upstream = await fetch(problem.pdf_url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(15_000),
    });

    if (!upstream.ok) {
      return NextResponse.json(
        { error: `UVa 題目 PDF 暫時無法讀取（HTTP ${upstream.status}）` },
        { status: 502 }
      );
    }

    const buf = new Uint8Array(await upstream.arrayBuffer());
    if (pdfMemoryCache.size >= MAX_CACHE_ITEMS) {
      const oldestKey = pdfMemoryCache.keys().next().value;
      if (oldestKey) pdfMemoryCache.delete(oldestKey);
    }
    pdfMemoryCache.set(problem.id, { bytes: buf, cachedAt: Date.now() });

    return new NextResponse(Buffer.from(buf), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="uva-${problem.uva_number}.pdf"`,
        'Cache-Control': 'public, max-age=86400',
        'X-Frame-Options': 'SAMEORIGIN',
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: `無法連線至 onlinejudge.org 載入 PDF：${
          err instanceof Error ? err.message : '網路逾時'
        }`,
      },
      { status: 502 }
    );
  }
}
