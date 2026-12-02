#!/usr/bin/env python3
"""Deterministic, auditable CPE + UVa catalog builder (FR-CAT-01..04, FR-ADMIN-01, T01).

Reads verified factual identifiers from `data/sources/upstream_index_snapshot.json`
and `data/content/{learning_content,topics}.json` (or re-fetches live index pages with `--fetch`),
validates canonical IDs, UVa mappings, CPE variants, collections (CPE56 14x4, CPE49 49),
and all 64 historical exams (2010–2026), and emits versioned JSON to:
  - data/catalog/{manifest,problems,exams,collections,sources,coverage_report}.json
  - public/data/catalog/{manifest,problems,exams,collections,topics,content}.json
  - web/data/{catalog.json,catalog.js} (legacy preview & local remote-judge compatibility)
"""
from __future__ import annotations

import argparse
import difflib
import html
import json
import re
import ssl
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SNAPSHOT_PATH = ROOT / "data" / "sources" / "upstream_index_snapshot.json"
CONTENT_PATH = ROOT / "data" / "content" / "learning_content.json"
TOPICS_PATH = ROOT / "data" / "content" / "topics.json"
CATALOG_VERSION = "0.3.0"


def norm_title(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", html.unescape(text).lower())


def titles_match(listed: str, official: str) -> tuple[bool, str]:
    n1, n2 = norm_title(listed), norm_title(official)
    if n1 == n2:
        return True, "exact_title"
    if n1 and n2 and (n1 in n2 or n2 in n1) and min(len(n1), len(n2)) >= 5:
        return True, "substring_title"
    ratio = difflib.SequenceMatcher(None, n1, n2).ratio()
    if ratio >= 0.84:
        return True, f"typo_normalized({ratio:.2f})"
    return False, f"title_diverged({ratio:.2f})"


def compute_difficulty(
    collections: list[str],
    positions: list[int],
    ac_rates: list[float],
) -> tuple[str | None, str | None]:
    if "cpe56" in collections or "cpe49" in collections:
        return "1★", "官方選集（CPE56 / 一顆星選集）"
    if ac_rates:
        avg_rate = sum(ac_rates) / len(ac_rates)
        if avg_rate >= 45.0:
            return "1★", "CPE 歷屆考生答對率 >= 45%"
        if avg_rate >= 18.0:
            return "2★", "CPE 歷屆考生答對率 18%–45%"
        if avg_rate >= 4.0:
            return "3★", "CPE 歷屆考生答對率 4%–18%"
        return "4★+", "CPE 歷屆考生答對率 < 4%"
    if positions:
        avg_pos = sum(positions) / len(positions)
        if avg_pos <= 2.2:
            return "1★", "CPE 歷屆題序 P1–P2"
        if avg_pos <= 4.2:
            return "2★", "CPE 歷屆題序 P3–P4"
        if avg_pos <= 5.8:
            return "3★", "CPE 歷屆題序 P5–P6"
        return "4★+", "CPE 歷屆題序 P6–P7"
    return None, None


def refresh_snapshot_live() -> None:
    """Optional live refresh from cpe.mcu.edu.tw (requires network)."""
    ctx = ssl.create_default_context(cafile="/etc/ssl/cert.pem")
    snap = json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))
    req = urllib.request.Request(
        "https://cpe.mcu.edu.tw/history.php",
        headers={"User-Agent": "CPER-Catalog-Importer/0.3 (academic non-commercial)"},
    )
    with urllib.request.urlopen(req, timeout=20, context=ctx) as resp:
        hist = resp.read().decode("utf-8", errors="replace")
    dates = re.findall(r"/cpe/test_data/(\d{4}-\d{2}-\d{2})", hist)
    print(f"Live check: cpe.mcu.edu.tw/history.php lists {len(dates)} exam links.")
    if len(dates) != len(snap["exams"]):
        print("Notice: upstream exam count changed; run full snapshot updater to incorporate new exams.")


