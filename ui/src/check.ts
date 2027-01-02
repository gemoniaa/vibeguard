// The check and the fix. It lives outside the screens, so a job keeps running while another screen is open,
// and the result is still there after a reload.
import { useSyncExternalStore } from 'react';
import { ask, job, type Event } from './api';
import { autoFixable } from '../../dashboard/public/checklist.js';
import { friendly } from '../../dashboard/public/friendly.js';
import { EXPLAIN } from '../../dashboard/public/explain.js';
import { reasons } from './reasons';
import { aiChoice } from './ai';
import type { Finding, Report, Target } from './types';

export interface Waiting { repo: string; number: number; fixed: number; left: Finding[]; why: string[] }
export interface Done {
  fixed: number;
  names: string[];
  left: Finding[];
  detail: string;
  why: string[];
  limit?: boolean;
  undo?: { repo: string; number: number };
}
export interface State {
  owner: string;
  phase: 'choose' | 'working' | 'results';
  target: Target | null;
  report: Report | null;
  done: Done | null;
  /** a fix on GitHub: being tested, or tested and ready to be added */
  waiting: (Waiting & { status: 'testing' | 'ready'; since: number; database: boolean }) | null;
  retry: boolean;
  work: { title: string; step: string; percent: number; ai: string; lines: string[]; canStop: boolean };
  error: string;
  note: string;
}

const idle = { title: '', step: '', percent: 0, ai: '', lines: [] as string[], canStop: false };
const blank = (owner: string): State => ({ owner, phase: 'choose', target: null, report: null, done: null, waiting: null, retry: false, work: idle, error: '', note: '' });

let state = blank('');
const listeners = new Set<() => void>();
const SCREEN = 'vg2-screen', FOLLOW = 'vg-follow';

const read = <T,>(box: Storage, key: string): T | null => { try { return JSON.parse(box.getItem(key) || 'null') as T; } catch { return null; } };
const write = (box: Storage, key: string, value: unknown) => { try { if (value) box.setItem(key, JSON.stringify(value)); else box.removeItem(key); } catch { /* only a reload is affected */ } };

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  if (state.report && state.phase === 'results') write(sessionStorage, SCREEN, { owner: state.owner, target: state.target, report: state.report, done: state.done, retry: state.retry });
  listeners.forEach((l) => l());
}
export function useCheck() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => state);
}

export const name = (f: Finding) => `${EXPLAIN[f.rule]?.what || f.title} (${f.file})`;
export const fixable = (report: Report) => autoFixable(report.findings, report.stack?.detected);
const say = (e: unknown) => friendly((e as Error).message);

let run = 0; // a newer check makes every older follow-up stop
let stopper: AbortController | null = null;
export const stopWork = () => stopper?.abort();

/** Called once the person is known. Brings back their own last result, never someone else's. */
export function open(owner: string) {
  listenForGuard();
  if (state.owner === owner) return;
  run++;
  state = blank(owner);
  const saved = read<{ owner: string; target: Target; report: Report; done: Done | null; retry: boolean }>(sessionStorage, SCREEN);
  if (saved?.owner === owner) set({ phase: 'results', target: saved.target, report: saved.report, done: saved.done, retry: saved.retry });
  else listeners.forEach((l) => l());
  const waiting = read<Waiting>(localStorage, FOLLOW);
  if (waiting && state.target?.repo === waiting.repo) void follow(waiting);
}

// Live Guard (desktop): clicking its notification checks that folder. Listened for once, for the whole app.
let listening = false;
export function listenForGuard() {
  if (listening || !window.vibeguard) return;
  listening = true;
  window.vibeguard.onOpenFolder((folder) => { location.hash = '#/'; void check({ mode: 'folder', folder }); });
}

export function startOver() {
  run++;
  write(sessionStorage, SCREEN, null);
  write(localStorage, FOLLOW, null);
  set(blank(state.owner));
}

