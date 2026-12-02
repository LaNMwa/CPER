import { NextResponse } from 'next/server';
import { getCatalogBundle } from '@/features/catalog/server-data';
import { syncPublicUserSubmissions } from '@/features/uva/uhunt';
import {
  createSupabaseServerClient,
  createSupabaseServiceRoleClient,
} from '@/lib/supabase/server';

const MIN_SYNC_INTERVAL_MS = 60_000;

export async function POST() {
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

  const { data: linkRow } = await supabase
    .from('uva_links')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle();

  if (!linkRow) {
    return NextResponse.json(
      { error: { code: 'NOT_LINKED', message: '請先連結公開 UVa username。' } },
      { status: 400 }
    );
  }

  if (linkRow.last_sync_at) {
    const elapsed = Date.now() - new Date(String(linkRow.last_sync_at)).getTime();
    if (elapsed < MIN_SYNC_INTERVAL_MS) {
      const retryAfter = Math.ceil((MIN_SYNC_INTERVAL_MS - elapsed) / 1000);
      return NextResponse.json(
        {
          error: {
            code: 'RATE_LIMITED',
            message: `同步節流保護中，請於 ${retryAfter} 秒後再試。`,
            retryAfter,
          },
        },
        { status: 429 }
      );
    }
  }

  const admin = createSupabaseServiceRoleClient();
  if (!admin) {
    return NextResponse.json(
      {
        error: {
          code: 'SERVICE_ROLE_MISSING',
          message: '服務端尚未配置 SUPABASE_SERVICE_ROLE_KEY（防止客戶端偽造評測紀錄之寫入保護）。',
        },
      },
      { status: 503 }
    );
  }

  const catalog = getCatalogBundle();
  const pidMap = new Map<number, string>();
  for (const p of catalog.problems) {
    if (p.mapping_status === 'exact' && p.uva_pid) {
      pidMap.set(p.uva_pid, p.id);
    }
  }

  const cursorMinSid = linkRow.cursor ? Math.max(1, Number(linkRow.cursor) - 25) : undefined;

  try {
    const synced = await syncPublicUserSubmissions({
      username: String(linkRow.username),
      existingUid: Number(linkRow.uva_uid),
      pidToCanonicalProblemId: pidMap,
      minSid: cursorMinSid,
    });

    const batch = synced.submissions.slice(0, 5000).map((s) => ({
      user_id: user.id,
      uva_uid: synced.uid,
      submission_id: s.submissionId,
      uva_pid: s.uvaPid,
      problem_id: s.problemId,
      verdict_id: s.verdictId,
      runtime_ms: s.runtimeMs,
      submitted_at: new Date(s.submittedAt).toISOString(),
      language_id: s.languageId ?? null,
      last_seen_at: new Date().toISOString(),
    }));

    if (batch.length > 0) {
      const { error: writeErr } = await admin.from('uva_submissions').upsert(batch);
      if (writeErr) {
        throw new Error('寫入評測紀錄資料表失敗');
      }
    }

    const maxSid = synced.submissions[0]?.submissionId ?? linkRow.cursor ?? null;
    await admin
      .from('uva_links')
      .update({
        last_sync_at: new Date(synced.syncedAt).toISOString(),
        cursor: maxSid,
        last_sync_status: 'ok',
      })
      .eq('user_id', user.id);

    return NextResponse.json({
      addedOrUpdated: synced.addedOrUpdated,
      lastSyncAt: new Date(synced.syncedAt).toISOString(),
      partial: synced.submissions.length > 5000,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'uHunt 同步失敗';
    await admin
      .from('uva_links')
      .update({ last_sync_status: `error: ${msg.slice(0, 120)}` })
      .eq('user_id', user.id);
    return NextResponse.json(
      { error: { code: 'UPSTREAM_UNAVAILABLE', message: msg, retryAfter: 30 } },
      { status: 502 }
    );
  }
}
