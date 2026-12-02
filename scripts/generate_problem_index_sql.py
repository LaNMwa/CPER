#!/usr/bin/env python3
"""Generate deterministic SQL upsert seed `supabase/migrations/0002_seed_problem_index.sql`
from `data/catalog/manifest.json` and `data/catalog/problems.json`.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = json.loads((ROOT / "data/catalog/manifest.json").read_text(encoding="utf-8"))
PROBLEMS = json.loads((ROOT / "data/catalog/problems.json").read_text(encoding="utf-8"))
OUT = ROOT / "supabase/migrations/0002_seed_problem_index.sql"


def sql_lit(v: object) -> str:
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, int):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


lines = [
    "-- Auto-generated canonical problem_index seed from data/catalog/problems.json",
    "insert into public.problem_index (id, uva_pid, uva_number, catalog_version, is_active) values",
]
rows = []
version = MANIFEST["catalogVersion"]
for p in PROBLEMS:
    uva_pid = p["uva_pid"] if p["mapping_status"] == "exact" else None
    uva_num = p["uva_number"] if p["mapping_status"] == "exact" else None
    rows.append(
        f"  ({sql_lit(p['id'])}, {sql_lit(uva_pid)}, {sql_lit(uva_num)}, {sql_lit(version)}, true)"
    )

lines.append(",\n".join(rows))
lines.append(
    "on conflict (id) do update set\n"
    "  uva_pid = excluded.uva_pid,\n"
    "  uva_number = excluded.uva_number,\n"
    "  catalog_version = excluded.catalog_version,\n"
    "  is_active = excluded.is_active,\n"
    "  updated_at = now();\n"
)

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text("\n".join(lines), encoding="utf-8")
print(f"Wrote {len(rows)} canonical problem_index rows to {OUT.relative_to(ROOT)}")
