import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { Report } from '../../api';
import { GLOSSARY } from '../../../../dashboard/public/explain.js';
import { go } from '../../lib/router';

/** A "?" that explains itself on hover or keyboard focus. */
export function Tip({ children }: { children: ReactNode }) {
  const id = useId();
  return <span className="tip" tabIndex={0} aria-describedby={id}>?<span role="tooltip" id={id}>{children}</span></span>;
}
/** Explanations for the technical words found in a title. */
export function Terms({ text }: { text: string }) {
  const found = Object.entries(GLOSSARY).filter(([w]) => new RegExp(`\\b${w}\\b`, 'i').test(text));
  return <>{found.map(([w, meaning]) => <p key={w} className="muted"><strong>{w}:</strong> {meaning}</p>)}</>;
}
/** Same formula as the classic advanced dashboard. No score when the code was not checked. */
export function Score({ report, codeChecked }: { report: Report; codeChecked: boolean }) {
  const { CRITICAL, HIGH, MEDIUM } = report.summary;
  const value = Math.round(100 * Math.exp(-(CRITICAL * 12 + HIGH * 6 + MEDIUM * 2) / 70));
  const unchecked = (report.areas ?? []).filter((a) => a.status === 'NOT VERIFIED').length;
  return (
    <p className="score">
      {codeChecked ? <><strong>{value}</strong><span>/100 security score</span></> : <span>No score: your code was not checked.</span>}
      <Tip>Counted only from the problems found. {unchecked} areas could not be checked, so a high score does not mean safe.</Tip>
    </p>
  );
}

export function Search({ pages }: { pages: readonly (readonly [string, string])[] }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((v) => !v); } };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  useEffect(() => {
    if (open && !box.current?.open) { setQ(''); setAt(0); box.current?.showModal(); }
    if (!open && box.current?.open) box.current.close();
  }, [open]);
  const list = pages.filter(([, label]) => label.toLowerCase().includes(q.toLowerCase()));
  const pick = (to: string) => { setOpen(false); go(to); };
  return (
    <>
      <button type="button" className="btn btn-default" onClick={() => setOpen(true)}>Search <kbd>Ctrl K</kbd></button>
      <dialog ref={box} className="palette" aria-label="Search screens" onClose={() => setOpen(false)}>
        <input autoFocus aria-label="Search" placeholder="Go to…" value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(at + 1, list.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(at - 1, 0)); }
            if (e.key === 'Enter' && list[at]) pick(list[at][0]);
          }} />
        <ul>{list.map(([to, label], i) => <li key={to}><button type="button" aria-current={i === at} onClick={() => pick(to)}>{label}</button></li>)}</ul>
      </dialog>
    </>
  );
}
