// Channelled skills: Whirlwind and the bandage, and Hold Ground, which keeps one going.
import type { Skill } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  type Action,
  actionOf,
  attackOf,
  type Command,
  describeEffects,
  hashSim,
  recall,
  refusalOf,
  type Sim,
  step,
} from '../../src';
import { createAwareness } from '../../src/senses';
import { between, RUNS } from '../fixtures';
import { give } from '../../src/effects';
import { ofCharacter } from '../../src/characters';
import { giving, HOLD, running, WITH_EFFECTS, fight as fightOf } from '../effects/fixtures';
import {
  aim,
  BANDAGE,
  BASH,
  CLEAVE,
  dodge,
  energy,
  fighter,
  GOBLIN,
  guard,
  health,
  move,
  ofKind,
  play,
  type Placed,
  run,
  SMASH,
  STAB,
  use,
  WARRIOR,
  WHIRL,
} from './fixtures';

const SKILLS = [CLEAVE, WHIRL, BANDAGE, HOLD];
/** On which ticks after its start Whirlwind strikes, and when it and its recovery are over. */
const STRIKES = [54, 78, 102, 126];
const FREE = 162;

const STURDY = { ...GOBLIN, health: 1000 };
const goblin = (x: number, z = 0, rest: Placed = {}): Placed => ({
  stats: STURDY,
  skills: [STAB, BASH],
  x,
  z,
  facing: 180,
  ...rest,
});

/** The Warrior at the origin among these. Tick 1 is over. */
const among = (goblins: readonly Placed[], warrior: Placed = {}): Sim =>
  fightOf([{ skills: SKILLS, ...warrior }, ...goblins]);

/** Lays an effect on one of them. */
function lay(sim: Sim, id: number, ...effects: string[]): void {
  const its = running(sim);
  for (const effect of effects) {
    give(its, WITH_EFFECTS, ofCharacter(its.characters, id), effect, id);
  }
}
const lies = (sim: Sim, id = 0): string[] => describeEffects(sim, id).map(({ effect }) => effect);

const doing = (sim: Sim, id = 0): Action['kind'] => actionOf(sim, id).kind;

