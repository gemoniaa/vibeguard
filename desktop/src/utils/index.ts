import type { Severity } from '../types';
export const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low'];
export const uid = (p = 'id') => `${p}-${Math.random().toString(36).slice(2, 9)}`;
export const fmtDate = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
/** Demo mode only accepts reserved example addresses so sample results are never tied to a real site. */
export function demoUrlError(value: string): string {
  let url: URL;
  try { url = new URL(value); } catch { return 'Enter a full address such as https://my-app.example'; }
  if (url.protocol !== 'https:') return 'The address must start with https://';
  if (!/(\.example|\.test|(^|\.)example\.(com|org|net))$/.test(url.hostname))
    return 'Demo build: use a reserved address ending in .example or .test, so sample results are never attached to a real site.';
  return '';
}
export function download(name: string, text: string, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
