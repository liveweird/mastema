// What the tests of arrows that burn share: the rules of a run with both a fire and archery, and an
// archer who has lit his next arrow.
import type { RoomDoorway } from '@mastema/contracts';

import { arrowFlame, createSim, effectsOf, type LightPlacement, type Sim, step } from '../../src';
import type { BurnablePlacement } from '../../src/burnables';
import { give } from '../../src/effects';
import type { Arrow } from '../../src/projectiles';
import type { RunningSim, SimRules } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box } from '../../src/world-query';
import { boxOf, FLOOR, SCORCHING } from '../combat/fire';
import { GOBLIN, placed, type Placed, STAB, WARRIOR } from '../combat/fixtures';
import { EFFECTS } from '../effects/fixtures';
import { ARCHER, ARROW, arrowsIn, BOLT, SHOT } from './fixtures';

/** The ticks of lighting an arrow, of the time that it stays lit and of its flame at rest. */
export const LIGHTING = 36;
export const LIT_FOR = 600;
export const BURNS_FOR = 300;
/** The ticks from the command of a shot to the tick on which the arrow leaves. */
export const DRAW = 54;

export const ARCHERY_BY_FIRE: SimRules = {
  ...SCORCHING,
  effects: { ...EFFECTS, ...SCORCHING.effects },
  ammunition: { arrow: ARROW, bolt: BOLT },
};

export const STURDY = { ...WARRIOR, health: 10_000 };

export const bowman = (x: number, z = 0, rest: Placed = {}): Placed => ({
  stats: ARCHER,
  skills: [SHOT, STAB],
  x,
  z,
  facing: 0,
  ...rest,
});

/** One who stands far off and is in nobody's way. */
export const AWAY: Placed = { stats: GOBLIN, x: -30, z: 30, facing: 180 };

export const foe = (x: number, z = 0, rest: Placed = {}): Placed => ({
  stats: STURDY,
  skills: [STAB],
  x,
  z,
  facing: 180,
  ...rest,
});

export interface Range {
  readonly boxes?: readonly Box[];
  readonly lights?: readonly LightPlacement[];
  readonly burnables?: readonly BurnablePlacement[];
  readonly doorways?: readonly RoomDoorway[];
  readonly rules?: SimRules;
  readonly seed?: number;
}

/** These characters after the first tick, in a run with the rules of fire. */
export function range(
  characters: readonly Placed[],
  {
    boxes = [FLOOR],
    lights = [],
    burnables = [],
    doorways = [],
    rules = ARCHERY_BY_FIRE,
    seed = 1,
  }: Range = {},
): Sim {
  // A door is solid by its doorway.
  const things = burnables.filter(({ doorway, loose }) => doorway === undefined && !loose);
  const solid = [...boxes, ...things.map(boxOf)];
  const sim = createSim({
    seed,
    world: new FakeWorld(solid),
    boxes: solid,
    lights,
    rules,
    characters: characters.map(placed),
    ...(burnables.length > 0 && { burnables }),
    ...(doorways.length > 0 && { doorways }),
  });
  step(sim);
  return sim;
}

export const running = (sim: Sim): RunningSim => sim as RunningSim;

/** Lights the next arrow of one, as the hand would. */
export function light(sim: Sim, character = 0): void {
  const run = running(sim);
  const who = run.characters[character];
  if (!run.rules || !who) throw new Error(`There is no character ${String(character)}`);
  give(run, run.rules, who, 'lit-arrow', character);
}

export const hasLit = (sim: Sim, character = 0): boolean =>
  effectsOf(sim, character).some(({ effect }) => effect === 'lit-arrow');

/** The first arrow of the run that is not in a quiver. */
export function loosed(sim: Sim): Arrow {
  const found = arrowsIn(sim).find(({ state }) => state !== 'quiver');
  if (!found) throw new Error('No arrow was loosed');
  return found;
}

/** For how long the first arrow that was loosed burns on. */
export const flameOf = (sim: Sim): number => arrowFlame(sim, arrowsIn(sim).indexOf(loosed(sim)));