describe('Whirlwind', () => {
  it('strikes everyone in its circle at each interval, and nobody twice in one', () => {
    const sim = among([goblin(1.5), goblin(-1.5), goblin(0, 1.5), goblin(0, -4)]);

    const events = run(sim, FREE + 10, use(0, WHIRL));

    const hits = ofKind(events, 'hit').map(({ character, tick }) => [character, tick - 2]);
    expect(hits).toEqual(STRIKES.flatMap((tick) => [1, 2, 3].map((id) => [id, tick])));
    expect(ofKind(events, 'interrupted')).toEqual([]);
  });

  it('is an attack, then a channel, then an attack in its recovery', () => {
    const sim = among([goblin(1.5)]);
    const kinds: string[] = [];
    run(sim, 1, use(0, WHIRL));
    for (let tick = 0; tick <= FREE; tick += 1) {
      const { kind, phase } = actionOf(sim, 0);
      const last = `${kind} ${String(phase)}`;
      if (kinds.at(-1) !== last) kinds.push(last);
      if (tick === 30) expect(last).toBe('channel active');
      // It still strikes on the last tick of its time.
      if (tick === 126) expect(last).toBe('channel active');
      if (tick === 127) expect(last).toBe('attack recovery');
      run(sim, 1);
    }
    expect(kinds).toEqual(['attack windup', 'channel active', 'attack recovery', 'free null']);
  });

  it('is paid for at commitment and each time that it strikes', () => {
    const sim = among([]);
    run(sim, 1, use(0, WHIRL));
    run(sim, 30);
    expect(energy(sim)).toBe(100 - WHIRL.energy);
    run(sim, 24);
    expect(energy(sim)).toBe(100 - WHIRL.energy - 8);
    run(sim, 72);
    expect(energy(sim)).toBe(100 - WHIRL.energy - 32);
  });

  it('stops when he cannot pay for the next time, and that one does not strike', () => {
    const poor = { ...WARRIOR, energy: WHIRL.energy + 8 + 7 };
    const sim = among([goblin(1.5)], { stats: poor });

    const events = run(sim, FREE, use(0, WHIRL));

    expect(ofKind(events, 'hit')).toHaveLength(1);
    expect(ofKind(events, 'interrupted')).toMatchObject([
      { character: 0, by: null, skill: 'whirlwind', tick: 2 + 78 },
    ]);
  });

  it('is seen by another as the skill that it is', () => {
    const sim = among([goblin(1.5)]);
    run(sim, 60, use(0, WHIRL));
    const known = createAwareness();

    recall(running(sim), 1, 0, known);

    expect(known).toMatchObject({ action: 'whirlwind', phase: 'active' });
  });

  it('gives the picture its interval, and the area that strikes', () => {
    const sim = among([goblin(1.5)]);
    run(sim, 60, use(0, WHIRL));

    expect(attackOf(sim, 0)).toMatchObject({
      skill: 'whirlwind',
      phase: 'active',
      ticks: { windup: 30, active: 96, recovery: 36, every: 24 },
      area: { kind: 'circle', x: 0, z: 0, radius: 2.1 },
    });
  });

  it('may pass through a dodge once and strike the next time', () => {
    const sim = among([
      goblin(1.5, 0, { stats: { ...STURDY, dodge: { ...GOBLIN.dodge, distance: 0.1 } } }),
    ]);

    const events = play(sim, 2 + 80, { 2: [use(0, WHIRL)], 50: [dodge(1)] });

    expect(ofKind(events, 'hit').map(({ tick }) => tick - 2)).toEqual([78]);
  });
});

