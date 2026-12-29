import type { Plugin } from 'vite';

import { licenceFiles } from '../../../tools/release/licences.mjs';
import { localRegister, type LocalCharacters } from './sculpts.ts';

/**
 * Puts the licences into the build, under names that a page can link to, and has the dev server
 * answer to the same names.
 */
export function licences(root: string, local?: LocalCharacters): Plugin {
  const contents = ({ name, text }: { name: string; text: string }) =>
    name === 'ASSET-LICENSES.md' ? localRegister(text, local) : text;
  return {
    name: 'mastema-licences',
    generateBundle() {
      for (const file of licenceFiles(root)) {
        this.emitFile({ type: 'asset', fileName: file.name, source: contents(file) });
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
        response.end(contents(found));
      });
    },
  };
}
