const { app, BrowserWindow, dialog, ipcMain, shell, session } = require('electron');
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');
const { fileURLToPath } = require('node:url');

const engineRoot = app.isPackaged
  ? path.join(process.resourcesPath, 'backend-engine')
  : path.resolve(__dirname, '..', '..', 'backend-engine');
const serverPath = path.join(engineRoot, 'dashboard', 'server.js');
const dataRoot = path.join(app.getPath('userData'), 'backend-data');
let backendProcess;
let backendUrl;
let win;
const requests = new Map();

const ROUTES = [
  ['GET', /^\/api\/(state|local-ai|starred|keys|protected|fixes|history|github|account|account\/usage)$/],
  ['GET', /^\/api\/(report|patches)\/[A-Za-z0-9._-]{1,160}$/],
  ['POST', /^\/api\/(local-ai\/(pull|cancel-install|install)|keys|accept|undo|protect|cloudflare\/(preview|apply|remove)|fixmate|left-prompt|github\/(login|check-now|move|keep|logout|repos|check)|audit|patch|undo-folder|history\/delete|account\/(login|check|username|logout|delete))$/],
];

function isTrustedRenderer(event) {
  if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) return false;
  try {
    const rendererFile = path.resolve(fileURLToPath(event.senderFrame.url));
    const expectedFile = path.resolve(__dirname, '..', 'dist', 'index.html');
    return rendererFile === expectedFile;
  } catch {
    return false;
  }
}

function requireTrustedRenderer(event) {
  if (!isTrustedRenderer(event)) throw new Error('Untrusted VibeGuard renderer.');
}

function routeIsAllowed(url, method) {
  if (url.origin !== backendUrl || url.hash) return false;
  const route = ROUTES.find(([allowedMethod, pattern]) => allowedMethod === method && pattern.test(url.pathname));
  if (!route) return false;
  if (url.pathname === '/api/fixes') {
    const repo = url.searchParams.get('repo') || '';
    return url.searchParams.size === 1 && /^[\w.-]+\/[\w.-]+$/.test(repo);
  }
  return url.searchParams.size === 0;
}

function parseSseEvent(block) {
  const data = block.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim()).join('\n');
  if (!data) return null;
  try {
    return JSON.parse(data);
  } catch (error) {
    throw new Error(`Backend returned malformed progress data: ${error.message}`);
  }
}

async function readSse(response, event, requestId, signal) {
  if (!response.body) throw new Error('Backend returned an empty event stream.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let failure = '';
  const events = [];
  const retainedTypes = new Set(['report', 'patch-report', 'folder-result', 'fix-report', 'fix-result', 'undone', 'pr', 'error', 'end']);

  const dispatch = (block) => {
    const item = parseSseEvent(block);
    if (!item) return;
    event.sender.send('backend:progress', { requestId, event: item });
    if (retainedTypes.has(item.type)) events.push(item);
    if (item.type === 'error' && typeof item.message === 'string') failure = item.message;
  };

  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
    let boundary = buffer.search(/\r?\n\r?\n/);
    while (boundary >= 0) {
      const block = buffer.slice(0, boundary);
      const delimiter = buffer.slice(boundary).match(/^\r?\n\r?\n/)[0];
      buffer = buffer.slice(boundary + delimiter.length);
      dispatch(block);
      boundary = buffer.search(/\r?\n\r?\n/);
    }
    if (done) break;
    if (signal.aborted) {
      await reader.cancel();
      throw new Error('The backend request was cancelled.');
    }
  }
  if (buffer.trim()) dispatch(buffer);
  if (failure) throw new Error(failure);
  const end = events.findLast ? events.findLast((item) => item.type === 'end') : [...events].reverse().find((item) => item.type === 'end');
  if (end && end.ok === false) throw new Error('The backend job did not complete.');
  return { events };
}

