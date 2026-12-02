import { beforeAll, describe, expect, it } from 'vitest';
import { compareSampleOutput } from '@/features/runner/checker';
import {
  compileAndRunWithYoWasp,
  type YoWaspClangModule,
} from '@/features/runner/compiler-core';

let clangMod: YoWaspClangModule;

beforeAll(async () => {
  clangMod = (await import('@yowasp/clang')) as unknown as YoWaspClangModule;
});

describe('WASM C++17 Compiler & WASI Sandbox (T05, T06)', () => {
  it('compiles and runs iostream EOF, getline, STL vector/map/sort, 64-bit, and DP', async () => {
    const source = `
#include <iostream>
#include <string>
#include <vector>
#include <map>
#include <algorithm>
using namespace std;

int main() {
    string title;
    getline(cin, title);
    int n, cap;
    cin >> n >> cap;
    vector<long long> dp(cap + 1, 0);
    map<string, long long> seen;
    for (int i = 0; i < n; ++i) {
        string name;
        int w;
        long long v;
        cin >> name >> w >> v;
        seen[name] = v;
        for (int c = cap; c >= w; --c) {
            dp[c] = max(dp[c], dp[c - w] + v);
        }
    }
    long long extra = 0, x;
    while (cin >> x) extra += x;
    cout << title << " | best=" << dp[cap] << " | items=" << seen.size() << " | extra64=" << extra << "\\n";
    return 0;
}
`;
    const stdin = 'CPE Knapsack\n3 5\nA 2 3000000000\nB 3 4000000000\nC 4 5000000000\n10000000000 25\n';
    const res = await compileAndRunWithYoWasp({
      clangModule: clangMod,
      request: { source, stdin },
      environmentLabel: 'Vitest Node WASI',
    });

    expect(res.status).toBe('OK');
    expect(res.stdout).toBe('CPE Knapsack | best=7000000000 | items=3 | extra64=10000000025\n');
  });

  it('supports GNU <bits/stdc++.h> via virtual -isystem without mutating source line numbers', async () => {
    const source = `#include <bits/stdc++.h>
using namespace std;
int main() {
    vector<int> v = {9, 3, 6};
    sort(v.begin(), v.end());
    cout << v[0] << "," << gcd(v[1], v[2]) << "\\n";
    return 0;
}
`;
    const res = await compileAndRunWithYoWasp({
      clangModule: clangMod,
      request: { source, stdin: '' },
      environmentLabel: 'Vitest Node WASI',
    });

    expect(res.status).toBe('OK');
    expect(res.stdout).toBe('3,3\n');
  });

  it('reports Compile Error (CE) with exact line numbers', async () => {
    const source = `#include <iostream>
int main() {
    undeclared_identifier = 42;
    return 0;
}
`;
    const res = await compileAndRunWithYoWasp({
      clangModule: clangMod,
      request: { source, stdin: '' },
      environmentLabel: 'Vitest Node WASI',
    });

    expect(res.status).toBe('CE');
    expect(res.compileOutput).toContain('main.cpp:3:');
    expect(res.compileOutput).toContain('undeclared_identifier');
  });

  it('classifies Runtime Error (RE) on trap / abort without memory exhaustion', async () => {
    const source = `#include <cstdlib>
int main() {
    std::abort();
}
`;
    const res = await compileAndRunWithYoWasp({
      clangModule: clangMod,
      request: { source, stdin: '' },
      environmentLabel: 'Vitest Node WASI',
    });

    expect(res.status).toBe('RE');
  });

  it('enforces 64 KiB stdout flood limit (OUTPUT_LIMIT)', async () => {
    const source = `#include <iostream>
#include <string>
int main() {
    std::string chunk(1024, 'X');
    for (int i = 0; i < 200; ++i) {
        std::cout << chunk;
    }
    return 0;
}
`;
    const res = await compileAndRunWithYoWasp({
      clangModule: clangMod,
      request: { source, stdin: '' },
      environmentLabel: 'Vitest Node WASI',
    });

    expect(res.status).toBe('OUTPUT_LIMIT');
    expect(res.stdout.length).toBeLessThanOrEqual(65_536);
    expect(res.stderr).toContain('超過本機輸出上限');
  });

  it('enforces 128 MiB WASM memory limit (MEMORY_LIMIT) and blocks host file opening', async () => {
    const memSource = `#include <vector>
#include <iostream>
int main() {
    size_t mb = 0;
    std::cin >> mb;
    std::vector<char> huge(mb * 1024 * 1024, 7);
    volatile char* sink = huge.data();
    sink[mb * 1024 * 1024 - 1] = 3;
    std::cout << (int)sink[0] + (int)sink[mb * 1024 * 1024 - 1] << "\\n";
    return 0;
}
`;
    const memRes = await compileAndRunWithYoWasp({
      clangModule: clangMod,
      request: { source: memSource, stdin: '180\n' },
      environmentLabel: 'Vitest Node WASI',
    });
    expect(memRes.status).toBe('MEMORY_LIMIT');

    const fsSource = `#include <cstdio>
#include <iostream>
int main() {
    FILE* fp = fopen("/etc/passwd", "r");
    std::cout << (fp == nullptr ? "BLOCKED" : "OPENED") << "\\n";
    return 0;
}
`;
    const fsRes = await compileAndRunWithYoWasp({
      clangModule: clangMod,
      request: { source: fsSource, stdin: '' },
      environmentLabel: 'Vitest Node WASI',
    });
    expect(fsRes.status).toBe('OK');
    expect(fsRes.stdout).toBe('BLOCKED\n');
  });

  it('normalizes CRLF only by default and never claims exact pass on Special Judge (FR-RUN-02)', () => {
    expect(
      compareSampleOutput({ actual: '1 3 8\r\n', expected: '1 3 8\n' }).verdict
    ).toBe('Sample Passed');

    expect(
      compareSampleOutput({ actual: '1 3 8 \n', expected: '1 3 8\n' }).verdict
    ).toBe('Sample Failed');

    expect(
      compareSampleOutput({
        actual: '1 3 8 \n',
        expected: '1 3 8\n',
        checker: 'ignore_trailing_ws',
      }).verdict
    ).toBe('Sample Passed');

    const spj = compareSampleOutput({
      actual: '0.3333333\n',
      expected: '0.333333\n',
      specialJudge: true,
    });
    expect(spj.verdict).toBe('Special Judge');
    expect(spj.passed).toBeNull();
  });
});
