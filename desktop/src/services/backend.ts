import type { BackendEvent } from '../types/electron';
import type { AreaStatus, Finding, Project } from '../types';
import { AREAS, FINDINGS, SCAN_STEPS } from '../mock/data';
import type { AiUsageService, AutoGuardService, FindingService, FixService, OllamaService, ProjectService, ScanService } from './contracts';

type EngineFinding = {
  id: string;
  category: string;
  rule: string;
  severity: string;
  title: string;
  file: string;
  line: number;
  snippet?: string;
  fix?: string;
};
type EngineReport = {
  findings: EngineFinding[];
  stack?: { detected?: string[] };
  areas?: { id: string; status: string }[];
  scan?: { id?: string };
};
type StreamResult = { events?: BackendEvent[] };
type EngineState = { report?: EngineReport | null };
type LocalAiState = {
  installed?: boolean;
  ok?: boolean;
  running?: boolean;
  model?: string;
  downloaded?: string[];
  specs?: { cpu?: string; ramGb?: number; gpu?: { name?: string; vramGb?: number } | null };
  models?: { name: string; sizeGb: number; note: string }[];
  message?: string;
};

const bridge = typeof window === 'undefined' ? undefined : window.vibeguard?.backend;
export const hasDesktopBackend = !!bridge;
const findings = new Map<string, { finding: Finding; raw: EngineFinding }>();

export function backendRequest<T = unknown>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: Record<string, unknown>; signal?: AbortSignal; onProgress?: (event: BackendEvent) => void } = {},
): Promise<T> {
  if (!bridge) return Promise.reject(new Error('The VibeGuard backend is available only in the desktop app.'));
  return bridge.request<T>(path, options);
}

const areaForCategory: Record<string, string> = {
  auth: 'authentication',
  authz: 'permissions',
  database: 'data',
  api: 'permissions',
  secrets: 'secrets',
  session: 'sessions',
  injection: 'other',
  browser: 'server',
  abuse: 'authentication',
  data: 'data',
  upload: 'uploads',
  dependencies: 'dependencies',
  server: 'server',
  logging: 'logging',
  ai: 'ai',
};
const areaForFindingCategory: Record<string, string> = {
  'access-control-secrets': 'permissions',
  'payment-logic': 'payments',
  'rate-limit-ddos': 'authentication',
  'error-handling': 'logging',
  'anti-phishing-hygiene': 'other',
  injection: 'other',
  dependencies: 'dependencies',
};

function mapStatus(status: string): AreaStatus {
  if (status === 'PASS') return 'PASS';
  if (status === 'FAIL') return 'FAIL';
  return 'NOT VERIFIED';
}

function areaStatuses(reportAreas: EngineReport['areas'] = []): Record<string, AreaStatus> {
  const statuses = Object.fromEntries(AREAS.map((area) => [area.id, 'NOT VERIFIED' as AreaStatus]));
  for (const area of reportAreas) {
    const id = areaForCategory[area.id];
    if (!id) continue;
    const next = mapStatus(area.status);
    if (next === 'FAIL' || statuses[id] !== 'FAIL') statuses[id] = next;
  }
  return statuses;
}

function hasVerifiedFix(finding: EngineFinding): boolean {
  if (finding.rule === 'SECRET-001' || finding.rule.startsWith('RLS-') || ['EDGE-001', 'RATE-001'].includes(finding.rule)) return true;
  return /^(API|PAY)-/.test(finding.rule) && [
    /app\/api\/profile\/route\.js$/,
    /app\/api\/invoices\/\[id\]\/route\.js$/,
    /app\/api\/checkout\/route\.js$/,
  ].some((route) => route.test(finding.file));
}