describe('a channel', () => {
  // The channel runs from 32 on; the command comes on tick 60, before the strike of tick 80.
  const breaks = (before: Command[], ...after: Command[]) => {
    const sim = among([goblin(1.5)]);
    const events = play(sim, 90, { 2: [...before, use(0, WHIRL)], 60: after });
    return { sim, broken: ofKind(events, 'interrupted'), hits: ofKind(events, 'hit').length };
  };
  const byHimself = [{ character: 0, by: null, skill: 'whirlwind', tick: 60 }];

  it('is broken by a new wish to move, and one held from before does not', () => {
    expect(breaks([], move(0, 1, 0)).broken).toMatchObject(byHimself);

    const { sim, broken, hits } = breaks([move(0, 1, 0)]);
    expect(broken).toEqual([]);
    expect(hits).toBe(2);
    // Nor does what he holds move him.
    expect(sim.characters[0]?.position).toMatchObject({ x: 0, z: 0 });
  });

  it('goes on when one of two keys is let go, or both, and not when another way is pressed', () => {
    expect(breaks([move(0, 1, 1)], move(0, 1, 0)).broken).toEqual([]);
    expect(breaks([move(0, 1, 1)], move(0, 0, 0)).broken).toEqual([]);
    expect(breaks([move(0, 1, 1)], move(0, 1, -1)).broken).toMatchObject(byHimself);
    expect(breaks([move(0, 1, 0)], move(0, -1, 0)).broken).toMatchObject(byHimself);
  });

  it('counts a key that was let go and pressed again as new', () => {
    const sim = among([goblin(1.5)]);

    const events = play(sim, 90, {
      2: [move(0, 1, 0), use(0, WHIRL)],
      40: [move(0, 0, 0)],
      45: [move(0, 1, 0)],
    });

    expect(ofKind(events, 'interrupted')).toMatchObject([{ tick: 45 }]);
  });

  it('is broken as it begins by a wish that came in its windup and still holds', () => {
    const sim = among([goblin(1.5)]);

    const events = play(sim, 90, { 2: [use(0, WHIRL)], 25: [move(0, 1, 0)] });

    expect(ofKind(events, 'interrupted')).toMatchObject([{ by: null, tick: 2 + 30 }]);
    expect(ofKind(events, 'hit')).toEqual([]);
  });

  it('is broken by the guard, which comes up after the recovery', () => {
    expect(breaks([], guard(0)).broken).toMatchObject(byHimself);
    // One held since before only blocks once he is free.
    expect(breaks([guard(0)]).broken).toEqual([]);

    const sim = among([goblin(1.5)]);
    play(sim, 60, { 2: [use(0, WHIRL)], 60: [guard(0)] });
    expect(fighter(sim)).toMatchObject({ action: 'attack', recoversAt: 60, until: 60 + 36 });
    run(sim, 36);
    expect(doing(sim)).toBe('guard');
  });

  it('is broken by a dodge, which waits for the recovery as long as any request', () => {
    expect(breaks([], dodge(0)).broken).toMatchObject(byHimself);

    const sim = among([]);
    lay(sim, 0, 'leg-wound');
    const events = play(sim, 80, { 2: [use(0, BANDAGE)], 60: [dodge(0)] });
    // The recovery of a bandage is as long as a request waits.
    expect(ofKind(events, 'dodged')).toMatchObject([{ tick: 60 + 12 }]);
  });

  it('goes on when he asks for a dodge that he could not make', () => {
    const sim = among([goblin(1.5)]);
    lay(sim, 0, 'hold-ground');

    const events = play(sim, 90, { 2: [use(0, WHIRL)], 60: [dodge(0)] });

    expect(ofKind(events, 'interrupted')).toEqual([]);
  });

  it('is broken by a stagger, though no other attack in its active phase would be', () => {
    const sim = among([goblin(1.5)]);

    const events = play(sim, 90, { 2: [use(0, WHIRL)], 20: [use(1, STAB)] });

    // The stab strikes on tick 44, before Whirlwind first does.
    expect(ofKind(events, 'interrupted')).toMatchObject([
      { character: 0, by: 1, skill: 'whirlwind', tick: 44 },
    ]);
    expect(ofKind(events, 'staggered')).toMatchObject([{ character: 0, tick: 44 }]);
    expect(ofKind(events, 'hit').filter(({ by }) => by === 0)).toEqual([]);
  });

  it('is not a feint once it works, and other skills wait', () => {
    const { sim } = breaks([], use(0, CLEAVE));

    expect(doing(sim)).toBe('channel');
    expect(energy(sim)).toBe(100 - WHIRL.energy - 16);
  });

  it('does not turn him', () => {
    const { sim } = breaks([], aim(0, 0, 5));

    expect(sim.characters[0]?.facing).toEqual({ x: 1, z: 0 });
  });
});

