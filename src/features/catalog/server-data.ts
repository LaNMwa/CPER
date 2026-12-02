import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  CancelledExamRecord,
  CatalogBundle,
  CatalogManifest,
  CollectionRecord,
  ExamRecord,
  ProblemLearningContent,
  ProblemRecord,
  TopicCategoryRecord,
} from './types';

let cachedBundle: CatalogBundle | null = null;

function readJson<T>(relPath: string): T {
  const fullPath = join(process.cwd(), relPath);
  return JSON.parse(readFileSync(fullPath, 'utf-8')) as T;
}

export function getCatalogBundle(): CatalogBundle {
  if (cachedBundle) return cachedBundle;

  const manifest = readJson<CatalogManifest>('data/catalog/manifest.json');
  const problems = readJson<ProblemRecord[]>('data/catalog/problems.json');
  const examsDoc = readJson<{ exams: ExamRecord[]; cancelled_exams: CancelledExamRecord[] }>(
    'data/catalog/exams.json'
  );
  const collections = readJson<Record<string, CollectionRecord>>('data/catalog/collections.json');
  const topicsDoc = readJson<{ official_categories: TopicCategoryRecord[] }>(
    'data/content/topics.json'
  );
  const contentDoc = readJson<{ items: Record<string, ProblemLearningContent> }>(
    'data/content/learning_content.json'
  );

  cachedBundle = {
    manifest,
    problems,
    exams: examsDoc.exams,
    cancelledExams: examsDoc.cancelled_exams,
    collections,
    topics: topicsDoc.official_categories,
    content: contentDoc.items,
  };
  return cachedBundle;
}
