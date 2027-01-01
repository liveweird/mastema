// What a brain does about its own burning: once it is out of the flames it rolls it out, by what it
// feels itself. docs/design/ai.md says the same in words.
import { describe, expect, it } from 'vitest';

import {
  type Command,
  createSim,
  describeBrain,
  effectsOf,
  type LightPlacement,
  type Sim,
  step,
} from '../../src';
import { give } from '../../src/effects';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { CATCHES, pyre, SCORCHING } from '../combat/fire';
import { EFFECTS } from '../effects/fixtures';
import { ARCHER, ARROW, SHOT } from '../projectiles/fixtures';
import { energy, GOBLIN, health, placed } from '../combat/fixtures';
import { slab } from '../walks';
import { GOBLINS, LIT, meeting, personalityOf, type Setting } from './scenes';

/** The ticks of the reaction of a goblin here. */
const REACTION = 12;

/** A goblin that stands in a pyre at the origin, and a Warrior who does nothing. */
function burning(setting: Setting = {}, lights: readonly LightPlacement[] = LIT) {
  const { sim, goblin } = meeting({
    rules: SCORCHING,
    warrior: { x: 25 },
    goblin: { stats: { ...GOBLIN, health: 500 } },
    ...setting,
    lights: [...lights, pyre(0)],
  });
  return { sim: sim as RunningSim, goblin };
}

const bodyOf = (sim: RunningSim, id: number) => sim.characters[id] ?? expect.fail();
const isBurning = (sim: Sim, id: number): boolean =>
  effectsOf(sim, id).some(({ effect }) => effect === 'burning');
const rolls = (sim: Sim, id: number): boolean =>
  sim.events.some((event) => event.kind === 'dodged' && event.character === id);

/** Holds it where it is for so many ticks, and returns on how many of them it rolled. */
function hold(sim: RunningSim, id: number, x: number, z: number, ticks: number): number {
  let count = 0;
  for (let tick = 0; tick < ticks; tick += 1) {
    Object.assign(bodyOf(sim, id).position, { x, z });
    step(sim);
    if (rolls(sim, id)) count += 1;
  }
  return count;
}

/** Steps until it rolls, and returns the tick; `null` when it does not within so many. */
function untilItRolls(sim: RunningSim, id: number, ticks: number, given: Command[] = []) {
  for (let tick = 0; tick < ticks; tick += 1) {
    step(sim, tick === 0 ? given : []);
    if (rolls(sim, id)) return sim.tick;
  }
  return null;
}

describe('a brain that burns', () => {
  it('does not roll in the flames, where it would catch again', () => {
    const { sim, goblin } = burning();

    expect(hold(sim, goblin, 0, 0, 200)).toBe(0);
    expect(isBurning(sim, goblin)).toBe(true);
  });

  it('rolls it out one reaction after it is out of them, away from them, for the usual energy', () => {
    for (const [x, z] of [
      [2, 0],
      [0, -2],
      [-1.5, 1.5],
    ] as const) {
      const { sim, goblin } = burning();
      hold(sim, goblin, 0, 0, 1 + CATCHES);
      const left = sim.tick;
      expect(hold(sim, goblin, x, z, REACTION)).toBe(0);
      const before = energy(sim, goblin);
      Object.assign(bodyOf(sim, goblin).position, { x, z });

      // The first tick out of them is the one after the last in them.
      expect(untilItRolls(sim, goblin, 5)).toBe(left + 1 + REACTION);

      expect(isBurning(sim, goblin)).toBe(false);
      expect(before - energy(sim, goblin)).toBe(GOBLIN.dodge.energy);
      const { dodge } = sim.combat[goblin] ?? expect.fail();
      expect(dodge.x * x + dodge.z * z).toBeGreaterThan(0.6 * Math.hypot(x, z));
    }
  });

  it('does so whatever it thinks of dodging blows, and in the middle of a fight', () => {
    const { sim, goblin } = burning({
      personality: personalityOf({ weights: { dodge: 0 } }),
      warrior: { x: 3.4, facing: 180 },
    });
    // Until it has made out who stands there.
    hold(sim, goblin, 0, 0, 120);
    expect(describeBrain(sim, goblin).decision?.stage).toBe('alerted');
    Object.assign(bodyOf(sim, goblin).position, { x: 1.6, z: 0 });

    // What it has begun it ends first.
    expect(untilItRolls(sim, goblin, 120)).not.toBeNull();
    expect(isBurning(sim, goblin)).toBe(false);
  });

  it('burns on without the energy, and rolls once it has it', () => {
    const { sim, goblin } = burning();
    hold(sim, goblin, 0, 0, 1 + CATCHES);
    const fighter = sim.combat[goblin] ?? expect.fail();
    fighter.energy = 0;
    const before = health(sim, goblin);
    expect(hold(sim, goblin, 3, 0, 60)).toBe(0);
    expect(health(sim, goblin)).toBeLessThan(before);

    const at = untilItRolls(sim, goblin, 200);

    expect(at).not.toBeNull();
    expect(energy(sim, goblin)).toBeLessThan(GOBLIN.dodge.energy);
  });

  it('rolls over no edge, and burns on', () => {
    // An island 2.4 m wide over a floor 2 m down, with a small fire in the middle.
    const boxes = [slab(-40, 40, -40, 40, -2), slab(-1.2, 1.2, -1.2, 1.2, 0)];
    const small = pyre(0);
    const { sim, goblin } = meeting({
      rules: SCORCHING,
      world: new FakeWorld(boxes),
      boxes,
      warrior: { x: 25, y: -2 },
      lights: [
        ...LIT,
        {
          ...small,
          source: { ...small.source, burns: { radius: 0.5, edge: 0, effect: 'scorched' } },
        },
      ],
    });
    const running = sim as RunningSim;
    hold(running, goblin, 0, 0, 1 + CATCHES);

    expect(hold(running, goblin, 0.9, 0.9, 60)).toBe(0);

    expect(isBurning(sim, goblin)).toBe(true);
    expect(bodyOf(running, goblin).position.y).toBe(0);
  });

  it('does nothing of the kind for burning that is not its own', () => {
    const seen = [false, true].map((warm) => {
      const { sim, goblin } = burning({ goblin: { x: 6 }, warrior: { x: warm ? 0 : -3 } }, LIT);
      let rolled = 0;
      for (let tick = 0; tick < 120; tick += 1) {
        step(sim);
        if (rolls(sim, goblin)) rolled += 1;
      }
      return { rolled, flames: sim.views[goblin]?.own.flames.tick };
    });
    expect(seen).toEqual([
      { rolled: 0, flames: -1 },
      { rolled: 0, flames: -1 },
    ]);
  });
});