describe('the bandage', () => {
  /** On which tick after its start it works. */
  const DONE = 18 + 150;

  it('takes away what says so and nothing else, when it is done', () => {
    const sim = among([]);
    lay(sim, 0, 'bleeding', 'bleeding', 'leg-wound', 'poison');

    run(sim, DONE, use(0, BANDAGE));
    expect(lies(sim)).toEqual(['bleeding', 'leg-wound', 'poison']);
    const before = health(sim);
    const events = run(sim, 1);

    expect(ofKind(events, 'relieved').map(({ effect }) => effect)).toEqual([
      'bleeding',
      'leg-wound',
    ]);
    expect(lies(sim)).toEqual(['poison']);
    expect(sim.characters[0]?.stats.speed).toEqual(WARRIOR.speed);
    expect(fighter(sim).supplies.bandages).toBe(2);
    // Health does not come back.
    expect(health(sim)).toBe(before);
  });

  it('is not spent when it is broken, and a fourth is refused', () => {
    const sim = among([]);
    lay(sim, 0, 'leg-wound');
    run(sim, 60, use(0, BANDAGE));
    run(sim, 30, move(0, 1, 0));
    expect(fighter(sim).supplies.bandages).toBe(3);
    expect(lies(sim)).toEqual(['leg-wound']);
    run(sim, 1, move(0, 0, 0));

    for (const left of [2, 1, 0]) {
      lay(sim, 0, 'leg-wound');
      expect(refusalOf(sim, 0, 'bandage')).toBeNull();
      run(sim, DONE + 13, use(0, BANDAGE));
      expect(fighter(sim).supplies.bandages).toBe(left);
      expect(lies(sim)).toEqual([]);
    }
    lay(sim, 0, 'leg-wound');
    const events = run(sim, 1, use(0, BANDAGE));

    expect(ofKind(events, 'refused')).toMatchObject([{ skill: 'bandage', reason: 'supplies' }]);
    expect(refusalOf(sim, 0, 'bandage')).toBe('supplies');
  });

  it('is kept when the bleeding stops by itself first', () => {
    const sim = among([]);
    lay(sim, 0, 'bleeding');
    // A bleeding lasts 20 s.
    run(sim, 1200 - 60);
    expect(lies(sim)).toEqual(['bleeding']);

    run(sim, DONE + 13, use(0, BANDAGE));

    expect(lies(sim)).toEqual([]);
    expect(fighter(sim).supplies.bandages).toBe(3);
  });

  it('is refused to one who has nothing that it treats', () => {
    const sim = among([]);
    lay(sim, 0, 'poison');

    const events = run(sim, 1, use(0, BANDAGE));

    expect(ofKind(events, 'refused')).toMatchObject([{ skill: 'bandage', reason: 'unhurt' }]);
  });

  it('is put on without the noise of a fight', () => {
    const sim = among([]);
    lay(sim, 0, 'leg-wound');
    run(sim, 40, use(0, BANDAGE));
    expect(sim.characters[0]?.noise).toBe(0);

    const loud = among([]);
    run(loud, 40, use(0, WHIRL));
    expect(loud.characters[0]?.noise).toBe(20);
  });
});

describe('under Hold Ground', () => {
  it('no blow staggers, and Whirlwind goes on', () => {
    const sim = among([goblin(1.5)]);
    lay(sim, 0, 'hold-ground');

    const events = play(sim, 90, { 2: [use(0, WHIRL)], 20: [use(1, STAB)] });

    expect(ofKind(events, 'hit').filter(({ by }) => by === 1)).toHaveLength(1);
    expect(ofKind(events, 'interrupted')).toEqual([]);
    expect(ofKind(events, 'staggered').filter(({ character }) => character === 0)).toEqual([]);
  });

  it('a parry still does', () => {
    const sim = among([goblin(1.5)]);
    lay(sim, 0, 'hold-ground');

    const events = play(sim, 60, { 2: [use(0, WHIRL)], 50: [guard(1)] });

    expect(ofKind(events, 'parried')).toMatchObject([{ character: 1, by: 0, tick: 2 + 54 }]);
    expect(ofKind(events, 'staggered')).toMatchObject([{ character: 0, by: 1, ticks: 72 }]);
    expect(ofKind(events, 'interrupted')).toMatchObject([{ character: 0, by: 1 }]);
  });
});

