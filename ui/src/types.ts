export type Level = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export interface Finding { id?: string; rule: string; severity: Level; title: string; file: string; line: number }
export interface Summary { total: number; CRITICAL: number; HIGH: number }
export interface Coverage { code: boolean; history: boolean; packages: boolean }
export interface Report {
  findings: Finding[];
  summary: Summary;
  areas: unknown[];
  coverage?: Coverage;
  stack?: { detected: string[] };
  scan: { id: string };
  canUndo?: boolean;
}
export interface Target { mode: 'demo' | 'repo' | 'folder'; repo?: string; folder?: string }
export interface GithubState {
  user: string | null;
  pending: { userCode: string; url: string } | null;
  canSignIn: boolean;
  ended?: boolean;
  error?: string;
  conflict?: string | null;
}
