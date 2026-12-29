// Where every built file comes from: a set of sources.json, or this repository's own scripts.

/** Which source each stone material is made from, and how much darker and greyer. */
export const TEXTURES = {
  blocks: { set: 'medieval_blocks_03', grade: { brightness: 0.86, saturation: 0.7 } },
  brick: { set: 'castle_brick_01', grade: { brightness: 0.72, saturation: 0.45 } },
  flags: { set: 'monastery_stone_floor', grade: { brightness: 0.82, saturation: 0.55 } },
};

/** What our own pieces are: made by this repository's scripts from no one else's geometry. */
export const OWN = {
  home: 'tools/assets/pieces',
  author: 'Mastema',
  version: 'this repository',
  licence: 'MIT',
};

/** The name of the set a file under assets/ is built from, or `undefined` for our own. */
function setOf(path) {
  const [folder, name] = path.split('/');
  if (folder === 'pieces') return undefined;
  if (folder === 'characters') return 'kaykit-adventurers';
  if (folder === 'props' || (folder === 'textures' && name === 'props')) return 'kaykit-dungeon';
  const texture = folder === 'textures' ? TEXTURES[name] : undefined;
  if (!texture) throw new Error(`No origin is known for ${path}`);
  return texture.set;
}

/** The source of a file, as LICENSES.md names it: a set of sources.json, or `OWN`. */
export function sourceOf(path, sets) {
  const name = setOf(path);
  if (name === undefined) return OWN;
  const set = sets.find((candidate) => candidate.name === name);
  if (!set) throw new Error(`sources.json has no set ${name}`);
  if (path === 'characters/goblin-skirmisher.glb') {
    return {
      home: `tools/assets/skirmisher + ${set.home}`,
      author: `Mastema + ${set.author}`,
      version: `this repository + ${set.version}`,
      licence: `MIT (art), ${set.licence} (rig and motions)`,
    };
  }
  return set;
}
