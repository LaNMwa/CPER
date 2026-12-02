#!/usr/bin/env python3
"""Cross-verify all custom sample test cases in data/content/learning_content.json
using independent C++17 reference programs compiled with clang++ (T03).
Updates automated_verification timestamp/status without marking human review_status as reviewed.
"""
import json
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONTENT_PATH = ROOT / "data" / "content" / "learning_content.json"

SOLVERS: dict[str, str] = {
    "uva:100": r"""
#include <iostream>
#include <algorithm>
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
        cout << a << ' ' << b << ' ' << best << '\n';
    }
}
""",
    "uva:272": r"""
#include <iostream>
using namespace std;
int main() {
    char c; bool open = true;
    while (cin.get(c)) {
        if (c == '"') { cout << (open ? "``" : "''"); open = !open; }
        else cout << c;
    }
}
""",
    "uva:12289": r"""
#include <iostream>
#include <string>
using namespace std;
int main() {
    int t; cin >> t;
    while (t--) {
        string s; cin >> s;
        if (s.size() == 5) cout << "3\n";
        else {
            int m = (s[0] == 'o') + (s[1] == 'n') + (s[2] == 'e');
            cout << (m >= 2 ? 1 : 2) << '\n';
        }
    }
}
""",
    "uva:11650": r"""
#include <iostream>
#include <iomanip>
using namespace std;
int main() {
    int t; cin >> t;
    while (t--) {
        int h, m; char colon; cin >> h >> colon >> m;
        int total = (720 - ((h % 12) * 60 + m)) % 720;
        int rh = total / 60; if (rh == 0) rh = 12;
        int rm = total % 60;
        cout << setw(2) << setfill('0') << rh << ':' << setw(2) << setfill('0') << rm << '\n';
    }
}
""",
    "uva:12468": r"""
#include <iostream>
#include <cstdlib>
#include <algorithm>
using namespace std;
int main() {
    int a, b;
    while (cin >> a >> b && !(a == -1 && b == -1)) {
        int d = abs(a - b);
        cout << min(d, 100 - d) << '\n';
    }
}
""",
    "uva:10035": r"""
#include <iostream>
using namespace std;
int main() {
    unsigned long long a, b;
    while (cin >> a >> b && (a != 0 || b != 0)) {
        int carry = 0, cnt = 0;
        while (a > 0 || b > 0) {
            if ((a % 10) + (b % 10) + carry >= 10) { carry = 1; ++cnt; }
            else carry = 0;
            a /= 10; b /= 10;
        }
        if (cnt == 0) cout << "No carry operation.\n";
        else if (cnt == 1) cout << "1 carry operation.\n";
        else cout << cnt << " carry operations.\n";
    }
}
""",
    "uva:10699": r"""
#include <iostream>
using namespace std;
int main() {
    long long n;
    while (cin >> n && n != 0) {
        long long x = n, cnt = 0;
        for (long long d = 2; d * d <= x; ++d) {
            if (x % d == 0) {
                ++cnt;
                while (x % d == 0) x /= d;
            }
        }
        if (x > 1) ++cnt;
        cout << n << " : " << cnt << '\n';
    }
}
""",
    "uva:948": r"""
#include <iostream>
#include <vector>
using namespace std;
int main() {
    vector<long long> f = {1, 2};
    while (f.back() <= 100000000LL) f.push_back(f[f.size() - 1] + f[f.size() - 2]);
    int t; cin >> t;
    while (t--) {
        long long n; cin >> n;
        cout << n << " = ";
        long long rem = n; bool started = false;
        for (int i = (int)f.size() - 1; i >= 0; --i) {
            if (f[i] <= rem) { rem -= f[i]; cout << '1'; started = true; }
            else if (started) cout << '0';
        }
        cout << " (fib)\n";
    }
}
""",
    "uva:10189": r"""
#include <iostream>
#include <vector>
#include <string>
using namespace std;
int main() {
    int n, m, tc = 1;
    while (cin >> n >> m && (n || m)) {
        vector<string> g(n);
        for (int i = 0; i < n; ++i) cin >> g[i];
        if (tc > 1) cout << '\n';
        cout << "Field #" << tc++ << ":\n";
        for (int r = 0; r < n; ++r) {
            for (int c = 0; c < m; ++c) {
                if (g[r][c] == '*') cout << '*';
                else {
                    int cnt = 0;
                    for (int dr = -1; dr <= 1; ++dr)
                        for (int dc = -1; dc <= 1; ++dc) {
                            int nr = r + dr, nc = c + dc;
                            if (nr >= 0 && nr < n && nc >= 0 && nc < m && g[nr][nc] == '*') ++cnt;
                        }
                    cout << cnt;
                }
            }
            cout << '\n';
        }
    }
}
""",
    "uva:10018": r"""
#include <iostream>
using namespace std;
long long revNum(long long x) {
    long long r = 0;
    while (x > 0) { r = r * 10 + (x % 10); x /= 10; }
    return r;
}
int main() {
    int n; cin >> n;
    while (n--) {
        long long x; cin >> x;
        int steps = 0;
        do { x += revNum(x); ++steps; } while (x != revNum(x));
        cout << steps << ' ' << x << '\n';
    }
}
""",
    "uva:1225": r"""
#include <iostream>
using namespace std;
int main() {
    int t; cin >> t;
    while (t--) {
        int n, cnt[10] = {0}; cin >> n;
        for (int i = 1; i <= n; ++i) {
            int x = i;
            while (x > 0) { ++cnt[x % 10]; x /= 10; }
        }
        for (int d = 0; d < 10; ++d) cout << cnt[d] << (d == 9 ? '\n' : ' ');
    }
}
""",
    "uva:913": r"""
#include <iostream>
using namespace std;
int main() {
    long long n;
    while (cin >> n) {
        long long k = (n + 1) / 2;
        long long last = 2 * (k * k) - 1;
        cout << 3 * last - 6 << '\n';
    }
}
""",
    "uva:530": r"""
#include <iostream>
#include <algorithm>
using namespace std;
int main() {
    long long n, k;
    while (cin >> n >> k && (n != 0 || k != 0)) {
        k = min(k, n - k);
        long long ans = 1;
        for (long long i = 1; i <= k; ++i) ans = ans * (n - k + i) / i;
        cout << ans << '\n';
    }
}
""",
    "uva:10327": r"""
#include <iostream>
#include <vector>
using namespace std;
int main() {
    int n;
    while (cin >> n) {
        vector<int> a(n);
        for (int i = 0; i < n; ++i) cin >> a[i];
        int inv = 0;
        for (int i = 0; i < n; ++i)
            for (int j = i + 1; j < n; ++j)
                if (a[i] > a[j]) ++inv;
        cout << "Minimum exchange operations : " << inv << '\n';
    }
}
""",
    "uva:12820": r"""
#include <iostream>
#include <string>
#include <set>
#include <vector>
using namespace std;
int main() {
    int n, tc = 1;
    while (cin >> n) {
        int cool = 0;
        for (int i = 0; i < n; ++i) {
            string s; cin >> s;
            int cnt[26] = {0};
            for (char c : s) ++cnt[c - 'a'];
            vector<int> f; set<int> u;
            for (int k = 0; k < 26; ++k) if (cnt[k] > 0) { f.push_back(cnt[k]); u.insert(cnt[k]); }
            if (f.size() >= 2 && f.size() == u.size()) ++cool;
        }
        cout << "Case " << tc++ << ": " << cool << '\n';
    }
}
""",
    "uva:673": r"""
#include <iostream>
#include <string>
#include <stack>
using namespace std;
int main() {
    int n; cin >> n;
    string line; getline(cin, line);
    while (n--) {
        getline(cin, line);
        stack<char> st; bool ok = true;
        for (char c : line) {
            if (c == '(' || c == '[') st.push(c);
            else if (c == ')') { if (st.empty() || st.top() != '(') { ok = false; break; } st.pop(); }
            else if (c == ']') { if (st.empty() || st.top() != '[') { ok = false; break; } st.pop(); }
        }
        if (!st.empty()) ok = false;
        cout << (ok ? "Yes\n" : "No\n");
    }
}
""",
    "uva:10055": r"""
#include <iostream>
#include <cstdlib>
using namespace std;
int main() {
    long long a, b;
    while (cin >> a >> b) cout << llabs(a - b) << '\n';
}
""",
    "uva:10041": r"""
#include <iostream>
#include <vector>
#include <algorithm>
#include <cstdlib>
using namespace std;
int main() {
    int t; cin >> t;
    while (t--) {
        int r; cin >> r;
        vector<int> a(r);
        for (int i = 0; i < r; ++i) cin >> a[i];
        sort(a.begin(), a.end());
        int med = a[r / 2]; long long ans = 0;
        for (int x : a) ans += abs(x - med);
        cout << ans << '\n';
    }
}
""",
    "uva:10252": r"""
#include <iostream>
#include <string>
#include <algorithm>
using namespace std;
int main() {
    string a, b;
    while (getline(cin, a) && getline(cin, b)) {
        int ca[26] = {0}, cb[26] = {0};
        for (char c : a) if (c >= 'a' && c <= 'z') ++ca[c - 'a'];
        for (char c : b) if (c >= 'a' && c <= 'z') ++cb[c - 'a'];
        for (int i = 0; i < 26; ++i) cout << string(min(ca[i], cb[i]), char('a' + i));
        cout << '\n';
    }
}
""",
}

