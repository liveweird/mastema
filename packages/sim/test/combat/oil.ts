// What the tests of the flask of oil share: the flask, the pool that it spills and the runs that are
// made of them.
import type { Burnable, Item } from '@mastema/contracts';

import {
  type BurnablePlacement,
  burnableOf,
  carriedOf,
  createSim,
  type Setup,
  type Sim,
} from '../../src';
import type { SimRules } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { source } from '../fixtures';
import { type Options, SCORCHING, setup } from './fire';
import { aim, type Placed } from './fixtures';

/** The ticks that a flask is in the air, and that its pool burns. */
export const FLIES = 42;
export const BURNS_FOR = 360;
/** The ticks of heat after which oil catches. */
export const OIL_WARMS = 30;

export const FLASK: Item = {
  id: 'oil-flask',
  name: 'Flask of oil',
  piece: 'oil-flask',
  slot: 'oil',
  most: 2,
  drink: null,
  wield: null,
  throw: { spills: 'oil', range: 10, seconds: 0.7, noise: 8 },
};

export const OIL: Burnable = {
  id: 'oil',
  name: 'oil',
  piece: 'oil-flask',
  remains: null,
  kindle: { seconds: 1, noise: 4 },
  warms: 0.5,
  lasts: 6,
  light: { source: 'oil-fire', above: 1.1 },
  scatter: null,
};

export const OIL_FIRE = source({
  id: 'oil-fire',
  brightness: 0.8,
  reach: 8,
  putOut: null,
  kindle: null,
  burns: { radius: 0.75, edge: 0.45, effect: 'scorched' },
});

/** The pool of one flask of a run, which is nowhere until the flask has broken. */
export const pool = (kind: Partial<Burnable> = {}): BurnablePlacement => ({
  kind: { ...OIL, ...kind },
  source: OIL_FIRE,
  position: { x: 0, y: 0, z: 0 },
  height: 0,
  radius: 0.75,
  loose: true,
});

export const OILED: SimRules = { ...SCORCHING, items: { [FLASK.id]: FLASK } };

export const flasks = (count: number): string[] => Array<string>(count).fill(FLASK.id);

/** A setup of fire with the rules of the flask, and as many pools as there are flasks to throw. */
export function oilSetup(characters: readonly Placed[], options: Options = {}): Setup {
  const carried = characters.reduce((sum, { carries }) => sum + (carries?.length ?? 0), 0);
  const { burnables = [], rules = OILED, torches = [] } = options;
  return setup(characters, {
    ...options,
    torches,
    rules,
    burnables: [...burnables, ...Array.from({ length: carried }, () => pool())],
  });
}

export function oiled(characters: readonly Placed[], options?: Options): Sim {
  const made = oilSetup(characters, options);
  return createSim({ ...made, world: new FakeWorld(made.boxes) });
}

export const toss = (character = 0) => ({ kind: 'use' as const, character, skill: FLASK.id });
/** Aims at a point and throws a flask there. */
export const tossAt = (x: number, z = 0, character = 0) => [aim(character, x, z), toss(character)];
export const flasksOf = (sim: Sim, character = 0): number => carriedOf(sim, character, FLASK.id);
export const thing = (sim: Sim, place = 0) => {
  const found = burnableOf(sim, place);
  if (!found) throw new Error(`There is no thing ${String(place)}`);
  return found;
};
