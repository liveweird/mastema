// The healing potion and the hand that drinks it (docs/design/combat.md#potions).
import type { Item, Skill } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  carriedOf,
  type CharacterSpawn,
  type Command,
  createRecorder,
  createSim,
  describeCombat,
  handOf,
  hashSim,
  refusalOf,
  replay,
  type Setup,
  type Sim,
  type SimEvent,
  type SimRules,
  step,
  workOf,
} from '../../src';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { between, RUNS } from '../fixtures';
import { source } from '../fixtures';
import { hashByBytes } from '../reference/hash-by-bytes';
import { slab } from '../walks';
import {
  aim,
  CLEAVE,
  dodge,
  GOBLIN,
  guard,
  LUNGE,
  move,
  placed,
  type Placed,
  RULES,
  run,
  STAB,
  use,
} from './fixtures';

/** The ticks of drinking: the 1 s of the potion. */
const WORK = 60;
const HEALS = 40;

const POTION: Item = {
  id: 'healing-potion',
  name: 'Healing potion',
  piece: 'flask',
  slot: 'potion',
  most: 2,
  drink: { seconds: 1, heals: HEALS, gives: null },
  wield: null,
  throw: null,
};
const WITH_ITEMS: SimRules = { ...RULES, items: { [POTION.id]: POTION } };
/** A Stab that stops nobody. */
const PRICK: Skill = { ...STAB, stagger: 0 };

const FLOOR = slab(-10, 10, -10, 10, 0);
/** A goblin within the reach of its Stab of the Warrior, ahead of him and facing him. */
const BESIDE: Placed = { stats: GOBLIN, x: 1.2, z: 0, facing: 180 };
/** One far off, who is in nobody's way. */
const FAR: Placed = { stats: GOBLIN, x: 8, z: 8, facing: 180 };

type Drinker = Placed & { readonly potions?: number };

const spawnOf = ({ potions, ...rest }: Drinker): CharacterSpawn => ({
  ...placed(rest),
  ...(potions !== undefined && { carries: Array<string>(potions).fill(POTION.id) }),
});

const potionsOf = (sim: Sim, character: number): number => carriedOf(sim, character, POTION.id);

function setup(characters: readonly Drinker[], rules: SimRules = WITH_ITEMS): Setup {
  return { seed: 1, boxes: [FLOOR], lights: [], rules, characters: characters.map(spawnOf) };
}

function scene(characters: readonly Drinker[], rules?: SimRules): Sim {
  const made = setup(characters, rules);
  return createSim({ ...made, world: new FakeWorld(made.boxes) });
}

/** Sets the health of one, as a blow would have. */
function hurt(sim: Sim, health: number, id = 0): Sim {
  const fighter = (sim as RunningSim).combat[id];
  if (!fighter) throw new Error('There is nobody to hurt');
  fighter.health = health;
  return sim;
}

const health = (sim: Sim, id = 0): number => describeCombat(sim, id).health;
const drink = (character = 0): Command => ({ kind: 'use', character, skill: POTION.id });
const interact = (character: number): Command => ({ kind: 'interact', character });

type Told = readonly (SimEvent & { tick: number })[];
const of = (events: Told, kind: SimEvent['kind']): Told =>
  events.filter((event) => event.kind === kind);
/** Who drank, each with its tick and what it gave. */
const drinks = (events: Told): number[][] =>
  events.flatMap((event) =>
    event.kind === 'drank' ? [[event.tick, event.character, event.health]] : [],
  );