def main() -> None:
    doc = json.loads(CONTENT_PATH.read_text(encoding="utf-8"))
    items = doc["items"]
    assert set(items.keys()) == set(SOLVERS.keys()), f"Mismatch keys: {set(items.keys()) ^ set(SOLVERS.keys())}"

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        for pid, item in items.items():
            cpp_file = tmp_dir / "sol.cpp"
            bin_file = tmp_dir / "sol"
            cpp_file.write_text(SOLVERS[pid], encoding="utf-8")
            subprocess.run(
                ["/usr/bin/clang++", "-std=c++17", "-O2", "-Wall", "-Wextra", "-Werror", str(cpp_file), "-o", str(bin_file)],
                check=True,
            )
            for idx, tc in enumerate(item["test_cases"]):
                proc = subprocess.run(
                    [str(bin_file)],
                    input=tc["input"],
                    text=True,
                    capture_output=True,
                    timeout=5,
                    check=True,
                )
                if proc.stdout != tc["expected_output"]:
                    raise AssertionError(
                        f"{pid} case #{idx} failed!\nExpected:\n{tc['expected_output']!r}\nActual:\n{proc.stdout!r}"
                    )
            item["automated_verification"] = "clang++-c++17-verified"

    CONTENT_PATH.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Verified {len(items)} problems ({sum(len(v['test_cases']) for v in items.values())} custom test cases) with clang++ -std=c++17!")

if __name__ == "__main__":
    main()
