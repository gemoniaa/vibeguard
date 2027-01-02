// The one door to the real VibeGuard: the desktop app answers /api/* with its own program,
// the website answers the same addresses in the browser. No sample data anywhere.
export interface Me {
  signedIn: boolean;
  email?: string;
  username?: string;
  offline?: boolean;
  switched?: boolean;
  changeAfter?: string;
}
export interface NameAnswer { free: boolean; reason?: string; suggestions?: string[] }

export class Refused extends Error {
  constructor(message: string, readonly suggestions: string[] = []) { super(message); }
}

const PLAIN = 'Something went wrong. Please try again.';
const NO_ANSWER = 'VibeGuard did not answer. Check your internet and try again.';
export const CUT = 'The connection was cut while VibeGuard was working. Wait 2 minutes, then check again: a fix may already be waiting. If you use a VPN, turn it off.';

const post = (body: unknown, signal?: AbortSignal): RequestInit =>
  ({ method: 'POST', headers: { 'content-type': 'application/json', 'x-vibeguard': '1' }, body: JSON.stringify(body), signal });

export async function ask<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try { res = await fetch(path, body === undefined ? undefined : post(body)); }
  catch { throw new Refused(NO_ANSWER); }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Refused(data?.error || PLAIN, data?.suggestions || []);
  return data as T;
}

export type Event = { type: string; [key: string]: unknown };

/** A long job: the program sends what it is doing, line by line, until "end". */
export async function job(path: string, body: unknown, on: (event: Event) => void, signal?: AbortSignal) {
  const res = await fetch(path, post(body, signal));
  if (!res.ok || !res.body) throw new Refused((await res.json().catch(() => null))?.error || PLAIN);
  const reader = res.body.getReader(), decoder = new TextDecoder();
  let buffer = '', error = '', ended = false;
  for (;;) {
    const { done, value } = await reader.read().catch(() => { throw new Refused(CUT); });
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split('\n\n');
    buffer = blocks.pop() ?? '';
    for (const block of blocks) {
      if (!block.startsWith('data: ')) continue;
      const event = JSON.parse(block.slice(6)) as Event;
      if (event.type === 'end') ended = true;
      if (event.type === 'error') error = String(event.message);
      else on(event);
    }
  }
  if (error) throw new Refused(error);
  if (!ended) throw new Refused(CUT);
}

export const account = {
  me: () => ask<Me>('/api/account'),
  login: (provider: 'google' | 'github') => ask<{ url?: string }>('/api/account/login', { provider }),
  check: (username: string) => ask<NameAnswer>('/api/account/check', { username }),
  setUsername: (username: string) => ask<Me>('/api/account/username', { username }),
  logout: () => ask<Me>('/api/account/logout', {}),
};
