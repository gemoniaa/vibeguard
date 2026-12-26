// Talks to dashboard/server.js, which serves this page. Every POST carries x-vibeguard: 1.
export interface GitHubState { user: string | null; error: string; pending: { userCode: string; url: string } | null; canSignIn?: boolean }
export type Level = 'CRITICAL' | 'HIGH' | 'MEDIUM';
export interface Finding { id: string; rule: string; file: string; line: number; severity: Level; category: string; title: string; fix?: string; snippet?: string }
export interface Area { id: string; name: string; status: string; count?: number; note?: string; manual?: string; evidence?: string[] }
export interface Report {
  summary: { total: number; CRITICAL: number; HIGH: number; MEDIUM: number };
  findings: Finding[]; areas?: Area[];
  dns?: { domain: string; spf?: string | null; dmarc?: string | null; dkimSelectorsFound?: string[] } | null;
  scan?: { id: string; gone: number | null; fresh: number | null };
}
export interface Change { path: string; before: string; after: string; status: string }
export interface Patch { tests: { before: Record<string, boolean>; after: Record<string, boolean> }; changes: Change[]; summary: { before: { total: number }; after: { total: number } }; remaining: string[] }
export interface ServerState { report: Report | null; patch: Patch | null; patches: string[]; config: { gemini: boolean; github: boolean } }
export interface PastScan { id: string; at: string; project: string; total: number; urgent: number; gone: number | null; fresh: number | null }
export interface Pending { number: number; sha: string; url: string; check: 'passed' | 'waiting' | 'failed' | 'unchecked'; warning: string; files: { name: string; patch: string }[] }
export interface FixState { pending: Pending | null; last: { number: number } | null; installed: boolean; auto: boolean }
export interface Mark { key: string; title: string; file: string; status: string }
export interface FixMateStatus { assistants: { id: string; label: string }[]; marks: Mark[] }
export interface LocalAi {
  ok: boolean; running?: boolean; message?: string; model?: string; downloaded?: string[]; canInstall: boolean; installed: boolean;
  specs: { cpu: string; cores: number; ramGb: number; diskGb: number | null; gpu: { name: string; vramGb?: number } | null };
  suggestion: { model: { name: string } | null; reason: string };
  models: { name: string; sizeGb: number; note: string }[];
}
export type Target = { mode: 'demo' | 'repo' | 'passive'; repo?: string; appDir?: string; domain?: string; url?: string };
export type Event = { type: string; [k: string]: any };

async function request<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, body && { method: 'POST', headers: { 'content-type': 'application/json', 'x-vibeguard': '1' }, body: JSON.stringify(body), signal });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `VibeGuard did not answer (${res.status}).`);
  return data as T;
}
/** Reads the server's event stream. Throws if it reports an error or stops early. */
export async function stream(path: string, body: object, on: (e: Event) => void, signal?: AbortSignal) {
  const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-vibeguard': '1' }, body: JSON.stringify(body), signal });
  if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).error || 'Something went wrong.');
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '', error = '', ended = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) > -1) {
      const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
      if (!chunk.startsWith('data: ')) continue;
      const e = JSON.parse(chunk.slice(6)) as Event;
      if (e.type === 'error') error = e.message;
      else { if (e.type === 'end') ended = true; on(e); }
    }
  }
  if (error) throw new Error(error);
  if (!ended) throw new Error('The connection to VibeGuard stopped before the job finished.');
}
export const github = {
  status: () => request<GitHubState>('/api/github'),
  login: (stay: boolean) => request('/api/github/login', { stay }),
  checkNow: () => request<GitHubState>('/api/github/check-now', {}),
  logout: () => request('/api/github/logout', {}),
  repos: () => request<{ repos: string[] }>('/api/github/repos', {}),
  check: (repo: string) => request<{ ok: boolean; message: string; steps: { ok: boolean; text: string }[] }>('/api/github/check', { repo }),
  starred: () => request<{ starred: boolean }>('/api/starred').then((r) => r.starred, () => false),
};
export const api = {
  state: () => request<ServerState>('/api/state'),
  history: () => request<{ scans: PastScan[] }>('/api/history'),
  patchFile: async (name: string) => { const r = await fetch(`/api/patches/${encodeURIComponent(name)}`); if (!r.ok) throw new Error('Could not read that file.'); return r.text(); },
  fixmate: <T,>(body: object) => request<T>('/api/fixmate', body),
  leftPrompt: (assistant: string) => request<{ prompt: string }>('/api/left-prompt', { assistant }),
  fixes: (repo: string) => request<FixState>(`/api/fixes?repo=${encodeURIComponent(repo)}`),
  accept: (repo: string, number: number, sha: string, untested: boolean) => request('/api/accept', { repo, number, sha, untested }),
  undo: (repo: string, number: number) => request('/api/undo', { repo, number }),
  protect: (repo: string, on: boolean, auto: boolean) => request('/api/protect', { repo, on, auto }),
  keys: () => request<Record<string, boolean>>('/api/keys'),
  saveKey: (name: string, value: string) => request<Record<string, boolean>>('/api/keys', { name, value }),
  localAi: () => request<LocalAi>('/api/local-ai'),
  cancelInstall: () => request('/api/local-ai/cancel-install', {}),
  cfPreview: () => request<{ id: string; lines: string[]; canApply: boolean }>('/api/cloudflare/preview', {}),
  cfApply: (id: string) => request<{ lines: string[] }>('/api/cloudflare/apply', { id }),
};
