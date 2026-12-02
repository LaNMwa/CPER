import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getCatalogBundle } from '@/features/catalog/server-data';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const SaveWorkspaceSchema = z.object({
  problemId: z.string().min(1).max(64),
  source: z.string().max(65_536).optional(),
  language: z.literal('cpp17').default('cpp17'),
  note: z.string().max(32_768).optional(),
  isBookmarked: z.boolean().optional(),
  selfStatus: z.enum(['new', 'doing', 'done']).optional(),
  baseRevision: z.number().int().min(0),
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

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: { code: 'BAD_JSON', message: '無效的 JSON 請求內容。' } },
      { status: 400 }
    );
  }

  const parsed = SaveWorkspaceSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: 'VALIDATION_ERROR', message: '欄位長度或型別不合規。' } },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const catalog = getCatalogBundle();
  if (!catalog.problems.some((p) => p.id === input.problemId)) {
    return NextResponse.json(
      { error: { code: 'NOT_FOUND', message: '未知的題目 ID。' } },
      { status: 404 }
    );
  }

  const { data: existing, error: fetchErr } = await supabase
    .from('workspaces')
    .select('*')
    .eq('user_id', user.id)
    .eq('problem_id', input.problemId)
    .maybeSingle();

  if (fetchErr) {
    return NextResponse.json(
      { error: { code: 'DB_ERROR', message: '讀取雲端工作區失敗。' } },
      { status: 500 }
    );
  }

  // Revision CAS conflict check (FR-SYNC-01): preserve both copies without silent overwrite
  if (existing && Number(existing.revision) !== input.baseRevision) {
    const contentDiffers =
      (input.source !== undefined && input.source !== existing.source) ||
      (input.note !== undefined && input.note !== existing.note);

    if (contentDiffers) {
      await supabase.from('workspace_conflicts').insert({
        user_id: user.id,
        problem_id: input.problemId,
        base_revision: input.baseRevision,
        source: input.source ?? String(existing.source ?? ''),
        note: input.note ?? String(existing.note ?? ''),
      });

      return NextResponse.json(
        {
          error: {
            code: 'REVISION_CONFLICT',
            message: '雲端已有較新版本，已同時保存兩份草稿供人工確認。',
          },
          current: {
            source: existing.source,
            note: existing.note,
            isBookmarked: existing.is_bookmarked,
            selfStatus: existing.self_status,
            revision: existing.revision,
          },
        },
        { status: 409 }
      );
    }
  }

  const nextRevision = existing ? Number(existing.revision) + 1 : 1;
  const { error: upsertErr } = await supabase.from('workspaces').upsert({
    user_id: user.id,
    problem_id: input.problemId,
    source: input.source ?? String(existing?.source ?? ''),
    language: 'cpp17',
    note: input.note ?? String(existing?.note ?? ''),
    is_bookmarked: input.isBookmarked ?? Boolean(existing?.is_bookmarked),
    self_status: input.selfStatus ?? String(existing?.self_status ?? 'new'),
    revision: nextRevision,
    updated_at: new Date().toISOString(),
  });

  if (upsertErr) {
    return NextResponse.json(
      { error: { code: 'DB_WRITE_ERROR', message: '寫入雲端工作區失敗。' } },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, revision: nextRevision });
}