// ---------- the waiting screen ----------
const STAGES: Record<string, [number, string]> = { 1: [10, 'Testing the app before changing it'], 2: [35, 'Writing the fixes'], 3: [75, 'Testing the fixes'], 4: [88, 'Adding the final safety files'], 5: [95, 'Saving the changes'] };

function working(title: string) {
  set({ phase: 'working', error: '', note: '', work: { ...idle, title, step: 'Getting started' } });
}
function progress(percent: number, step: string) {
  set({ work: { ...state.work, percent: Math.max(percent, state.work.percent), step, lines: [...state.work.lines, step].slice(-60) } });
}
function listen(event: Event) {
  if (event.type === 'gate') return progress(event.status === 'ok' ? 15 : 5, String(event.text));
  if (event.type !== 'log') return;
  const line = String(event.line);
  if (line.startsWith('AI_NOW ')) return set({ work: { ...state.work, ai: line.slice(7) } });
  if (line.startsWith('STEP ')) return progress(state.work.percent, line.slice(5));
  const step = line.match(/^PROGRESS (\d+)\|(.+)/);
  if (step) return progress(Number(step[1]), step[2]);
  const stage = line.match(/^\[([1-5])\/5\]/);
  if (stage) progress(...STAGES[stage[1]]);
}
function stoppable() {
  stopper = new AbortController();
  set({ work: { ...state.work, canStop: true } });
  return stopper.signal;
}

// ---------- check ----------
async function audit(target: Target) {
  let report: Report | null = null;
  const signal = stoppable();
  await job('/api/audit', { ...target, appDir: '.' }, (event) => {
    if (event.type === 'report') report = event.report as Report;
    else listen(event);
  }, signal);
  if (!report) throw new Error('The check could not finish. Please try again.');
  return report as Report;
}

export async function check(target: Target, prepareFix = true) {
  run++;
  write(localStorage, FOLLOW, null);
  write(sessionStorage, SCREEN, null);
  set({ ...blank(state.owner), target });
  working('Checking your app');
  try {
    const report = await audit(target);
    set({ phase: 'results', report });
    // on GitHub the fix is made and tested right away; the person only decides whether to add it
    if (prepareFix && target.mode === 'repo' && fixable(report).length) await prepare();
  } catch (e) {
    const stopped = stopper?.signal.aborted;
    set({ phase: 'choose', error: stopped ? '' : say(e) });
  }
}

const nothing = (detail: string, why: string[] = [], limit = false): Done =>
  ({ fixed: 0, names: [], left: state.report?.findings ?? [], detail, why, limit });

// ---------- a folder on this computer ----------
async function fixFolder() {
  const target = state.target!, before = state.report!.findings;
  const where = aiChoice().agent === 'ollama' ? 'The AI runs on your computer, so your code stays here.' : 'Code files are sent to an online AI. Files with secret keys are not sent.';
  if (!confirm(`VibeGuard will change files in your folder. A backup is saved first, so you can undo. ${where} Continue?`)) return;
  working('Fixing your app. Do not edit your files until this finishes.');
  let result: { changed: string[]; notes: string[]; limit: boolean } | null = null;
  try {
    await job('/api/patch', { ...target, appDir: '.', ...aiChoice() }, (event) => {
      if (event.type === 'folder-result') result = event as unknown as typeof result;
      else listen(event);
    });
    if (!result) throw new Error('The fix did not finish. Please try again.');
    const { changed, notes, limit } = result as { changed: string[]; notes: string[]; limit: boolean };
    // check again, so that what is shown is true now and not what the fixer claims
    const report = await audit(target);
    const key = (f: Finding) => `${f.rule}|${f.file}|${f.title}`;
    const still = report.findings.map(key);
    const gone = before.filter((f) => { const i = still.indexOf(key(f)); if (i < 0) return true; still.splice(i, 1); return false; });
    const detail = changed.length ? `Changed ${changed.length} ${changed.length === 1 ? 'file' : 'files'}: ${changed.join(', ')}. Run your app and test it.` : 'No file was changed.';
    set({ phase: 'results', report, retry: limit || !gone.length || notes.some((n) => /not reached in time/.test(n)), done: { fixed: gone.length, names: gone.map(name), left: report.findings, detail, why: reasons(notes), limit } });
  } catch (e) { set({ phase: 'results', error: say(e) }); }
}

