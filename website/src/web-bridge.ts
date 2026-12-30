type BackendEvent = { type: string; [key: string]: unknown };
type RequestOptions = {
  method?: 'GET' | 'POST';
  body?: Record<string, unknown>;
  signal?: AbortSignal;
  onProgress?: (event: BackendEvent) => void;
};

function isolateWebStorage() {
  const storage = window.localStorage;
  const webStateKey = 'vibeguard-web-state-v1';
  const mapKey = (key: string) => key === 'vibeguard-desktop-state-v1' ? webStateKey : key;
  const scoped = new Proxy(storage, {
    get(target, property) {
      if (property === 'getItem') return (key: string) => target.getItem(mapKey(key));
      if (property === 'setItem') return (key: string, value: string) => target.setItem(mapKey(key), value);
      if (property === 'removeItem') return (key: string) => target.removeItem(mapKey(key));
      const value = Reflect.get(target, property, target) as unknown;
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  Object.defineProperty(window, 'localStorage', { configurable: true, value: scoped });
}

isolateWebStorage();

const routes: [string, RegExp][] = [
  ['GET', /^\/api\/(state|local-ai|starred|keys|protected|fixes|history|github|account|account\/usage)$/],
  ['GET', /^\/api\/(report|patches)\/[A-Za-z0-9._-]{1,160}$/],
  ['POST', /^\/api\/(local-ai\/(pull|cancel-install|install)|keys|accept|undo|protect|cloudflare\/(preview|apply|remove)|fixmate|left-prompt|github\/(login|check-now|move|keep|logout|repos|check)|audit|patch|undo-folder|history\/delete|account\/(login|check|username|logout|delete))$/],
];
const retainedTypes = new Set(['report', 'patch-report', 'folder-result', 'fix-report', 'fix-result', 'undone', 'pr', 'error', 'end']);

function isAllowed(path: string, method: string) {
  let url: URL;
  try {
    url = new URL(path, window.location.origin);
  } catch {
    return false;
  }
  if (url.origin !== window.location.origin || url.hash) return false;
  if (!routes.some(([allowedMethod, pattern]) => allowedMethod === method && pattern.test(url.pathname))) return false;
  if (url.pathname === '/api/fixes') {
    const repo = url.searchParams.get('repo') || '';
    return url.searchParams.size === 1 && /^[\w.-]+\/[\w.-]+$/.test(repo);
  }
  return url.searchParams.size === 0;
}

function eventFromBlock(block: string): BackendEvent | null {
  const data = block.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim()).join('\n');
  if (!data) return null;
  try {
    return JSON.parse(data) as BackendEvent;
  } catch (error) {
    throw new Error(`Backend returned malformed progress data: ${(error as Error).message}`);
  }
}

async function readEvents(response: Response, onProgress?: (event: BackendEvent) => void) {
  if (!response.body) throw new Error('Backend returned an empty event stream.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const events: BackendEvent[] = [];
  let buffer = '';
  let failure = '';

  const dispatch = (block: string) => {
    const item = eventFromBlock(block);
    if (!item) return;
    onProgress?.(item);
    if (retainedTypes.has(item.type)) events.push(item);
    if (item.type === 'error' && typeof item.message === 'string') failure = item.message;
  };

  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
    let boundary = buffer.search(/\r?\n\r?\n/);
    while (boundary >= 0) {
      const delimiter = buffer.slice(boundary).match(/^\r?\n\r?\n/)?.[0] ?? '\n\n';
      dispatch(buffer.slice(0, boundary));
      buffer = buffer.slice(boundary + delimiter.length);
      boundary = buffer.search(/\r?\n\r?\n/);
    }
    if (done) break;
  }
  if (buffer.trim()) dispatch(buffer);
  if (failure) throw new Error(failure);
  const end = [...events].reverse().find((item) => item.type === 'end');
  if (end?.ok === false) throw new Error('The backend job did not complete.');
  return { events };
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  if (!isAllowed(path, method)) throw new Error('This backend operation is not available to the web app.');
  const url = new URL(path, window.location.origin);
  const response = await fetch(url, {
    method,
    signal: options.signal,
    headers: {
      'x-vibeguard': '1',
      ...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
    },
    ...(method === 'POST' ? { body: JSON.stringify(options.body ?? {}) } : {}),
  });
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('text/event-stream')) {
    if (!response.ok) throw new Error(`Backend returned HTTP ${response.status}.`);
    return await readEvents(response, options.onProgress) as T;
  }

  const text = await response.text();
  let result: unknown = text;
  if (contentType.includes('application/json')) {
    try {
      result = text ? JSON.parse(text) : null;
    } catch {
      throw new Error('Backend returned malformed JSON.');
    }
  }
  if (!response.ok) {
    const error = result && typeof result === 'object' && 'error' in result && typeof result.error === 'string'
      ? result.error
      : `Backend returned HTTP ${response.status}.`;
    throw new Error(error);
  }
  return result as T;
}

const bridge = {
  pickFolder: async () => window.prompt('Enter the absolute path to your project folder.'),
  openExternal: async (address: string) => {
    let url: URL;
    try {
      url = new URL(address);
    } catch {
      throw new Error('Invalid external link.');
    }
    const localCallback = url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.pathname === '/account/callback';
    if (url.protocol !== 'https:' && !localCallback) throw new Error('Only HTTPS links and the local VibeGuard sign-in callback can be opened.');
    window.location.assign(url.href);
  },
  backend: { request },
};

Object.assign(window, { vibeguard: bridge });
