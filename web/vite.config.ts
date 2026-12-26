import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// Built into web/dist and served by dashboard/server.js at /new/. No inlined assets: the server's CSP blocks data: fonts.
export default defineConfig({ base: '/new/', plugins: [react()], build: { assetsInlineLimit: 0 } });
