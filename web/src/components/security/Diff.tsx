import { useState } from 'react';

type Row = [' ' | '+' | '-', string];
function lineDiff(a: string, b: string): Row[] | null {
  const A = a ? a.split('\n') : [], B = b ? b.split('\n') : [];
  if (A.length * B.length > 640000) return null;
  const dp = Array.from({ length: A.length + 1 }, () => new Uint16Array(B.length + 1));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: Row[] = []; let i = 0, j = 0;
  while (i < A.length && j < B.length) {
    if (A[i] === B[j]) { out.push([' ', A[i]]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) out.push(['-', A[i++]]);
    else out.push(['+', B[j++]]);
  }
  while (i < A.length) out.push(['-', A[i++]]);
  while (j < B.length) out.push(['+', B[j++]]);
  return out;
}
export function Diff({ file, before, after }: { file: string; before: string; after: string }) {
  const [mode, setMode] = useState<'diff' | 'split'>('diff');
  const [open, setOpen] = useState(false);
  const rows = open ? lineDiff(before || '', after || '') : null;
  return (
    <figure className="diff">
      <figcaption>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}><span className="mono">{file}</span></button>
        {open && <span role="group" aria-label="Comparison view"><button type="button" aria-pressed={mode === 'diff'} onClick={() => setMode('diff')}>Code diff</button> <button type="button" aria-pressed={mode === 'split'} onClick={() => setMode('split')}>Before / after</button></span>}
      </figcaption>
      {open && (mode === 'split' || !rows
        ? <div className="split"><div><p className="kicker">Before</p><pre>{before}</pre></div><div><p className="kicker">After</p><pre>{after}</pre></div></div>
        : <pre>{rows.map(([t, line], i) => <code key={i} className={t === '+' ? 'add patch-add' : t === '-' ? 'del patch-del' : 'same'}>{t} {line}{'\n'}</code>)}</pre>)}
    </figure>
  );
}
