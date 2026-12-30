import { useSyncExternalStore } from 'react';
import type { AiProvider, ConsentRecord, FixRecord, Notice, Project, PullRequest, Scan, ScanRun } from '../types';
import { PROJECTS, repoFindingIds } from '../mock/data';
import { findingService, fixService, notificationService, scanService, settingsService } from '../services';
import { LEGAL_VERSION } from '../../../shared/legal.js';
import { uid } from '../utils';

export interface State {
  auth: 'out' | 'in' | 'expired';
  onboarded: boolean;
  githubConnected: boolean;
  acceptedVersion: string;
  consents: ConsentRecord[];
  user: { name: string; handle: string };
  projects: Project[];
  currentId: string;
  scans: Scan[];
  fixes: FixRecord[];
  prs: PullRequest[];
  notices: Notice[];
  provider: AiProvider;
  apiKeyLast4: string;
  cloudflare: boolean;
  rules: string[];
  settings: { theme: 'dark' | 'light' | 'system'; reduceMotion: boolean; analytics: boolean; cookiesDecided: boolean; notify: boolean; autoCheckUpdates: boolean };
  sim: { offline: boolean; denied: boolean; failScan: boolean };
}

const seedScan = (id: string, date: string, ids: string[]): Scan =>
  ({ id, projectId: 'corner-shop', date, trigger: 'manual', findingIds: ids, areas: findingService.areaStatuses(ids) });

const isDesktop = () => typeof window !== 'undefined' && !!window.vibeguard;

export function initialState(): State {
  const desktop = isDesktop();
  const projects = structuredClone(desktop ? PROJECTS.slice(0, 1) : PROJECTS);
  if (desktop && projects[0]) {
    projects[0].name = 'Bundled demo app';
    projects[0].repo = 'backend-engine/demo-app';
    projects[0].website = '';
    projects[0].domain = '';
    projects[0].stack = [];
    projects[0].backendTarget = { mode: 'demo' };
  }
  return {
    auth: 'out', onboarded: desktop, githubConnected: false, acceptedVersion: '', consents: [],
    user: { name: desktop ? 'Local user' : 'Demo Maker', handle: desktop ? 'local-user' : 'demo-maker' },
    projects, currentId: 'corner-shop',
    scans: desktop ? [] : [
      seedScan('s1', '2026-12-12T09:10:00Z', ['secret-key','idor','mass-assign','cookie','cors','log']),
      seedScan('s2', '2026-12-21T15:42:00Z', repoFindingIds('demo-maker/corner-shop')),
    ],
    fixes: [], prs: [],
    notices: desktop ? [] : [{ id: 'n0', date: '2026-12-21T15:43:00Z', read: false, to: '/report', ...notificationService.welcome() }],
    provider: desktop ? 'ollama' : 'gemini', apiKeyLast4: '', cloudflare: false, rules: [],
    settings: { theme: 'dark', reduceMotion: false, analytics: false, cookiesDecided: false, notify: true, autoCheckUpdates: false },
    sim: { offline: false, denied: false, failScan: false },
  };
}

interface Volatile { run: ScanRun | null }
let state: State = settingsService.load(initialState());
let volatile: Volatile = { run: null };
let snapshot = { ...state, ...volatile };
const listeners = new Set<() => void>();
const emit = () => { snapshot = { ...state, ...volatile }; listeners.forEach((l) => l()); };

export function set(patch: Partial<State> | ((s: State) => Partial<State>)) {
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
  settingsService.save(state);
  emit();
}
const setRun = (run: ScanRun | null) => { volatile = { run }; emit(); };
export const getState = () => snapshot;
export function useStore() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, getState);
}

export const notify = (title: string, body: string, to: string) =>
  set((s) => s.settings.notify ? { notices: [{ id: uid('n'), date: new Date().toISOString(), title, body, read: false, to }, ...s.notices] } : {});

export function recordConsent(item: string, granted: boolean) {
  set((s) => ({ consents: [{ item, granted, version: LEGAL_VERSION, date: new Date().toISOString() }, ...s.consents] }));
}
export const hasConsent = (s: State, item: string) => s.consents.find((c) => c.item === item && c.version === LEGAL_VERSION)?.granted === true;

export const updateProject = (id: string, patch: (p: Project) => Partial<Project>) =>
  set((s) => ({ projects: s.projects.map((p) => (p.id === id ? { ...p, ...patch(p) } : p)) }));

let abort: AbortController | null = null;
export const cancelScan = () => abort?.abort();
export const clearRun = () => { abort?.abort(); setRun(null); };

