import { useNavigate } from 'react-router-dom';
import { PageHeader, Button, Empty } from '../components/ui';
import { useStore, set } from '../hooks/store';
import { fmtDate } from '../utils';

export default function Notifications() {
  const s = useStore();
  const nav = useNavigate();
  return (
    <>
      <PageHeader kicker="System" title="Notifications" actions={<><Button disabled={!s.notices.some((n) => !n.read)} onClick={() => set({ notices: s.notices.map((n) => ({ ...n, read: true })) })}>Mark all read</Button><Button disabled={!s.notices.length} onClick={() => set({ notices: [] })}>Clear</Button></>} />
      {s.notices.length ? <ul className="notices">{s.notices.map((n) => (
        <li key={n.id} className={n.read ? '' : 'unread'}>
          <button type="button" onClick={() => { set({ notices: s.notices.map((x) => (x.id === n.id ? { ...x, read: true } : x)) }); nav(n.to); }}>
            <strong>{n.title}{!n.read && <span className="tag on">New</span>}</strong><span>{n.body}</span><small className="mono muted">{fmtDate(n.date)}</small>
          </button>
        </li>
      ))}</ul> : <Empty title="All quiet">Scan results and alerts appear here.</Empty>}
    </>
  );
}
