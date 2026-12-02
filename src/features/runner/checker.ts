import type { CheckerMode, SampleCheckResult } from './types';

export function normalizeCrlf(text: string): string {
  return text.replace(/\r\n/g, '\n');
}

function stripTrailingWhitespacePerLine(text: string): string {
  return normalizeCrlf(text)
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n+$/g, '\n');
}

/**
 * Compare program stdout against expected sample output (FR-RUN-02).
 * - Default ('exact'): normalizes CRLF -> LF only; preserves all other spaces/newlines.
 * - Special judge problems never claim exact pass/fail.
 * - Never labels results as UVa Accepted / AC.
 */
export function compareSampleOutput(params: {
  actual: string;
  expected: string;
  checker?: CheckerMode;
  specialJudge?: boolean;
}): SampleCheckResult {
  const mode = params.checker ?? 'exact';
  const normalizedActual =
    mode === 'ignore_trailing_ws'
      ? stripTrailingWhitespacePerLine(params.actual)
      : normalizeCrlf(params.actual);
  const normalizedExpected =
    mode === 'ignore_trailing_ws'
      ? stripTrailingWhitespacePerLine(params.expected)
      : normalizeCrlf(params.expected);

  if (params.specialJudge) {
    const exactMatch = normalizedActual === normalizedExpected;
    return {
      verdict: 'Special Judge',
      passed: null,
      normalizedActual,
      normalizedExpected,
      note: exactMatch
        ? '此題於 UVa 為 Special Judge（多解或浮點誤差評判）；目前輸出與範例完全一致，但本機不宣稱精確判定。'
        : '此題於 UVa 為 Special Judge（允許多種合法輸出或誤差）；與單一範例不同不代表錯誤，請人工核對題意並以 UVa 評測為準。',
    };
  }

  const passed = normalizedActual === normalizedExpected;
  return {
    verdict: passed ? 'Sample Passed' : 'Sample Failed',
    passed,
    normalizedActual,
    normalizedExpected,
    note: passed
      ? '本機測資比對一致（僅正規化 CRLF，不代表 UVa 正式 AC）。'
      : '輸出與預期不一致（預設嚴格保留空白與結尾換行，僅正規化 CRLF）。',
  };
}
