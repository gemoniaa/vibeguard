import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const engineRoot = path.join(repoRoot, 'backend-engine');
const backendEntry = path.join(engineRoot, 'dashboard', 'server.js');
const webHost = '127.0.0.1';
const webPort = Number(process.env.VIBEGUARD_WEB_PORT || 4322);
const backendHost = '127.0.0.1';

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = http.createServer();
    probe.once('error', reject);
    probe.listen(0, backendHost, () => {
      const address = probe.address();
      if (!address || typeof address === 'string') return reject(new Error('Could not reserve a backend port.'));
      probe.close((error) => error ? reject(error) : resolve(address.port));
    });
  });
}

async function startBackend() {
  if (!fs.existsSync(backendEntry)) throw new Error(`Backend entry point not found: ${backendEntry}`);
  const backendPort = await freePort();
  const localData = path.join(os.homedir(), '.vibeguard-web');
  const child = spawn(process.execPath, [backendEntry], {
    cwd: engineRoot,
    windowsHide: true,
    env: {
      ...process.env,
      DASHBOARD_PORT: String(backendPort),
      VIBEGUARD_DATA: path.join(localData, 'data'),
      VIBEGUARD_HOME: path.join(localData, 'credentials'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish(new Error('The local VibeGuard backend did not start in time.')), 20000);
      let settled = false;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) reject(error);
        else resolve();
      };
      child.stdout.on('data', (data) => {
        output = (output + data.toString()).slice(-4000);
        if (output.includes('dashboard running')) finish();
      });
      child.stderr.on('data', (data) => { output = (output + data.toString()).slice(-4000); });
      child.once('error', finish);
      child.once('exit', (code) => finish(new Error(output || `VibeGuard backend exited during startup (${code}).`)));
    });
  } catch (error) {
    child.kill();
    throw error;
  }
  return { child, backendPort };
}

const mime = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.ico', 'image/x-icon'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.map', 'application/json; charset=utf-8'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
  ['.xml', 'application/xml; charset=utf-8'],
]);

function secure(res) {
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
}

function allowedApiRoute(url, method) {
  if (method === 'GET') {
    if (/^\/api\/(state|local-ai|starred|keys|protected|fixes|history|github|account|account\/usage)$/.test(url.pathname)) {
      if (url.pathname === '/api/fixes') return url.searchParams.size === 1 && /^[\w.-]+\/[\w.-]+$/.test(url.searchParams.get('repo') || '');
      return url.search === '';
    }
    if (/^\/api\/(report|patches)\/[A-Za-z0-9._-]{1,160}$/.test(url.pathname)) return url.search === '';
    if (url.pathname === '/api/fixes') return url.searchParams.size === 1 && /^[\w.-]+\/[\w.-]+$/.test(url.searchParams.get('repo') || '');
  }
  if (method === 'POST' && /^\/api\/(local-ai\/(pull|cancel-install|install)|keys|accept|undo|protect|cloudflare\/(preview|apply|remove)|fixmate|left-prompt|github\/(login|check-now|move|keep|logout|repos|check)|audit|patch|undo-folder|history\/delete|account\/(login|check|username|logout|delete))$/.test(url.pathname)) return url.search === '';
  return false;
}

function proxyApi(req, res, backendPort) {
  const origin = req.headers.origin;
  const expectedOrigins = new Set([`http://${webHost}:${webPort}`, `http://localhost:${webPort}`]);
  if (origin && !expectedOrigins.has(origin)) {
    res.writeHead(403);
    res.end('Untrusted origin');
    return;
  }
  let target;
  try {
    target = new URL(req.url, `http://${webHost}:${webPort}`);
  } catch {
    res.writeHead(400);
    res.end('Invalid request');
    return;
  }
  if (!allowedApiRoute(target, req.method) || !['GET', 'POST'].includes(req.method)) {
    res.writeHead(403);
    res.end('Backend operation not allowed');
    return;
  }
  const upstream = http.request({
    hostname: backendHost,
    port: backendPort,
    method: req.method,
    path: `${target.pathname}${target.search}`,
    headers: {
      host: `${backendHost}:${backendPort}`,
      origin: `http://${backendHost}:${backendPort}`,
      'x-vibeguard': '1',
      ...(req.headers['content-type'] ? { 'content-type': req.headers['content-type'] } : {}),
    },
  }, (response) => {
    const headers = {};
    for (const name of ['content-type', 'content-disposition', 'cache-control']) {
      const value = response.headers[name];
      if (value) headers[name] = value;
    }
    res.writeHead(response.statusCode || 502, headers);
    response.pipe(res);
  });
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502);
    res.end('The local VibeGuard backend is unavailable.');
  });
  req.pipe(upstream);
  res.on('close', () => upstream.destroy());
}

function serveFile(req, res, url) {
  let requested;
  try {
    requested = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400);
    res.end('Invalid path');
    return;
  }
  if (requested === '/') requested = '/index.html';
  const relative = path.normalize(requested.replace(/^[/\\]+/, ''));
  const root = path.resolve(here, 'dist');
  let file = path.resolve(root, relative);
  if (file !== root && !file.startsWith(`${root}${path.sep}`)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  if (requested === '/app' || requested === '/app/') file = path.join(root, 'app', 'app.html');
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404);
    res.end('Not found. Run npm run build first.');
    return;
  }
  const type = mime.get(path.extname(file).toLowerCase());
  if (!type) {
    res.writeHead(415);
    res.end('Unsupported file type');
    return;
  }
  res.writeHead(200, { 'content-type': type });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

const { child, backendPort } = await startBackend();
const server = http.createServer((req, res) => {
  secure(res);
  const allowedHosts = new Set([`${webHost}:${webPort}`, `localhost:${webPort}`]);
  if (!allowedHosts.has(req.headers.host || '')) {
    res.writeHead(403);
    res.end('Forbidden host');
    return;
  }
  let url;
  try {
    url = new URL(req.url || '/', `http://${req.headers.host}`);
  } catch {
    res.writeHead(400);
    res.end('Invalid request');
    return;
  }
  if (url.pathname.startsWith('/api/')) {
    proxyApi(req, res, backendPort);
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405);
    res.end('Method not allowed');
    return;
  }
  serveFile(req, res, url);
});

server.listen(webPort, webHost, () => {
  console.log(`VibeGuard web app running locally at http://localhost:${webPort}/app/`);
  console.log('The local backend and project data are not exposed to the network. Press Ctrl+C to stop.');
});
server.once('error', (error) => {
  child.kill();
  console.error(`VibeGuard web server could not start: ${error.message}`);
  process.exitCode = 1;
});

const stop = () => {
  server.close();
  child.kill();
};
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