export async function startScan(projectId: string, trigger: Scan['trigger'] = 'manual', stepMs?: number) {
  const project = state.projects.find((p) => p.id === projectId);
  if (!project) return;
  abort?.abort();
  const controller = (abort = new AbortController());
  const base = { projectId, step: 0, trigger };
  if (state.sim.offline || (typeof navigator !== 'undefined' && !navigator.onLine)) return setRun({ ...base, status: 'offline', message: 'You are offline. Reconnect, then retry.' });
  if ((!project.backendTarget || project.backendTarget.mode === 'repo') && !state.githubConnected) return setRun({ ...base, status: 'error', message: 'GitHub is disconnected. Reconnect it in Settings, then retry.' });
  if (state.sim.denied) return setRun({ ...base, status: 'error', message: 'Permission denied: VibeGuard cannot read this repository (simulated).' });
  // Consent is enforced here so that no path (retry, verify, push) can skip it.
  if (!hasConsent(state, `authorisation:${projectId}`)) return setRun({ ...base, status: 'error', message: 'Permission to test this project is not on record. Start a new scan to confirm it.' });
  if (!isDesktop() && state.provider === 'gemini' && !hasConsent(state, 'gemini')) return setRun({ ...base, status: 'error', message: 'Consent to send code to Google Gemini is not on record. Grant it in AI Settings.' });
  setRun({ ...base, status: 'running', message: '' });
  let step = 0;
  try {
    const result = await scanService.run(project, {
      signal: controller.signal, stepMs, failAt: state.sim.failScan ? 3 : undefined,
      onStep: (i) => { step = i; setRun({ ...base, step: i, status: 'running', message: '' }); },
    });
    const scan: Scan = { id: uid('scan'), projectId, date: new Date().toISOString(), trigger, ...result };
    set((s) => ({
      scans: [...s.scans, scan],
      projects: s.projects.map((p) => {
        if (p.id !== projectId) return p;
        const findingStates = { ...p.findingStates };
        // A rescan that no longer reports an applied or addressed finding marks it resolved.
        for (const [id, st] of Object.entries(findingStates)) if ((st === 'fix-applied' || st === 'addressed') && !scan.findingIds.includes(id)) findingStates[id] = 'resolved';
        return { ...p, lastScanId: scan.id, findingStates };
      }),
    }));
    notify('Scan finished', `${project.name}: ${scan.findingIds.length} findings.`, '/report');
    setRun({ ...base, step: scanService.steps.length, status: 'done', message: '' });
  } catch (error) {
    if (controller !== abort) return;
    const cancelled = (error as Error).name === 'AbortError';
    setRun({ ...base, step, status: cancelled ? 'cancelled' : 'error', message: cancelled ? 'Scan cancelled. No report was saved.' : (error as Error).message });
  }
}

export async function applyFixes(projectId: string, ids: string[], opts: { openPr?: boolean } = {}) {
  const project = state.projects.find((item) => item.id === projectId);
  if (!project) throw new Error('The selected project is no longer available.');
  if (project.backendTarget && project.backendTarget.mode !== 'demo' && state.provider !== 'ollama') {
    const consent = state.provider === 'gemini' ? 'gemini' : 'own-provider';
    if (!hasConsent(state, consent)) throw new Error(`Consent to send code to the selected AI provider is not on record. Grant it in AI Settings.`);
  }
  const result = await fixService.apply(project, ids, { provider: state.provider, openPr: opts.openPr });
  const { build, fixedIds } = result;
  const date = new Date().toISOString();
  set((s) => ({ fixes: [...ids.map((findingId) => ({ id: uid('fix'), projectId, findingId, date, result: fixedIds.includes(findingId) ? 'fixed' as const : 'manual' as const, build })), ...s.fixes] }));
  if ((!isDesktop() || project.backendTarget?.mode === 'folder') && fixedIds.length) {
    updateProject(projectId, (p) => ({ findingStates: { ...p.findingStates, ...Object.fromEntries(fixedIds.map((id) => [id, 'fix-applied' as const])) } }));
  }
  return result;
}
export function markFinding(projectId: string, findingId: string, st: 'open' | 'addressed' | 'rejected') {
  updateProject(projectId, (p) => ({ findingStates: { ...p.findingStates, [findingId]: st } }));
  if (st === 'rejected') set((s) => ({ fixes: [{ id: uid('fix'), projectId, findingId, date: new Date().toISOString(), result: 'rejected', build: 'not run' }, ...s.fixes] }));
}
export async function undoFix(projectId: string, findingId: string) {
  const project = state.projects.find((item) => item.id === projectId);
  if (!project) throw new Error('The selected project is no longer available.');
  if (project.backendTarget?.mode === 'folder') {
    const restored = await fixService.undo(project);
    if (!restored.length) throw new Error('The backend did not restore any files. Changes made after the fix are kept.');
  }
  markFinding(projectId, findingId, 'open');
  set((s) => ({ fixes: [{ id: uid('fix'), projectId, findingId, date: new Date().toISOString(), result: 'undone', build: 'not run' }, ...s.fixes] }));
}
export function openPullRequest(projectId: string, findingIds: string[]): PullRequest {
  const pr: PullRequest = { id: uid('pr'), projectId, number: state.prs.length + 1, title: `Security fixes (${findingIds.length})`, date: new Date().toISOString(), findingIds };
  set((s) => ({ prs: [pr, ...s.prs] }));
  notify(`Pull request #${pr.number} prepared`, 'Simulated: nothing was sent to GitHub.', `/pr/${pr.id}`);
  return pr;
}
export function resetAll() { abort?.abort(); settingsService.clear(); state = initialState(); volatile = { run: null }; emit(); }
export function latestScan(s: State, projectId: string) { return [...s.scans].reverse().find((x) => x.projectId === projectId); }
