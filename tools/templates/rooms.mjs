// What is a template's own (docs/milestones/m4-rooms.md, section 4): all else follows from its
// footprint and its sockets (kit.mjs). Places are in metres from the corner where x and z are least,
// on a grid of 0.5 m, but where a piece has to end at a place of its own.
//
// - `boxes`: of the room's own, a dais, from one corner to the other and up to `top`, drawn in a
//   `stone`. Slabs lie on it.
// - `modules`: of a full wall that are another piece, by the side, the place along it and the piece.
// - `things`: a piece, x, z, a turn and a height where it has them.
// - `braziers`: each with a light at its fire, at a height `y` where it stands on a dais.
// - `pyre`: where a pyre may burn in the place of its brazier, x, z, a turn and the floor's height
//   where it has one. A dungeon draws which rooms get theirs. It is 1 m by 2.2 m, long along z at turn
//   0, and burns whoever has his middle within 0.9 m of its own: no mark lies there.
// - `piles`: piles of things that burn that may stand, at most 4, each a list of 1 or 2 things, a
//   thing its kind, x, z, a turn and the floor's height where it has them. A dungeon draws which
//   rooms get one.
// - `torches`: unlit, on a full wall, by the side and the place of its module along it.
// - `glows`: lights without a shadow that may stand on a floor, each its source, x, z and the
//   floor's height where it has one. A dungeon draws which of them stand. A fungus stands 2 m or more from doorways, low walls and
//   things, a rune 0.6 m from full walls and 2.6 m from all else: further than each adds 0.03.
// - `shafts`: places where daylight may fall from above, each x and z. A dungeon draws one at the
//   most, where no other room is over or under. In a room of one storey, 2 m or more from walls.
// - `cobwebs`: webs that may hang in a corner, each where its two faces meet (x, z), the turn that
//   opens it from there and the floor's height where it has one. At turn 0 it opens towards +x and
//   +z. Both faces stand whichever sockets are joined: a wall that no plug takes, the stone of a
//   pit, or a pier. A pier is to the right of who looks into the corner, for only there the web
//   ends low enough for a broken one: along +z at turn 0, along +x at 270.
// - `spans`: webs that may hang overhead from one stone to another, each the piece (`cobweb-span` for
//   2.05 m, `cobweb-piers` for two broken piers 4 m apart), x and z of its middle, a turn and the
//   floor's height where it has one. At turn 0 it runs along z, and the wide end of `cobweb-span`,
//   which is for a wall, is towards −z. Both ends end on stone that stands whichever sockets are
//   joined, and of a broken pier only its last half course stands above 2 m: towards −z at turn 0,
//   +x at 90, +z at 180 and −x at 270. In no doorway or its lane, and 1 m or more from a fire.
// - `open`: the squares of the floor that no slab covers, by their middles.
// - `galleries`: floors of storey 1 that are open below, each from one corner to the other.
// - `pit`: the hole in the floor of storey 1, which is then solid round it, down to storey 0.
// - `climbs`: stairs inside the room, up to storey 1 towards −x: `top` is where the highest tread
//   begins along x, and the stair's middle along z.
// - `faced`, of a box: its faces towards the camera are dressed with stone.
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
    cobwebs: [
      [4, 0.95],
      [0.95, 4, 270],
    ],
    marks: [
      // Not in the middle: from there a guard saw his torch over the low walls on the first tick in
      // 12 of 1,000 dungeons. `check:dungeons` asks all of them.
      ['start', 1.75, 3],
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
    // Between the piers, clear of the middle.
    pyre: [6, 3.9],
    shafts: [[6, 8.5]],
    glows: [
      ['fungus', 1.25, 1.25],
      ['fungus', 3, 1.25],
    ],
    cobwebs: [[0.95, 0.95]],
    // From the broken pier to the wall at −x, clear of the doorway's lane.
    spans: [['cobweb-span', 1.975, 4.25, 270]],
    piles: [
      [['barrel', 9, 1.5]],
      [
        ['barrel', 1.5, 10.5],
        ['crate', 2.35, 10.5],
      ],
    ],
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
    pyre: [6, 1.5, 90],
    shafts: [[8.6, 4.5]],
    glows: [['fungus', 1.25, 1.25]],
    piles: [
      [['crate', 8.45, 3.5]],
      [
        ['crate', 8.45, 3.2],
        ['barrel', 8.45, 4],
      ],
    ],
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
    shafts: [[3.5, 4.5]],
    glows: [['fungus', 1.25, 1.25]],
    piles: [
      [
        ['crate', 2.45, 3.75],
        ['barrel', 2.45, 4.55],
      ],
    ],
    marks: [
      ['middle', 3.5, 4],
      ['treasure', 6, 6],
      ['find', 6, 2.25],
      ['find', 3.5, 6],
      ['find', 3, 2.25],
      ['find', 4.5, 1.75],
    ],
  },
  {
    id: 'crypt-exit',
    kind: 'room',
    roles: ['exit'],
    cells: [3, 3],
    sockets: [socket('-x', 1), socket('+x', 1), socket('-z', 1), socket('+z', 1)],
    // The well: the walls of its head stand out of the wall at −z, and its stair goes down under that
    // wall. It lies 2 cm low. A grate closes it between the ends of the walls, 1.42 m apart, and the
    // mark `exit` is before the grate, where the brute, the widest of all, has room to stand. The two
    // squares of slabs over the stair are open, and a slab to either side, 5 mm low, ends under a
    // wall of the head.
    things: [
      ['stair-head', 3.5, 2.45],
      ['stair-down', 3.5, 2.45, 0, -0.02],
      ['well-grate', 3.5, 2.88],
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
    shafts: [[7, 7]],
    // Before the way out, far from all that would shade it.
    glows: [['rune', 5, 5.5]],
    cobwebs: [
      [0.95, 0.95],
      [9, 0.95],
      [0.95, 8, 270],
    ],
    marks: [
      ['middle', 6, 6],
      ['exit', 3.5, 3.75],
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
    shafts: [[3.4, 8]],
    glows: [
      ['fungus', 1.25, 1.25],
      ['fungus', 4.75, 1.25],
    ],
    cobwebs: [[0.95, 0.95]],
    piles: [
      [
        ['barrel', 1.5, 5.9],
        ['crate', 2.25, 5.9],
      ],
    ],
    marks: [
      ['middle', 4, 8],
      ['treasure', 4, 2.5],
      ['find', 2, 3.5],
      ['find', 6, 3],
      ['find', 4, 4.5],
      ['find', 6, 1.75],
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
    pyre: [8, 7.3, 90],
    shafts: [[3, 6]],
    glows: [
      ['fungus', 1.25, 1.25],
      ['fungus', 1.25, 3],
    ],
    cobwebs: [[0.95, 0.95]],
    // From the two broken piers of one row to the wall, and from pier to pier across the other way.
    spans: [
      ['cobweb-span', 4, 1.975],
      ['cobweb-span', 12.25, 1.975],
      ['cobweb-piers', 3.87, 5.73],
    ],
    piles: [
      [['crate', 13.1, 4.6]],
      [
        ['barrel', 1.5, 8.15],
        ['crate', 1.5, 8.95],
      ],
    ],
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
    boxes: [{ from: [0.9, 4], to: [5.9, 7.97], top: 0.75, stone: 'none', faced: true }],
    things: [
      ['stair-flight-1', 6.8, 6],
      ['tomb', 1.55, 6, 0, 0.75],
      ['ledger-b', 9, 6, 90],
    ],
    braziers: [{ x: 2.75, y: 0.75, z: 6, lit: true }],
    // Along the dais from the tomb on, so that nobody fits between them and there is a way round.
    pyre: [3.25, 6.1, 90, 0.75],
    glows: [
      ['fungus', 1.25, 1.25],
      ['fungus', 7, 1.25],
    ],
    cobwebs: [[0.95, 0.95]],
    piles: [
      [['barrel', 1.5, 10.5]],
      [
        ['crate', 3.6, 1.5],
        ['barrel', 4.4, 1.5],
      ],
    ],
    marks: [
      ['middle', 9, 6],
      ['post', 3, 4.55, 0.75],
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
    shafts: [[7, 4.5]],
    // The brazier's bowl shades the corner: one by each full wall, beside a doorway.
    glows: [
      ['fungus', 1.1, 5.25],
      ['fungus', 2.5, 1.05],
    ],
    piles: [
      [['crate', 4.5, 6.5]],
      [
        ['barrel', 5, 3.3],
        ['crate', 5, 4.1],
      ],
    ],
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
    glows: [['fungus', 1.25, 1.25]],
    cobwebs: [[0.95, 0.95]],
    piles: [[['crate', 8.7, 1.2]]],
    marks: [
      ['middle', 6, 2],
      ['treasure', 2, 2],
      ['find', 4, 2.25],
      ['find', 5, 2.25],
      ['find', 7, 1.75],
      ['find', 6, 2.25],
      ['post', 8, 2],
    ],
  },
  {
    id: 'gallery-hall',
    kind: 'room',
    roles: ['hall'],
    cells: [4, 3],
    rise: 1,
    sockets: [
      socket('+x', 1),
      socket('+z', 2),
      socket('+z', 3),
      socket('-z', 2),
      socket('-z', 1, 1),
      socket('-x', 0, 1),
    ],
    // A gallery of 4 m along the two full sides, its ends open, and a stair up to the one along −x.
    // The stair stands 1.6 m clear of the other: under the rim of a floor that runs beside a stair, a
    // goblin strikes at what stops the blow. Under the gallery, piers at the rim, and the dark.
    galleries: [
      { from: [0, 0], to: [12, 4] },
      { from: [0, 0], to: [4, 8] },
    ],
    climbs: [{ top: [3.95, 6.6] }],
    things: [
      ['storey-corner', 3.3, 3.3],
      ['storey-corner', 11.4, 3.3],
      ['storey-corner', 3.35, 7.4],
      ['ledger-a', 8, 9, 90],
      ['bones', 2, 2],
      ['skulls', 1.5, 6],
    ],
    // By the low wall, clear of every rim: a body that a dodge carries off one must not come down on
    // the bowl, nor anybody stand off behind it.
    braziers: [{ x: 14.4, z: 9, lit: true }],
    glows: [
      ['fungus', 1.25, 1.25],
      ['fungus', 7, 1.25],
    ],
    // Under the gallery: the only corner where no plug takes a wall.
    cobwebs: [[0.95, 0.95]],
    piles: [
      [['barrel', 8.5, 1.5, 0, 3]],
      [
        ['barrel', 1.5, 10.5],
        ['crate', 1.5, 9.7],
      ],
    ],
    marks: [
      ['middle', 8, 9],
      ['post', 2, 2],
      ['post', 13, 9],
      ['post', 7, 2, 3],
      ['post', 2, 6, 3],
    ],
  },
  {
    id: 'charnel-pit',
    kind: 'room',
    roles: ['hall'],
    cells: [4, 3],
    rise: 1,
    sockets: [socket('-x', 0, 1), socket('-z', 2, 1), socket('+x', 0, 1), socket('+z', 0, 1)],
    // Lanes of 2 m and more round the pit. Its stair stands against the side towards the camera,
    // which the floor beside it hides anyway.
    pit: { from: [4, 3], to: [12, 9] },
    climbs: [{ top: [3.75, 7.95] }],
    things: [
      ['bones', 6, 4.5],
      ['skulls', 10.5, 5.5],
      ['bones', 9, 3.8, 90],
      ['skulls', 6.5, 6],
      ['bones', 14, 9.5, 0, 3],
    ],
    // Against the wall that faces the pit: by the rim, a body stands off from one behind the bowl.
    braziers: [{ x: 1.3, y: 3, z: 4.5, lit: true }],
    pyre: [1.5, 4.5, 0, 3],
    // On the floor round the pit, at 3 m.
    glows: [
      ['fungus', 1.25, 1.25, 3],
      ['fungus', 1.25, 8, 3],
    ],
    // In the pit, on its stone.
    cobwebs: [[4, 3]],
    piles: [
      [['barrel', 12.5, 1.5, 0, 3]],
      [
        ['crate', 11.5, 3.5],
        ['barrel', 11.5, 4.3],
      ],
    ],
    marks: [
      ['middle', 8, 4.5],
      ['post', 10, 2, 3],
      ['post', 14, 6, 3],
      ['post', 2, 10, 3],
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
