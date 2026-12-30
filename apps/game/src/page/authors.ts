// Who made the assets, read from the table of assets/LICENSES.md, which `make assets` writes. No DOM,
// so that tests run it in Node.

export interface Author {
  readonly name: string;
  /** What is theirs, by the folders of assets/ that hold it. */
  readonly made: readonly string[];
  readonly licences: readonly string[];
}

/** What a file is to a player: the name of its folder says it, but for those of the interface. */
function kindOf(file: string): string {
  if (file.startsWith('ui/font/')) return 'fonts';
  return file.startsWith('ui/') ? 'interface' : file.slice(0, file.indexOf('/'));
}

export function authorsOf(licences: string): Author[] {
  const found = new Map<string, { made: Set<string>; licences: Set<string> }>();
  // Of the files alone: the sources below them name no author.
  const [files = ''] = licences.slice(licences.indexOf('## Files')).split('\n## Sources');
  for (const line of files.split('\n')) {
    const [, file = '', , name = '', , licence = ''] = line.split('|').map((cell) => cell.trim());
    // The heading of the table and its rule name no file.
    if (!file.includes('/')) continue;
    const author = found.get(name) ?? { made: new Set(), licences: new Set() };
    author.made.add(kindOf(file));
    author.licences.add(licence);
    found.set(name, author);
  }
  return [...found].map(([name, author]) => ({
    name,
    made: [...author.made].sort(),
    licences: [...author.licences].sort(),
  }));
}
