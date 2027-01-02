import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// assetsDir "": every file lands directly in dist/, which is all the desktop app's small server hands out.
// assetsInlineLimit 0: nothing is turned into a data: address, which the page's security rules would block.
export default defineConfig({ base: './', plugins: [react()], build: { assetsDir: '', assetsInlineLimit: 0 }, server: { fs: { allow: ['..'] } } });