export async function undoFolder() {
  if (!confirm('Put the files back the way they were before the last fix?')) return;
  const target = state.target!;
  let result: { restored: string[]; kept: string[] } | null = null;
  try {
    await job('/api/undo-folder', target, (event) => { if (event.type === 'undone') result = event as unknown as typeof result; });
    await check(target);
    const { restored, kept } = result ?? { restored: [], kept: [] } as { restored: string[]; kept: string[] };
    set({ note: `${restored.length} ${restored.length === 1 ? 'file' : 'files'} put back.`, error: kept.length ? `Not undone, because you edited them after the fix: ${kept.join(', ')}` : '' });
  } catch (e) { set({ error: say(e) }); }
}

// ---------- the sample app ----------
async function fixSample() {
  working('Fixing a safe copy of the sample app');
  let left: string[] | null = null, passed = true;
  try {
    await job('/api/patch', { mode: 'demo', appDir: '.', openPr: false, ...aiChoice() }, (event) => {
      if (event.type === 'patch-report') left = (event.report as { remaining: string[] }).remaining;
      else if (event.type === 'gate-result') passed = !!event.passed;
      else listen(event);
    });
    if (!left || !passed) throw new Error('The fix did not pass its safety tests, so it was not accepted.');
    // two problems can read the same: take only as many as are still there
    const still = [...(left as string[])];
    const findings = state.report!.findings;
    const remaining = findings.filter((f) => { const i = still.indexOf(`${f.rule}|${f.file}|${f.title}`); if (i < 0) return false; still.splice(i, 1); return true; });
    set({ phase: 'results', retry: false, done: { fixed: findings.length - remaining.length, names: findings.filter((f) => !remaining.includes(f)).map(name), left: remaining, detail: 'Fixed in a safe copy of the sample app.', why: [] } });
  } catch (e) { set({ phase: 'results', error: say(e) }); }
}

// ---------- GitHub: make the fix, test it, and add it only when the person says so ----------
const ENDS: Record<string, string> = {
  failed: 'Your app did not work with the fix, so nothing was changed.',
  untestable: 'The fix could not be tested, so nothing was changed.',
  outdated: 'Your code changed in the meantime, so nothing was changed.',
  gone: 'The fix was closed, so nothing was changed.',
  stopped: 'Stopped. Nothing was changed.',
};
interface Answer { state: string; since?: string; database?: boolean }
const finish = (w: Waiting, more: object = {}) => ask<Answer>('/api/finish', { repo: w.repo, number: w.number, ...more });

function ended(detail: string, why: string[] = [], limit = false) {
  write(localStorage, FOLLOW, null);
  set({ phase: 'results', waiting: null, retry: true, done: nothing(detail, why, limit) });
}

