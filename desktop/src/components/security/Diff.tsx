import { useState } from 'react';

export function Diff({ before, after, file }: { before: string; after: string; file: string }) {
  const [mode, setMode] = useState<'diff' | 'split'>('diff');
  const a = before.split('\n'), b = after.split('\n');
  const rows = [
    ...a.map((t) => ({ t, k: b.includes(t) ? 'same' : 'del' })).filter((r) => r.k === 'del'),
    ...b.map((t) => ({ t, k: a.includes(t) ? 'same' : 'add' })),
  ];
  return (
    <figure className="diff">
      <figcaption>
        <span className="mono">{file}</span>
        <span role="group" aria-label="Comparison view">
          <button type="button" aria-pressed={mode === 'diff'} onClick={() => setMode('diff')}>Code diff</button>
          <button type="button" aria-pressed={mode === 'split'} onClick={() => setMode('split')}>Before / after</button>
        </span>
      </figcaption>
      {mode === 'diff' ? (
        <pre>{rows.map((r, i) => <code key={i} className={r.k}>{r.k === 'add' ? '+ ' : r.k === 'del' ? '- ' : '  '}{r.t}{'\n'}</code>)}</pre>
      ) : (
        <div className="split"><div><p className="kicker">Before</p><pre>{before}</pre></div><div><p className="kicker">After</p><pre>{after}</pre></div></div>
      )}
    </figure>
  );
}
