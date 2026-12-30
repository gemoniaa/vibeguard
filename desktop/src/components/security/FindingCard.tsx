import { useState, type ReactNode } from 'react';
import { ChevronDown, RotateCw, Wrench, Hand } from 'lucide-react';
import type { Finding, FindingState } from '../../types';
import { SeverityTag, Button } from '../ui';

export const STATE_LABEL: Record<FindingState, string> = { open: 'Open', 'fix-applied': 'Fix applied, rescan to verify', addressed: 'Marked addressed, rescan to verify', rejected: 'Fix rejected', resolved: 'Resolved by rescan' };

export function FindingCard({ finding: f, state = 'open', actions }: { finding: Finding; state?: FindingState; actions?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [flipped, setFlipped] = useState(false);
  return (
    <article className={`finding sev-rail-${f.severity}`}>
      <button type="button" className="finding-top" aria-expanded={open} onClick={() => setOpen(!open)}>
        <SeverityTag level={f.severity} />
        <span className="finding-title"><strong>{f.title}</strong><span className="mono muted">{f.location}</span></span>
        <span className="tag">{f.autoFix ? <><Wrench size={12} aria-hidden />Auto-fixable</> : <><Hand size={12} aria-hidden />Manual</>}</span>
        <ChevronDown size={16} aria-hidden className={open ? 'up' : ''} />
      </button>
      {open && (
        <div className="finding-body">
          {state !== 'open' && <p className="note">{STATE_LABEL[state]}</p>}
          <div className={`flip ${flipped ? 'flipped' : ''}`}>
            <div className="face front" inert={flipped}>
              <dl>
                <dt>What is wrong</dt><dd>{f.explanation}</dd>
                <dt>Why it matters</dt><dd>{f.why}</dd>
                <dt>Suggested fix</dt><dd>{f.fix}</dd>
              </dl>
            </div>
            <div className="face back" inert={!flipped}>
              <p className="kicker">Technical details</p>
              <p>{f.technical}</p>
              <p className="mono">{f.location} · {f.id}</p>
              <pre>{f.before}</pre>
            </div>
          </div>
          <div className="row">
            <Button variant="quiet" onClick={() => setFlipped(!flipped)} aria-pressed={flipped}><RotateCw size={14} aria-hidden />{flipped ? 'Back to plain English' : 'Technical details'}</Button>
            {actions}
          </div>
        </div>
      )}
    </article>
  );
}
