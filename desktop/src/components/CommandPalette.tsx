import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal } from './ui';
import { useStore, set } from '../hooks/store';
import { NAV } from '../layouts/Shell';
import { findingService } from '../services';
import { latestScan } from '../hooks/store';

export function CommandPalette({ open, onClose }: { open: boolean; onClose(): void }) {
  const nav = useNavigate();
  const s = useStore();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  useEffect(() => { if (open) { setQ(''); setActive(0); } }, [open]);
  const commands: { label: string; group: string; run(): void }[] = [
    ...NAV.flatMap(([, items]) => items.map(([to, label]) => ({ label, group: 'Go to', run: () => nav(to) }))),
    { label: 'Open latest report', group: 'Action', run: () => nav('/report') },
    { label: 'Fix eligible problems', group: 'Action', run: () => nav('/fix') },
    { label: 'Toggle light / dark theme', group: 'Action', run: () => set((x) => ({ settings: { ...x.settings, theme: x.settings.theme === 'dark' ? 'light' : 'dark' } })) },
    ...s.projects.map((p) => ({ label: `Switch to ${p.name}`, group: 'Project', run: () => set({ currentId: p.id }) })),
    ...(latestScan(s, s.currentId)?.findingIds ?? []).map((id) => ({ label: findingService.get(id)!.title, group: 'Finding', run: () => nav('/report') })),
  ];
  const hits = commands.filter((c) => `${c.group} ${c.label}`.toLowerCase().includes(q.toLowerCase())).slice(0, 12);
  const choose = (i: number) => { const c = hits[i]; if (c) { onClose(); c.run(); } };
  return (
    <Modal open={open} onClose={onClose} title="Command palette" className="palette">
      <input
        // eslint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
        aria-label="Search commands, projects and findings" placeholder="Type a page, action or finding…" value={q}
        role="combobox" aria-expanded aria-controls="cmd-list" aria-activedescendant={hits[active] ? `cmd-${active}` : undefined}
        onChange={(e) => { setQ(e.target.value); setActive(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, hits.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          if (e.key === 'Enter') choose(active);
        }}
      />
      <ul id="cmd-list" role="listbox" aria-label="Results">
        {hits.map((c, i) => (
          <li key={`${c.group}-${c.label}`} id={`cmd-${i}`} role="option" aria-selected={i === active}>
            <button type="button" tabIndex={-1} onClick={() => choose(i)} onPointerEnter={() => setActive(i)}><span className="kicker">{c.group}</span>{c.label}</button>
          </li>
        ))}
        {!hits.length && <li className="muted">No matches. Try a page name.</li>}
      </ul>
    </Modal>
  );
}
