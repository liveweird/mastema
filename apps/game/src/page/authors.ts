// Who made the assets, read from the table of assets/LICENSES.md, which `make assets` writes. No DOM,
// so that tests run it in Node.

export interface Author {
  readonly name: string;
  /** The folders of assets/ that hold what is theirs. */
  readonly made: readonly string[];
  readonly licences: readonly string[];
}

export function authorsOf(licences: string): Author[] {
  const found = new Map<string, { made: Set<string>; licences: Set<string> }>();
  // Of the files alone: the sources below them name no author.
  const [files = ''] = licences.slice(licences.indexOf('## Files')).split('\n## Sources');
  for (const line of files.split('\n')) {
    const [, file = '', , name = '', , licence = ''] = line.split('|').map((cell) => cell.trim());
    const [folder, inFolder] = file.split('/');
    // The heading of the table and its rule name no file.
    if (folder === undefined || inFolder === undefined) continue;
    const author = found.get(name) ?? { made: new Set(), licences: new Set() };
    author.made.add(folder);
    author.licences.add(licence);
    found.set(name, author);
  }
  return [...found].map(([name, author]) => ({
    name,
    made: [...author.made].sort(),
    licences: [...author.licences].sort(),
  }));
}
