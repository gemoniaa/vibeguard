import * as D from '@radix-ui/react-dialog';
import { useEffect, useId, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Check, X, CircleDashed, X as Close } from 'lucide-react';
import type { AreaStatus, Severity } from '../../types';

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'default' | 'quiet' | 'danger'; why?: string };
/** `why` explains a disabled button, visibly. */
export function Button({ variant = 'default', why, className = '', type = 'button', ...p }: BtnProps) {
  const id = useId();
  const btn = <button type={type} className={`btn btn-${variant} ${className}`} aria-describedby={p.disabled && why ? id : undefined} {...p} />;
  return p.disabled && why ? <span className="btn-wrap">{btn}<small id={id} className="why">{why}</small></span> : btn;
}
export function PageHeader({ kicker, title, children, actions }: { kicker: string; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-head">
      <div><p className="kicker">{kicker}</p><h1>{title}</h1>{children && <p className="lede">{children}</p>}</div>
      {actions && <div className="actions">{actions}</div>}
    </header>
  );
}
export function Panel({ title, aside, children, className = '' }: { title?: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`panel ${className}`}>
      {(title || aside) && <div className="panel-head">{title && <h2>{title}</h2>}{aside}</div>}
      {children}
    </section>
  );
}
export const SeverityTag = ({ level }: { level: Severity }) => <span className={`sev sev-${level}`}>{level}</span>;
export function StatusTag({ status }: { status: AreaStatus }) {
  const Icon = status === 'PASS' ? Check : status === 'FAIL' ? X : CircleDashed;
  return <span className={`status status-${status === 'NOT VERIFIED' ? 'unknown' : status.toLowerCase()}`}><Icon size={12} aria-hidden />{status}</span>;
}
export function Checkbox({ checked, onChange, children }: { checked: boolean; onChange(v: boolean): void; children: ReactNode }) {
  return <label className="check"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /><span>{children}</span></label>;
}
export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange(v: boolean): void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className="toggle" onClick={() => onChange(!checked)}>
      <span className="knob" aria-hidden /><span>{label}</span><span className="mono muted">{checked ? 'On' : 'Off'}</span>
    </button>
  );
}
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="empty"><h3>{title}</h3>{children && <p>{children}</p>}{action}</div>;
}
export function Problem({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="empty problem" role="alert"><h3>{title}</h3>{children && <p>{children}</p>}{action}</div>;
}
export const Skeleton = ({ lines = 3 }: { lines?: number }) => (
  <div className="skeleton" role="status" aria-label="Loading">{Array.from({ length: lines }, (_, i) => <span key={i} style={{ width: `${92 - i * 13}%` }} />)}</div>
);
export function Progress({ value, label }: { value: number; label: string }) {
  return <div className="progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value)}><span style={{ width: `${value}%` }} /></div>;
}

export function Modal({ open, onClose, title, description, children, className = '' }: { open: boolean; onClose(): void; title: string; description?: string; children: ReactNode; className?: string }) {
  return (
    <D.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <D.Portal>
        <D.Overlay className="overlay" />
        <D.Content className={`dialog ${className}`} aria-describedby={description ? undefined : undefined}>
          <div className="dialog-head">
            <D.Title>{title}</D.Title>
            <D.Close className="icon-btn" aria-label="Close"><Close size={16} /></D.Close>
          </div>
          <D.Description className={description ? 'muted' : 'sr-only'}>{description ?? title}</D.Description>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
/** Confirmation with an explicit, unticked acknowledgement. */
export function Confirm({ open, onClose, onConfirm, title, description, ack, confirmLabel, children }: { open: boolean; onClose(): void; onConfirm(): void; title: string; description: string; ack: string; confirmLabel: string; children?: ReactNode }) {
  const [ok, setOk] = useState(false);
  useEffect(() => { if (open) setOk(false); }, [open]);
  return (
    <Modal open={open} onClose={onClose} title={title} description={description}>
      {children}
      <Checkbox checked={ok} onChange={setOk}>{ack}</Checkbox>
      <div className="dialog-actions">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!ok} onClick={() => { onClose(); onConfirm(); }}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}

let push: (m: string) => void = () => {};
export const toast = (message: string) => push(message);
export function Toaster() {
  const [items, setItems] = useState<{ id: number; m: string }[]>([]);
  useEffect(() => {
    let n = 0;
    push = (m) => { const id = ++n; setItems((x) => [...x.slice(-2), { id, m }]); setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 4000); };
    return () => { push = () => {}; };
  }, []);
  return <div className="toasts" role="status" aria-live="polite">{items.map((t) => <div key={t.id} className="toast">{t.m}</div>)}</div>;
}