async function requestBackend(event, request) {
  requireTrustedRenderer(event);
  if (!backendUrl) throw new Error('The VibeGuard backend is not ready.');
  if (!request || typeof request.id !== 'string' || !/^[\w-]{1,100}$/.test(request.id)) throw new Error('Invalid backend request identifier.');
  const method = request.method === 'POST' ? 'POST' : request.method === 'GET' || request.method === undefined ? 'GET' : '';
  let url;
  try {
    url = new URL(request.path, backendUrl);
  } catch {
    throw new Error('Invalid backend route.');
  }
  if (!method || !routeIsAllowed(url, method)) throw new Error('This backend operation is not available to the desktop UI.');
  if (method === 'POST') {
    if (!request.body || typeof request.body !== 'object' || Array.isArray(request.body)) throw new Error('Backend request body must be an object.');
    if (JSON.stringify(request.body).length > 9000) throw new Error('Backend request body is too large.');
  }

  const key = `${event.sender.id}:${request.id}`;
  if (requests.has(key)) throw new Error('Duplicate backend request identifier.');
  const controller = new AbortController();
  requests.set(key, controller);
  const headers = { origin: backendUrl, 'x-vibeguard': '1' };
  if (method === 'POST') headers['content-type'] = 'application/json';
  try {
    const response = await fetch(url, {
      method,
      headers,
      ...(method === 'POST' ? { body: JSON.stringify(request.body) } : {}),
      signal: controller.signal,
    });
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('text/event-stream')) {
      if (!response.ok) throw new Error(`Backend returned HTTP ${response.status}.`);
      return await readSse(response, event, request.id, controller.signal);
    }
    const text = await response.text();
    let result = text;
    if (contentType.includes('application/json')) {
      try {
        result = text ? JSON.parse(text) : null;
      } catch {
        throw new Error('Backend returned malformed JSON.');
      }
    }
    if (!response.ok) throw new Error(result && typeof result.error === 'string' ? result.error : `Backend returned HTTP ${response.status}.`);
    return result;
  } catch (error) {
    if (controller.signal.aborted) throw new Error('The backend request was cancelled.');
    throw error;
  } finally {
    requests.delete(key);
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close((error) => error ? reject(error) : resolve(port));
    });
  });
}

async function startBackend() {
  if (backendProcess && backendUrl) return;
  if (!require('node:fs').existsSync(serverPath)) throw new Error(`Backend entry point not found: ${serverPath}`);
  const port = await freePort();
  backendUrl = `http://127.0.0.1:${port}`;
  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    DASHBOARD_PORT: String(port),
    VIBEGUARD_DATA: dataRoot,
    VIBEGUARD_HOME: path.join(app.getPath('userData'), 'credentials'),
  };
  backendProcess = spawn(process.execPath, [serverPath], { cwd: engineRoot, env, windowsHide: true });
  backendProcess.once('exit', () => {
    backendProcess = undefined;
    backendUrl = undefined;
  });

  await new Promise((resolve, reject) => {
    let errors = '';
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };
    const timer = setTimeout(() => finish(new Error('The VibeGuard backend did not start in time.')), 20000);
    backendProcess.stdout.on('data', (data) => {
      if (String(data).includes('dashboard running')) finish();
    });
    backendProcess.stderr.on('data', (data) => { errors = (errors + data).slice(-2000); });
    backendProcess.once('error', (error) => finish(error));
    backendProcess.once('exit', (code) => finish(new Error(errors || `The VibeGuard backend stopped during startup (exit ${code}).`)));
  });
}

function registerIpc() {
  ipcMain.handle('pick-folder', async (event) => {
    requireTrustedRenderer(event);
    const result = await dialog.showOpenDialog(win, { title: 'Choose a project folder', properties: ['openDirectory'] });
    return result.canceled ? null : result.filePaths[0];
  });
  ipcMain.handle('open-external', async (event, address) => {
    requireTrustedRenderer(event);
    let url;
    try { url = new URL(address); } catch { throw new Error('Invalid external link.'); }
    if (url.protocol !== 'https:') throw new Error('Only secure HTTPS links can be opened outside VibeGuard.');
    await shell.openExternal(url.href);
  });
  ipcMain.handle('backend:request', requestBackend);
  ipcMain.on('backend:cancel', (event, requestId) => {
    if (!isTrustedRenderer(event) || typeof requestId !== 'string') return;
    requests.get(`${event.sender.id}:${requestId}`)?.abort();
  });
}

async function createWindow() {
  await startBackend();
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 900, minHeight: 600,
    backgroundColor: '#0C0D0B', autoHideMenuBar: true, title: 'VibeGuard',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  await win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

registerIpc();
app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, done) => done(false));
  return createWindow();
}).catch((error) => {
  dialog.showErrorBox('VibeGuard could not start', error.message);
  app.quit();
});
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) void createWindow();
});
app.on('before-quit', () => {
  for (const controller of requests.values()) controller.abort();
  backendProcess?.kill();
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
