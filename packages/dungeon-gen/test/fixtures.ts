// Small templates of the tests' own: a floor slab each, and a box for each plug. The package may not
// read content/. Their footprints and sockets are like the plain ones, and their ids are not.
import type {
  DungeonKind,
  RoomBox,
  Template,
  TemplateMark,
  TemplateSocket,
} from '@mastema/contracts';

export const CELL = 4;
export const STOREY = 3;

export const KIND: DungeonKind = {
  id: 'test-kind',
  atmosphere: 'plain',
  cell: CELL,
  storey: STOREY,
  storeys: 4,
  mainRooms: { least: 6, most: 7 },
  sideRooms: { least: 2, most: 3 },
  stairs: { least: 1, most: 3 },
  loops: { least: 1, most: 2 },
  loopCells: 6,
  attempts: 64,
  doors: { into: [] },
  // None, so that a doorway has a door only where the kind names it: FILLED has them.
  webs: { perLoop: 0, over: 0 },
  fights: { halls: [], beforeExit: [], side: [] },
  // Nobody bears a torch where the kind names nobody who may.
  bearers: { characters: [], count: { least: 0, most: 0 } },
  finds: [{ items: ['flask-of-the-test'], count: { least: 1, most: 2 } }],
  drops: [],
  dressing: {
    glows: { least: 2, most: 4 },
    shafts: { least: 0, most: 0 },
    cobwebs: 0.5,
    pyres: { least: 0, most: 0 },
    clear: 2.6,
    burnables: { least: 2, most: 3 },
  },
};

/** One of a group, named so that a test can tell which group stands where. */
export const member = (character: string): DungeonKind['fights']['beforeExit'][number] => ({
  character,
  personality: `${character}-mind`,
});

/** The test kind with someone in it: no group is larger than the stands of a room that can get it. */
export const FILLED: DungeonKind = {
  ...KIND,
  webs: { perLoop: 1, over: 0.5 },
  fights: {
    halls: [[member('first')], [member('second')], [member('third'), member('fourth')]],
    beforeExit: [member('last')],
    side: [
      { group: [member('side-one')], worth: 100 },
      { group: [member('side-two')], worth: 250 },
    ],
  },
};

type Side = TemplateSocket['side'];
/** A side, a cell along it and a storey, which is 0 where left out. */
type Door = readonly [Side, number, number?];

interface Parts {
  readonly id: string;
  readonly kind: Template['kind'];
  readonly roles?: Template['roles'];
  readonly cells: readonly [number, number];
  readonly doors: readonly Door[];
  readonly marks?: readonly (readonly [TemplateMark['mark'], number, number, number])[];
}

/**
 * The plug of a doorway: a box in the middle of the cell's side, as deep into it as a wall, and as
 * high as the walls of a storey, which end 0.35 m under the floor above.
 */
function plugBox(x: number, z: number, [side, cell, storey = 0]: Door): RoomBox {
  const along = (cell + 0.5) * CELL;
  const across = { '-x': 0.1, '+x': x * CELL - 0.1, '-z': 0.1, '+z': z * CELL - 0.1 }[side];
  const alongX = side === '-x' || side === '+x';
  return {
    stone: 'wall',
    centre: { x: alongX ? across : along, y: storey * STOREY + 1.175, z: alongX ? along : across },
    size: { x: alongX ? 0.3 : 2.1, y: 2.95, z: alongX ? 2.1 : 0.3 },
  };
}

export function template({
  id,
  kind,
  roles = [],
  cells: [x, z],
  doors,
  marks = [],
}: Parts): Template {
  const sockets = doors.map((door): TemplateSocket => {
    const [side, cell, storey = 0] = door;
    const plug = plugBox(x, z, door);
    // A doorway towards −x or −z is where its plug stands.
    const doorway = side.startsWith('-') ? { centre: plug.centre, size: plug.size } : null;
    return { side, cell, storey, plug: { boxes: [plug], pieces: [] }, doorway };
  });
  return {
    id,
    kind,
    roles,
    cells: { x, z },
    rise: kind === 'stair' ? 1 : 0,
    sockets: sockets as Template['sockets'],
    boxes: [
      {
        stone: 'floor',
        centre: { x: (x * CELL) / 2, y: -0.15, z: (z * CELL) / 2 },
        size: { x: x * CELL + 0.1, y: 0.3, z: z * CELL + 0.1 },
      },
    ],
    pieces: [],
    lights: [],
    marks: marks.map(([mark, atX, atY, atZ]) => ({ mark, position: { x: atX, y: atY, z: atZ } })),
    dressing: { glows: [], shafts: [], cobwebs: [], pyres: [], burnables: [] },
  };
}

const everySide = (cell: number): readonly Door[] => [
  ['-x', cell],
  ['+x', cell],
  ['-z', cell],
  ['+z', cell],
];

