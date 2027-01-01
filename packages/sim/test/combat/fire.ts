// What the tests of things that burn share: a barrel and a crate, the rules of their fire and the
// runs that are made of them.
import type { Burnable, RoomDoorway, Skill } from '@mastema/contracts';

import {
  type BurnablePlacement,
  burnableOf,
  type CharacterSpawn,
  type Command,
  createSim,
  effectsOf,
  type LightPlacement,
  type Setup,
  type Sim,
  type SimEvent,
} from '../../src';
import { ignite } from '../../src/burnables';
import type { RunningSim, SimRules } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box } from '../../src/world-query';
import { effect } from '../effects/fixtures';
import { source } from '../fixtures';
import { slab } from '../walks';
import { CLEAVE, GOBLIN, ofKind, placed, type Placed, RULES } from './fixtures';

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
/** Half as wide as it is. */
export const RADIUS = 0.35;
export const FLAME = 1.6;
/** The ticks of heat after which one catches. */
export const WARMS = 60;

export const BARREL: Burnable = {
  id: 'barrel',
  name: 'barrel',
  piece: 'keg',
  remains: 'heap',
  kindle: { seconds: 1, noise: 4 },
  warms: 1,
  lasts: 2,
  light: { source: 'barrel-fire', above: 0.6 },
  scatter: { radius: 2 },
};

export const FIRE = source({
  id: 'barrel-fire',
  brightness: 0.8,
  reach: 8,
  putOut: null,
  kindle: null,
  burns: { radius: 0.9, edge: 0.45, effect: 'scorched' },
});

/** What one who burns shines with. */
export const BODY_FIRE = source({
  id: 'body-fire',
  brightness: 0.7,
  reach: 6,
  putOut: null,
  kindle: null,
});

/** The ticks in the flames after which one catches. */
export const CATCHES = 30;
/** And for which he burns once he has left them. */
export const BURNS = 240;

/** The rules of a run with a fire, by the numbers of content/. */
export const SCORCHING: SimRules = {
  ...RULES,
  combat: {
    ...RULES.combat,
    fire: {
      catches: { after: 0.5, effect: 'burning', light: 'body-fire' },
      lights: 3,
      heat: 1.5,
      rise: 1.2,
      landed: 1,
      share: 2.5,
      grows: 0.35,
      most: 2,
      swells: 0.7,
      glides: 3,
      arrow: {
        kindle: { seconds: 0.6, noise: 2 },
        effect: 'lit-arrow',
        burns: 5,
        near: 0.5,
      },
    },
  },
  effects: {
    scorched: effect('scorched', { harm: { health: 5, every: 0.5 }, lasts: 0.5 }),
    burning: effect('burning', { harm: { health: 3, every: 1 }, lasts: 4, rolledOut: true }),
    'lit-arrow': effect('lit-arrow', { lasts: 10 }),
  },
  bodyFire: BODY_FIRE,
};

/** Fire for good: a light that burns and that nobody carries, as a pyre is. */
export const PYRE = source({
  id: 'pyre',
  putOut: null,
  kindle: null,
  burns: { radius: 0.9, edge: 0.45, effect: 'scorched' },
});

export const pyre = (x: number, z = 0, lit = true): LightPlacement => ({
  source: PYRE,
  position: { x, y: 1.7, z },
  lit,
});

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
  radius: RADIUS,
});

/** A wooden door, by the numbers of content/ but for its light. */
export const DOOR: Burnable = {
  id: 'door',
  name: 'door',
  piece: 'door-leaf',
  remains: null,
  kindle: { seconds: 1, noise: 4 },
  warms: 3,
  lasts: 15,
  light: { source: 'barrel-fire', above: 0 },
  scatter: null,
};

/** The thing that the door of the doorway in this place is. */
export const doorThing = ({ centre, size }: RoomDoorway, place = 0): BurnablePlacement => ({
  kind: DOOR,
  source: FIRE,
  position: { x: centre.x, y: centre.y - size.y / 2, z: centre.z },
  height: size.y / 2,
  radius: Math.max(size.x, size.z) / 4,
  doorway: place,
});

/** The Rogue's skill that quenches, by the numbers of content/. */
export const SNUFF: Skill = {
  ...CLEAVE,
  id: 'snuff',
  name: 'Snuff',
  aim: { kind: 'circle', radius: 0.6, range: 8 },
  windup: 0.3,
  active: 0.05,
  recovery: 0.3,
  energy: 10,
  damage: 0,
  guardCost: 0,
  stagger: 0,
  cooldown: 4,
  walkShare: 0,
  harm: 'none',
  quenches: true,
};

/** The solid thing that stands where a placement is. */
export const boxOf = ({ position: { x, y, z }, height }: BurnablePlacement): Box => ({
  centre: { x, y: y + height / 2, z },
  size: { x: 2 * RADIUS, y: height, z: 2 * RADIUS },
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
  /** Whether the things are in the way; they are unless this says not. */
  readonly solid?: boolean;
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
    solid = true,
  }: Options = {},
): Setup {
  const held = torches.flatMap((torch, carriedBy): LightPlacement[] =>
    torch
      ? [{ source: source(), position: { x: 0, y: 1.5, z: 0 }, lit: torch === 'lit', carriedBy }]
      : [],
  );
  return {
    seed: 1,
    // A pool of oil is not solid.
    boxes: [...boxes, ...(solid ? burnables.filter(({ loose }) => !loose).map(boxOf) : [])],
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

/**
 * Sets a thing alight as though it had caught on the next tick, on which it is then lent its light: for
 * `by`, or for nobody.
 */
export function kindle(sim: Sim, thing = 0, by = -1): void {
  const running = sim as RunningSim;
  ignite(running, thing, by);
  Object.assign(running.burnables?.since ?? [], { [thing]: sim.tick + 1 });
}

export const interact = (character: number): Command => ({ kind: 'interact', character });
export const stageOf = (sim: Sim, place = 0) => burnableOf(sim, place)?.stage;
/** The dark lights that the run has to lend to what burns: all after the given ones. */
export const spares = (sim: Sim, given: number) => sim.lights.slice(given);
export type Told = readonly (SimEvent & { tick: number })[];
export const ignited = (events: Told) => ofKind(events, 'ignited');
export const scorched = (events: Told) =>
  ofKind(events, 'afflicted').filter((event) => event.effect === 'scorched');
/** When whom has caught fire. */
export const caught = (events: Told) =>
  ofKind(events, 'afflicted')
    .filter((event) => event.effect === 'burning')
    .map(({ character, tick }) => ({ character, tick }));
/** The health that an effect has taken, on each tick on which it did. */
export const taken = (events: Told, by: string, character = 0) =>
  ofKind(events, 'hurt')
    .filter((event) => event.effect === by && event.character === character)
    .map(({ damage, tick }) => ({ damage, tick }));
export const burns = (sim: Sim, character = 0): boolean =>
  effectsOf(sim, character).some(({ effect: id }) => id === 'burning');
/** The light that burns on a character. */
export const lightOn = (sim: Sim, character = 0) =>
  sim.lights.find(({ burnsOn }) => burnsOn === character);
