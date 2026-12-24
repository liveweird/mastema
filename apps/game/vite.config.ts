import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vite';

import { saveContent } from './dev/save-content.ts';

const folder = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  // The Save button of the debug panel. The plugin is part of the dev server only.
  plugins: [
    saveContent({ content: folder('../../content'), contracts: folder('../../contracts') }),
  ],
  // Keeps the dev server's cache in the node_modules volume, off the Mac.
  cacheDir: '../../node_modules/.vite/game',
  server: {
    host: true,
    port: 5180,
    strictPort: true,
    // The dev server runs in a container, where changes made on the Mac raise no file events.
    watch: { usePolling: true },
  },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  build: {
    // Jolt, with its WebAssembly inside, is the largest part of the game (ADR 0004). It hardly ever
    // changes, so it has a file of its own, which a browser can keep when the game changes.
    rolldownOptions: {
      output: { codeSplitting: { groups: [{ name: 'jolt', test: /jolt-physics/ }] } },
    },
    chunkSizeWarningLimit: 5000,
  },
});
