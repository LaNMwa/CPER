import manifestJson from '../../../data/catalog/manifest.json';
import problemsJson from '../../../data/catalog/problems.json';
import examsJson from '../../../data/catalog/exams.json';
import collectionsJson from '../../../data/catalog/collections.json';
import topicsJson from '../../../data/content/topics.json';
import learningContentJson from '../../../data/content/learning_content.json';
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

/**
 * Uses static ES JSON imports instead of runtime `fs.readFileSync(process.cwd(), ...)`
 * so Webpack/Next.js bundles all catalog & content data directly into serverless chunks
 * on Vercel (`/var/task`) without relying on traced filesystem paths.
 */
export function getCatalogBundle(): CatalogBundle {
  if (cachedBundle) return cachedBundle;

  const examsDoc = examsJson as unknown as {
    exams: ExamRecord[];
    cancelled_exams: CancelledExamRecord[];
  };
  const topicsDoc = topicsJson as unknown as {
    official_categories: TopicCategoryRecord[];
  };
  const contentDoc = learningContentJson as unknown as {
    items: Record<string, ProblemLearningContent>;
  };

  cachedBundle = {
    manifest: manifestJson as unknown as CatalogManifest,
    problems: problemsJson as unknown as ProblemRecord[],
    exams: examsDoc.exams,
    cancelledExams: examsDoc.cancelled_exams,
    collections: collectionsJson as unknown as Record<string, CollectionRecord>,
    topics: topicsDoc.official_categories,
    content: contentDoc.items,
  };
  return cachedBundle;
}
