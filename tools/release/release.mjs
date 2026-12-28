// `make release`: builds the game as the given version, packs it into reports/release/ and opens
// what it packed. It publishes nothing.

import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { checkZip } from './check-zip.mjs';
import { pack } from './pack.mjs';
import { checkVersion } from './version.mjs';

const root = join(import.meta.dirname, '../..');
const out = join(root, 'reports/release');

// The build reads the same variable, and puts it on the title.
const version = checkVersion(process.env.VITE_MASTEMA_VERSION);
execFileSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });
const name = `mastema-${version}`;
const zip = pack(join(root, 'apps/game/dist'), out, name, new Date());
await checkZip(zip, version, join(out, `${name}.png`));
console.log(`${relative(root, zip)}: ${statSync(zip).size} bytes, and it plays`);