export const ENTRY = template({
  id: 'entry',
  kind: 'room',
  roles: ['entrance'],
  cells: [2, 2],
  doors: [
    ['-x', 0],
    ['+x', 1],
    ['-z', 1],
    ['+z', 0],
  ],
  marks: [
    ['start', 4, 0, 4],
    ['middle', 4, 0, 4],
  ],
});

export const BIG = template({
  id: 'big',
  kind: 'room',
  roles: ['hall'],
  cells: [3, 3],
  doors: everySide(1),
  marks: [
    ['middle', 6, 0, 6],
    ['post', 3, 0, 3],
    ['post', 9, 0, 3],
    ['post', 3, 0, 9],
  ],
});

export const LONG = template({
  id: 'long',
  kind: 'room',
  roles: ['hall'],
  cells: [3, 2],
  doors: [
    ['-x', 0],
    ['+x', 1],
    ['-z', 2],
    ['+z', 0],
  ],
  marks: [
    ['middle', 6, 0, 4],
    ['post', 3, 0, 2],
  ],
});

export const DEN = template({
  id: 'den',
  kind: 'room',
  roles: ['side'],
  cells: [2, 2],
  doors: everySide(0),
  marks: [
    ['middle', 4, 0, 4],
    ['treasure', 6, 0, 6],
    ['find', 6, 0, 2],
    ['find', 2, 0, 2],
    ['post', 2, 0, 6],
  ],
});

export const WAY_OUT = template({
  id: 'way-out',
  kind: 'room',
  roles: ['exit'],
  cells: [3, 3],
  doors: everySide(1),
  marks: [
    ['middle', 6, 0, 6],
    ['exit', 2, 0, 2],
  ],
});

export const CROSSING = template({
  id: 'crossing',
  kind: 'passage',
  cells: [1, 1],
  doors: everySide(0),
});

export const STAIR_X = template({
  id: 'stair-x',
  kind: 'stair',
  cells: [3, 1],
  doors: [
    ['-x', 0, 1],
    ['+x', 0, 0],
  ],
});

export const STAIR_Z = template({
  id: 'stair-z',
  kind: 'stair',
  cells: [1, 3],
  doors: [
    ['-z', 0, 1],
    ['+z', 0, 0],
  ],
});

export const TEMPLATES: readonly Template[] = [
  ENTRY,
  BIG,
  LONG,
  DEN,
  WAY_OUT,
  CROSSING,
  STAIR_X,
  STAIR_Z,
];

/**
 * The same template with more in it: two of everything that a room is made of, in the template and
 * in each plug, and in a room one candidate of each kind of dressing. The layout is the same, and whatever is done to a list of the room shows.
 */
export function detailed(plain: Template): Template {
  const [{ plug: first }] = plain.sockets;
  const box = first.boxes[0] as RoomBox;
  const piece = (id: string, x: number) =>
    ({ piece: id, position: { x, y: 0, z: 1 }, turn: 90 }) as const;
  const thing = (kind: string, x: number) =>
    ({ kind, position: { x, y: 0, z: 3 }, turn: 90 }) as const;
  const light = (source: string, x: number) =>
    ({
      source,
      position: { x, y: 2, z: 1 },
      lit: true,
      mount: 'wall',
      towards: { x, y: 0, z: 3 },
      carriedBy: null,
    }) as const;
  return {
    ...plain,
    boxes: [...plain.boxes, { ...box, centre: { x: 1, y: 0.5, z: 1 } }],
    pieces: [piece('urn', 1), piece('bier', 2)],
    lights: [light('torch', 1), light('brazier', 2)],
    dressing:
      plain.kind === 'room'
        ? {
            glows: [light('fungus', 1.5)],
            shafts: [light('shaft', 2)],
            cobwebs: [piece('cobweb', 1)],
            pyres: [
              { instead: { light: 1, piece: 1 }, light: light('pyre', 3), piece: piece('logs', 3) },
            ],
            burnables: [[thing('barrel', 1), thing('crate', 2)]],
          }
        : plain.dressing,
    sockets: plain.sockets.map((socket) => ({
      ...socket,
      plug: {
        boxes: [
          ...socket.plug.boxes,
          ...socket.plug.boxes.map((each) => ({ ...each, stone: 'none' as const })),
        ],
        pieces: [piece('slab', 1), piece('rubble', 2)],
      },
    })) as Template['sockets'],
  };
}

/** Halls that are entered and cannot be left, `each` of them for every side. */
export const blindHalls = (each: number): readonly Template[] =>
  (['-x', '+x', '-z', '+z'] as const).flatMap((side) =>
    Array.from({ length: each }, (_, i) =>
      template({
        id: `blind${side}${String(i).padStart(3, '0')}`,
        kind: 'room',
        roles: ['hall'],
        cells: [1, 1],
        doors: [[side, 0]],
      }),
    ),
  );

/** A short number of all of a value as it is written in JSON, so that a test can pin it: FNV-1a. */
export function digest(value: unknown): string {
  const text = JSON.stringify(value);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}
