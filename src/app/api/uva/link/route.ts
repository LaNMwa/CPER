import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { resolveUvaUsernameToUid } from '@/features/uva/uhunt';
import {
  createSupabaseServerClient,
  createSupabaseServiceRoleClient,
} from '@/lib/supabase/server';

const LinkSchema = z.object({
  username: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_.-]+$/),
});

export async function POST(req: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { error: { code: 'UNCONFIGURED', message: 'Supabase 尚未設定。' } },
      { status: 503 }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { error: { code: 'UNAUTHORIZED', message: '請先登入會員帳號。' } },
      { status: 401 }
    );
  }

  const parsed = LinkSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: 'VALIDATION_ERROR', message: '無效的 UVa username 格式。' } },
      { status: 400 }
    );
  }

  let uid: number;
  try {
    uid = await resolveUvaUsernameToUid(parsed.data.username);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '查詢 uHunt 失敗';
    const isUpstream = msg.includes('502') || msg.includes('503') || msg.includes('無法連線');
    return NextResponse.json(
      { error: { code: isUpstream ? 'UPSTREAM_UNAVAILABLE' : 'NOT_FOUND', message: msg } },
      { status: isUpstream ? 502 : 404 }
    );
  }

  const admin = createSupabaseServiceRoleClient() ?? supabase;

  // Check if switching UID; isolate/purge prior UID's submissions to prevent mixing AC (FR-UVA-03)
  const { data: prev } = await supabase
    .from('uva_links')
    .select('uva_uid')
    .eq('user_id', user.id)
    .maybeSingle();

  if (prev && Number(prev.uva_uid) !== uid) {
    await supabase.from('uva_submissions').delete().eq('user_id', user.id);
  }

  const { error: upsertErr } = await admin.from('uva_links').upsert({
    user_id: user.id,
    uva_uid: uid,
    username: parsed.data.username,
    linked_at: new Date().toISOString(),
    last_sync_status: 'linked',
  });

  if (upsertErr) {
    return NextResponse.json(
      { error: { code: 'DB_ERROR', message: '儲存 UVa 連結設定失敗（請確認已設定服務端權限）。' } },
      { status: 500 }
    );
  }

  return NextResponse.json({
    uid,
    username: parsed.data.username,
    ownershipVerified: false,
  });
}

export async function DELETE() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { error: { code: 'UNCONFIGURED', message: 'Supabase 尚未設定。' } },
      { status: 503 }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { error: { code: 'UNAUTHORIZED', message: '請先登入。' } },
      { status: 401 }
    );
  }

  await Promise.all([
    supabase.from('uva_submissions').delete().eq('user_id', user.id),
    supabase.from('uva_links').delete().eq('user_id', user.id),
  ]);

  return NextResponse.json({ ok: true });
}
