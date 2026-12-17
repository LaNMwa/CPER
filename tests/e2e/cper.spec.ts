import { expect, test } from '@playwright/test';

test.describe('CPER Production Build E2E Verification (T02, T04, T05, T06, T07, T09, T10, T12, T13)', () => {
  test('lazy-loads compiler: home and catalog make zero WASM requests & retain URL filters', async ({
    page,
  }) => {
    const wasmRequests: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('yowasp-clang') || req.url().endsWith('.wasm')) {
        wasmRequests.push(req.url());
      }
    });

    await page.goto('/');
    await expect(page.locator('h1')).toContainText('完整歷屆考古題');
    await expect(page.locator('main')).toContainText('v0.4.2');
    await expect(page.locator('footer')).toContainText('CPER v0.4.2');
    await expect(page.getByTestId('site-impact-banner')).toBeVisible();
    await expect(page.getByTestId('stat-unique-visitors')).toContainText('1');
    await expect(page.locator('main')).not.toContainText('登入 GitHub 即可跨裝置同步');
    await page.screenshot({ path: 'tests/home.png', fullPage: true });
    await page.screenshot({ path: 'docs/images/home.png', fullPage: false });

    await page.goto('/problems');
    await expect(page.locator('h1')).toContainText('完整題庫索引');
    await page.screenshot({ path: 'tests/catalog.png', fullPage: true });
    await page.screenshot({ path: 'docs/images/catalog.png', fullPage: false });

    // NFR-03: zero compiler assets requested on / or /problems
    expect(wasmRequests).toEqual([]);

    // Search + URL filter persistence across real page reload
    await page.getByLabel('搜尋題目').fill('10041');
    await expect(page).toHaveURL(/q=10041/);
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await expect(page.locator('tbody')).toContainText("Vito's Family");

    await page.reload();
    await expect(page.getByLabel('搜尋題目')).toHaveValue('10041');
    await expect(page.locator('tbody tr')).toHaveCount(1);

    // Collections & 64 Historical Exams check
    await page.goto('/collections/cpe56');
    await expect(page.locator('main')).toContainText('0 / 56');
    await page.goto('/exams');
    await expect(page.locator('main')).toContainText('64 場');
    await expect(page.locator('main')).toContainText('2021-05-25');
  });

  test('executes real WASM C++17 in browser Web Worker, handles TLE termination, and persists drafts across reload', async ({
    page,
  }) => {
    await page.goto('/problems/uva-100');
    await expect(page.locator('h1')).toContainText('UVa 100');
    await expect(page.locator('.monaco-editor')).toBeVisible({ timeout: 15_000 });
    // Default state: inline UVa direct login enabled + single non-duplicated official fallback button + no localhost file leak
    await expect(page.getByTestId('official-uva-submit-btn')).toHaveCount(1);
    await expect(page.getByTestId('inline-uva-login-btn')).toHaveCount(1);
    await expect(page.locator('main')).not.toContainText('user_store.json');
    await expect(page.locator('main')).not.toContainText('review_status');
    await page.screenshot({ path: 'tests/workspace.png', fullPage: true });
    await page.screenshot({ path: 'docs/images/workspace.png', fullPage: false });

    // Load CPER verified sample test case
    await page.getByRole('button', { name: '載入自製範例' }).click();
    await expect(page.locator('#workspace-stdin')).toHaveValue('1 3\n10 5\n');

    // Set C++17 solution in Monaco (via Monaco global model or fallback textarea)
    const solutionCode = `#include <bits/stdc++.h>
using namespace std;
int main() {
    long long a, b;
    while (cin >> a >> b) {
        long long lo = min(a, b), hi = max(a, b), best = 0;
        for (long long x = lo; x <= hi; ++x) {
            long long n = x, len = 1;
            while (n != 1) { n = (n & 1) ? (3 * n + 1) : (n >> 1); ++len; }
            best = max(best, len);
        }
        cout << a << " " << b << " " << best << "\\n";
    }
    return 0;
}`;

    await page.waitForTimeout(800);
    await page.evaluate((code) => {
      const m = (window as unknown as { monaco?: { editor?: { getModels: () => Array<{ setValue: (v: string) => void }> } } }).monaco;
      const models = m?.editor?.getModels?.();
      if (models && models.length > 0) {
        models[0].setValue(code);
      } else {
        const ta = document.querySelector('textarea') as HTMLTextAreaElement | null;
        if (ta) {
          ta.value = code;
          ta.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
    }, solutionCode);

    // Run real WASM C++17 compilation & execution!
    await page.getByTestId('run-cpp-btn').click();
    await expect(page.getByTestId('run-result-panel')).toContainText('本機執行狀態：OK', {
      timeout: 90_000,
    });
    await expect(page.getByTestId('sample-verdict-badge')).toHaveText('Sample Passed');
    await expect(page.getByTestId('run-stdout')).toHaveText('1 3 8\n10 5 20\n');

    // Add bookmark, Markdown note, and self-status, then verify real IndexedDB persistence on reload
    await page.getByRole('button', { name: /收藏/ }).click();
    await page.getByRole('tab', { name: '個人筆記' }).click();
    await page.locator('#personal-note-input').fill('**Collatz** 注意 `long long` 溢位');
    await page.getByLabel('本機練習狀態').selectOption('done');
    await page.waitForTimeout(700);

    await page.reload();
    await expect(page.getByRole('button', { name: /已收藏/ })).toBeVisible();
    await page.getByRole('tab', { name: '個人筆記' }).click();
    await expect(page.locator('#personal-note-input')).toHaveValue(
      '**Collatz** 注意 `long long` 溢位'
    );

    // Verify Dashboard distinguishes self-marked completion (1) from UVa AC (0)
    await page.goto('/dashboard');
    await expect(page.getByTestId('stat-uva-ac')).toHaveText('0');
    await expect(page.getByTestId('stat-local-done')).toHaveText('1');

    // Verify T06: Infinite loop (`while(1){}`) is terminated by Worker timeout (~3s) -> TLE without freezing UI
    await page.goto('/problems/uva%3A10055');
    await page.waitForTimeout(800);
    await page.evaluate(() => {
      const code = 'int main() { volatile int x = 0; while (1) { x++; } return 0; }';
      const m = (window as unknown as { monaco?: { editor?: { getModels: () => Array<{ setValue: (v: string) => void }> } } }).monaco;
      const models = m?.editor?.getModels?.();
      if (models && models.length > 0) models[0].setValue(code);
    });

    await page.getByTestId('run-cpp-btn').click();
    await expect(page.getByTestId('run-result-panel')).toContainText('本機執行狀態：TLE', {
      timeout: 25_000,
    });
    await expect(page.locator('main')).not.toContainText('正在執行自訂測資');
  });

  test('runs 180-minute mock contest, hides hints during exam, preserves timer across reload, and handles 502 & 360px mobile', async ({
    page,
  }) => {
    page.on('dialog', (d) => d.accept());

    await page.goto('/contest?exam=2026-10-06');
    await expect(page.locator('#contest-duration-input')).toHaveValue('180');
    await page.getByTestId('start-contest-btn').click();

    await expect(page.getByTestId('session-clock')).toContainText(/02:59:|03:00:/);
    await page.getByRole('link', { name: '進入作答 →' }).first().click();

    // Hints & solutions hidden during active contest; live clock visible inside workspace
    await expect(page.getByTestId('workspace-contest-clock')).toBeVisible();
    await expect(page.getByRole('tab', { name: '階段提示' })).toHaveCount(0);

    await page.reload();
    await expect(page.getByTestId('workspace-contest-clock')).toBeVisible();

    await page.getByRole('link', { name: '← 返回模擬考總覽' }).click();
    await page.getByTestId('finish-contest-btn').click();
    await expect(page.getByTestId('session-clock')).toHaveText('已結束');

    // Graceful degradation on uHunt 502 / upstream failure (T12)
    await page.route('**/api/uva/public-sync', async (route) => {
      await route.fulfill({
        status: 502,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 'UPSTREAM_UNAVAILABLE',
            message: 'uHunt 公開服務暫時無法使用（HTTP 502 Bad Gateway）',
          },
        }),
      });
    });

    await page.goto('/profile');
    await page.getByLabel('UVa 公開帳號名稱').fill('test_user');
    await page.getByTestId('uva-sync-btn').click();
    await expect(page.getByTestId('uva-sync-status')).toContainText('502');
    await expect(page.getByTestId('uva-sync-status')).toContainText('既有紀錄已完整保留');

    // Mobile 360px responsive layout without horizontal scroll (NFR-02 / T13)
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto('/problems');
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(hasOverflow).toBe(false);
  });

  test('supports in-site UVa login, one-click direct submission, live verdict polling, and UVa AC status update', async ({
    page,
  }) => {
    let pollCalls = 0;
    await page.route('**/api/uva/direct/login', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          connected: true,
          username: 'cpe_student',
          uvaUid: 98765,
          submissions: [],
          solvedCount: 0,
        }),
      });
    });

    await page.route('**/api/uva/direct/status', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          enabled: true,
          connected: pollCalls > 0,
          username: pollCalls > 0 ? 'cpe_student' : null,
          uvaUid: pollCalls > 0 ? 98765 : null,
          languages: [{ id: '5', label: 'C++11 5.3.0 (UVa 推薦 · 相容標準 C++)' }],
        }),
      });
    });

    await page.route('**/api/uva/direct/submit', async (route) => {
      pollCalls = 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          submissionId: 31408888,
          uvaUid: 98765,
          uvaPid: 36,
          username: 'cpe_student',
          message: '已成功送交至 UVa Online Judge（Submission #31408888）',
        }),
      });
    });

    await page.route('**/api/uva/direct/verdict*', async (route) => {
      pollCalls++;
      const accepted = pollCalls >= 3;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          found: true,
          row: {
            submissionId: 31408888,
            uvaPid: 36,
            uvaNumber: 100,
            problemTitle: 'The 3n + 1 problem',
            verdictText: accepted ? 'Accepted' : 'In judge queue',
            verdictId: accepted ? 90 : 20,
            isPending: !accepted,
            languageText: 'C++11',
            runtimeMs: accepted ? 10 : 0,
            submittedAt: Date.now(),
            hasCompileErrorLink: false,
          },
          record: {
            submissionId: 31408888,
            uvaUid: 98765,
            uvaPid: 36,
            problemId: 'uva:100',
            verdictId: accepted ? 90 : 20,
            runtimeMs: accepted ? 10 : 0,
            submittedAt: Date.now(),
            source: 'uva-direct',
          },
          compileError: null,
        }),
      });
    });

    await page.goto('/problems/uva%3A100');
    await expect(page.getByRole('tab', { name: /原題 PDF 站內閱讀/ })).toBeVisible();

    // Login inline inside workspace
    await page.getByPlaceholder('UVa Username 帳號').fill('cpe_student');
    await page.getByPlaceholder('UVa Password 密碼').fill('my_password');
    pollCalls = 1;
    await page.getByTestId('inline-uva-login-btn').click();

    // One-click submit to UVa & observe live verdict transition -> UVa AC!
    await expect(page.getByTestId('direct-uva-submit-btn')).toBeVisible();
    await page.getByTestId('direct-uva-submit-btn').click();

    await expect(page.getByTestId('direct-uva-verdict-box')).toContainText('Accepted', {
      timeout: 15_000,
    });
    await expect(page.locator('main')).toContainText('UVa AC');
  });
});
