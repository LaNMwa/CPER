import fs from 'node:fs/promises';
import path from 'node:path';
import { NextResponse, type NextRequest } from 'next/server';

function isLoopback(hostHeader: string | null): boolean {
  if (!hostHeader) return false;
  const hostname = hostHeader.split(':')[0]?.toLowerCase();
  return hostname === 'localhost' || hostname === '127.0.0.1';
}

function getStorePath(): string {
  if (process.env.CPER_LOCAL_STORE_PATH) {
    return path.resolve(process.env.CPER_LOCAL_STORE_PATH);
  }
  return path.join(process.cwd(), 'data', 'local', 'user_store.json');
}

export async function GET(req: NextRequest) {
  if (process.env.CPER_DISABLE_DISK_STORE === '1' || !isLoopback(req.headers.get('host'))) {
    return NextResponse.json({ enabled: false, data: null });
  }

  const filePath = getStorePath();
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return NextResponse.json({ enabled: true, data: parsed });
  } catch {
    return NextResponse.json({ enabled: true, data: null });
  }
}

export async function POST(req: NextRequest) {
  if (process.env.CPER_DISABLE_DISK_STORE === '1' || !isLoopback(req.headers.get('host'))) {
    return NextResponse.json({ enabled: false, saved: false });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  // Never persist secret fields if accidentally sent
  delete body.password;
  delete body.passwd;
  delete body.cookie;

  const filePath = getStorePath();
  const dir = path.dirname(filePath);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;

  try {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(tmpPath, JSON.stringify(body, null, 2), 'utf8');
    await fs.rename(tmpPath, filePath);
    return NextResponse.json({ enabled: true, saved: true });
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => undefined);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to write local store' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  if (process.env.CPER_DISABLE_DISK_STORE === '1' || !isLoopback(req.headers.get('host'))) {
    return NextResponse.json({ enabled: false, cleared: false });
  }

  const filePath = getStorePath();
  await fs.unlink(filePath).catch(() => undefined);
  return NextResponse.json({ enabled: true, cleared: true });
}
