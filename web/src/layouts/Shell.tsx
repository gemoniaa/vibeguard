import { useState, type ReactNode } from 'react';
import { LayoutDashboard, Radar, History, ShieldCheck, Globe, Wand2, Cpu, LifeBuoy, PanelLeft, FileText, Wrench } from 'lucide-react';
import { Button } from '../components/ui';
import { Search } from '../components/security/Extras';

export const NAV = [
  ['Workspace', [['/', 'Overview', LayoutDashboard], ['/scan', 'Scan', Radar], ['/report', 'Report', FileText], ['/fix', 'Fix', Wrench], ['/history', 'History', History]]],
  ['Protection', [['/auto-guard', 'Auto-Guard', ShieldCheck], ['/site-protection', 'Site Protection', Globe]]],
  ['Intelligence', [['/fixmate', 'FixMate', Wand2], ['/ai', 'AI Settings', Cpu]]],
  ['System', [['/help', 'Help', LifeBuoy]]],
] as const;

export function Shell({ route, user, onSignOut, onSignIn, children }: { route: string; user: string | null; onSignOut(): void; onSignIn(): void; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const toggleTheme = () => { const d = document.documentElement.dataset; d.theme = d.theme === 'light' ? 'dark' : 'light'; };
  return (
    <div className={`shell ${collapsed ? 'collapsed' : ''}`}>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
      <aside className="sidebar">
        <div className="brand"><svg width="22" height="22" viewBox="0 0 100 100" aria-hidden className="mark"><path d="M50 6 88 20 82 62 50 94 18 62 12 20Z" /><path d="M33 50 46 63 69 36" /></svg><span>VibeGuard</span></div>
        <nav aria-label="Main">
          {NAV.map(([group, items]) => (
            <div key={group} className="nav-group">
              <p className="kicker">{group}</p>
              {items.map(([to, label, Icon]) => (
                <a key={to} href={`#${to}`} className={route === to ? 'active' : ''} aria-current={route === to ? 'page' : undefined} aria-label={label} title={collapsed ? label : undefined}>
                  <Icon size={16} strokeWidth={1.6} aria-hidden /><span>{label}</span>
                </a>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      <div className="column">
        <header className="topbar">
          <button type="button" className="icon-btn" aria-label="Toggle sidebar" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}><PanelLeft size={16} /></button>
          <span className="mono muted who">{user ? `@${user}` : 'Not signed in'}</span>
          <span className="spacer" />
          <Search pages={NAV.flatMap(([, items]) => items.map(([to, label]) => [to, label] as const))} />
          <a className="btn btn-quiet" href="/">Classic dashboard</a>
          <Button variant="quiet" onClick={toggleTheme}>Light / dark</Button>
          {user ? <Button onClick={onSignOut}>Sign out</Button> : <Button onClick={onSignIn}>Sign in</Button>}
        </header>
        <main id="main" tabIndex={-1}><div className="page">{children}</div></main>
      </div>
    </div>
  );
}
