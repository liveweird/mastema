// A character's tread: a factor on the noise of its steps and of its dodge, and on nothing else that
// it does.
import type { Character } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { awareness, type CharacterSpawn, type Command, createSim, type Sim, step } from '../../src';
import { FakeWorld } from '../../src/testing/fake-world';
import { dodge, placed, use } from '../combat/fixtures';
import { CLEAVE, GOBLIN, open, RULES, source, WARRIOR } from '../fixtures';
import { platform } from '../walks';

/** Where the listener is, in metres to the side of the walker, who goes along +x. */
function sceneOf(tread: number, far: number): Sim {
  const listener: Character = { ...GOBLIN, hearing: 1 };
  return createSim({
    seed: 1,
    world: open,
    lights: [],
    rules: RULES,
    characters: [
      placed({ stats: { ...WARRIOR, tread } }),
      // Facing away, so that only its ears are asked.
      placed({ stats: listener, z: far, facing: 90 }),
    ],
  });
}

const go = (pace: 'sneak' | 'walk' | 'run'): Command => ({
  kind: 'move',
  character: 0,
  x: 1,
  z: 0,
  pace,
});

const MOVES = {
  'a sneaking step': { commands: [go('sneak')], reach: RULES.senses.noise.sneaking },
  'a walking step': { commands: [go('walk')], reach: RULES.senses.noise.walking },
  'a running step': { commands: [go('run')], reach: RULES.senses.noise.running },
  'a dodge': { commands: [go('walk'), dodge(0)], reach: RULES.senses.noise.running },
} as const;

/** The noise of the walker on one tick of such a move, and whether the listener heard it. */
function moved(tread: number, far: number, commands: readonly Command[]) {
  const sim = sceneOf(tread, far);
  step(sim, commands);
  return [sim.characters[0]?.noise, awareness(sim, 1, 0).heard] as const;
}

describe.each(Object.entries(MOVES))('%s', (_what, { commands, reach }) => {
  it.each([0.5, 1, 2])('is heard %f times as far as it is with a tread of 1', (tread) => {
    const carries = reach * tread;

    expect(moved(tread, carries - 0.01, commands)).toEqual([carries, true]);
    expect(moved(tread, carries + 0.05, commands)).toEqual([carries, false]);
  });

  it('is not heard at all with a tread of 0', () => {
    expect(moved(0, 0.75, commands)).toEqual([0, false]);
  });
});

it('is heard past all sight and all fighting by one who treads heavily: nobody is left out', () => {
  // 22 m: further than the goblin sees in any light, and than a fight carries.
  expect(moved(2, 22, [go('run')])).toEqual([24, true]);
  expect(moved(1, 22, [go('run')])).toEqual([12, false]);
});

describe('what a tread of 0 does not hush', () => {
  const HUSHED: Character = { ...WARRIOR, tread: 0 };

  /** The loudest that the walker is in this many ticks. */
  function loudest(sim: Sim, ticks: number, ...commands: Command[]): number {
    let most = 0;
    for (let tick = 0; tick < ticks; tick += 1) {
      step(sim, tick === 0 ? commands : []);
      most = Math.max(most, sim.characters[0]?.noise ?? 0);
    }
    return most;
  }

  const alone = (
    characters: CharacterSpawn[],
    rest: Partial<Parameters<typeof createSim>[0]> = {},
  ) => createSim({ seed: 1, world: open, lights: [], rules: RULES, characters, ...rest });

  it('its fighting', () => {
    const sim = alone([placed({ stats: HUSHED })]);

    expect(loudest(sim, 30, use(0, CLEAVE))).toBe(RULES.senses.noise.fighting);
  });

  it('the work of its hand', () => {
    const torch = source({ putOut: { seconds: 0.5, noise: 4 } });
    const sim = alone([placed({ stats: HUSHED })], {
      lights: [{ source: torch, position: { x: 1, y: 1, z: 0 } }],
    });

    expect(loudest(sim, 30, { kind: 'interact', character: 0 })).toBe(4);
  });

  it.each([
    ['a shallow landing', 1, RULES.senses.noise.running],
    ['a deep one', 3, RULES.combat.fall.noise],
  ])('its fall: %s', (_what, height, noise) => {
    const walker = placed({ stats: HUSHED, x: -1 });
    const sim = alone([{ ...walker, position: { ...walker.position, y: height } }], {
      world: new FakeWorld(platform(height)),
    });

    // The dodge that takes it over the edge makes no noise, and the landing all of its own.
    expect(loudest(sim, 120, go('walk'), dodge(0))).toBe(noise);
  });
});