describe('over random fights with channels', () => {
  const ASKS = [
    'whirl',
    'bandage',
    'hold',
    'stab',
    'dodge',
    'guard',
    'lower',
    'go',
    'stand',
    'wound',
  ];
  const orders = fc.array(
    fc.record({
      ask: fc.constantFrom(...ASKS),
      who: fc.nat(2),
      wait: fc.integer({ min: 1, max: 90 }),
      way: between(0, 360),
    }),
    { minLength: 10, maxLength: 40 },
  );
  type Orders = typeof orders extends fc.Arbitrary<infer T> ? T : never;

  const commandOf = ({ ask, who, way }: Orders[number]): Command[] => {
    const angle = (way * Math.PI) / 180;
    if (ask === 'whirl') return [use(0, WHIRL)];
    if (ask === 'bandage') return [use(0, BANDAGE)];
    if (ask === 'hold') return [use(0, HOLD)];
    if (ask === 'stab') return [use(1, STAB), use(2, STAB), aim(1, 0, 0), aim(2, 0, 0)];
    if (ask === 'dodge') return [dodge(who)];
    if (ask === 'guard' || ask === 'lower') return [guard(who, ask === 'guard')];
    if (ask === 'go') return [move(who, Math.cos(angle), Math.sin(angle))];
    return [move(who, 0, 0)];
  };

  it('each time costs what it should, strikes each once, and spends a bandage only when done', async () => {
    let worked = 0;
    let dressed = 0;
    let broken = 0;
    await fc.assert(
      fc.property(orders, (given) => {
        const wounding: Skill = giving(STAB, { effect: 'leg-wound', on: 'hit' });
        const make = () =>
          among(
            [
              goblin(1.5, 0, { skills: [wounding] }),
              goblin(-1.5, 0, { skills: [wounding], facing: 0 }),
            ],
            {
              stats: { ...WARRIOR, health: 1000 },
            },
          );
        const sim = make();
        const again = make();
        for (const order of given) {
          for (let tick = 0; tick < order.wait; tick += 1) {
            const commands = tick === 0 ? commandOf(order) : [];
            const was = fighter(sim);
            const { x: wasX, z: wasZ } = sim.characters[0]?.position ?? { x: NaN, z: NaN };
            step(sim, commands);
            step(again, commands);
            const now = fighter(sim);
            const hits = ofKind(sim.events, 'hit').filter(({ by }) => by === 0);
            const whom = hits.map(({ character }) => character);
            if (new Set(whom).size !== whom.length) expect(whom).toEqual([...new Set(whom)]);
            // Every blow of his is one of Whirlwind's, at its interval and paid for.
            if (whom.length > 0) {
              worked += 1;
              expect((sim.tick - was.since - 30) % 24).toBe(0);
              expect(was.energy).toBeGreaterThanOrEqual(8);
            }
            const spent = was.supplies.bandages - now.supplies.bandages;
            if (spent !== 0) {
              dressed += 1;
              expect(spent).toBe(1);
              expect(sim.tick - was.since).toBe(18 + 150);
              expect(ofKind(sim.events, 'relieved')).not.toEqual([]);
            }
            broken += ofKind(sim.events, 'interrupted').length;
            // One who channels stands where he stood.
            if (now.action === 'channel' && was.action === 'channel') {
              const { x, z } = sim.characters[0]?.position ?? { x: NaN, z: NaN };
              if (x !== wasX || z !== wasZ) expect([x, z]).toEqual([wasX, wasZ]);
            }
          }
          if (hashSim(sim) !== hashSim(again)) expect.fail('the same commands ran differently');
        }
      }),
      RUNS,
    );

    for (const often of [worked, dressed, broken]) expect(often).toBeGreaterThan(20);
  });
});

it('a use that nobody breaks stays the same whoever is listed first', () => {
  const both = (first: boolean) => {
    const him: Placed = { skills: [WHIRL], stats: { ...WARRIOR, health: 1000 } };
    const it = goblin(1.5);
    const sim = fightOf(first ? [him, it] : [it, him]);
    const [he, foe] = first ? [0, 1] : [1, 0];
    const events = play(sim, 120, { 2: [use(he, WHIRL)], 56: [use(foe, STAB)] });
    return events.map((event) => [
      event.kind,
      event.tick,
      'character' in event && event.character === he,
    ]);
  };

  expect(both(true)).toEqual(both(false));
});

it('a skill that is no channel has no interval', () => {
  const sim = among([goblin(1.5)], { skills: [SMASH] });
  run(sim, 1, use(0, SMASH));

  expect(attackOf(sim, 0)?.ticks.every).toBe(0);
});
