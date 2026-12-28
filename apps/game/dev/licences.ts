import type { Plugin } from 'vite';

import { licenceFiles } from '../../../tools/release/licences.mjs';

/**
 * Puts the licences into the build, under names that a page can link to, and has the dev server
 * answer to the same names.
 */
export function licences(root: string): Plugin {
  return {
    name: 'mastema-licences',
    generateBundle() {
      for (const { name, text } of licenceFiles(root)) {
        this.emitFile({ type: 'asset', fileName: name, source: text });
      }
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const found = licenceFiles(root).find(({ name }) => request.url === `/${name}`);
        if (!found) {
          next();
          return;
        }
        response.setHeader('Content-Type', 'text/plain; charset=utf-8');
        response.end(found.text);
      });
    },
  };
}
