// What a brain does about light so far: it lets its torch fall to fight, and comes to rest beside a
// fire that it cannot walk into.
import { describe, expect, it } from 'vitest';

import { type Command, createSim, describeSenses, step } from '../../src';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box } from '../../src/world-query';
import { GOBLIN, placed, WARRIOR } from '../combat/fixtures';
import { effect, EFFECTS } from '../effects/fixtures';
import { archer, ARCHER, ARCHERY } from '../projectiles/fixtures';
import { RULES, source, spawn } from '../fixtures';
import { givenTo, GOBLINS, LIT, personalityOf } from './scenes';

const rules = { ...RULES, effects: { ...EFFECTS, scorched: effect('scorched', { lasts: 1 }) } };

/** One far away, so that there is a grid. */
const STONE: Box = { centre: { x: 20, y: 1, z: 20 }, size: { x: 1, y: 2, z: 1 } };

describe('a torch in the hand of a brain', () => {
  it.each([
    ['falls when it fights and has a shield', true],
    ['stays when it has none, and no skill of its needs the hand', false],
  ])('%s', (_what, shield) => {
    const thinker = placed({ stats: { ...WARRIOR, shield }, x: 0 });
    const sim = createSim({
      seed: 1,
      world: new FakeWorld([]),
      lights: [{ source: source(), position: { x: 0, y: 0, z: 0 }, carriedBy: 0 }],
      rules,
      characters: [
        { ...thinker, control: 'brain', personality: GOBLINS },
        spawn(GOBLIN, 5, 0, 180),
      ],
    });
    expect(sim.lights[0]?.carriedBy).toBe(0);

    let droppedAt = 0;
    for (let tick = 0; tick < 120; tick += 1) {
      step(sim);
      if (sim.events.some(({ kind }) => kind === 'dropped')) droppedAt = sim.tick;
    }

    expect(droppedAt > 0).toBe(shield);
    // Not before it was sure of the enemy.
    if (shield) expect(droppedAt).toBeGreaterThan(30);
  });

  it('falls when it fights with a bow, which it then draws', () => {
    const thinker = placed(archer(0, 0, { facing: 0 }));
    const sim = createSim({
      seed: 1,
      world: new FakeWorld([]),
      lights: [{ source: source(), position: { x: 0, y: 0, z: 0 }, carriedBy: 0 }, ...LIT],
      rules: ARCHERY,
      characters: [
        { ...thinker, control: 'brain', personality: personalityOf({ keepDistance: 9 }) },
        spawn({ ...WARRIOR, health: 10_000 }, 9, 0, 180),
      ],
    });

    let droppedAt = 0;
    let loosedAt = 0;
    for (let tick = 0; tick < 600 && loosedAt === 0; tick += 1) {
      step(sim);
      if (sim.events.some(({ kind }) => kind === 'dropped')) droppedAt = sim.tick;
      if (sim.events.some(({ kind }) => kind === 'loosed')) loosedAt = sim.tick;
    }

    // It has no shield: the bow alone asks for the hand.
    expect(ARCHER.shield).toBe(false);
    expect(droppedAt).toBeGreaterThan(30);
    expect(loosedAt).toBeGreaterThan(droppedAt);
  });
});

it('comes to rest at the edge of a fire that a noise came from, and looks about', () => {
  const FIRE = { x: 8, z: 0, radius: 0.9 };
  const pyre = source({
    putOut: null,
    kindle: null,
    burns: { radius: FIRE.radius, edge: 0.45, effect: 'scorched' },
  });
  const thinker = placed({ stats: GOBLIN, x: 2, z: 1, facing: 0 });
  const sim = createSim({
    seed: 1,
    world: new FakeWorld([STONE]),
    boxes: [STONE],
    lights: [{ source: pyre, position: { x: FIRE.x, y: 0.5, z: FIRE.z } }],
    rules,
    characters: [{ ...thinker, control: 'brain', personality: GOBLINS }, spawn(WARRIOR, -30, 0, 0)],
  });
  const running = sim as RunningSim;
  // It has heard him in the fire, and nothing since.
  const [senses] = running.senses;
  const record = senses?.now[1];
  if (!senses || !record) throw new Error('It keeps nothing of him');
  for (const known of [record, ...senses.ring.map((slot) => slot[1])]) {
    if (!known) continue;
    Object.assign(known.place, { x: FIRE.x, y: 0, z: FIRE.z });
    Object.assign(known, { stage: 'suspicious', sense: 'hearing', tick: 1 });
  }

  let least = Infinity;
  let turned = 0;
  let last: number | null = null;
  const still: Command[] = givenTo(1, []);
  for (let tick = 0; tick < 420; tick += 1) {
    step(sim, still);
    const { position } = running.characters[0] ?? { position: { x: 0, z: 0 } };
    const x = position.x - FIRE.x;
    const z = position.z - FIRE.z;
    least = Math.min(least, Math.sqrt(x * x + z * z));
    if (Math.sqrt(x * x + z * z) > 2) continue;
    const angle = Math.atan2(z, x);
    if (last !== null)
      turned += Math.abs(Math.atan2(Math.sin(angle - last), Math.cos(angle - last)));
    last = angle;
  }

  expect(describeSenses(sim, 0).others[1]?.stage).not.toBe('alerted');
  expect(least).toBeGreaterThan(FIRE.radius);
  expect(least).toBeLessThan(FIRE.radius + 0.6);
  // It does not circle the fire.
  expect(turned).toBeLessThan(Math.PI / 2);
});