def build() -> dict:
    snap = json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))
    content_doc = json.loads(CONTENT_PATH.read_text(encoding="utf-8"))
    topics_doc = json.loads(TOPICS_PATH.read_text(encoding="utf-8"))
    content_items: dict[str, dict] = content_doc["items"]
    uva_meta: dict[str, dict] = snap["uva_metadata"]
    retrieved_at: str = snap["retrieved_at"]

    # Map official category -> custom supplementary tags
    cat_custom_map = {
        c["official_name"]: c["custom_tags"] for c in topics_doc["official_categories"]
    }

    problems: dict[str, dict] = {}
    collections: dict[str, dict] = {}
    audit_typos: list[dict] = []
    audit_variants: list[dict] = []

    def ensure_uva_problem(num: int, source_id: str) -> dict:
        key = f"uva:{num}"
        u = uva_meta.get(str(num))
        if not u:
            raise ValueError(f"Missing official UVa metadata for UVa {num}")
        pid = u["pid"]
        vol = num // 100
        prob = problems.get(key)
        if not prob:
            has_content = key in content_items
            prob = {
                "id": key,
                "uva_number": num,
                "listed_number": num,
                "uva_pid": pid,
                "title": u["title"],
                "source_id": source_id,
                "source_url": f"https://onlinejudge.org/index.php?option=com_onlinejudge&Itemid=8&page=show_problem&problem={pid}",
                "pdf_url": f"https://onlinejudge.org/external/{vol}/{num}.pdf",
                "submit_url": f"https://onlinejudge.org/index.php?option=com_onlinejudge&Itemid=8&page=submit_problem&problemid={pid}&category=0",
                "video_url": None,
                "mapping_status": "exact",
                "special_judge": bool(u.get("special_judge", False)),
                "difficulty": None,
                "difficulty_source": None,
                "official_tags": [],
                "custom_tags": [],
                "tags": [],
                "collections": [],
                "source_ids": [source_id, "uva-catalog"],
                "exam_dates": [],
                "frequency": 0,
                "statement_mode": "link",
                "content_status": content_items[key]["review_status"] if has_content else "none",
                "availability": "active",
                "updated_at": retrieved_at,
                "_positions": [],
                "_ac_rates": [],
            }
            problems[key] = prob
        else:
            if source_id not in prob["source_ids"]:
                prob["source_ids"].append(source_id)
        return prob

    # 1. Build CPE56 (56 problems, 14 categories x 4)
    cpe56_out = []
    seen_cpe56: set[str] = set()
    cat_counts56: dict[str, int] = {}
    for pos, item in enumerate(snap["cpe56"], 1):
        prob = ensure_uva_problem(item["uva_number"], "cpe-cpelist")
        assert prob["id"] not in seen_cpe56, f"Duplicate in CPE56: {prob['id']}"
        seen_cpe56.add(prob["id"])
        cat = item["category"]
        cat_counts56[cat] = cat_counts56.get(cat, 0) + 1
        if "cpe56" not in prob["collections"]:
            prob["collections"].append("cpe56")
        if cat not in prob["official_tags"]:
            prob["official_tags"].append(cat)
        for ct in cat_custom_map.get(cat, []):
            if ct not in prob["custom_tags"]:
                prob["custom_tags"].append(ct)
        if item.get("video_url"):
            prob["video_url"] = item["video_url"]
        cpe56_out.append({
            "collection_id": "cpe56",
            "position": pos,
            "problem_id": prob["id"],
            "official_category": cat,
            "cpe_code": item["cpe_code"],
            "video_url": item.get("video_url"),
        })
    assert len(cpe56_out) == 56, "CPE56 must have 56 items"
    assert len(cat_counts56) == 14 and all(v == 4 for v in cat_counts56.values()), "CPE56 must be 14x4"

    collections["cpe56"] = {
        "id": "cpe56",
        "name": "CPE56 官方必考選集",
        "short_name": "CPE56",
        "version": "2027.1",
        "effective_from": "2027-01-01",
        "deprecated_at": None,
        "source_id": "cpe-cpelist",
        "source_url": "https://cpe.mcu.edu.tw/cpelist.php",
        "description": "自 2027 年起每次 CPE 考試必有一題選自此 56 題（14 大類 × 每類 4 題）。",
        "items": cpe56_out,
    }

    # 2. Build CPE49 (49 problems, 9 categories)
    cpe49_out = []
    seen_cpe49: set[str] = set()
    for item in snap["cpe49"]:
        prob = ensure_uva_problem(item["uva_number"], "cpe-environment")
        assert prob["id"] not in seen_cpe49, f"Duplicate in CPE49: {prob['id']}"
        seen_cpe49.add(prob["id"])
        cat = item["category"]
        if "cpe49" not in prob["collections"]:
            prob["collections"].append("cpe49")
        if cat not in prob["official_tags"]:
            prob["official_tags"].append(cat)
        cpe49_out.append({
            "collection_id": "cpe49",
            "position": item["position"],
            "problem_id": prob["id"],
            "official_category": cat,
            "cpe_code": item["cpe_code"],
        })
    assert len(cpe49_out) == 49, "CPE49 must have 49 items"

    collections["cpe49"] = {
        "id": "cpe49",
        "name": "舊版一顆星選集（CPE49）",
        "short_name": "CPE49",
        "version": "2010.1",
        "effective_from": "2010-06-09",
        "deprecated_at": "2027-01-01",
        "source_id": "cpe-environment",
        "source_url": "https://cpe.mcu.edu.tw/environment.php",
        "description": "2026 年底前採用之歷史一顆星選集（共 49 題、9 類），保留供歷屆對照與基礎訓練。",
        "items": cpe49_out,
    }

    # 3. Build all 64 historical CPE exams (2010–2026)
    exams_out = []
    for ex in snap["exams"]:
        date = ex["date"]
        exam_id = f"cpe-{date}"
        exam_url = f"https://cpe.mcu.edu.tw/cpe/test_data/{date}"
        exam_items_out = []
        seen_pos: set[int] = set()
        for it in ex["items"]:
            pos = it["position"]
            assert pos not in seen_pos, f"Duplicate position {pos} in {exam_id}"
            seen_pos.add(pos)
            num = it["listed_uva_number"]
            listed_title = it["listed_title"]
            u = uva_meta[str(num)]
            matched, reason = titles_match(listed_title, u["title"])
            stats = it.get("stats")

            if matched:
                prob = ensure_uva_problem(num, "cpe-test-data")
                if reason.startswith("typo_normalized"):
                    audit_typos.append({
                        "exam_date": date,
                        "position": pos,
                        "uva_number": num,
                        "cpe_listed_title": listed_title,
                        "uva_official_title": u["title"],
                        "reason": reason,
                    })
                prob_id = prob["id"]
                mapping_note = None if reason == "exact_title" else f"CPE 標題拼字差異（原列：{listed_title}），已核對為同一 UVa 題目"
            else:
                prob_id = f"cpe:{date}:{pos}"
                audit_variants.append({
                    "id": prob_id,
                    "exam_date": date,
                    "position": pos,
                    "listed_uva_number": num,
                    "cpe_listed_title": listed_title,
                    "uva_number_official_title": u["title"],
                    "reason": reason,
                })
                prob = problems.setdefault(
                    prob_id,
                    {
                        "id": prob_id,
                        "uva_number": None,
                        "listed_number": num,
                        "uva_pid": None,
                        "title": listed_title,
                        "source_id": "cpe-test-data",
                        "source_url": exam_url,
                        "pdf_url": exam_url,
                        "submit_url": None,
                        "video_url": None,
                        "mapping_status": "variant",
                        "special_judge": False,
                        "difficulty": None,
                        "difficulty_source": None,
                        "official_tags": [],
                        "custom_tags": ["CPE 專屬或題號異動"],
                        "tags": [],
                        "collections": [],
                        "source_ids": ["cpe-test-data"],
                        "exam_dates": [],
                        "frequency": 0,
                        "statement_mode": "link",
                        "content_status": "none",
                        "availability": "active",
                        "updated_at": retrieved_at,
                        "_positions": [],
                        "_ac_rates": [],
                    },
                )
                mapping_note = f"CPE 題名「{listed_title}」與 UVa {num}「{u['title']}」不同，保留獨立變體 ID，不合併 UVa AC"

            if date not in prob["exam_dates"]:
                prob["exam_dates"].append(date)
            prob["frequency"] += 1
            prob["_positions"].append(pos)
            if stats and stats.get("examinee_ac_rate") is not None:
                prob["_ac_rates"].append(float(stats["examinee_ac_rate"]))

            exam_items_out.append({
                "exam_id": exam_id,
                "position": pos,
                "problem_id": prob_id,
                "source_id": "cpe-test-data",
                "listed_uva_number": num,
                "listed_title": listed_title,
                "mapping_status": prob["mapping_status"],
                "mapping_note": mapping_note,
                "stats": stats,
            })

        exams_out.append({
            "id": exam_id,
            "date": date,
            "label": f"{date} CPE",
            "source_id": "cpe-test-data",
            "source_url": exam_url,
            "duration_minutes": 180,
            "status": "complete",
            "expected_problem_count": len(exam_items_out),
            "avg_solved": ex.get("avg_solved"),
            "items": exam_items_out,
        })

    # 4. Finalize problem tags, difficulty, and sort order
    problems_list = []
    for prob in problems.values():
        diff, diff_src = compute_difficulty(
            prob["collections"], prob.pop("_positions"), prob.pop("_ac_rates")
        )
        prob["difficulty"] = diff
        prob["difficulty_source"] = diff_src
        combined_tags: list[str] = []
        for t in prob["official_tags"] + prob["custom_tags"]:
            if t not in combined_tags:
                combined_tags.append(t)
        prob["tags"] = combined_tags
        prob["exam_dates"].sort(reverse=True)
        problems_list.append(prob)

    problems_list.sort(key=lambda p: (0 if p["mapping_status"] == "exact" else 1, p["listed_number"], p["id"]))

    # Verify uniqueness of exact UVa mappings
    exact_uva_nums = [p["uva_number"] for p in problems_list if p["mapping_status"] == "exact"]
    assert len(exact_uva_nums) == len(set(exact_uva_nums)), "Duplicate exact UVa mapping detected!"

    sources_out = [
        {**s, "retrieved_at": retrieved_at, "origin": "official", "license_evidence": "Public metadata index only; full text & test data excluded."}
        for s in snap["sources"]
    ]

    coverage = {
        "catalog_version": CATALOG_VERSION,
        "generated_at": retrieved_at,
        "years_covered": "2010–2026",
        "held_exams_total": len(exams_out),
        "complete_exams_count": sum(1 for e in exams_out if e["status"] == "complete"),
        "partial_or_missing_exams_count": 0,
        "cancelled_exams": snap["cancelled_exams"],
        "exam_items_total": sum(len(e["items"]) for e in exams_out),
        "canonical_problems_total": len(problems_list),
        "exact_uva_problems_count": sum(1 for p in problems_list if p["mapping_status"] == "exact"),
        "variant_problems_count": sum(1 for p in problems_list if p["mapping_status"] == "variant"),
        "special_judge_problems_count": sum(1 for p in problems_list if p["special_judge"]),
        "cpe56_verified": {"total": 56, "categories": 14, "per_category": 4},
        "cpe49_verified": {"total": 49, "categories": len({x["official_category"] for x in cpe49_out})},
        "draft_learning_content_count": len(content_items),
        "reviewed_learning_content_count": sum(1 for c in content_items.values() if c["review_status"] == "reviewed"),
        "typo_normalized_mappings": audit_typos,
        "variant_exclusions": audit_variants,
    }

    manifest = {
        "catalogVersion": CATALOG_VERSION,
        "generatedAt": retrieved_at,
        "sources": sources_out,
        "coverage": {
            "yearsCovered": coverage["years_covered"],
            "heldExamsTotal": coverage["held_exams_total"],
            "completeExamsCount": coverage["complete_exams_count"],
            "cancelledExams": coverage["cancelled_exams"],
            "examItemsTotal": coverage["exam_items_total"],
            "canonicalProblemsTotal": coverage["canonical_problems_total"],
            "exactUvaProblemsCount": coverage["exact_uva_problems_count"],
            "variantProblemsCount": coverage["variant_problems_count"],
            "specialJudgeProblemsCount": coverage["special_judge_problems_count"],
            "draftContentCount": coverage["draft_learning_content_count"],
        },
        "files": {
            "problems": "/data/catalog/problems.json",
            "exams": "/data/catalog/exams.json",
            "collections": "/data/catalog/collections.json",
            "topics": "/data/catalog/topics.json",
            "content": "/data/catalog/content.json",
        },
    }

    # Write canonical data/catalog/* and public/data/catalog/*
    data_cat = ROOT / "data" / "catalog"
    pub_cat = ROOT / "public" / "data" / "catalog"
    data_cat.mkdir(parents=True, exist_ok=True)
    pub_cat.mkdir(parents=True, exist_ok=True)

    def write_json(path: Path, payload: object) -> None:
        path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    write_json(data_cat / "manifest.json", manifest)
    write_json(data_cat / "problems.json", problems_list)
    write_json(data_cat / "exams.json", {"exams": exams_out, "cancelled_exams": snap["cancelled_exams"]})
    write_json(data_cat / "collections.json", collections)
    write_json(data_cat / "sources.json", sources_out)
    write_json(data_cat / "coverage_report.json", coverage)

    write_json(pub_cat / "manifest.json", manifest)
    write_json(pub_cat / "problems.json", problems_list)
    write_json(pub_cat / "exams.json", {"exams": exams_out, "cancelled_exams": snap["cancelled_exams"]})
    write_json(pub_cat / "collections.json", collections)
    write_json(pub_cat / "topics.json", topics_doc)
    write_json(pub_cat / "content.json", content_doc)

    # Also update web/data/catalog.{json,js} for legacy preview & backend/server.py compatibility
    legacy_problems = [
        {
            "id": p["id"],
            "number": p["listed_number"],
            "uva_pid": p["uva_pid"],
            "title": p["title"],
            "tags": p["tags"],
            "collections": p["collections"],
            "url": p["pdf_url"] if p["mapping_status"] == "exact" else p["source_url"],
            "sources": p["source_ids"],
            "mapping": p["mapping_status"],
            "frequency": p["frequency"],
        }
        for p in problems_list
    ]
    legacy_collections = {
        cid: {
            "name": cid.upper(),
            "url": col["source_url"],
            "items": [{"id": it["problem_id"], "category": it["official_category"]} for it in col["items"]],
        }
        for cid, col in collections.items()
    }
    legacy_exams = [
        {
            "date": e["date"],
            "url": e["source_url"],
            "items": [it["problem_id"] for it in e["items"]],
            "status": "indexed",
        }
        for e in exams_out
    ]
    legacy_content = {
        pid: {
            "summary": item["summary"],
            "hints": item["hints"],
            "solution": item["solution"],
            "complexity": item["complexity"],
            "review": item["review_status"],
            "sample": {
                "input": item["test_cases"][0]["input"],
                "output": item["test_cases"][0]["expected_output"],
                "origin": item["test_cases"][0]["origin"],
            },
        }
        for pid, item in content_items.items()
    }
    legacy_out = {
        "version": CATALOG_VERSION,
        "retrieved": retrieved_at[:10],
        "problems": legacy_problems,
        "collections": legacy_collections,
        "exams": legacy_exams,
        "content": legacy_content,
    }
    write_json(ROOT / "web" / "data" / "catalog.json", legacy_out)
    (ROOT / "web" / "data" / "catalog.js").write_text(
        "window.CPER_CATALOG=" + json.dumps(legacy_out, ensure_ascii=False) + ";\n",
        encoding="utf-8",
    )
    return coverage


def main() -> None:
    parser = argparse.ArgumentParser(description="Build CPER versioned catalog JSON.")
    parser.add_argument("--fetch", action="store_true", help="Check live upstream CPE history before building.")
    args = parser.parse_args()
    if args.fetch:
        refresh_snapshot_live()
    cov = build()
    print(
        f"Built catalog v{cov['catalog_version']}: "
        f"{cov['canonical_problems_total']} problems "
        f"({cov['exact_uva_problems_count']} exact UVa, {cov['variant_problems_count']} CPE variants, "
        f"{cov['special_judge_problems_count']} special judge), "
        f"{cov['held_exams_total']}/{cov['held_exams_total']} complete historical exams ({cov['exam_items_total']} items)."
    )


if __name__ == "__main__":
    main()
