export type MappingStatus = 'exact' | 'variant' | 'unknown';
export type DifficultyTier = '1★' | '2★' | '3★' | '4★+';
export type PracticeStateLabel = '未練習' | '練習中' | '本機標記完成' | 'UVa AC';

export interface ProblemRecord {
  id: string; // e.g., "uva:100" or "cpe:2026-10-06:3"
  uva_number: number | null;
  listed_number: number;
  uva_pid: number | null;
  title: string;
  source_id: string;
  source_url: string;
  pdf_url: string;
  submit_url: string | null;
  video_url: string | null;
  mapping_status: MappingStatus;
  special_judge: boolean;
  difficulty: DifficultyTier | null;
  difficulty_source: string | null;
  official_tags: string[];
  custom_tags: string[];
  tags: string[];
  collections: string[];
  source_ids: string[];
  exam_dates: string[];
  frequency: number;
  statement_mode: 'link' | 'original' | 'authorized';
  content_status: 'draft' | 'reviewed' | 'none';
  availability: 'active' | 'archived';
  updated_at: string;
}

export interface ExamItemStats {
  submissions: number;
  attempted_users: number;
  ac_users: number;
  examinee_ac_rate: number | null;
}

export interface ExamItemRecord {
  exam_id: string;
  position: number;
  problem_id: string;
  source_id: string;
  listed_uva_number: number;
  listed_title: string;
  mapping_status: MappingStatus;
  mapping_note: string | null;
  stats: ExamItemStats | null;
}

export interface ExamRecord {
  id: string;
  date: string;
  label: string;
  source_id: string;
  source_url: string;
  duration_minutes: number;
  status: 'complete' | 'partial';
  expected_problem_count: number;
  avg_solved: number | null;
  items: ExamItemRecord[];
}

export interface CancelledExamRecord {
  date: string;
  reason: string;
}

export interface CollectionItemRecord {
  collection_id: string;
  position: number;
  problem_id: string;
  official_category: string;
  cpe_code: string;
  video_url?: string | null;
}

export interface CollectionRecord {
  id: string;
  name: string;
  short_name: string;
  version: string;
  effective_from: string;
  deprecated_at: string | null;
  source_id: string;
  source_url: string;
  description: string;
  items: CollectionItemRecord[];
}

export interface SampleTestCaseRecord {
  origin: string;
  checker: 'exact' | 'ignore_trailing_ws';
  license_status: 'original' | 'authorized';
  input: string;
  expected_output: string;
}

export interface ProblemLearningContent {
  problem_id: string;
  locale: string;
  summary: string;
  io_spec: string;
  hints: string[];
  solution: string;
  complexity: string;
  review_status: 'draft' | 'reviewed' | 'rejected';
  reviewed_at: string | null;
  automated_verification: string;
  source_ids: string[];
  generator_note: string;
  content_version: number;
  test_cases: SampleTestCaseRecord[];
}

export interface TopicCategoryRecord {
  id: string;
  official_name: string;
  source: 'official_cpe56';
  summary: string;
  key_points: string[];
  cpp_snippet: string;
  custom_tags: string[];
}

export interface CatalogManifest {
  catalogVersion: string;
  generatedAt: string;
  sources: Array<{
    id: string;
    url: string;
    retrieved_at: string;
    origin: string;
    license_status: string;
    license_evidence: string;
    notes: string;
  }>;
  coverage: {
    yearsCovered: string;
    heldExamsTotal: number;
    completeExamsCount: number;
    cancelledExams: CancelledExamRecord[];
    examItemsTotal: number;
    canonicalProblemsTotal: number;
    exactUvaProblemsCount: number;
    variantProblemsCount: number;
    specialJudgeProblemsCount: number;
    draftContentCount: number;
  };
}

export interface CatalogBundle {
  manifest: CatalogManifest;
  problems: ProblemRecord[];
  exams: ExamRecord[];
  cancelledExams: CancelledExamRecord[];
  collections: Record<string, CollectionRecord>;
  topics: TopicCategoryRecord[];
  content: Record<string, ProblemLearningContent>;
}