async function follow(waiting: Waiting) {
  const mine = ++run;
  write(localStorage, FOLLOW, waiting);
  set({ phase: 'results', done: null, retry: false, waiting: { ...waiting, status: 'testing', since: Date.now(), database: false } });
  let misses = 0;
  while (mine === run) {
    let answer: Answer;
    try { answer = await finish(waiting); misses = 0; }
    catch (e) {
      if (++misses > 4) return set({ waiting: null, retry: true, error: say(e) });
      await pause(8000);
      continue;
    }
    if (mine !== run) return;
    if (answer.state === 'testing') {
      set({ waiting: { ...state.waiting!, since: Date.parse(answer.since ?? '') || state.waiting!.since } });
      await pause(8000);
      continue;
    }
    if (answer.state === 'added') return added(waiting);
    if (answer.state === 'ready') return set({ waiting: { ...state.waiting!, status: 'ready', database: !!answer.database } });
    return ended(ENDS[answer.state] || ENDS.gone, waiting.why);
  }
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

function added(w: Waiting) {
  run++;
  write(localStorage, FOLLOW, null);
  const names = (state.report?.findings ?? []).filter((f) => !w.left.some((l) => l.rule === f.rule && l.file === f.file)).map(name);
  set({ phase: 'results', waiting: null, retry: false, done: { fixed: w.fixed, names, left: w.left, detail: 'Tested and added to your project.', why: w.why, undo: { repo: w.repo, number: w.number } } });
}

export async function stopTest() {
  const waiting = state.waiting;
  if (!waiting) return;
  try { await finish(waiting, { stop: true }); run++; ended(ENDS.stopped); }
  catch (e) { set({ error: say(e) }); }
}

export async function addFix() {
  const waiting = state.waiting;
  if (!waiting || !confirm(`Add the tested fix to your project? Your live site may update.${waiting.database ? ' It edits your database file, which Undo cannot take back.' : ''}`)) return;
  try {
    const answer = await finish(waiting, { deploy: true });
    if (answer.state === 'added') return added(waiting);
    run++;
    ended(ENDS[answer.state] || ENDS.gone, waiting.why);
  } catch (e) { set({ error: say(e) }); }
}

export async function undoAdded() {
  const undo = state.done?.undo, target = state.target;
  if (!undo || !target || !confirm('Put your code back to how it was before this fix?')) return;
  try { await ask('/api/undo', undo); await check(target, false); set({ note: 'Your code is back.' }); }
  catch (e) { set({ error: say(e) }); }
}

async function prepare() {
  const repo = state.target!.repo!, report = state.report!;
  const left = report.findings.filter((f) => !fixable(report).includes(f));
  const agreed = `vg-prepare:${repo}`;
  if (!localStorage.getItem(agreed)) {
    if (!confirm("VibeGuard will now prepare and test the fix on GitHub. It adds a small test file to your project. Your app's code changes only when you press Fix my app. Continue?")) return set({ retry: true });
    localStorage.setItem(agreed, '1');
  }
  set({ error: '', done: null, waiting: null });
  try {
    const { pending } = await ask<{ pending: { number: number } | null }>(`/api/fixes?repo=${encodeURIComponent(repo)}`);
    if (pending) return follow({ repo, number: pending.number, fixed: report.findings.length - left.length, left, why: [] });
  } catch { /* GitHub did not answer: the fix below says so if it still does not */ }
  working('Preparing your fix. Keep this window open.');
  const signal = stoppable();
  let pr = '', result: { fixed: number; left: Finding[]; notes?: string[]; limit?: boolean } | null = null;
  try {
    await job('/api/patch', { mode: 'repo', repo, appDir: '.', openPr: true, ...aiChoice() }, (event) => {
      if (event.type === 'pr') pr = String(event.url);
      else if (event.type === 'fix-result') result = event as unknown as typeof result;
      else listen(event);
    }, signal);
    if (!result) throw new Error('The fix did not finish. Please try again.');
    const done = result as { fixed: number; left: Finding[]; notes?: string[]; limit?: boolean };
    const number = Number(pr.split('/pull/')[1]);
    if (number) return follow({ repo, number, fixed: done.fixed, left: done.left, why: reasons(done.notes) });
    ended('VibeGuard could not prepare a safe change.', reasons(done.notes), !!done.limit);
  } catch (e) {
    ended(signal.aborted ? ENDS.stopped : 'The fix could not be prepared.', signal.aborted ? [] : [say(e)]);
  }
}

export function fix() {
  const mode = state.target?.mode;
  if (mode === 'folder') return fixFolder();
  if (mode === 'repo') return state.waiting?.status === 'ready' ? addFix() : prepare();
  return fixSample();
}
