import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { LayoutDashboard, FolderGit2, Radar, History, ShieldCheck, Globe, Wand2, Cpu, Bell, Settings, LifeBuoy, PanelLeft, Search, ChevronsUpDown, ChevronDown, LogOut, User } from 'lucide-react';
import { useStore, set } from '../hooks/store';
import { CommandPalette } from '../components/CommandPalette';
import { Button, toast } from '../components/ui';

export const NAV = [
  ['Workspace', [['/', 'Overview', LayoutDashboard], ['/projects', 'Projects', FolderGit2], ['/scan', 'Scan', Radar], ['/history', 'History', History]]],
  ['Protection', [['/auto-guard', 'Auto-Guard', ShieldCheck], ['/site-protection', 'Site Protection', Globe]]],
  ['Intelligence', [['/fixmate', 'FixMate', Wand2], ['/ai', 'AI Settings', Cpu]]],
  ['System', [['/notifications', 'Notifications', Bell], ['/settings', 'Settings', Settings], ['/help', 'Help', LifeBuoy]]],
] as const;

export function Shell() {
  const s = useStore();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [palette, setPalette] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const project = s.projects.find((p) => p.id === s.currentId) ?? s.projects[0];
  const unread = s.notices.filter((n) => !n.read).length;

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((v) => !v); }
      if (e.key.toLowerCase() === 'b') { e.preventDefault(); setCollapsed((v) => !v); }
    };
    const net = () => setOnline(navigator.onLine);
    addEventListener('keydown', key); addEventListener('online', net); addEventListener('offline', net);
    return () => { removeEventListener('keydown', key); removeEventListener('online', net); removeEventListener('offline', net); };
  }, []);
  useEffect(() => { document.getElementById('main')?.scrollTo(0, 0); }, [pathname]);

  const offline = !online || s.sim.offline;
  return (
    <div className={`shell ${collapsed ? 'collapsed' : ''}`}>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
      <aside className="sidebar">
        <div className="brand"><Mark /><span>VibeGuard</span></div>
        <nav aria-label="Main">
          {NAV.map(([group, items]) => (
            <div key={group} className="nav-group">
              <p className="kicker">{group}</p>
              {items.map(([to, label, Icon]) => (
                <NavLink key={to} to={to} end={to === '/'} aria-label={label} title={collapsed ? label : undefined}>
                  <Icon size={16} strokeWidth={1.6} aria-hidden /><span>{label}</span>
                  {to === '/notifications' && unread > 0 && <em>{unread}</em>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      <div className="column">
        <header className="topbar">
          <button type="button" className="icon-btn" aria-label="Toggle sidebar" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}><PanelLeft size={16} /></button>
          <Menu.Root>
            <Menu.Trigger className="switcher" aria-label="Switch project"><span className="mono">{project?.repo ?? 'No project'}</span><ChevronsUpDown size={14} aria-hidden /></Menu.Trigger>
            <Menu.Portal><Menu.Content className="menu" align="start">
              {s.projects.map((p) => <Menu.Item key={p.id} onSelect={() => set({ currentId: p.id })}>{p.name}<span className="mono muted">{p.repo}</span></Menu.Item>)}
              <Menu.Separator />
              <Menu.Item onSelect={() => nav('/projects')}>Manage projects</Menu.Item>
            </Menu.Content></Menu.Portal>
          </Menu.Root>
          <span className="demo-pill" title="Repositories, findings and integrations are simulated">Demo data · nothing is connected</span>
          <span className="spacer" />
          <button type="button" className="searchbtn" onClick={() => setPalette(true)}><Search size={14} aria-hidden /><span>Search</span><kbd>Ctrl K</kbd></button>
          <button type="button" className="icon-btn" aria-label={`Notifications, ${unread} unread`} onClick={() => nav('/notifications')}><Bell size={16} />{unread > 0 && <i />}</button>
          <Menu.Root>
            <Menu.Trigger className="avatar" aria-label="User menu">{s.user.name.slice(0, 2).toUpperCase()}<ChevronDown size={12} aria-hidden /></Menu.Trigger>
            <Menu.Portal><Menu.Content className="menu" align="end">
              <Menu.Label>{s.user.name}<span className="mono muted">@{s.user.handle}</span></Menu.Label>
              <Menu.Item onSelect={() => nav('/settings/general')}><User size={14} aria-hidden />Profile</Menu.Item>
              <Menu.Item onSelect={() => { set({ auth: 'out' }); toast('Signed out'); }}><LogOut size={14} aria-hidden />Log out</Menu.Item>
            </Menu.Content></Menu.Portal>
          </Menu.Root>
        </header>
        {offline && <div className="banner" role="status">You are offline. Saved reports stay readable; scans and fixes wait until you reconnect.{s.sim.offline && <Button variant="quiet" onClick={() => set({ sim: { ...s.sim, offline: false } })}>End simulation</Button>}</div>}
        {!s.githubConnected && <div className="banner warn" role="status">GitHub is disconnected. Scans are paused.<Button onClick={() => { set({ githubConnected: true }); toast('Reconnected (simulated)'); }}>Reconnect GitHub</Button></div>}
        <main id="main" tabIndex={-1}><div className="page"><Outlet /></div></main>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
    </div>
  );
}
export const Mark = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className="mark">
    <path d="M50 6 88 20 82 62 50 94 18 62 12 20Z" /><path d="M33 50 46 63 69 36" />
  </svg>
);
