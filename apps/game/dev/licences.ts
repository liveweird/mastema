import type { Plugin } from 'vite';

import { licenceFiles } from '../../../tools/release/licences.mjs';

/** Puts the licences into the build, under names that a page can link to. */
export function licences(root: string): Plugin {
  return {
    name: 'mastema-licences',
    apply: 'build',
    generateBundle() {
      for (const { name, text } of licenceFiles(root)) {
        this.emitFile({ type: 'asset', fileName: name, source: text });
      }
    },
  };
}
