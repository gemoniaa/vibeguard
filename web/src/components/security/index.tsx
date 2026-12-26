// Pieces shared by the report, overview, scan and fix screens.
import { useState, type ReactNode } from 'react';
import type { Area, Finding, Level } from '../../api';
import { Terms } from './Extras';
import { EXPLAIN } from '../../../../dashboard/public/explain.js';

export const LEVEL: Record<Level, string> = { CRITICAL: 'Urgent', HIGH: 'Important', MEDIUM: 'Improve' };
const RAIL: Record<Level, string> = { CRITICAL: 'critical', HIGH: 'high', MEDIUM: 'medium' };
export const plain = (f: { rule: string; title: string }) => EXPLAIN[f.rule]?.what || f.title;
export const findingKey = (f: { rule: string; file: string; title: string }) => `${f.rule}|${f.file}|${f.title}`;
export const Sev = ({ level }: { level: Level }) => <span className={`sev sev-${RAIL[level] ?? 'low'}`}>{LEVEL[level] ?? level}</span>;

export function FindingCard({ finding: f, note, actions }: { finding: Finding; note?: string; actions?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const info = EXPLAIN[f.rule];
  return (
    <article className={`finding sev-rail-${RAIL[f.severity] ?? 'low'}`}>
      <button type="button" className="finding-top" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Sev level={f.severity} />
        <span className="finding-title"><strong>{plain(f)}</strong><span className="mono muted">{f.file}:{f.line}</span></span>
      </button>
      {open && (
        <div className="finding-body">
          {info && <><p>{info.risk}</p><p><strong>What to do:</strong> {info.fix}</p></>}
          <p className="muted">{f.title}</p>
          <Terms text={f.title} />
          {f.fix && <p><strong>Technical fix:</strong> {f.fix}</p>}
          {f.snippet && <pre>{f.snippet}</pre>}
          {note && <p className="note">{note}</p>}
          {actions && <div className="row">{actions}</div>}
        </div>
      )}
    </article>
  );
}

// Only an explicit PASS is shown as passed. Anything unknown is shown as not checked.
const LOOK: Record<string, [string, string]> = { PASS: ['pass', 'PASS'], FAIL: ['fail', 'PROBLEM'], 'NEEDS REVIEW': ['review', 'HAVE A LOOK'] };
export const areaLook = (status: string) => LOOK[status] ?? ['unknown', 'NOT CHECKED'];
export function ContactSheet({ areas }: { areas: Area[] }) {
  return (
    <ul className="sheet">{areas.map((a, i) => {
      const [cls, label] = areaLook(a.status);
      return <li key={a.id} className={`cell ${cls}`}><span className="mono">{String(i + 1).padStart(2, '0')}</span><strong>{a.name}</strong><em className="mono">{label}</em></li>;
    })}</ul>
  );
}