describe('drinking a potion', () => {
  it('takes a second, is told, and is heard by nobody', () => {
    const sim = hurt(scene([{ potions: 2 }, FAR]), 30);

    const began = run(sim, 1, drink());
    expect([workOf(sim, 0), sim.characters[0]?.noise]).toEqual(['drink', 0]);
    const waited = run(sim, WORK - 1);
    expect(drinks([...began, ...waited])).toEqual([]);
    expect([health(sim), potionsOf(sim, 0)]).toEqual([30, 2]);

    const events = run(sim, 1);

    expect(of(events, 'drank')).toEqual([
      {
        kind: 'drank',
        character: 0,
        item: POTION.id,
        health: HEALS,
        at: { x: 0, y: 0, z: 0 },
        tick: WORK + 1,
      },
    ]);
    expect([health(sim), potionsOf(sim, 0)]).toEqual([30 + HEALS, 1]);
    // He is free at once, with no recovery.
    expect(describeCombat(sim, 0).action).toBe('free');
  });

  it('gives no more than what is missing', () => {
    const sim = hurt(scene([{ potions: 1 }, FAR]), 80);

    const events = run(sim, WORK + 1, drink());

    expect(drinks(events)).toEqual([[WORK + 1, 0, 20]]);
    expect([health(sim), potionsOf(sim, 0)]).toEqual([100, 0]);
  });

  it('spends one on the tick on which it finishes, and on no other', () => {
    const sim = hurt(scene([{ potions: 2 }, FAR]), 10);
    const counts: number[] = [];
    for (let tick = 0; tick < 200; tick += 1) {
      run(sim, 1, ...(tick === 0 ? [drink()] : []));
      counts.push(potionsOf(sim, 0));
    }

    expect(counts.filter((count, i) => count !== (counts[i - 1] ?? 2))).toEqual([1]);
    expect(counts.indexOf(1)).toBe(WORK);
    expect(health(sim)).toBe(10 + HEALS);
  });

  it('is waited for as any skill is, when asked a little early', () => {
    const sim = hurt(scene([{ potions: 2 }, FAR]), 10);
    run(sim, 1, drink());
    run(sim, WORK - 5);

    const events = run(sim, WORK + 10, drink());

    expect(drinks(events).map(([tick]) => tick)).toEqual([WORK + 1, 2 * WORK + 1]);
    expect(potionsOf(sim, 0)).toBe(0);
  });

  it('keeps him where he is, though he held a way to walk as he began', () => {
    const sim = hurt(scene([{ potions: 1 }, FAR]), 30);
    run(sim, 30, move(0, -1, 0));
    const from = { ...sim.characters[0]?.position };

    run(sim, WORK, drink());

    expect(sim.characters[0]?.position).toEqual(from);
    expect(drinks(run(sim, 1))).toHaveLength(1);
  });

  it('lowers a guard that was up', () => {
    const sim = hurt(scene([{ potions: 1 }, FAR]), 30);
    run(sim, 30, guard(0));

    const events = run(sim, WORK + 30, drink());

    expect(drinks(events)).toHaveLength(1);
  });

  it('is no work that the free hand finds', () => {
    const sim = hurt(scene([{ potions: 1 }, FAR]), 30);
    run(sim, 1, drink());

    expect(handOf(sim, 0).work).toBe('none');
    expect(of(run(sim, WORK + 1, interact(0)), 'drank')).toHaveLength(1);
  });
});

describe('what breaks drinking off', () => {
  it.each([
    ['a new wish to walk', [{ potions: 1 }, FAR], move(0, -1, 0)],
    ['a new wish to guard', [{ potions: 1 }, FAR], guard(0)],
    ['a dodge', [{ potions: 1 }, FAR], dodge(0)],
    ['a blow that staggers', [{ potions: 1 }, BESIDE], use(1, STAB)],
  ] as const)('%s, and the potion is kept', (_what, characters, command) => {
    const sim = hurt(scene(characters), 50);
    run(sim, 1, drink());

    const events = run(sim, WORK + 30, command);

    expect(drinks(events)).toEqual([]);
    expect(potionsOf(sim, 0)).toBe(1);
    expect(health(sim)).toBeLessThanOrEqual(50);
  });

  it('a blow that does not stagger does not', () => {
    const goblin: Placed = { ...BESIDE, skills: [PRICK, LUNGE] };
    const sim = hurt(scene([{ potions: 1 }, goblin]), 50);
    run(sim, 1, drink());

    const events = run(sim, WORK, use(1, PRICK));

    expect(of(events, 'hit')).toHaveLength(1);
    expect(of(events, 'staggered')).toEqual([]);
    expect(drinks(events)).toEqual([[WORK + 1, 0, HEALS]]);
    expect(health(sim)).toBe(50 - PRICK.damage + HEALS);
  });

  it('death: the dead get nothing', () => {
    const goblin: Placed = { ...BESIDE, skills: [PRICK, LUNGE] };
    const sim = hurt(scene([{ potions: 1 }, goblin]), PRICK.damage);
    run(sim, 1, drink());

    const events = run(sim, WORK + 30, use(1, PRICK));

    expect(sim.characters[0]?.dead).toBe(true);
    expect(drinks(events)).toEqual([]);
    expect([health(sim), potionsOf(sim, 0)]).toEqual([0, 1]);
  });
});

describe('a potion that is refused', () => {
  const refusals = (events: Told) =>
    events.flatMap((event) => (event.kind === 'refused' ? [[event.skill, event.reason]] : []));

  it.each([
    ['one with none, hurt', [{ potions: 0 }, { potions: 1, ...FAR }], 50, 'supplies'],
    ['one with none, in full health', [{}, { potions: 1, ...FAR }], 100, 'supplies'],
    ['one in a run in which nobody carries any', [{}, FAR], 50, 'supplies'],
    ['one in full health', [{ potions: 2 }, FAR], 100, 'unhurt'],
  ] as const)('for %s', (_who, characters, health, reason) => {
    const sim = hurt(scene(characters), health);

    expect(refusalOf(sim, 0, POTION.id)).toBe(reason);
    const events = run(sim, WORK + 2, drink());

    expect(refusals(events)).toEqual([[POTION.id, reason]]);
    expect(drinks(events)).toEqual([]);
  });

  it('for nobody who could drink it', () => {
    const sim = hurt(scene([{ potions: 1 }, FAR]), 50);

    expect(refusalOf(sim, 0, POTION.id)).toBeNull();
  });

  it('is unknown to rules without it', () => {
    const sim = hurt(scene([{}, FAR], RULES), 50);

    expect(refusalOf(sim, 0, POTION.id)).toBe('unknown');
    expect(refusals(run(sim, 1, drink()))).toEqual([[POTION.id, 'unknown']]);
  });

  it('stops a run that would give one a potion without the rules of it', () => {
    expect(() => scene([{ potions: 1 }, FAR], RULES)).toThrow(/potion/);
    expect(() => scene([{ potions: 1 }, FAR], { ...RULES, items: {} })).toThrow(/potion/);
  });

  it('stops a run in which one would carry three potions', () => {
    expect(() => scene([{ potions: 3 }, FAR])).toThrow(/so many/);
  });

  it('is drunk with a torch in that hand as well', () => {
    const lights = [{ source: source(), position: { x: 0, y: 0, z: 0 }, carriedBy: 0 }];
    const sim = hurt(
      createSim({ ...setup([{ potions: 1 }, FAR]), lights, world: new FakeWorld([FLOOR]) }),
      50,
    );

    run(sim, WORK + 1, drink());

    expect(potionsOf(sim, 0)).toBe(0);
    expect(sim.lights[0]?.carriedBy).toBe(0);
  });
});

