import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { MoreHorizontal } from 'lucide-react';
import { PageHeader, Panel, Button, Modal, Confirm, Empty, Skeleton, Checkbox, toast } from '../components/ui';
import { useScanGate } from '../components/ScanGate';
import { useStore, set, latestScan, updateProject, recordConsent } from '../hooks/store';
import { projectService } from '../services';
import { demoUrlError, fmtDate } from '../utils';
import { colourFlood } from '../components/effects/Transitions';
import type { Project } from '../types';

export default function Projects() {
  const s = useStore();
  const nav = useNavigate();
  const { request, gate } = useScanGate();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Project | null>(null);
  return (
    <>
      <PageHeader kicker="Workspace" title="Projects" actions={<Button variant="primary" onClick={() => setAdding(true)}>Add project</Button>}>Each project is one repository and, optionally, its live site.</PageHeader>
      {s.projects.length === 0 ? <Empty title="No projects" action={<Button onClick={() => setAdding(true)}>Add your first</Button>}>Nothing is being guarded.</Empty> : (
        <div className="table-wrap"><table>
          <thead><tr><th>Project</th><th>Website</th><th>Last scan</th><th>Security status</th><th>Auto-Guard</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{s.projects.map((p) => {
            const scan = latestScan(s, p.id);
            return (
              <tr key={p.id} onContextMenu={(e) => { e.preventDefault(); e.currentTarget.querySelector<HTMLButtonElement>('.ctx')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }}>
                <td><Link to={`/projects/${p.id}`} onClick={() => set({ currentId: p.id })}>{p.name}</Link><small className="mono muted">{p.repo}</small></td>
                <td className="mono">{p.website}</td>
                <td>{scan ? fmtDate(scan.date) : 'Never'}</td>
                <td>{scan ? (scan.findingIds.length ? `${scan.findingIds.length} open findings` : 'No findings') : 'Not verified'}</td>
                <td>{p.autoGuard ? 'On' : 'Off'}</td>
                <td>
                  <Menu.Root>
                    <Menu.Trigger className="icon-btn ctx" aria-label={`Actions for ${p.name}`}><MoreHorizontal size={16} /></Menu.Trigger>
                    <Menu.Portal><Menu.Content className="menu" align="end">
                      <Menu.Item onSelect={() => { set({ currentId: p.id }); nav(`/projects/${p.id}`); }}>Details</Menu.Item>
                      <Menu.Item onSelect={() => { set({ currentId: p.id }); request(p.id); }}>Rescan</Menu.Item>
                      <Menu.Item className="danger" onSelect={() => setRemoving(p)}>Remove</Menu.Item>
                    </Menu.Content></Menu.Portal>
                  </Menu.Root>
                </td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
      <AddProject open={adding} onClose={() => setAdding(false)} />
      <Confirm open={!!removing} onClose={() => setRemoving(null)} title={`Remove ${removing?.name}?`} description="Removes the project and its scan history from VibeGuard. Your GitHub repository is not touched." ack="I understand the scan history will be deleted." confirmLabel="Remove project"
        onConfirm={() => { const id = removing!.id; set((x) => { const projects = x.projects.filter((p) => p.id !== id); return { projects, scans: x.scans.filter((c) => c.projectId !== id), fixes: x.fixes.filter((c) => c.projectId !== id), currentId: projects[0]?.id ?? '' }; }); toast('Project removed'); }} />
      {gate}
    </>
  );
}
function AddProject({ open, onClose }: { open: boolean; onClose(): void }) {
  const s = useStore();
  const [repos, setRepos] = useState<string[] | null>(null);
  const [repo, setRepo] = useState('');
  const [githubRepo, setGithubRepo] = useState('');
  const [folder, setFolder] = useState('');
  const [targetMode, setTargetMode] = useState<'folder' | 'repo' | 'passive'>('folder');
  const [url, setUrl] = useState('');
  const [own, setOwn] = useState(false);
  const [operationError, setOperationError] = useState('');
  const desktop = !!window.vibeguard;
  useEffect(() => {
    if (!open) return;
    setRepo(''); setGithubRepo(''); setFolder(''); setTargetMode('folder'); setUrl(''); setOwn(false); setOperationError('');
    if (window.vibeguard && !s.githubConnected) { setRepos([]); return; }
    setRepos(null);
    void projectService.availableRepos().then(setRepos).catch((reason: Error) => setOperationError(reason.message));
  }, [open, s.githubConnected]);
  const free = repos?.filter((r) => !s.projects.some((p) => p.repo === r));
  const error = url ? demoUrlError(url) : '';
  let validPassiveUrl = false;
  if (desktop && targetMode === 'passive' && url) {
    try {
      const parsed = new URL(url);
      validPassiveUrl = ['http:', 'https:'].includes(parsed.protocol) && !!parsed.hostname && !parsed.username && !parsed.password;
    } catch { validPassiveUrl = false; }
  }
  async function add() {
    const target = desktop && targetMode === 'folder'
      ? { mode: 'folder' as const, folder }
      : desktop && targetMode === 'repo'
        ? { mode: 'repo' as const, repo: githubRepo, appDir: '.' }
        : desktop ? { mode: 'passive' as const, url }
      : undefined;
    const source = desktop ? targetMode === 'folder' ? folder : targetMode === 'repo' ? githubRepo : url : repo;
    const sourceName = desktop && targetMode === 'folder' ? (folder.split(/[\\/]/).filter(Boolean).at(-1) || 'Local project')
      : desktop && targetMode === 'repo' ? githubRepo.split('/')[1]
        : desktop ? new URL(url).hostname
          : repo.split('/')[1];
    const baseId = sourceName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'project';
    const id = s.projects.some((project) => project.id === baseId) ? `${baseId}-${Date.now().toString(36)}` : baseId;
    const stack = desktop ? [] : await projectService.detectStack(repo);
    set((x) => ({ currentId: id, projects: [...x.projects, {
      id,
      name: sourceName.split('-').map((w) => w[0]?.toUpperCase() + w.slice(1)).join(' '),
      repo: source,
      website: desktop ? targetMode === 'passive' ? url : '' : url,
      domain: desktop && targetMode === 'passive' ? new URL(url).hostname : '',
      stack,
      autoGuard: false,
      lastScanId: null,
      findingStates: {},
      ...(target ? { backendTarget: target } : {}),
    }] }));
    recordConsent(`authorisation:${id}`, true);
    colourFlood(); toast('Project added'); onClose();
  }
  return (
    <Modal open={open} onClose={onClose} title="Add a project" description={desktop ? 'Choose a local folder, GitHub repository, or website. VibeGuard will scan only after you confirm permission.' : 'Sample repositories. Nothing is read from GitHub.'}>
      {desktop ? (
        <>
          <label className="field">Project type<select value={targetMode} onChange={(event) => setTargetMode(event.target.value as typeof targetMode)}>
            <option value="folder">Local folder</option><option value="repo">GitHub repository</option><option value="passive">Website checks</option>
          </select></label>
          {targetMode === 'folder' && <>
            <Button onClick={() => { void window.vibeguard?.pickFolder().then((path) => { if (path) setFolder(path); }).catch((reason: Error) => setOperationError(reason.message)); }}>Choose local project folder</Button>
            {folder && <p className="mono muted">{folder}</p>}
          </>}
          {targetMode === 'repo' && (s.githubConnected ? <>
            <label className="field">GitHub repository<select value={githubRepo} onChange={(e) => setGithubRepo(e.target.value)}>
              <option value="">Choose a repository…</option>
              {(free ?? []).map((name) => <option key={name}>{name}</option>)}
            </select></label>
            {repos === null && <Skeleton lines={2} />}
          </> : <p className="note">Connect GitHub in Settings before adding a repository.</p>)}
          {targetMode === 'passive' && <label className="field">Website URL<input type="url" value={url} onChange={(event) => setUrl(event.target.value.trim())} placeholder="https://example.com" />
            {url && !validPassiveUrl && <small className="error" role="alert">Enter a valid HTTP or HTTPS website URL.</small>}</label>}
          <Checkbox checked={own} onChange={setOwn}>I own this project or have permission to test it.</Checkbox>
          {operationError && <small className="error" role="alert">{operationError}</small>}
          <div className="dialog-actions"><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={(targetMode === 'folder' && !folder) || (targetMode === 'repo' && !githubRepo) || (targetMode === 'passive' && !validPassiveUrl) || !own} onClick={() => void add()}>Add project</Button></div>
        </>
      ) : !free ? <Skeleton /> : free.length === 0 ? <Empty title="All sample repositories are added" /> : (
        <>
          <label className="field">Repository<select value={repo} onChange={(e) => { setRepo(e.target.value); setUrl(e.target.value ? `https://${e.target.value.split('/')[1]}.example` : ''); }}><option value="">Choose…</option>{free.map((r) => <option key={r}>{r}</option>)}</select></label>
          <label className="field">Website<input value={url} onChange={(e) => setUrl(e.target.value)} />{error && <small className="error" role="alert">{error}</small>}</label>
          <Checkbox checked={own} onChange={setOwn}>I own this project or have permission to test it.</Checkbox>
          <div className="dialog-actions"><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!repo || !url || !!error || !own} onClick={() => void add()}>Add project</Button></div>
        </>
      )}
    </Modal>
  );
}
export function ProjectDetail() {
  const { id } = useParams();
  const s = useStore();
  const { request, gate } = useScanGate();
  const p = s.projects.find((x) => x.id === id);
  const [domain, setDomain] = useState(p?.domain ?? '');
  if (!p) return <Empty title="Project not found" action={<Link className="btn btn-default" to="/projects">Back to projects</Link>} />;
  const scans = s.scans.filter((x) => x.projectId === p.id).reverse();
  return (
    <>
      <PageHeader kicker={p.repo} title={p.name} actions={<><Button variant="primary" onClick={() => request(p.id)}>Rescan</Button><Link className="btn btn-default" to="/report" onClick={() => set({ currentId: p.id })}>Report</Link></>} />
      <div className="grid-7-5">
        <Panel title="Details">
          <dl className="data-list">
            <div><dt>Repository</dt><dd className="mono">{p.repo}</dd></div>
            <div><dt>Website</dt><dd className="mono">{p.website}</dd></div>
            <div><dt>Stack</dt><dd>{p.stack.join(', ')}</dd></div>
            <div><dt>Auto-Guard</dt><dd>{p.autoGuard ? 'On' : 'Off'} · <Link to="/auto-guard">change</Link></dd></div>
          </dl>
          <form className="inline-form" onSubmit={(e) => { e.preventDefault(); updateProject(p.id, () => ({ domain })); toast('Domain saved'); }}>
            <label className="field">Domain<input value={domain} onChange={(e) => setDomain(e.target.value.trim())} /></label><Button type="submit">Save</Button>
          </form>
        </Panel>
        <Panel title="Scans">{scans.length ? <ul className="list">{scans.map((x) => <li key={x.id}><Link to="/history">{fmtDate(x.date)} · {x.findingIds.length} findings</Link></li>)}</ul> : <Empty title="No scans yet" />}</Panel>
      </div>
      {gate}
    </>
  );
}