function toFinding(raw: EngineFinding, target: Project['backendTarget']): Finding {
  const severity = raw.severity.toLowerCase();
  const autoFix = hasVerifiedFix(raw) || target?.mode === 'folder' || target?.mode === 'repo';
  const location = raw.line > 0 ? `${raw.file}:${raw.line}` : raw.file;
  const fix = raw.fix || 'Review this finding and choose a project-specific fix.';
  const snippet = raw.snippet || '';
  const areaId = raw.rule.startsWith('SECRET-') || raw.rule.startsWith('LEAK-') ? 'secrets'
    : raw.rule.startsWith('RLS-') ? 'data'
      : raw.rule.startsWith('COOKIE-') || raw.rule.startsWith('SESSION-') ? 'sessions'
        : raw.rule.startsWith('LOGIN-') || raw.rule.startsWith('AUTH-') ? 'authentication'
          : areaForFindingCategory[raw.category] || 'other';
  return {
    id: raw.id,
    areaId,
    severity: severity === 'critical' || severity === 'high' || severity === 'medium' ? severity : 'low',
    title: raw.title,
    location,
    explanation: raw.title,
    why: `Detected by ${raw.rule} (${raw.severity}). Evidence: ${snippet || 'See the finding location.'}`,
    fix,
    autoFix,
    technical: `${raw.rule} · ${raw.category}`,
    before: snippet,
    after: autoFix ? `The verified patcher will prepare and test a change for ${raw.rule}.` : 'No verified automatic patch is available for this rule.',
    prompt: `In ${raw.file}${raw.line > 0 ? `:${raw.line}` : ''}, address this security finding: ${raw.title}.\n\nEvidence: ${snippet || 'Review the affected code.'}\nSuggested direction: ${fix}\n\nKeep legitimate behavior, add or update a regression test, and explain the change.`,
    patchPreview: false,
  };
}

function registerReport(report: EngineReport, target: Project['backendTarget']): string[] {
  if (!Array.isArray(report.findings)) throw new Error('Backend returned a report without a findings list.');
  findings.clear();
  return report.findings.map((raw) => {
    const finding = toFinding(raw, target);
    findings.set(raw.id, { finding, raw });
    return raw.id;
  });
}

function targetPayload(project: Project): Record<string, unknown> {
  return project.backendTarget ?? { mode: 'demo' };
}

export const backendProjects: ProjectService = {
  async availableRepos() {
    const result = await backendRequest<{ repos?: string[] }>('/api/github/repos', { method: 'POST', body: {} });
    return Array.isArray(result.repos) ? result.repos : [];
  },
  async detectStack() {
    const state = await backendRequest<EngineState>('/api/state');
    return state.report?.stack?.detected ?? [];
  },
};

export const backendFindings: FindingService = {
  get(id) {
    return findings.get(id)?.finding ?? FINDINGS.find((finding) => finding.id === id);
  },
  areaStatuses(ids) {
    const failed = new Set(ids.map((id) => findings.get(id)?.finding.areaId));
    return Object.fromEntries(AREAS.map((area) => [area.id, failed.has(area.id) ? 'FAIL' : area.checkable ? 'PASS' : 'NOT VERIFIED']));
  },
};

export const backendScans: ScanService = {
  steps: SCAN_STEPS,
  async run(project, { onStep, signal }) {
    let report: EngineReport | undefined;
    const response = await backendRequest<StreamResult>('/api/audit', {
      method: 'POST',
      body: targetPayload(project),
      signal,
      onProgress(event) {
        if (event.type === 'report') report = event.report as EngineReport;
        if (event.type === 'log' && typeof event.line === 'string') {
          const progress = event.line.match(/^PROGRESS\s+(\d+)\|/);
          if (progress) onStep(Math.min(SCAN_STEPS.length - 1, Math.floor(Number(progress[1]) / 100 * SCAN_STEPS.length)));
        }
        if (event.type === 'category' && event.status === 'done') onStep(Math.min(SCAN_STEPS.length - 1, Number(event.index) || 1));
      },
    });
    report ??= response.events?.find((event) => event.type === 'report')?.report as EngineReport | undefined;
    if (!report) throw new Error('The backend finished without returning an audit report.');
    const findingIds = registerReport(report, project.backendTarget);
    onStep(SCAN_STEPS.length - 1);
    return { findingIds, areas: areaStatuses(report.areas), backendScanId: report.scan?.id };
  },
};