describe('a run without potions', () => {
  const after = (sim: Sim): Sim => {
    run(sim, 30);
    return sim;
  };

  it.each([
    ['no rules of items', RULES, [{}, FAR]],
    ['rules of items that nobody uses', WITH_ITEMS, [{ potions: 0 }, FAR]],
  ] as const)('has no finds with %s, and the hash of the reference', (_what, rules, who) => {
    const sim = after(scene(who, rules));

    expect((sim as RunningSim).finds).toBeNull();
    expect(potionsOf(sim, 0)).toBe(0);
    expect(hashSim(sim)).toBe(hashByBytes(sim));
    expect(hashSim(sim)).toBe(hashSim(after(scene([{}, FAR], RULES))));
  });
});

describe('the hash of a run with potions', () => {
  it('is that of the reference, and says how many are left', () => {
    const [sim, other] = [scene([{ potions: 2 }, FAR]), scene([{ potions: 1 }, FAR])];

    expect(hashSim(sim)).toBe(hashByBytes(sim));
    expect(hashSim(sim)).not.toBe(hashSim(other));
  });

  it('comes out the same when a recording that drinks one is replayed', () => {
    const goblin: Placed = { ...BESIDE, skills: [PRICK, LUNGE] };
    const made = setup([{ potions: 2 }, goblin]);
    const sim = createSim({ ...made, world: new FakeWorld(made.boxes) });
    const recorder = createRecorder('test', made);
    for (let tick = 0; tick < 150; tick += 1) {
      const given = tick === 0 ? [use(1, PRICK)] : tick === 60 ? [drink()] : [];
      run(sim, 1, ...given);
      recorder.note(sim, given);
    }
    expect(potionsOf(sim, 0)).toBe(1);

    const again = replay(recorder.file(sim), new FakeWorld(made.boxes));

    expect(again.differsAt).toBeNull();
    expect(potionsOf(again.sim, 0)).toBe(1);
  });
});

describe('health over random fights', () => {
  const orders = fc.array(
    fc.record({
      tick: fc.integer({ min: 1, max: 400 }),
      who: fc.constantFrom(0, 0, 0, 1),
      act: fc.constantFrom('drink', 'drink', 'skill', 'skill', 'dodge', 'guard', 'lower', 'move'),
      degrees: between(0, 360),
    }),
    { minLength: 4, maxLength: 40 },
  );

  it('rises only on a tick with `drank`, by what that says and never above the most', async () => {
    await fc.assert(
      fc.property(orders, between(1, 100), (given, start) => {
        const sim = hurt(scene([{ potions: 2 }, BESIDE]), start);
        const before = [health(sim), health(sim, 1)];
        for (let tick = 1; tick <= 400; tick += 1) {
          const commands = given
            .filter((order) => order.tick === tick)
            .flatMap(({ who, act, degrees }): Command[] => {
              const radians = (degrees * Math.PI) / 180;
              const [x, z] = [Math.cos(radians), Math.sin(radians)];
              if (act === 'drink') return [drink(who)];
              if (act === 'skill') return [aim(who, x, z), use(who, who === 0 ? CLEAVE : STAB)];
              if (act === 'dodge') return [dodge(who)];
              if (act === 'move') return [move(who, x, z)];
              return [guard(who, act === 'guard')];
            });
          step(sim, commands);
          for (const id of [0, 1]) {
            const now = health(sim, id);
            const rose = now - (before[id] ?? 0);
            before[id] = now;
            if (rose <= 0 && now <= 100) continue;
            const told = sim.events.flatMap((event) =>
              event.kind === 'drank' && event.character === id ? [event.health] : [],
            );
            // A blow of the same tick comes after the hand, so what rose may be less.
            expect(told).toHaveLength(1);
            expect(rose).toBeLessThanOrEqual((told[0] ?? 0) + 1e-9);
            expect(now).toBeLessThanOrEqual(100);
          }
        }
      }),
      RUNS,
    );
  });
});
