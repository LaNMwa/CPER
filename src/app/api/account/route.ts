import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  createSupabaseServerClient,
  createSupabaseServiceRoleClient,
} from '@/lib/supabase/server';

const DeleteAccountSchema = z.object({
  confirm: z.literal('DELETE_MY_ACCOUNT'),
});

export async function DELETE(req: NextRequest) {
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
      { error: { code: 'UNAUTHORIZED', message: '請先重新登入以驗證本人身分。' } },
      { status: 401 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: { code: 'BAD_JSON', message: '缺少二次確認字串。' } },
      { status: 400 }
    );
  }

  if (!DeleteAccountSchema.safeParse(rawBody).success) {
    return NextResponse.json(
      { error: { code: 'CONFIRMATION_REQUIRED', message: '請輸入正確的 DELETE_MY_ACCOUNT 確認字串。' } },
      { status: 400 }
    );
  }

  const admin = createSupabaseServiceRoleClient();
  if (admin) {
    // Deletes auth.users record and cascades to all private tables via ON DELETE CASCADE
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) {
      return NextResponse.json(
        { error: { code: 'DELETE_FAILED', message: '刪除雲端帳號失敗，請稍後重試。' } },
        { status: 500 }
      );
    }
    await supabase.auth.signOut().catch(() => undefined);
    return NextResponse.json({ ok: true });
  }

  // Fallback if SUPABASE_SERVICE_ROLE_KEY is not configured: purge all user-owned public.* rows via RLS
  await Promise.all([
    supabase.from('contest_drafts').delete().eq('user_id', user.id),
    supabase.from('contest_sessions').delete().eq('user_id', user.id),
    supabase.from('practice_events').delete().eq('user_id', user.id),
    supabase.from('uva_submissions').delete().eq('user_id', user.id),
    supabase.from('uva_links').delete().eq('user_id', user.id),
    supabase.from('workspace_conflicts').delete().eq('user_id', user.id),
    supabase.from('workspaces').delete().eq('user_id', user.id),
    supabase.from('profiles').delete().eq('user_id', user.id),
  ]);
  await supabase.auth.signOut().catch(() => undefined);

  return NextResponse.json({
    ok: true,
    note: '已清除所有會員私有資料表；若需一併移除 OAuth 認證紀錄請設定服務端 SUPABASE_SERVICE_ROLE_KEY。',
  });
}