export const backendFixes: FixService = {
  async apply(project, ids, opts = {}) {
    const target = targetPayload(project);
    if (target.mode === 'passive') throw new Error('Passive checks cannot be patched.');
    const provider = opts.provider ?? 'ollama';
    const usesLocalAi = provider === 'ollama' && (target.mode === 'folder' || target.mode === 'repo');
    const localStatus = usesLocalAi ? (localAi ?? await backendRequest<LocalAiState>('/api/local-ai')) : null;
    if (usesLocalAi && (!localStatus?.ok || !localStatus.model)) {
      throw new Error(localStatus?.message || 'Start Ollama and download a local coding model before patching this project.');
    }
    const body = {
      ...target,
      ai: provider !== 'ollama' || target.mode === 'folder' || target.mode === 'repo',
      agent: provider === 'ollama' ? 'ollama' : 'gemini',
      openPr: opts.openPr === true,
      ...(localStatus?.model ? { model: localStatus.model } : {}),
    };
    const response = await backendRequest<StreamResult>('/api/patch', {
      method: 'POST',
      body,
      signal: opts.signal,
      onProgress: opts.onProgress,
    });
    const events = response.events ?? [];
    const patchEvent = events.find((event) => event.type === 'patch-report');
    const folderEvent = events.find((event) => event.type === 'folder-result');
    const repoEvent = events.find((event) => event.type === 'fix-result');
    const report = patchEvent?.report as { gate?: { passed?: boolean; reasons?: string[] }; remaining?: string[] } | undefined;
    if (report && report.gate?.passed !== true) {
      throw new Error(`Verification gate blocked the patch: ${(report.gate?.reasons ?? []).join('; ') || 'review the patch report.'}`);
    }
    if (!report && !folderEvent && !repoEvent) throw new Error('The backend did not return a patch result.');
    const remaining = new Set(report?.remaining ?? []);
    const fixedFindings = (folderEvent?.fixed ?? repoEvent?.fixed) as Partial<EngineFinding>[] | undefined;
    const fixedIds = ids.filter((id) => {
      const raw = findings.get(id)?.raw;
      if (!raw) return false;
      if (report) return !remaining.has(`${raw.rule}|${raw.file}|${raw.title}`);
      return fixedFindings?.some((finding) => finding.id === id
        || (finding.rule === raw.rule && finding.file === raw.file && finding.title === raw.title)) ?? false;
    });
    const pullRequestUrl = events.find((event) => event.type === 'pr')?.url;
    return {
      build: report ? 'Passed: backend regression tests and security gate'
        : folderEvent ? 'Backend re-scan found fixed findings; rescan the folder to verify'
          : 'Patch prepared; GitHub Actions must pass before merge',
      fixedIds,
      ...(typeof pullRequestUrl === 'string' ? { pullRequestUrl } : {}),
    };
  },
  async undo(project) {
    const target = targetPayload(project);
    if (target.mode !== 'folder') return [];
    const response = await backendRequest<StreamResult>('/api/undo-folder', { method: 'POST', body: target });
    const result = response.events?.find((event) => event.type === 'undone');
    return Array.isArray(result?.restored) ? result.restored.filter((file): file is string => typeof file === 'string') : [];
  },
};

export const backendAutoGuard: AutoGuardService = {
  checksOnPush: ['Security audit', 'Verified patch suggestions', 'GitHub protection rules'],
};

let localAi: LocalAiState | null = null;
function modelList() {
  return (localAi?.models ?? []).map((model) => ({
    id: model.name,
    sizeGb: model.sizeGb,
    minRamGb: model.sizeGb < 4 ? 8 : model.sizeGb < 8 ? 16 : 32,
    note: model.note,
  }));
}

export const backendOllama: OllamaService = {
  async detect() {
    localAi = await backendRequest<LocalAiState>('/api/local-ai');
    return {
      installed: !!localAi.installed,
      running: localAi.running ?? !!localAi.ok,
      models: localAi.downloaded ?? [],
      hardware: {
        cpu: localAi.specs?.cpu ?? 'Unknown processor',
        gpu: localAi.specs?.gpu?.name ?? 'Unknown graphics device',
        ramGb: localAi.specs?.ramGb ?? 0,
        vramGb: localAi.specs?.gpu?.vramGb ?? 0,
      },
    };
  },
  models: modelList,
  async download(id, onProgress, signal) {
    const result = await backendRequest<StreamResult>('/api/local-ai/pull', {
      method: 'POST',
      body: { model: id },
      signal,
      onProgress(event) {
        if (event.type !== 'progress') return;
        const pct = typeof event.percent === 'number' ? event.percent
          : typeof event.completed === 'number' && typeof event.total === 'number' && event.total > 0
            ? Math.round(event.completed / event.total * 100) : 0;
        onProgress(Math.max(0, Math.min(100, pct)));
      },
    });
    if (!result.events?.some((event) => event.type === 'end' && event.ok === true)) throw new Error('The local model download did not complete.');
    localAi = null;
  },
  async test(id) {
    const status = await backendRequest<LocalAiState>('/api/local-ai');
    if (!status.ok || !status.downloaded?.includes(id)) throw new Error(`${id} is not available in the local backend.`);
    return `${id} is available through the VibeGuard backend.`;
  },
};

export const backendAiUsage: AiUsageService = {
  gemini: () => ({ used: 0, limit: 0, unit: 'Provider quotas are not exposed by the backend.' }),
  async testKey(key) {
    return key.trim().length >= 12;
  },
};

