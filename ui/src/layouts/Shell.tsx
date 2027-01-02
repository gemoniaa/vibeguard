import { NavLink, Outlet } from 'react-router-dom';
import { Radar, History, ShieldCheck, Cpu, Settings, LifeBuoy, Infinity as Endless } from 'lucide-react';
import { Mark } from '../components/Mark';

export const NAV = [
  ['/', 'Check my app', Radar], ['/always-protect', 'Always protect', ShieldCheck], ['/history', 'Past checks', History],
  ['/endless', 'Endless mode', Endless],
  ['/ai', 'AI setup', Cpu], ['/settings', 'Settings', Settings], ['/help', 'Help', LifeBuoy],
] as const;

export function Shell() {
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><Mark /><span>VibeGuard</span></div>
        <nav aria-label="Main">
          {NAV.map(([to, label, Icon]) => (
            <NavLink key={to} to={to} end={to === '/'}><Icon size={16} strokeWidth={1.6} aria-hidden /><span>{label}</span></NavLink>
          ))}
        </nav>
        <p className="muted made">Made by Piyush Nandi</p>
      </aside>
      <div className="column"><main id="main"><div className="page"><Outlet /></div></main></div>
    </div>
  );
}