/** Sets the goblin burning as an arrow would: by nothing that it stood in. */
function setAlight(sim: RunningSim, id: number): number {
  if (!sim.rules) expect.fail();
  give(sim, sim.rules, bodyOf(sim, id), 'burning', 0);
  return sim.tick;
}

describe('a brain that an arrow has set alight', () => {
  it.each([0, 3])(
    'rolls it out one reaction later, by its facing, though it never stood in flames, at %d m from the origin too',
    (x) => {
      const { sim, goblin } = meeting({
        rules: SCORCHING,
        warrior: { x: 25 },
        goblin: { x, stats: { ...GOBLIN, health: 500 } },
        lights: LIT,
      });
      const run_ = sim as RunningSim;
      for (let tick = 0; tick < 20; tick += 1) step(sim);
      const { facing } = bodyOf(run_, goblin);
      const looked = { x: facing.x, z: facing.z };
      const caught = setAlight(run_, goblin);

      // It feels it as of the tick before, and answers after its reaction.
      expect(untilItRolls(run_, goblin, 60)).toBe(caught + 1 + REACTION);

      expect(isBurning(sim, goblin)).toBe(false);
      const { dodge } = run_.combat[goblin] ?? expect.fail();
      expect(dodge.x * looked.x + dodge.z * looked.z).toBeLessThan(-0.6);
    },
  );

  it('waits its reaction also where it has stood in flames before', () => {
    const { sim, goblin } = burning();
    hold(sim, goblin, 0, 0, 1 + CATCHES);
    Object.assign(bodyOf(sim, goblin).position, { x: 3, z: 0 });
    untilItRolls(sim, goblin, 60);
    expect(isBurning(sim, goblin)).toBe(false);
    for (let tick = 0; tick < 120; tick += 1) step(sim);

    const caught = setAlight(sim, goblin);

    expect(untilItRolls(sim, goblin, 60)).toBe(caught + 1 + REACTION);
  });
});

describe('a brain beside a pyre', () => {
  it('never lights an arrow at it', () => {
    const sim = createSim({
      seed: 1,
      world: new FakeWorld([]),
      lights: [...LIT, pyre(1.2)],
      rules: {
        ...SCORCHING,
        ammunition: { arrow: ARROW },
        effects: { ...EFFECTS, ...SCORCHING.effects },
      },
      characters: [
        placed({ x: 20, facing: 180 }),
        { ...placed({ stats: ARCHER, skills: [SHOT], control: 'brain' }), personality: GOBLINS },
      ],
    });

    for (let tick = 0; tick < 600; tick += 1) {
      step(sim);
      expect(effectsOf(sim, 1).map(({ effect }) => effect)).not.toContain('lit-arrow');
    }
  });
});
