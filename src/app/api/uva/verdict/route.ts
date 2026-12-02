import { NextResponse, type NextRequest } from 'next/server';
import { lookupExactSubmissionVerdict } from '@/features/uva/uhunt';

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const uid = Number(sp.get('uid'));
  const uvaNumber = Number(sp.get('number'));
  const expectedPid = sp.get('pid') ? Number(sp.get('pid')) : null;
  const sid = Number(sp.get('sid'));

  if (
    !Number.isSafeInteger(uid) ||
    uid <= 0 ||
    !Number.isSafeInteger(uvaNumber) ||
    uvaNumber <= 0 ||
    !Number.isSafeInteger(sid) ||
    sid <= 0
  ) {
    return NextResponse.json(
      { error: { code: 'VALIDATION_ERROR', message: '無效的 UID、題號或 Submission ID。' } },
      { status: 400 }
    );
  }

  try {
    const result = await lookupExactSubmissionVerdict({
      uid,
      uvaNumber,
      expectedUvaPid: expectedPid,
      sid,
    });
    return NextResponse.json({ result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'uHunt 查詢失敗';
    return NextResponse.json(
      { error: { code: 'UPSTREAM_UNAVAILABLE', message: msg } },
      { status: 502 }
    );
  }
}
