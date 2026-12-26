// Random walks for the properties of movement: two characters given orders that send them into the
// walls, the pillars and each other. The replay test in apps/game uses them too.
import * as fc from 'fast-check';

import { type Box, type Command, type Pace, type Point, type Sim, STEP, step } from '../src';
import { between } from './fixtures';

/** A box by its ends along x and z whose top is at `top`, solid from a metre below it. */
export function slab(minX: number, maxX: number, minZ: number, maxZ: number, top: number): Box {
  return {
    centre: { x: (minX + maxX) / 2, y: top - 0.5, z: (minZ + maxZ) / 2 },
    size: { x: maxX - minX, y: 1, z: maxZ - minZ },
  };
}

/**
 * A stair along +x from x = 0, between z = -1.5 and 1.5, on a floor at `foot`: `count` treads that
 * each rise by `rise` on a run of `run` and reach 5 cm into the next, each solid down to the foot.
 * Past the last is a landing as high as it, 5 m long.
 */
export function stair(count: number, rise: number, run: number, foot = 0): Box[] {
  const tread = (from: number, to: number, top: number): Box => ({
    centre: { x: (from + to) / 2, y: (foot - 0.1 + top) / 2, z: 0 },
    size: { x: to - from, y: top - foot + 0.1, z: 3 },
  });
  return [
    slab(-6, count * run + 6, -4, 4, foot),
    ...Array.from({ length: count }, (_, index) =>
      tread(index * run, (index + 1) * run + 0.05, foot + (index + 1) * rise),
    ),
    tread(count * run, count * run + 5, foot + count * rise),
  ];
}

/** A box by its ends along x and z, standing on the floor up to `top`. */
export function block(minX: number, maxX: number, minZ: number, maxZ: number, top = 3): Box {
  return {
    centre: { x: (minX + maxX) / 2, y: top / 2, z: (minZ + maxZ) / 2 },
    size: { x: maxX - minX, y: top, z: maxZ - minZ },
  };
}

/** A floor at 0 with a platform of this height that ends at x = 0. */
export const platform = (height: number): Box[] => [
  slab(-30, 30, -10, 10, 0),
  block(-10, 0, -10, 10, height),
];

/** A floor at 0 with a pit of 2 m between x = 0 and `width`. */
export const pit = (width: number): Box[] => [
  slab(-10, width + 10, -10, 10, -2),
  { centre: { x: -5, y: -1, z: 0 }, size: { x: 10, y: 2, z: 20 } },
  { centre: { x: width + 5, y: -1, z: 0 }, size: { x: 10, y: 2, z: 20 } },
];

const PILLARS = [
  block(0.4, 1.6, -1.6, -0.4),
  // 0.75 m from the near wall: the goblin fits through and the Warrior does not.
  block(-3.6, -2.4, 2.05, 3.25),
];

/** A room 10 by 8 m with two pillars and a kerb to step over. */
export const ARENA = {
  boxes: [
    { centre: { x: 0, y: -0.15, z: 0 }, size: { x: 10.2, y: 0.3, z: 8.2 } },
    block(-5.6, -5, -4.6, 4.6),
    block(5, 5.6, -4.6, 4.6, 1),
    block(-5.1, 5.1, -4.6, -4),
    block(-5.1, 5.1, 4, 4.6, 1),
    block(2, 3.5, 1, 2, 0.2),
    ...PILLARS,
  ],
  pillars: PILLARS,
  /** Places worth walking to: the corners of the room, the pillars and the gap. */
  spots: [
    { x: -5, z: -4 },
    { x: 5, z: -4 },
    { x: 5, z: 4 },
    { x: -5, z: 4 },
    { x: 1, z: -1 },
    { x: 0.4, z: -0.4 },
    { x: 1.6, z: -1.6 },
    { x: -3, z: 2.65 },
    { x: -3, z: 3.6 },
  ],
};

export interface Order {
  readonly who: number;
  /** A fixed direction, towards the other character, or towards a spot of the arena. */
  readonly goal: 'way' | 'other' | 'spot';
  /** The direction for `way`, and how far off the others go. */
  readonly degrees: number;
  readonly spot: number;
  readonly pace: Pace;
  readonly stand: boolean;
  readonly aim: { readonly x: number; readonly z: number } | null;
  /** How long until the next order. */
  readonly ticks: number;
}

const order: fc.Arbitrary<Order> = fc.record({
  who: fc.nat(1),
  goal: fc.constantFrom<Order['goal']>('way', 'other', 'spot'),
  degrees: between(0, 360),
  spot: fc.nat(1000),
  pace: fc.constantFrom<Pace>('sneak', 'walk', 'run'),
  stand: fc.integer({ min: 0, max: 9 }).map((n) => n === 0),
  aim: fc.option(fc.record({ x: between(-6, 6), z: between(-5, 5) })),
  ticks: fc.integer({ min: 5, max: 90 }),
});

