// Installing Ollama and downloading a model. It lives outside the screen, so a download
// keeps going while another screen is open.
import { useSyncExternalStore } from 'react';
import { ask, job } from './api';
import { friendly } from '../../dashboard/public/friendly.js';

export interface LocalAi {
  ok: boolean; running: boolean; installed: boolean; canInstall: boolean; message: string; model?: string;
  downloaded?: string[];
  models: { name: string; sizeGb: number; note?: string }[];
  suggestion: { model?: { name: string }; reason: string };
  specs: { cpu: string; cores: number; ramGb: number; diskGb: number | null; gpu?: { name: string; vramGb?: number } };
}
export type Task = 'install' | 'download';
interface State { info: LocalAi | null; task: Task | null; paused: Task | null; percent: number | null; status: string; canPause: boolean; error: string }

let state: State = { info: null, task: null, paused: null, percent: null, status: '', canPause: true, error: '' };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };
export const useOllama = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => state);

let abort: AbortController | null = null, cancelled = false;
let samples: [number, number][] = [];

export async function lookAgain() {
  try { set({ info: await ask<LocalAi>('/api/local-ai') }); }
  catch (e) { set({ error: friendly((e as Error).message) }); }
}

function duration(seconds: number) {
  if (seconds < 60) return `${Math.ceil(seconds)} sec`;
  const mins = Math.ceil(seconds / 60);
  return mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} hr ${mins % 60} min`;
}
/** Size, speed and time left, measured over the last few seconds. */
function speed(completed = 0, total = 0) {
  const now = Date.now();
  if (samples.length && completed < samples[samples.length - 1][1]) samples = [];
  samples.push([now, completed]);
  while (samples.length > 2 && now - samples[0][0] > 4000) samples.shift();
  const rate = (completed - samples[0][1]) / ((now - samples[0][0]) / 1000);
  const gb = (n: number) => (n / 1e9).toFixed(2);
  const parts = total ? [`${gb(completed)} of ${gb(total)} GB`] : [];
  if (rate > 0) {
    parts.push(rate >= 1e6 ? `${(rate / 1e6).toFixed(1)} MB/s` : `${Math.round(rate / 1e3)} KB/s`);
    if (total > completed) parts.push(`${duration((total - completed) / rate)} left`);
  }
  return parts.join(' · ');
}

async function removeInstallerAndReset() {
  await ask('/api/local-ai/cancel-install', {}).catch(() => {});
  set({ task: null, paused: null, percent: null, status: 'Download cancelled.', canPause: true });
}

export async function transfer(task: Task, model?: string) {
  if (state.task) return;
  abort = new AbortController();
  cancelled = false;
  samples = [];
  set({ task, paused: null, percent: state.paused === task ? state.percent : 0, status: 'Preparing...', error: '', canPause: true });
  try {
    await job(task === 'install' ? '/api/local-ai/install' : '/api/local-ai/pull', task === 'install' ? {} : { model }, (event) => {
      if (event.type !== 'progress') return;
      const percent = event.percent as number | null, status = String(event.status);
      set({
        canPause: percent !== null || status === 'pulling manifest', // no pause while installing
        percent: percent ?? state.percent,
        status: percent === null ? `${status}...` : [`${task === 'install' ? 'Downloading Ollama' : 'Downloading'}: ${percent}%`, speed(event.completed as number, event.total as number)].filter(Boolean).join(' · '),
      });
    }, abort.signal);
    set({ task: null, percent: null, status: task === 'install' ? 'Ollama is ready.' : 'Model downloaded.' });
    await lookAgain();
  } catch (e) {
    if (cancelled) {
      if (task === 'install') await removeInstallerAndReset();
      else set({ task: null, paused: null, percent: null, status: 'Download cancelled.' });
      return void lookAgain();
    }
    const paused = abort.signal.aborted;
    set({
      task: null, paused: task, canPause: true,
      status: paused ? `Paused at ${state.percent ?? 0}%. The downloaded part is saved.` : 'It stopped.',
      error: paused ? '' : friendly((e as Error).message),
    });
  }
}

export const pause = () => abort?.abort();

export async function cancel() {
  if (!confirm('Cancel this download?')) return;
  if (state.task) { cancelled = true; abort?.abort(); return; }
  if (state.paused === 'install') await removeInstallerAndReset();
  else set({ paused: null, percent: null, status: 'Download cancelled.' });
}