export async function connectGithub() {
  const result = await backendRequest<{ url?: string; userCode?: string }>('/api/github/login', { method: 'POST', body: { stay: true } });
  if (!result.url) throw new Error('The backend did not provide a GitHub sign-in URL.');
  if (!window.vibeguard) throw new Error('GitHub sign-in is available only in the desktop app.');
  await window.vibeguard.openExternal(result.url);
  return result;
}

export async function getGithubStatus() {
  return backendRequest<Record<string, unknown>>('/api/github');
}

export async function disconnectGithub() {
  return backendRequest('/api/github/logout', { method: 'POST', body: {} });
}

export type BackendKeyName = 'GEMINI_API_KEY' | 'GROQ_API_KEY' | 'OPENROUTER_API_KEY' | 'CLOUDFLARE_API_TOKEN' | 'CLOUDFLARE_ZONE_ID';

export function getBackendKeys() {
  return backendRequest<Record<BackendKeyName, boolean>>('/api/keys');
}

export function saveBackendKey(name: BackendKeyName, value: string) {
  return backendRequest<Record<BackendKeyName, boolean>>('/api/keys', { method: 'POST', body: { name, value } });
}

export function deleteBackendKey(name: BackendKeyName) {
  return backendRequest<Record<BackendKeyName, boolean>>('/api/keys', { method: 'POST', body: { name, value: '' } });
}

export function getBackendHistory() {
  return backendRequest<{ scans: { id: string; at: string; project: string; total: number; urgent: number; gone: number | null; fresh: number | null }[] }>('/api/history');
}

export function clearBackendHistory() {
  return backendRequest<{ ok: boolean }>('/api/history/delete', { method: 'POST', body: {} });
}

export function getBackendReport(id: string) {
  return backendRequest<string>(`/api/report/${encodeURIComponent(id)}`);
}

export function getAccountStatus() {
  return backendRequest<Record<string, unknown>>('/api/account');
}

export function logoutBackendAccount() {
  return backendRequest('/api/account/logout', { method: 'POST', body: {} });
}

export async function startAccountLogin(provider: 'github' | 'google') {
  const result = await backendRequest<{ url?: string }>('/api/account/login', { method: 'POST', body: { provider } });
  if (!result.url) throw new Error('The backend did not provide an account sign-in URL.');
  if (!window.vibeguard) throw new Error('Account sign-in is available only in the desktop app.');
  await window.vibeguard.openExternal(result.url);
}

export function deleteBackendAccount() {
  return backendRequest('/api/account/delete', { method: 'POST', body: {} });
}

export function getCloudflarePreview() {
  return backendRequest<{ id: string; lines: string[]; canApply: boolean }>('/api/cloudflare/preview', { method: 'POST', body: {} });
}

export function applyCloudflarePlan(id: string) {
  return backendRequest<{ lines: string[] }>('/api/cloudflare/apply', { method: 'POST', body: { id } });
}

export function removeCloudflareRules() {
  return backendRequest<{ lines: string[] }>('/api/cloudflare/remove', { method: 'POST', body: {} });
}

export function getProtectedRepositories() {
  return backendRequest<{ on: string[]; unknown: number }>('/api/protected');
}

export function setGithubProtection(repo: string, on: boolean, appDir = '.') {
  return backendRequest<{ ok: boolean }>('/api/protect', { method: 'POST', body: { repo, on, auto: false, appDir } });
}

export type GithubFixStatus = {
  pending: null | { number: number; sha: string; url: string; check: 'passed' | 'failed' | 'unchecked' | 'waiting'; warning: string; files: { name: string; patch: string }[] };
  last: null | { number: number; url: string; when: string };
  installed: boolean;
  auto: boolean;
};

export function getGithubFixStatus(repo: string) {
  return backendRequest<GithubFixStatus>(`/api/fixes?repo=${encodeURIComponent(repo)}`);
}

export function acceptGithubFix(repo: string, number: number, sha: string, untested = false) {
  return backendRequest<{ ok: boolean }>('/api/accept', { method: 'POST', body: { repo, number, sha, untested } });
}

export function undoGithubFix(repo: string, number: number) {
  return backendRequest<{ ok: boolean }>('/api/undo', { method: 'POST', body: { repo, number } });
}

export function getFixMatePrompt(id: string, assistant = 'other') {
  return backendRequest<{ prompt: string; previous: boolean }>('/api/fixmate', { method: 'POST', body: { action: 'prompt', id, assistant } });
}

export function markFixMateFinding(id: string) {
  return backendRequest('/api/fixmate', { method: 'POST', body: { action: 'mark', id } });
}
