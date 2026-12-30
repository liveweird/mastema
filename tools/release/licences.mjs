// The licences that go out with the game: ours, those of the assets, the full texts of its fonts'
// and those of the libraries that it ships, which are its dependencies that are not our own
// packages.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const APP = 'apps/game';

const read = (path) => readFileSync(path, 'utf8');

/** A library's folder: npm puts it beside the app where the root holds another version. */
function folderOf(root, name) {
  const places = [join(root, APP, 'node_modules', name), join(root, 'node_modules', name)];
  const found = places.find((place) => existsSync(join(place, 'package.json')));
  if (found === undefined) throw new Error(`${name} is not installed`);
  return found;
}

function section(root, name) {
  const folder = folderOf(root, name);
  const { version } = JSON.parse(read(join(folder, 'package.json')));
  const text = readdirSync(folder)
    .filter((file) => /^(licen[cs]e|copying)/i.test(file))
    .sort()
    .map((file) => read(join(folder, file)).trim())
    .filter((licence) => licence !== '')
    .join('\n\n');
  if (text === '') throw new Error(`${name} has no licence text`);
  return `== ${name} ${version} ==\n\n${text}\n`;
}

export function thirdPartyLicences(root) {
  const { dependencies } = JSON.parse(read(join(root, APP, 'package.json')));
  const shipped = Object.keys(dependencies)
    .filter((name) => !name.startsWith('@mastema/'))
    .sort();
  return [
    'The libraries that Mastema ships, each with its licence.\n',
    ...shipped.map((name) => section(root, name)),
  ].join('\n');
}

/** The licence of each font, which goes wherever the font goes (SIL OFL 1.1). */
function fontLicences(root) {
  const folder = join(root, 'assets/ui/font');
  const texts = readdirSync(folder)
    .filter((file) => file.endsWith('.txt'))
    .sort()
    .map((file) => `${read(join(folder, file)).trim()}\n`);
  return ['The fonts that Mastema ships, each with its licence.\n', ...texts].join('\n');
}

/** The files of licences, as `{ name, text }`, for the folder of the repository. */
export function licenceFiles(root) {
  return [
    { name: 'LICENSE.txt', text: read(join(root, 'LICENSE')) },
    { name: 'ASSET-LICENSES.md', text: read(join(root, 'assets/LICENSES.md')) },
    { name: 'FONT-LICENSES.txt', text: fontLicences(root) },
    { name: 'THIRD-PARTY-LICENSES.txt', text: thirdPartyLicences(root) },
  ];
}
