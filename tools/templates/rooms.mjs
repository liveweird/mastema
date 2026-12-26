// What is a template's own (docs/milestones/m4-rooms.md, section 4): all else follows from its
// footprint and its sockets (kit.mjs). Places are in metres from the corner where x and z are least,
// on a grid of 0.5 m, but where a piece has to end at a place of its own.
//
// - `things`: a piece, x, z, a turn and a height where it has them.
// - `braziers`: each with a light at its fire.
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
    id: 'crypt-crossing',
    kind: 'passage',
    cells: [1, 1],
    sockets: [socket('-x', 0), socket('+x', 0), socket('-z', 0), socket('+z', 0)],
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
