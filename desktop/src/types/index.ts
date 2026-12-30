export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type AreaStatus = 'PASS' | 'FAIL' | 'NOT VERIFIED';
export type FindingState = 'open' | 'fix-applied' | 'addressed' | 'rejected' | 'resolved';
export type AiProvider = 'gemini' | 'own-key' | 'ollama';
export type BackendTarget =
  | { mode: 'demo' }
  | { mode: 'folder'; folder: string }
  | { mode: 'repo'; repo: string; appDir?: string }
  | { mode: 'passive'; domain?: string; url?: string };

export interface Area { id: string; name: string; checkable: boolean; note: string }
export interface Finding {
  id: string; areaId: string; severity: Severity; title: string; location: string;
  explanation: string; why: string; fix: string; autoFix: boolean; technical: string;
  before: string; after: string; prompt: string; patchPreview?: boolean;
}
export interface Project {
  id: string; name: string; repo: string; website: string; domain: string; stack: string[];
  autoGuard: boolean; lastScanId: string | null; findingStates: Record<string, FindingState>; backendTarget?: BackendTarget;
}
export interface Scan {
  id: string; projectId: string; date: string; trigger: 'manual' | 'push' | 'verify';
  findingIds: string[]; areas: Record<string, AreaStatus>; backendScanId?: string;
}
export interface FixRecord {
  id: string; projectId: string; findingId: string; date: string;
  result: 'fixed' | 'manual' | 'rejected' | 'undone'; build: string;
}
export interface PullRequest { id: string; projectId: string; number: number; title: string; date: string; findingIds: string[] }
export interface Notice { id: string; date: string; title: string; body: string; read: boolean; to: string }
export interface ConsentRecord { item: string; version: string; date: string; granted: boolean }
export interface ScanStep { id: string; label: string; detail: string }
export type ScanRunStatus = 'running' | 'done' | 'cancelled' | 'error' | 'offline';
export interface ScanRun { projectId: string; status: ScanRunStatus; step: number; message: string; trigger: Scan['trigger'] }
export interface Hardware { cpu: string; gpu: string; ramGb: number; vramGb: number }
export interface OllamaModel { id: string; sizeGb: number; minRamGb: number; note: string }
