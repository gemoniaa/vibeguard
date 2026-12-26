// The Ollama download or install. It lives outside the screen so it keeps running while the person moves around.
import { useSyncExternalStore } from 'react';
import { api, stream } from '../api';

export interface Transfer { kind: 'pull' | 'install'; model: string; phase: 'running' | 'paused' | 'failed' | 'done'; percent: number; text: string; canStop: boolean }
let transfer: Transfer | null = null, abort: AbortController | null = null, cancelled = false;
const listeners = new Set<() => void>();
const set = (t: Transfer | null) => { transfer = t; listeners.forEach((l) => l()); };
export const useTransfer = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => transfer);

export function duration(seconds: number) {
  if (seconds < 60) return `${Math.ceil(seconds)} sec`;
  const mins = Math.ceil(seconds / 60);
  const days = Math.floor(mins / 1440), hours = Math.floor((mins % 1440) / 60), rest = mins % 60;
  if (days) return `${days} day${days > 1 ? 's' : ''} ${hours} hr`;
  return hours ? `${hours} hr ${rest} min` : `${rest} min`;
}

export async function start(kind: Transfer['kind'], model: string) {
  if (transfer?.phase === 'running') return;
  abort = new AbortController(); cancelled = false;
  const label = kind === 'pull' ? 'Downloading' : 'Downloading Ollama';
  set({ kind, model, phase: 'running', percent: 0, text: 'Preparing…', canStop: true });
  let samples: [number, number][] = [];
  try {
    await stream(kind === 'pull' ? '/api/local-ai/pull' : '/api/local-ai/install', kind === 'pull' ? { model } : {}, (e) => {
      if (e.type !== 'progress') return;
      let text = `${e.status}…`;
      if (e.percent !== null) {
        const now = Date.now(); // speed and time left, over the last few seconds
        if (samples.length && e.completed < samples[samples.length - 1][1]) samples = [];
        samples.push([now, e.completed]);
        while (samples.length > 2 && now - samples[0][0] > 4000) samples.shift();
        const rate = (e.completed - samples[0][1]) / ((now - samples[0][0]) / 1000);
        const gb = (n: number) => (n / 1e9).toFixed(2);
        const parts = [`${label}: ${e.percent}%`, e.total ? `${gb(e.completed)} of ${gb(e.total)} GB` : ''];
        if (rate > 0) parts.push(rate >= 1e6 ? `${(rate / 1e6).toFixed(1)} MB/s` : `${Math.round(rate / 1e3)} KB/s`, e.total > e.completed ? `${duration((e.total - e.completed) / rate)} left` : '');
        text = parts.filter(Boolean).join(' · ');
      }
      // no pause while installing
      set({ ...transfer!, percent: e.percent ?? transfer!.percent, text, canStop: !(e.percent === null && e.status !== 'pulling manifest') });
    }, abort.signal);
    set({ ...transfer!, phase: 'done', percent: 100, text: kind === 'pull' ? 'Model downloaded.' : 'Ollama is ready.' });
  } catch (e) {
    if (cancelled) return finishCancel();
    if (abort.signal.aborted) set({ ...transfer!, phase: 'paused', text: `Paused at ${transfer!.percent}%. The downloaded part is saved.` });
    else set({ ...transfer!, phase: 'failed', text: `It stopped. ${(e as Error).message}` });
  }
}
export const pause = () => abort?.abort();
async function finishCancel() {
  try { if (transfer?.kind === 'install') await api.cancelInstall(); set(null); }
  catch (e) { set({ ...transfer!, phase: 'failed', text: (e as Error).message }); }
}
export function cancel() {
  cancelled = true;
  if (transfer?.phase === 'running') abort?.abort();
  else void finishCancel();
}
export const clear = () => { if (transfer?.phase !== 'running') set(null); };
