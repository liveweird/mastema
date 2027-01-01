// What a run with a fire keeps of its flames beyond its lights and its things: the lights that wait to
// be lent to what burns, and how long each character has stood in flames. Whose light is whose is
// `fire-lights.ts`, who catches fire is `fires.ts`. docs/design/light.md says the same in words.
import type { LightSource } from '@mastema/contracts';

import type { BurnablePlacement } from './burnables';
import { copyOf } from './characters';
import type { LightPlacement, SimRules } from './sim';
import { secondsToTicks } from './time';
import type { Point } from './world-query';

/** What a character knows by sight of the fire by which one lent light stands. */
export interface KnownFire {
  /** Where it last saw that light. */
  x: number;
  y: number;
  z: number;
  /** The tick since which it knows this fire, and the last on which it saw it; both 0 for none. */
  since: number;
  seenAt: number;
}

/**
 * Plain data, for the hash, but for `spares`, `sources`, `burnsFor` and the two that are scratch.
 */
export interface Flames {
  /** The places, among the lights of the run, of the dark ones that are there to be lent: the last. */
  readonly spares: readonly number[];
  /**
   * By spare: the thing by whose flame its light stands, or -1. Of one that burns on a creature the
   * light itself says so (`burnsOn`), and one that does neither is free.
   */
  readonly host: number[];
  /** By spare: what its brightness and reach are times, as a share of those of one fire alone. */
  readonly swell: number[];
  /** By spare, and by the id of a source: that with which it shines, its own to swell. */
  readonly sources: readonly ReadonlyMap<string, LightSource>[];
  /** The source of one who burns. */
  readonly body: LightSource;
  /** By character: the first of the ticks in a row on which it has stood in flames; -1 for never. */
  readonly since: number[];
  /** By character: the last of them; -1 for never, and once a dodge has begun them anew. */
  readonly last: number[];
  /** By character: where it stood on the last tick on which it stood in flames. */
  readonly at: { x: number; y: number; z: number }[];
  /** By character: that tick, which no dodge begins anew; -1 for never. */
  readonly felt: number[];
  /** By character: the flame that it stood in on that tick, the nearest where there were several. */
  readonly from: { x: number; y: number; z: number }[];
  /**
   * By character: how far from that flame, seen from above, it burns this one (`reachOf`). 0 once it
   * knows the door in whose flames it stood to burn no more.
   */
  readonly reach: number[];
  /**
   * By character: the first of the ticks in flames since which it knows the fire of `from`; -1 for
   * never. A return into that fire goes on with it, and another fire begins it anew.
   */
  readonly first: number[];
  /** By character, and by spare: what it has seen of fires (`senses/fires.ts`). */
  readonly known: readonly KnownFire[][];
  /** For how long the longest thing of the run burns, in ticks; 0 with none. */
  readonly burnsFor: number;
  /** What is kept of the arrows that burn, each list by arrow. `projectiles/alight.ts` alone. */
  readonly arrows: {
    /** 0 for a dark one, -1 while it burns in the air, and else the tick on which its flame ends. */
    readonly until: number[];
    /** The id of the one who loosed it, while it or its flame is there. */
    readonly by: number[];
    /**
     * Whether one was ever loosed burning. Until then both follow from the setup, and the hash leaves
     * them out.
     */
    used: boolean;
  };
  /**
   * Whether a light was ever lent or anyone ever stood in flames. Until then all of this follows from
   * the setup, and the hash leaves it out with the lights that wait.
   */
  used: boolean;
  /** By character: whether it still waits for a light on this tick. Scratch, so not in the hash. */
  readonly waits: Uint8Array;
  /** By spare: how many who burn share it on this tick. Scratch too. */
  readonly bodies: Int32Array;
  /** By character: `from` and `first` as they were before this tick, or -1. Scratch too. */
  readonly before: { x: number; y: number; z: number }[];
  readonly kept: number[];
}

/** Orders places of the world, so that what is equal in all else is settled by where it is. */
export const byPlace = (a: Point, b: Point): number => a.x - b.x || a.z - b.z || a.y - b.y;

/**
 * Where the fires of a new run are: its lights that burn, and the feet of the things that can. A pool
 * of oil is nowhere yet.
 */
