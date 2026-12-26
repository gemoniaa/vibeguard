import { toast } from '../components/ui';
export const when = (iso: string) => new Date(iso).toLocaleString('en-IN');
export async function copy(text: string, done = 'Copied.') {
  try { await navigator.clipboard.writeText(text); toast(done); return true; }
  catch { toast('Copy is blocked here. Select the text and copy it.'); return false; }
}
