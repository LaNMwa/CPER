import type { CollectionRecord, ProblemRecord } from '@/features/catalog/types';
import type { PartitionData } from '@/lib/storage/idb';

export interface RecommendedProblem {
  problem: ProblemRecord;
  reason: string;
  priorityScore: number;
  category: string;
}

/**
 * Explainable, deterministic problem recommendation engine (FR-LEARN-03, T09).
 * Uses:
 *  1) Unresolved UVa non-AC attempts (WA/TLE/RE/CE) -> highest priority ("近期提交未通過")
 *  2) Bookmarked un-AC problems ("已收藏待完成")
 *  3) Official CPE56 category coverage gaps ("補強 CPE56 尚未覆蓋類別：...")
 *  4) High historical CPE exam frequency unpracticed problems
 * Note: Never claims to predict exam scores.
 */
export function buildRecommendations(params: {
  problems: readonly ProblemRecord[];
  cpe56: CollectionRecord;
  partition: PartitionData;
  acProblemIds: ReadonlySet<string>;
  goal: 1 | 3 | 5;
}): RecommendedProblem[] {
  const { problems, cpe56, partition, acProblemIds, goal } = params;
  const byId = new Map(problems.map((p) => [p.id, p]));

  // Identify problems with failed UVa submissions (verdict != 90 and not AC)
  const failedProblemIds = new Set<string>();
  for (const sub of partition.uvaSubmissions) {
    if (sub.problemId && !acProblemIds.has(sub.problemId) && sub.verdictId !== 90 && sub.verdictId !== 20) {
      failedProblemIds.add(sub.problemId);
    }
  }

  // Count AC coverage per official CPE56 category
  const categoryAcCount = new Map<string, number>();
  const problemOfficialCat = new Map<string, string>();
  for (const item of cpe56.items) {
    problemOfficialCat.set(item.problem_id, item.official_category);
    if (!categoryAcCount.has(item.official_category)) {
      categoryAcCount.set(item.official_category, 0);
    }
    if (acProblemIds.has(item.problem_id)) {
      categoryAcCount.set(
        item.official_category,
        (categoryAcCount.get(item.official_category) ?? 0) + 1
      );
    }
  }

  const candidates: RecommendedProblem[] = [];

  for (const p of problems) {
    if (p.mapping_status === 'variant') continue;
    if (acProblemIds.has(p.id)) continue;

    const ws = partition.workspaces[p.id];
    const selfDone = ws?.selfStatus === 'done';
    const isBookmarked = Boolean(ws?.isBookmarked);
    const hasFailedUva = failedProblemIds.has(p.id);
    const officialCat = problemOfficialCat.get(p.id);
    const catSolved = officialCat !== undefined ? (categoryAcCount.get(officialCat) ?? 0) : null;

    // For goal=1 focus on 1-star / CPE56; for goal=3 include 2-star; for goal=5 include 3-star+
    const maxRecommendedStars = goal === 1 ? 1 : goal === 3 ? 2 : 4;
    const starNum =
      p.difficulty === '1★' ? 1 : p.difficulty === '2★' ? 2 : p.difficulty === '3★' ? 3 : 4;

    if (!hasFailedUva && !isBookmarked && starNum > maxRecommendedStars) {
      continue;
    }

    let score = 0;
    let reason = '';

    if (hasFailedUva) {
      score += 1000;
      reason = '曾於 UVa 提交但尚未 AC（錯題優先複習）';
    } else if (isBookmarked && !selfDone) {
      score += 800;
      reason = '已加入個人收藏且尚未完成';
    } else if (officialCat !== undefined && catSolved === 0 && !selfDone) {
      score += 650;
      reason = `補強 CPE56 零進度題型：「${officialCat}」（0 / 4 AC）`;
    } else if (officialCat !== undefined && !selfDone) {
      score += 500 - (catSolved ?? 0) * 50;
      reason = `推進 CPE56 必考題單：「${officialCat}」（${catSolved} / 4 AC）`;
    } else if (!selfDone && p.frequency >= 2) {
      score += 300 + p.frequency * 25;
      reason = `歷屆 CPE 高頻考題（已出現 ${p.frequency} 次 · 建議難度 ${p.difficulty ?? '綜合'}）`;
    } else if (!selfDone) {
      score += 100 + p.frequency * 15;
      reason = `未練習題目（目標 ${goal} 題訓練路徑 · ${p.difficulty ?? '基礎'}）`;
    } else {
      // Self-marked done locally, but not yet UVa AC
      score += 20;
      reason = '已標記本機完成，建議至 UVa 取得正式 AC 驗證';
    }

    candidates.push({
      problem: p,
      reason,
      priorityScore: score + p.frequency * 3,
      category: officialCat ?? p.tags[0] ?? '綜合題型',
    });
  }

  candidates.sort((a, b) => {
    if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
    return a.problem.listed_number - b.problem.listed_number;
  });

  const limit = goal === 1 ? 4 : goal === 3 ? 6 : 9;
  return candidates.slice(0, limit);
}
