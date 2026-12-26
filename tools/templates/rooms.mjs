// What is a template's own (docs/milestones/m4-rooms.md, section 4): all else follows from its
// footprint and its sockets (kit.mjs). Places are in metres from the corner where x and z are least,
// on a grid of 0.5 m, but where a piece has to end at a place of its own.
//
// - `boxes`: of the room's own, a dais, from one corner to the other and up to `top`, drawn in a
//   `stone`. Slabs lie on it.
// - `modules`: of a full wall that are another piece, by the side, the place along it and the piece.
// - `things`: a piece, x, z, a turn and a height where it has them.
// - `braziers`: each with a light at its fire, at a height `y` where it stands on a dais.
// - `torches`: unlit, on a full wall, by the side and the place of its module along it.
// - `open`: the squares of the floor that no slab covers, by their middles.
//
// A wall's face is 0.95 m inside the border. Between two things, or a thing and a wall, that face each
// other is a lane of 1.5 m or more, or less than 0.6 m, where nobody fits. A thing near a wall stands
// against a full one.

/** A socket in a side and a cell of it, on the lowest storey unless said. */
const socket = (side, cell, storey = 0) => ({ side, cell, storey });

export const TEMPLATES = [
  {
    id: 'crypt-entrance',
    kind: 'room',
    roles: ['entrance'],
    cells: [2, 2],
    sockets: [socket('-x', 0), socket('+x', 1), socket('-z', 1), socket('+z', 0)],
    // Two broken piers against the full walls, the first cover.
    things: [
      ['pier-broken', 1.5, 4.5],
      ['pier-broken', 3.5, 1.5, 90],
      ['ledger-a', 4, 5.5, 90],
      ['bones', 1.5, 1.5],
    ],
    braziers: [{ x: 5, z: 4, lit: false }],
    torches: [{ side: '-x', at: 6 }],
    marks: [
      ['start', 4, 4],
      ['middle', 4, 4],
    ],
  },
  {
    id: 'crypt-hall',
    kind: 'room',
    roles: ['hall'],
    cells: [3, 3],
    sockets: [socket('-x', 1), socket('+x', 1), socket('-z', 1), socket('+z', 1)],
    // Four piers round the fire, the low ones towards the camera.
    things: [
      ['pier-broken', 3.5, 4.5],
      ['pier-broken', 8.5, 4.5, 90],
      ['pier-stump', 3.5, 7.5, 180],
      ['pier-stump', 8.5, 7.5, 270],
      ['rubble-a', 9.5, 9.5],
    ],
    braziers: [{ x: 6, z: 4.5, lit: true }],
    marks: [
      ['middle', 6, 6],
      ['post', 3, 3],
      ['post', 9, 3],
      ['post', 3, 9],
    ],
  },
  {
    id: 'crypt-chamber',
    kind: 'room',
    roles: ['hall'],
    cells: [3, 2],
    sockets: [socket('-x', 0), socket('+x', 1), socket('-z', 2), socket('+z', 0)],
    // A row of sarcophagi across the middle, from the wall at −x.
    things: [
      ['sarcophagus-a', 1.5, 4],
      ['sarcophagus-b', 4.5, 4],
      ['sarcophagus-a', 7.5, 4, 180],
      ['ledger-b', 6, 6, 90],
      ['ledger-c', 3, 2, 90],
    ],
    // Against the full wall, between two sarcophagi of the row.
    braziers: [{ x: 6, z: 1.5, lit: true }],
    marks: [
      ['middle', 6, 4],
      ['post', 3, 3],
      ['post', 9, 5],
    ],
  },
  {
    id: 'crypt-side',
    kind: 'room',
    roles: ['side'],
    cells: [2, 2],
    sockets: [socket('-x', 0), socket('+x', 0), socket('-z', 0), socket('+z', 0)],
    things: [
      ['tomb', 5, 4],
      ['bier', 1.5, 4.25],
      ['skulls', 1.5, 6.5],
    ],
    torches: [{ side: '-z', at: 6 }],
    marks: [
      ['middle', 3.5, 4],
      ['treasure', 6, 6],
    ],
  },
  {
    id: 'crypt-exit',
    kind: 'room',
    roles: ['exit'],
    cells: [3, 3],
    sockets: [socket('-x', 1), socket('+x', 1), socket('-z', 1), socket('+z', 1)],
    // The well beside the mark `exit`: the walls of its head stand out of the wall at −z, and its
    // stair goes down under that wall. It lies 2 cm low. The walls stand 1.42 m apart, too close for
    // the brute to be sure of a way between them, so the mark is beside them and not between. The two
    // squares of slabs over the stair are open, and a slab to either side, 5 mm low, ends under a wall
    // of the head.
    things: [
      ['stair-head', 3.5, 2.45],
      ['stair-down', 3.5, 2.45, 0, -0.02],
      ['floor-slab-b', 1.75, 1, 90, -0.005],
      ['floor-slab-c', 5.25, 1, 270, -0.005],
      ['pier-broken', 1.5, 8.5],
      ['pier-broken', 8.5, 1.5, 90],
    ],
    open: [
      [3, 1],
      [5, 1],
    ],
    braziers: [{ x: 1.5, z: 4.75, lit: true }],
    marks: [
      ['middle', 6, 6],
      ['exit', 2, 2],
      ['post', 4, 4],
    ],
  },
  {
    id: 'ossuary',
    kind: 'room',
    roles: ['side'],
    cells: [2, 3],
    sockets: [socket('-x', 2), socket('+x', 2), socket('+z', 0), socket('+z', 1)],
    // The bones of the dead in every niche of the full walls.
    modules: [
      ...[2, 4, 6, 8].map((z) => ['-x', z, 'storey-loculus']),
      ...[2, 4, 6].map((x) => ['-z', x, 'storey-loculus']),
    ],
    // Two biers across the room, an aisle of 1.5 m between them: one way to what lies behind.
    things: [
      ['bier', 2.15, 5, 90],
      ['bier', 5.85, 5, 90],
      ['bones', 2, 2],
      ['skulls', 6.2, 1.4],
      ['skulls', 1.4, 7],
    ],
    torches: [{ side: '-z', at: 4 }],
    marks: [
      ['middle', 4, 8],
      ['treasure', 4, 2.5],
      ['post', 2, 8.5],
      ['post', 6, 7],
    ],
  },
  {
    id: 'nave',
    kind: 'room',
    roles: ['hall'],
    cells: [4, 3],
    sockets: [
      socket('-x', 1),
      socket('+x', 1),
      socket('-z', 1),
      socket('-z', 2),
      socket('+z', 1),
      socket('+z', 2),
    ],
    // Two rows of piers and the clear way between them. One has fallen into it.
    things: [
      ['pier-broken', 4, 3.5],
      ['pier-stump', 8, 3.5, 180],
      ['pier-broken', 12, 3.5, 90],
      ['pier-broken', 4, 8.5, 270],
      ['pier-stump', 8, 8.5],
      ['pier-broken', 12, 8.5, 180],
      ['pier-fallen', 12, 5.1, 90],
      ['rubble-a', 8.5, 5],
      ['ledger-a', 6, 6, 90],
      ['ledger-c', 10, 6, 90],
    ],
    braziers: [{ x: 8, z: 7.4, lit: true }],
    marks: [
      ['middle', 6, 6],
      ['post', 2.5, 6],
      ['post', 13.5, 6],
      ['post', 8, 2],
    ],
  },
  {
    id: 'chapel',
    kind: 'room',
    roles: ['hall'],
    cells: [3, 3],
    sockets: [socket('+x', 1), socket('-z', 2), socket('+z', 2)],
    // A dais at the far end, its stair towards the doorway across the room: a tomb against its wall
    // and the fire right before it, where the whole floor around it is the dais's. Nobody fits
    // between them: a tall body stands off from one who has a bowl before him, which stops its blows
    // while its eyes see over it. The room takes two storeys, for an orc brute on the dais reaches to
    // 2.85 m, and a floor of the next storey would begin at 2.7 m.
    rise: 1,
    boxes: [{ from: [0.9, 4], to: [5.9, 7.97], top: 0.75, stone: 'wall' }],
    things: [
      ['stair-flight-1', 6.8, 6],
      ['tomb', 1.55, 6, 0, 0.75],
      ['ledger-b', 9, 6, 90],
    ],
    braziers: [{ x: 2.75, y: 0.75, z: 6, lit: true }],
    marks: [
      ['middle', 9, 6],
      ['post', 3, 4.6, 0.75],
      ['post', 8, 3],
      ['post', 8, 9],
    ],
  },
  {
    id: 'collapse',
    kind: 'room',
    roles: ['hall'],
    cells: [3, 2],
    sockets: [socket('-x', 1), socket('+x', 0), socket('-z', 0), socket('+z', 2)],
    // Every straight way from one doorway to another meets something, low enough for an arrow to
    // clear, but for the top of the pier stump at 1.2 m, which stops a goblin's. The heaps of
    // `rubble-a` are walked over.
    things: [
      ['pier-fallen', 6, 3.75, 90],
      ['pier-fallen', 10, 4.7],
      ['pier-stump', 3.4, 6.35, 90],
      ['rubble-b', 4.6, 1.85],
      ['rubble-b', 8.75, 1.85, 180],
      ['rubble-a', 3, 4.6],
      ['rubble-a', 7.9, 5.6, 90],
      ['rubble-a', 6.9, 2, 180],
    ],
    braziers: [{ x: 1.45, z: 2.85, lit: true }],
    marks: [
      ['middle', 7.6, 4],
      ['post', 3, 2],
      ['post', 5.6, 6],
      ['post', 10.2, 3],
    ],
  },
  {
    id: 'vault',
    kind: 'room',
    roles: ['side'],
    cells: [3, 1],
    sockets: [socket('+x', 0), socket('-z', 2), socket('+z', 2)],
    // Long and narrow, and nothing solid on its floor: the dead lie in the walls.
    modules: [
      ['-z', 2, 'storey-loculus'],
      ['-z', 6, 'storey-loculus'],
      ['-z', 8, 'storey-loculus'],
    ],
    things: [
      ['skulls', 1.4, 1.4],
      ['bones', 4.5, 1.6],
      ['bones', 7, 2.4, 90],
      ['skulls', 6.2, 1.3, 90],
    ],
    torches: [{ side: '-x', at: 2 }],
    marks: [
      ['middle', 6, 2],
      ['treasure', 2, 2],
      ['post', 8, 2],
    ],
  },
  {
    id: 'crypt-crossing',
    kind: 'passage',
    cells: [1, 1],
    sockets: [socket('-x', 0), socket('+x', 0), socket('-z', 0), socket('+z', 0)],
  },
  // A passage with a doorway in each long side, where one who passes is struck from.
  {
    id: 'corridor-x',
    kind: 'passage',
    cells: [2, 1],
    sockets: [socket('-x', 0), socket('+x', 0), socket('-z', 0), socket('+z', 1)],
  },
  {
    id: 'corridor-z',
    kind: 'passage',
    cells: [1, 2],
    sockets: [socket('-z', 0), socket('+z', 0), socket('-x', 0), socket('+x', 1)],
  },
  {
    id: 'crypt-stair-x',
    kind: 'stair',
    cells: [3, 1],
    rise: 1,
    sockets: [socket('-x', 0, 1), socket('+x', 0)],
    stair: 'x',
  },
  {
    id: 'crypt-stair-z',
    kind: 'stair',
    cells: [1, 3],
    rise: 1,
    sockets: [socket('-z', 0, 1), socket('+z', 0)],
    stair: 'z',
  },
];
