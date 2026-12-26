// The waiting fix: look at it, accept it, or undo the last one.
import { useCallback, useEffect, useState } from 'react';
import { api, type FixState } from '../../api';
import { Button, Confirm, Panel } from '../ui';

const WORDS = {
  passed: 'Tested: your app still builds and its tests pass.',
  waiting: 'Testing the fix now. This takes a few minutes.',
  failed: 'Do not use this fix: your app fails with it.',
  unchecked: 'This fix could not be tested. Turn on auto-protect to test fixes, or try it yourself.',
};
export function useFixes(repo: string) {
  const [data, setData] = useState<{ repo: string; fixes: FixState } | null>(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    let current = true; // a slow answer for another project must not be shown
    setError('');
    if (repo) api.fixes(repo).then((fixes) => current && setData({ repo, fixes }), (e) => current && (setData(null), setError(e.message)));
    return () => { current = false; };
  }, [repo, tick]);
  const fixes = data?.repo === repo ? data.fixes : null;
  useEffect(() => {
    if (fixes?.pending?.check !== 'waiting') return;
    const t = setTimeout(refresh, 15000);
    return () => clearTimeout(t);
  }, [fixes, refresh]);
  return { fixes, error, refresh };
}

export function GuardCard({ repo, fixes, error, refresh }: { repo: string } & ReturnType<typeof useFixes>) {
  const [ask, setAsk] = useState<'accept' | 'undo' | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => setNote(''), [repo]);
  const pending = fixes?.pending, last = fixes?.last;
  const untested = pending?.check !== 'passed';
  async function act(work: () => Promise<unknown>) {
    setBusy(true); setNote('');
    try { await work(); } catch (e) { setNote((e as Error).message); }
    setBusy(false); refresh();
  }
  return (
    <Panel title="Waiting fix" aside={<span className="mono muted">{repo}</span>}>
      <p role="status">{error || (!fixes ? 'Looking at your project…' : pending ? `A fix is waiting. ${WORDS[pending.check]}${pending.warning ? ` Look carefully: ${pending.warning}.` : ''}` : 'No fix is waiting.')}</p>
      {pending && <details><summary>See what changes</summary>{pending.files.map((f) => <div key={f.name}><p className="mono">{f.name}</p><pre tabIndex={0}>{f.patch}</pre></div>)}<a href={pending.url} target="_blank" rel="noopener">Open on GitHub</a></details>}
      <div className="row">
        {pending && pending.check !== 'failed' && pending.check !== 'waiting' && <Button variant="primary" disabled={busy} onClick={() => setAsk('accept')}>{untested ? 'Accept without testing' : 'Accept fix'}</Button>}
        {last && <Button disabled={busy} onClick={() => setAsk('undo')}>Undo last fix</Button>}
        {error && <Button onClick={refresh}>Try again</Button>}
      </div>
      {note && <p className="note error" role="alert">{note}</p>}
      <Confirm open={ask === 'accept'} onClose={() => setAsk(null)} title={untested ? 'This fix was NOT tested' : 'Add this fix to your project?'}
        description={[untested ? 'It may break your app.' : 'It will be merged on GitHub.', pending?.warning ? `Note: ${pending.warning}.` : '', 'Your live site may update right away.'].filter(Boolean).join(' ')}
        ack="I have looked at the changes and want to add them." confirmLabel="Accept fix"
        onConfirm={() => pending && void act(() => api.accept(repo, pending.number, pending.sha, untested))} />
      <Confirm open={ask === 'undo'} onClose={() => setAsk(null)} title="Undo the last fix?" description="Your code goes back to how it was before the last fix. Automatic merging is turned off."
        ack="Put my code back." confirmLabel="Undo" onConfirm={() => last && void act(() => api.undo(repo, last.number))} />
    </Panel>
  );
}