export const orders = fc.array(order, { minLength: 8, maxLength: 24 });

type Spots = readonly { readonly x: number; readonly z: number }[];

/** The commands of an order, worked out from where the characters stand now. */
export function commandsFor(sim: Sim, given: Order, spots: Spots): Command[] {
  const { who, goal, degrees, pace, aim, stand } = given;
  const here = sim.characters[who]?.position ?? { x: 0, z: 0 };
  const there =
    goal === 'other' ? sim.characters[1 - who]?.position : spots[given.spot % spots.length];
  let angle = (degrees * Math.PI) / 180;
  if (goal !== 'way' && there) {
    // Up to 10 degrees off, so that corners are met as well as middles.
    const off = (((degrees - 180) / 18) * Math.PI) / 180;
    angle = Math.atan2(there.z - here.z, there.x - here.x) + off;
  }
  const move: Command = {
    kind: 'move',
    character: who,
    x: stand ? 0 : Math.cos(angle),
    z: stand ? 0 : Math.sin(angle),
    pace,
  };
  return aim ? [move, { kind: 'aim', character: who, x: aim.x, z: aim.z }] : [move];
}

/** What `walk` shows after each tick. */
export interface Ticked {
  /** Where the characters stood and faced before it. */
  readonly before: readonly Point[];
  readonly facings: readonly { readonly x: number; readonly z: number }[];
  readonly commands: readonly Command[];
}

/** Gives each order in turn and steps through its ticks. `after` sees each tick. */
export function walk(
  sim: Sim,
  given: readonly Order[],
  spots: Spots,
  after: (ticked: Ticked) => void,
): void {
  for (const each of given) {
    for (let tick = 0; tick < each.ticks; tick += 1) {
      const before = sim.characters.map(({ position }) => ({ ...position }));
      const facings = sim.characters.map(({ facing }) => ({ ...facing }));
      const commands = tick === 0 ? commandsFor(sim, each, spots) : [];
      step(sim, commands);
      after({ before, facings, commands });
    }
  }
}

/** How far a point on the floor is from the footprint of a box: 0 inside it. */
export function distanceTo({ centre, size }: Box, { x, z }: Point): number {
  const dx = Math.max(Math.abs(x - centre.x) - size.x / 2, 0);
  const dz = Math.max(Math.abs(z - centre.z) - size.z / 2, 0);
  return Math.sqrt(dx * dx + dz * dz);
}

/** The boxes that a body of this height, standing on the floor, could meet. */
export function inTheWay(boxes: readonly Box[], height: number): Box[] {
  return boxes.filter(
    ({ centre, size }) => centre.y + size.y / 2 > STEP && centre.y - size.y / 2 < height,
  );
}

/** How often walks really met something: ticks on which a character was within 2 cm of it. */
export interface Meetings {
  ticks: number;
  wall: number;
  insideCorner: number;
  pillarSide: number;
  pillarCorner: number;
  body: number;
}

export const noMeetings = (): Meetings => ({
  ticks: 0,
  wall: 0,
  insideCorner: 0,
  pillarSide: 0,
  pillarCorner: 0,
  body: 0,
});

/** Within this many metres counts as meeting. A body holds itself 1 cm clear. */
const NEAR = 0.02;

export function countMeetings(
  sim: Sim,
  boxes: readonly Box[],
  pillars: readonly Box[],
  into: Meetings,
): void {
  for (const { id, position, stats } of sim.characters) {
    into.ticks += 1;
    const near = inTheWay(boxes, stats.height).filter(
      (box) => distanceTo(box, position) - stats.radius < NEAR,
    );
    if (near.some((box) => !pillars.includes(box))) into.wall += 1;
    if (near.length > 1) into.insideCorner += 1;
    for (const { centre, size } of near.filter((box) => pillars.includes(box))) {
      const beyondX = Math.abs(position.x - centre.x) > size.x / 2;
      const beyondZ = Math.abs(position.z - centre.z) > size.z / 2;
      if (beyondX && beyondZ) into.pillarCorner += 1;
      else into.pillarSide += 1;
    }
    for (const other of sim.characters) {
      if (other.id === id) continue;
      const dx = other.position.x - position.x;
      const dz = other.position.z - position.z;
      if (Math.sqrt(dx * dx + dz * dz) - stats.radius - other.stats.radius < NEAR) into.body += 1;
    }
  }
}
