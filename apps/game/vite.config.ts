import { defineConfig } from 'vite';

export default defineConfig({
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
  // Jolt, with its WebAssembly inside, and PlayCanvas are nearly the whole bundle (ADR 0004).
  build: { chunkSizeWarningLimit: 5000 },
});
