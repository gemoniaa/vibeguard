// State shared by all screens. A running scan or fix keeps going while the person moves between screens.
import { useSyncExternalStore } from 'react';
import { api, stream, type Report, type Patch, type PastScan, type Target, type Event } from '../api';

export interface Job {
  kind: 'audit' | 'patch'; running: boolean; percent: number; step: string; error: string;
  categories: Record<string, { status: string; count?: number }>;
  log: string[]; tests: { name: string; before: string; after: string }[];
}
export interface FixOutcome { repo: boolean; fixed: number; total: number; left: { rule: string; title: string; file: string; line: number }[]; pr: string; report: string }
interface Store {
  loaded: boolean; loadError: string;
  report: Report | null; patch: Patch | null; patches: string[]; scans: PastScan[];
  target: Target | null; job: Job | null; outcome: FixOutcome | null;
  agent: 'gemini' | 'ollama'; model: string; assistant: string; repo: string;
}
const saved = <T,>(key: string, fallback: T): T => { try { return JSON.parse(sessionStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; } };
const keep = (key: string, value: unknown) => { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* not remembered */ } };

let state: Store = {
  loaded: false, loadError: '', report: null, patch: null, patches: [], scans: [],
  target: saved<Target | null>('vg.target', null), job: null, outcome: null,
  agent: saved('vg.agent', 'gemini'), model: saved('vg.model', ''), assistant: saved('vg.assistant', 'cursor'), repo: saved('vg.repo', ''),
};
const listeners = new Set<() => void>();
export function set(patch: Partial<Store>) {
  state = { ...state, ...patch };
  for (const k of ['target', 'agent', 'model', 'assistant', 'repo'] as const) if (k in patch) keep(`vg.${k}`, state[k]);
  listeners.forEach((l) => l());
}
export const useStore = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => state);

export async function load() {
  try {
    const [s, h] = await Promise.all([api.state(), api.history()]);
    set({ loaded: true, loadError: '', report: s.report, patch: s.patch, patches: s.patches, scans: h.scans });
  } catch (e) { set({ loaded: true, loadError: (e as Error).message }); }
}

/** What the latest report is about. It comes from the server's history, never from a guess. */
export function subject(scans: PastScan[]) {
  const project = scans[0]?.project;
  if (!project) return { name: 'Unknown project', kind: 'unknown' as const };
  if (project === 'demo-app') return { name: 'Sample app', kind: 'demo' as const };
  if (/^https?:/.test(project) || !project.includes('/')) return { name: project, kind: 'passive' as const };
  return { name: project, kind: 'repo' as const };
}
/** True when the remembered target is the one the report was made from, so it can be fixed. */
export function targetMatches(target: Target | null, scans: PastScan[]) {
  const s = subject(scans);
  if (!target || target.mode !== s.kind) return false;
  if (target.mode !== 'repo') return true;
  return s.name === [target.repo, target.appDir && target.appDir !== '.' ? target.appDir : ''].filter(Boolean).join('/');
}

const STAGES: Record<string, [number, string]> = { 1: [10, 'Testing the app before changing it'], 2: [35, 'Writing the fixes'], 3: [75, 'Testing the fixes'], 4: [88, 'Adding the final safety files'], 5: [95, 'Saving the changes'] };
const update = (p: Partial<Job>) => set({ job: { ...state.job!, ...p } });
function progress(percent: number, step?: string) { update({ percent: Math.max(percent, state.job!.percent), ...(step ? { step } : {}) }); }
function common(e: Event) {
  if (e.type === 'log') {
    update({ log: [...state.job!.log.slice(-399), e.line] });
    const p = e.line.match(/^PROGRESS (\d+)\|(.+)/);
    if (p) progress(Number(p[1]), p[2]);
    const s = e.line.match(/^\[([1-5])\/5\]/);
    if (s) progress(...STAGES[s[1]]);
  }
  if (e.type === 'gate') progress(e.status === 'ok' ? 15 : 5, e.text);
}
const fresh = (kind: Job['kind']): Job => ({ kind, running: true, percent: 2, step: 'Getting started', error: '', categories: {}, log: [], tests: [] });

export async function runAudit(target: Target) {
  if (state.job?.running) return;
  set({ job: fresh('audit'), outcome: null });
  let report: Report | null = null;
  try {
    await stream('/api/audit', target, (e) => {
      common(e);
      if (e.type === 'category') update({ categories: { ...state.job!.categories, [e.id]: { status: e.status, count: e.count } } });
      if (e.type === 'report') report = e.report;
    });
    if (!report) throw new Error('The check did not return a report.');
    set({ report, target });
    await load();
    update({ running: false, percent: 100, step: 'Done' });
  } catch (e) { update({ running: false, error: (e as Error).message }); }
}

export async function runFix(options: { ai?: boolean; openPr?: boolean } = {}) {
  const { target, agent, model } = state;
  if (!target || state.job?.running) return;
  const repo = target.mode === 'repo';
  set({ job: fresh('patch'), outcome: null });
  let patch: Patch | null = null, result: Event | null = null, pr = '', text = '', passed: boolean | null = null;
  try {
    await stream('/api/patch', { ...target, openPr: repo || !!options.openPr, ai: !!options.ai, agent, model }, (e) => {
      common(e);
      if (e.type === 'test') update({ tests: [...state.job!.tests, { name: e.name, before: e.before, after: e.after }] });
      if (e.type === 'patch-report') patch = e.report;
      if (e.type === 'gate-result') passed = e.passed;
      if (e.type === 'pr') pr = e.url;
      if (e.type === 'fix-report') text = e.text;
      if (e.type === 'fix-result') result = e;
    });
    const done = result as Event | null, made = patch as Patch | null;
    if (repo) {
      if (!done) throw new Error('The fix did not finish. Please try again.');
      set({ outcome: { repo, fixed: done.fixed, total: done.fixed + done.left.length, left: done.left, pr, report: text } });
    } else {
      if (!made || passed === false) throw new Error('The fix did not pass its safety tests, so it was not accepted.');
      const still = new Set(made.remaining);
      const left = (state.report?.findings ?? []).filter((f) => still.has(`${f.rule}|${f.file}|${f.title}`));
      set({ outcome: { repo, fixed: made.summary.before.total - made.summary.after.total, total: made.summary.before.total, left, pr, report: '' } });
    }
    await load();
    update({ running: false, percent: 100, step: 'Done' });
  } catch (e) { update({ running: false, error: (e as Error).message }); }
}
