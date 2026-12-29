import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vite';

import { licences } from './dev/licences.ts';
import { saveContent } from './dev/save-content.ts';
import { localCharacters, sculptModels } from './dev/sculpts.ts';

const folder = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig((env) => {
  const root = folder('../../');
  const local = localCharacters(root, env);
  return {
    // Every address from where the page is, so that an unpacked release runs from any folder of a
    // server.
    base: './',
    plugins: [
      // The Save button of the debug panel. The plugin is part of the dev server only.
      saveContent({ content: folder('../../content'), contracts: folder('../../contracts') }),
      sculptModels(root, local),
      licences(root, local),
    ],
    // In the container alone, off the Mac. Not in the node_modules volume: every container of this
    // project shares that one, and `npm ci` in another would empty the cache of a running server.
    cacheDir: '/tmp/mastema-vite',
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
        output: {
          codeSplitting: {
            groups: [
              // Vite's helper for a dynamic import, which the title needs: left to itself it goes into
              // Jolt's file, and the title would fetch all of Jolt for it.
              { name: 'preload', test: /vite\/preload-helper/, priority: 1 },
              { name: 'jolt', test: /jolt-physics/ },
            ],
          },
        },
      },
      chunkSizeWarningLimit: 5000,
    },
  };
});
