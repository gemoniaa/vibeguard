// Replace the mock implementations with real ones that satisfy these interfaces.
import type { BackendEvent } from '../types/electron';
import type { AiProvider, Finding, Hardware, OllamaModel, Project, Scan, ScanStep, AreaStatus } from '../types';

export interface ProjectService { availableRepos(): Promise<string[]>; detectStack(repo: string): Promise<string[]> }
export interface ScanService {
  steps: ScanStep[];
  run(project: Project, opts: { onStep(i: number): void; signal: AbortSignal; failAt?: number; stepMs?: number }): Promise<Pick<Scan, 'findingIds' | 'areas' | 'backendScanId'>>;
}
export interface FindingService { get(id: string): Finding | undefined; areaStatuses(ids: string[]): Record<string, AreaStatus> }
export interface FixService {
  apply(project: Project, ids: string[], opts?: { signal?: AbortSignal; onProgress?: (event: BackendEvent) => void; provider?: AiProvider; openPr?: boolean }): Promise<{ build: string; fixedIds: string[]; pullRequestUrl?: string }>;
  undo(project: Project): Promise<string[]>;
}
export interface AutoGuardService { checksOnPush: string[] }
export interface NotificationService { welcome(): { title: string; body: string } }
export interface AiUsageService { gemini(): { used: number; limit: number; unit: string }; testKey(key: string): Promise<boolean> }
export interface OllamaService {
  detect(): Promise<{ installed: boolean; running?: boolean; models?: string[]; hardware: Hardware }>;
  models(): OllamaModel[];
  download(id: string, onProgress: (pct: number) => void, signal: AbortSignal): Promise<void>;
  test(id: string): Promise<string>;
}
export interface SettingsService { load<T>(fallback: T): T; save<T>(value: T): void; clear(): void }
export interface HistoryService { compare(older: Scan | undefined, newer: Scan): { added: string[]; resolved: string[]; unchanged: string[] } }
