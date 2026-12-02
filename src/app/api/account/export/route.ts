import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function GET() {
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
      { error: { code: 'UNAUTHORIZED', message: '請先登入以匯出會員資料。' } },
      { status: 401 }
    );
  }

  const [profile, uvaLink, workspaces, conflicts, submissions, events, contests, contestDrafts] =
    await Promise.all([
      supabase.from('profiles').select('*').eq('user_id', user.id).maybeSingle(),
      supabase.from('uva_links').select('*').eq('user_id', user.id).maybeSingle(),
      supabase.from('workspaces').select('*').eq('user_id', user.id),
      supabase.from('workspace_conflicts').select('*').eq('user_id', user.id),
      supabase.from('uva_submissions').select('*').eq('user_id', user.id),
      supabase.from('practice_events').select('*').eq('user_id', user.id),
      supabase.from('contest_sessions').select('*').eq('user_id', user.id),
      supabase.from('contest_drafts').select('*').eq('user_id', user.id),
    ]);

  // Exclude internal auth tokens/secrets strictly (FR-ADMIN-02, T11)
  const payload = {
    exportedAt: new Date().toISOString(),
    schemaVersion: '0.3.0',
    account: {
      userId: user.id,
      email: user.email ?? null,
      createdAt: user.created_at,
    },
    profile: profile.data ?? null,
    uvaLink: uvaLink.data ?? null,
    workspaces: workspaces.data ?? [],
    workspaceConflicts: conflicts.data ?? [],
    uvaSubmissions: submissions.data ?? [],
    practiceEvents: events.data ?? [],
    contestSessions: contests.data ?? [],
    contestDrafts: contestDrafts.data ?? [],
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