const firePlaces = (
  lights: readonly LightPlacement[],
  things: readonly BurnablePlacement[],
): Point[] =>
  [...lights.filter(({ source }) => source.burns), ...things.filter(({ loose }) => !loose)].map(
    ({ position }) => position,
  );

/**
 * The flames of a new run, or `null` for one without a fire or without the rules of it, which hashes
 * nothing of them. `lights` are those of the run itself: the spare ones follow them. It throws when
 * the rules name a light for one who burns and do not bring it.
 */
export function createFlames(
  rules: SimRules | undefined,
  lights: readonly LightPlacement[],
  things: readonly BurnablePlacement[],
  characters: number,
  arrows: number,
): Flames | null {
  const fire = rules?.combat.fire;
  const none = firePlaces(lights, things).length === 0 && !things.some(({ loose }) => loose);
  if (!fire || none) return null;
  const body = rules.bodyFire;
  if (body?.id !== fire.catches.light) {
    throw new Error(`There is no light '${fire.catches.light}' for one who burns`);
  }
  const spares = Array.from({ length: fire.lights }, (_, spare) => lights.length + spare);
  const sources = new Map(
    [body, ...things.map(({ source }) => source)].map((each) => [each.id, each]),
  );
  return {
    spares,
    host: spares.map(() => -1),
    swell: spares.map(() => 1),
    sources: spares.map(() => new Map([...sources].map(([id, source]) => [id, copyOf(source)]))),
    body: copyOf(body),
    since: Array.from({ length: characters }, () => -1),
    last: Array.from({ length: characters }, () => -1),
    at: Array.from({ length: characters }, () => ({ x: 0, y: 0, z: 0 })),
    felt: Array.from({ length: characters }, () => -1),
    from: Array.from({ length: characters }, () => ({ x: 0, y: 0, z: 0 })),
    reach: Array.from({ length: characters }, () => 0),
    first: Array.from({ length: characters }, () => -1),
    known: Array.from({ length: characters }, () =>
      spares.map(() => ({ x: 0, y: 0, z: 0, since: 0, seenAt: 0 })),
    ),
    burnsFor: things.reduce((most, { kind }) => Math.max(most, secondsToTicks(kind.lasts)), 0),
    arrows: {
      until: Array.from({ length: arrows }, () => 0),
      by: Array.from({ length: arrows }, () => -1),
      used: false,
    },
    used: false,
    waits: new Uint8Array(characters),
    bodies: new Int32Array(spares.length),
    before: Array.from({ length: characters }, () => ({ x: 0, y: 0, z: 0 })),
    kept: Array.from({ length: characters }, () => -1),
  };
}

/**
 * Writes into `out` what a character felt itself of the flames, for its brain: where it last stood
 * in them, the flame there and how far it reached it, and the ticks. `since` is the first of the last
 * row of ticks in them, `felt` the last of them, and `first` that since which it knows that fire.
 * `tick` is as `felt`, but -1 once it has rolled them out. Each tick is -1 when it never stood in any.
 */
export function feelFlames(
  flames: Flames | null,
  character: number,
  out: {
    x: number;
    y: number;
    z: number;
    tick: number;
    since: number;
    felt: number;
    first: number;
    readonly from: { x: number; y: number; z: number };
    reach: number;
  },
): void {
  out.tick = flames?.last[character] ?? -1;
  out.since = flames?.since[character] ?? -1;
  out.felt = flames?.felt[character] ?? -1;
  if (out.felt < 0) return;
  out.first = flames?.first[character] ?? -1;
  out.reach = flames?.reach[character] ?? 0;
  Object.assign(out, flames?.at[character]);
  Object.assign(out.from, flames?.from[character]);
}

/** Where the spare lights wait in a run whose only fire may be that of a flask. */
const NOWHERE: Point = { x: 0, y: 0, z: 0 };

/**
 * The spare lights of a new run, dark, to follow its own. They wait where the fire is that comes first
 * by where it stands, so that the order of no list moves them.
 */
export function spareLights(
  flames: Flames | null,
  lights: readonly LightPlacement[],
  things: readonly BurnablePlacement[],
): LightPlacement[] {
  const [position = NOWHERE] = firePlaces(lights, things).sort(byPlace);
  if (!flames) return [];
  return flames.spares.map(() => ({ source: flames.body, position, lit: false }));
}
