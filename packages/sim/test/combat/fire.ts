// What the tests of things that burn share: a barrel and a crate, the rules of their fire and the
// runs that are made of them.
import type { Burnable, RoomDoorway } from '@mastema/contracts';

import {
  type BurnablePlacement,
  burnableOf,
  type CharacterSpawn,
  type Command,
  createSim,
  type LightPlacement,
  type Setup,
  type Sim,
  type SimEvent,
} from '../../src';
import type { SimRules } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box } from '../../src/world-query';
import { effect } from '../effects/fixtures';
import { source } from '../fixtures';
import { slab } from '../walks';
import { GOBLIN, ofKind, placed, type Placed, RULES } from './fixtures';

/** The ticks of setting one alight, by the kind below. */
export const KINDLE = 60;
/** And of its burning. */
export const LASTS = 120;
/** The tick on which one is alight that was pressed for on the first. */
export const CAUGHT = KINDLE + 1;
/** The tick on which it is burnt. */
export const BURNT = CAUGHT + LASTS;
/** How high the thing is, and its flame over its foot. */
export const HEIGHT = 1;
export const FLAME = 1.6;
/** The ticks of heat after which one catches. */
export const WARMS = 60;

export const BARREL: Burnable = {
  id: 'barrel',
  name: 'barrel',
  piece: 'keg',
  kindle: { seconds: 1, noise: 4 },
  warms: 1,
  lasts: 2,
  light: { source: 'barrel-fire', above: 0.6 },
};

export const FIRE = source({
  id: 'barrel-fire',
  brightness: 0.8,
  reach: 8,
  putOut: null,
  kindle: null,
  burns: { radius: 0.9, effect: 'scorched' },
});

export const SCORCHING: SimRules = {
  ...RULES,
  effects: { scorched: effect('scorched', { harm: { health: 5, every: 0.5 }, lasts: 0.5 }) },
};

export const barrel = (
  x: number,
  z = 0,
  y = 0,
  kind: Partial<Burnable> = {},
): BurnablePlacement => ({
  kind: { ...BARREL, ...kind },
  source: FIRE,
  position: { x, y, z },
  height: HEIGHT,
});

/** The solid thing that stands where a placement is. */
export const boxOf = ({ position: { x, y, z }, height }: BurnablePlacement): Box => ({
  centre: { x, y: y + height / 2, z },
  size: { x: 0.7, y: height, z: 0.7 },
});

export const FLOOR = slab(-20, 20, -20, 20, 0);
/** A metre ahead of a Warrior at the origin, who faces +x. */
export const AHEAD = barrel(1);
/** One far off, who is in nobody's way. */
export const FAR: Placed = { stats: GOBLIN, x: 15, z: 15, facing: 180 };

export interface Options {
  /** The torches that the first characters carry, by their places. */
  readonly torches?: readonly ('lit' | 'unlit' | null)[];
  readonly lights?: readonly LightPlacement[];
  readonly burnables?: readonly BurnablePlacement[];
  readonly boxes?: readonly Box[];
  readonly rules?: SimRules;
  readonly doorways?: readonly RoomDoorway[];
}

export function setup(
  characters: readonly Placed[],
  {
    torches = ['lit'],
    lights = [],
    burnables = [AHEAD],
    boxes = [FLOOR],
    rules = SCORCHING,
    doorways = [],
  }: Options = {},
): Setup {
  const held = torches.flatMap((torch, carriedBy): LightPlacement[] =>
    torch
      ? [{ source: source(), position: { x: 0, y: 1.5, z: 0 }, lit: torch === 'lit', carriedBy }]
      : [],
  );
  return {
    seed: 1,
    boxes: [...boxes, ...burnables.map(boxOf)],
    lights: [...held, ...lights],
    rules,
    characters: characters.map((each): CharacterSpawn => placed(each)),
    ...(burnables.length > 0 && { burnables }),
    ...(doorways.length > 0 && { doorways }),
  };
}

export function scene(characters: readonly Placed[], options?: Options): Sim {
  const made = setup(characters, options);
  return createSim({ ...made, world: new FakeWorld(made.boxes) });
}

export const interact = (character: number): Command => ({ kind: 'interact', character });
export const stageOf = (sim: Sim, place = 0) => burnableOf(sim, place)?.stage;
/** The dark lights that the run has for what burns: all after the given ones. */
export const spares = (sim: Sim, given: number) => sim.lights.slice(given);
export type Told = readonly (SimEvent & { tick: number })[];
export const ignited = (events: Told) => ofKind(events, 'ignited');
export const scorched = (events: Told) =>
  ofKind(events, 'afflicted').filter((event) => event.effect === 'scorched');
