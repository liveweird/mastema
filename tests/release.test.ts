// What `make release` packs: the shape of its version, the licences and the zip itself.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { licenceFiles, thirdPartyLicences } from '../tools/release/licences.mjs';
import { checkVersion } from '../tools/release/version.mjs';
import { unzip, zipOf } from '../tools/release/zip.mjs';

const root = join(import.meta.dirname, '..');

describe('the version of a release', () => {
  it.each(['v0.1.0', 'v0.1.0-alpha.2', 'v0.0.2-rc.1', 'v12.3.45'])('takes %s', (given) => {
    expect(checkVersion(given)).toBe(given);
  });

  it.each([
    undefined,
    '',
    '0.1.0',
    'v0.1',
    'v01.2.3',
    'v0.1.0-',
    'v0.1.0-alpha..2',
    'v0.1.0 ',
    'v0.1.0\nv0.1.0',
    'v0.1.0;id',
    'v0.1.0$(id)',
    'v0.1.0/..',
  ])('refuses %o', (given) => {
    expect(() => checkVersion(given)).toThrow(/version/);
  });
});

describe('the licences of the libraries', () => {
  let folder: string;

  const write = (path: string, text: string): void => {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  };
  const depend = (...names: string[]): void => {
    const dependencies = Object.fromEntries(names.map((name) => [name, '1.0.0']));
    write('apps/game/package.json', JSON.stringify({ dependencies }));
  };
  const install = (path: string, files: Record<string, string>): void => {
    write(`${path}/package.json`, JSON.stringify({ version: '1.2.3' }));
    for (const [name, text] of Object.entries(files)) write(`${path}/${name}`, text);
  };

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'mastema-licences-'));
  });
  afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  it('gives each shipped library by name and version with its text, but not our own', () => {
    depend('zeta', '@mastema/sim', '@other/alpha');
    install('node_modules/zeta', { 'LICENSE.md': 'Zeta may be used.\n' });
    install('apps/game/node_modules/@other/alpha', { LICENCE: 'So may alpha.', COPYING: 'Twice.' });

    const text = thirdPartyLicences(folder);

    expect(text).toContain('== @other/alpha 1.2.3 ==\n\nTwice.\n\nSo may alpha.\n');
    expect(text).toContain('== zeta 1.2.3 ==\n\nZeta may be used.\n');
    expect(text.indexOf('@other/alpha')).toBeLessThan(text.indexOf('zeta'));
    expect(text).not.toContain('@mastema');
  });

  it.each([
    ['has no licence file', { 'README.md': 'MIT' }],
    ['has an empty one', { LICENSE: '\n' }],
  ])('fails where a library %s', (_, files) => {
    depend('bare');
    install('node_modules/bare', files);
    expect(() => thirdPartyLicences(folder)).toThrow(/bare has no licence text/);
  });

  it('names every dependency that the game ships', () => {
    const { dependencies } = JSON.parse(
      readFileSync(join(root, 'apps/game/package.json'), 'utf8'),
    ) as { dependencies: Record<string, string> };
    const shipped = Object.keys(dependencies).filter((name) => !name.startsWith('@mastema/'));
    const text = thirdPartyLicences(root);

    expect(shipped).not.toEqual([]);
    for (const name of shipped) expect(text).toContain(`== ${name} ${dependencies[name] ?? ''} ==`);
  });

  it('come with our own licence and that of the assets', () => {
    const files = Object.fromEntries(licenceFiles(root).map((file) => [file.name, file.text]));

    const { 'FONT-LICENSES.txt': fonts, ...others } = files;
    expect(others).toEqual({
      'LICENSE.txt': readFileSync(join(root, 'LICENSE'), 'utf8'),
      'ASSET-LICENSES.md': readFileSync(join(root, 'assets/LICENSES.md'), 'utf8'),
      'THIRD-PARTY-LICENSES.txt': thirdPartyLicences(root),
    });
    // The full text of each: the SIL OFL goes wherever its font goes.
    for (const font of ['texturina', 'unifraktur-cook'])
      expect(fonts).toContain(
        readFileSync(join(root, `assets/ui/font/OFL-${font}.txt`), 'utf8').trim(),
      );
  });
});

describe('the zip', () => {
  const date = new Date(2026, 11, 28, 14, 30, 8);
  const entries = [
    { name: 'a/index.html', data: Buffer.from('<p>light</p>'.repeat(100)) },
    { name: 'a/assets/żar.bin', data: Buffer.from([0, 255, 17]) },
    { name: 'a/empty', data: Buffer.alloc(0) },
  ];

  it('gives back the files that went in', () => {
    expect(unzip(zipOf(entries, date))).toEqual(entries);
  });

  it('compresses what gets smaller by it, and stores the rest', () => {
    const zip = zipOf(entries, date);
    // The method stands 8 bytes into the header of the first file, which starts the zip.
    expect(zip.readUInt32LE(0)).toBe(0x04034b50);
    expect(zip.readUInt16LE(8)).toBe(8);
    expect(zip.length).toBeLessThan(600);
    expect(zipOf(entries.slice(1, 2), date).readUInt16LE(8)).toBe(0);
  });

  it('dates its files, so that a server does not take a newer release for an older one', () => {
    const zip = zipOf(entries, date);
    expect(zip.readUInt16LE(10)).toBe((14 << 11) | (30 << 5) | 4);
    expect(zip.readUInt16LE(12)).toBe(((2026 - 1980) << 9) | (12 << 5) | 28);
  });

  it('fails on a file that does not arrive as it was', () => {
    const zip = zipOf(entries.slice(1, 2), date);
    // The last byte of the file: its header takes 30 bytes and its name.
    const last = 30 + Buffer.byteLength(entries[1]?.name ?? '') + 2;
    zip.writeUInt8(18, last);
    expect(() => unzip(zip)).toThrow(/a\/assets\/żar\.bin/);
  });
});
