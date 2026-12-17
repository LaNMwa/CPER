export type TelemetryEventType =
  | 'visit'
  | 'wasm_run'
  | 'sample_pass'
  | 'uva_submit'
  | 'uva_ac'
  | 'contest_start';

export interface SiteTelemetryStats {
  uniqueVisitors: number;
  activeSessions: number;
  wasmRuns: number;
  samplePassRuns: number;
  uniqueSampleSolves: number;
  uvaDirectSubmissions: number;
  uniqueUvaAcSolves: number;
  uniqueAssistedSolves: number;
  contestsStarted: number;
  updatedAt: string;
}

export interface TelemetryApiResponse {
  enabled: boolean;
  mode?: 'production' | 'local';
  stats: SiteTelemetryStats | null;
}
