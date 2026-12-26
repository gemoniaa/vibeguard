// Talks to dashboard/server.js, which serves this page.
export interface GitHubState {
  user: string | null;
  error: string;
  pending: { userCode: string; url: string } | null;
  canSignIn?: boolean;
}
async function request<T>(path: string, body?: object): Promise<T> {
  const res = await fetch(path, body && { method: 'POST', headers: { 'content-type': 'application/json', 'x-vibeguard': '1' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `VibeGuard did not answer (${res.status}).`);
  return data as T;
}
export const github = {
  status: () => request<GitHubState>('/api/github'),
  login: (stay: boolean) => request('/api/github/login', { stay }),
  checkNow: () => request<GitHubState>('/api/github/check-now', {}),
  logout: () => request('/api/github/logout', {}),
};
