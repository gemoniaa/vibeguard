import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const staticBuild = spawnSync(process.execPath, [path.join(here, 'build.mjs')], { cwd: here, stdio: 'inherit' });
if (staticBuild.error) throw staticBuild.error;
if (staticBuild.status !== 0) throw new Error(`Static website build failed with status ${staticBuild.status}.`);

const desktopModules = path.resolve(here, '..', 'desktop', 'node_modules');
const viteModule = await import(pathToFileURL(path.join(desktopModules, 'vite', 'dist', 'node', 'index.js')).href);
const reactPluginModule = await import(pathToFileURL(path.join(desktopModules, '@vitejs', 'plugin-react', 'dist', 'index.js')).href);
await viteModule.build({
  root: here,
  base: '/app/',
  configFile: false,
  plugins: [reactPluginModule.default()],
  build: {
    outDir: path.join(here, 'dist', 'app'),
    emptyOutDir: true,
    rollupOptions: { input: { index: path.join(here, 'app.html') } },
  },
});
