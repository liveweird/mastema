// How a brain fights: what it chooses, why, and what it never does.
import { describe, expect, it } from 'vitest';

import { hashSim, secondsToTicks, type SimEvent, step } from '../../src';
import { OPTIONS } from '../../src/brain/mind';
import { scoreOptions } from '../../src/brain/options';
import { landsOn } from '../../src/brain/shots';
import { stagger } from '../../src/combat/actions';
import type { RunningSim } from '../../src/sim';
import { BASH, CLEAVE, ofKind, SMASH } from '../combat/fixtures';
import { RULES } from '../fixtures';
import { hide, poke, type Record, rush, spar, spars, startsOf, watch } from './fights';
import {
  decisionOf,
  distanceOf,
  givenTo,
  meeting,
  mindOf,
  only,
  personalityOf,
  runFor,
  viewOf,
} from './scenes';

const MINUTE = 3600;

const count = (records: readonly Record[], test: (event: SimEvent) => boolean): number =>
  records.reduce((sum, { events }) => sum + events.filter(test).length, 0);

const total = (records: readonly Record[], option: keyof Record['spent']): number =>
  records.reduce((sum, { spent }) => sum + (spent[option] ?? 0), 0);

describe.each([false, true])('with the goblin listed first: %s', (goblinFirst) => {
  const goblin = goblinFirst ? 0 : 1;

  it('never starts what it cannot pay for, nor what is not ready', () => {
    for (const player of [watch, hide, rush]) {
      for (const { events, orders } of spars(12, player, MINUTE, { goblinFirst })) {
        expect(orders.filter(({ kind }) => kind === 'use').length).toBeGreaterThan(0);
        expect(
          events.filter((event) => event.kind === 'refused' && event.character === goblin),
        ).toEqual([]);
      }
    }
  });

  it('kills one who only watches', () => {
    for (const { events } of spars(12, watch, MINUTE, { goblinFirst })) {
      expect(events.at(-1)).toMatchObject({ kind: 'ended', winner: 'greenskins' });
    }
  });

  it('never stands still for long while it fights', () => {
    for (const player of [watch, hide, rush]) {
      const { sim, warrior } = meeting({ goblinFirst });
      let still = 0;
      let before = '';
      runFor(
        sim,
        MINUTE,
        () => player(sim, warrior, goblin),
        () => {
          const { position, dead } = sim.characters[goblin] ?? {};
          const at = JSON.stringify(position);
          const { action } = (sim as RunningSim).combat[goblin] ?? {};
          const waits =
            at === before && action === 'free' && !dead && !sim.characters[warrior]?.dead;
          still = waits && decisionOf(sim, goblin).stage === 'alerted' ? still + 1 : 0;
          before = at;
          expect(still).toBeLessThan(30);
        },
      );
    }
  });

  it('gives no order but the commands that change something', () => {
    const { orders } = spar(watch, 600, { goblinFirst });

    for (const [index, order] of orders.entries()) {
      if (order.kind === 'use' || order.kind === 'dodge') continue;
      const last = orders.slice(0, index).findLast(({ kind }) => kind === order.kind);
      expect(last && { ...last, tick: 0 }).not.toEqual({ ...order, tick: 0 });
    }
  });
});

it('chooses the same with the same seed, and otherwise with another', () => {
  const choices = (seed: number) => JSON.stringify(spar(rush, 900, { seed }).choices);

  expect(choices(3)).toBe(choices(3));
  expect(new Set([1, 2, 3, 4, 5, 6].map(choices)).size).toBe(6);
});

it('fights the same fight whoever is listed first', () => {
  // The two things that go by the place in the list, made the same: the generator, and the tick on
  // which it decides.
  const personality = personalityOf({ decideEvery: 1 / 60 });
  const fightOf = (goblinFirst: boolean) => {
    const { sim, goblin, warrior } = meeting({ personality, goblinFirst });
    (sim as RunningSim).brains[goblin]?.rng.restore(77);
    const path: string[] = [];
    // Where two that touch want the same place, the lower id gets it. So he stops short of that.
    const player = () =>
      rush(sim, warrior, goblin).map((order) =>
        order.kind === 'move' && distanceOf(sim) < 1.5 ? { ...order, x: 0, z: 0 } : order,
      );
    runFor(sim, 900, player, () => {
      const { action, health } = (sim as RunningSim).combat[goblin] ?? {};
      path.push(JSON.stringify([sim.characters[goblin]?.position, action, health]));
    });
    return path;
  };

  expect(fightOf(true)).toEqual(fightOf(false));
});

it('scores every option with a reason, and picks one near the best', () => {
  const { sim, goblin, warrior } = meeting();
  let chosen = 0;
  runFor(
    sim,
    1200,
    () => rush(sim, warrior, goblin),
    () => {
      const { option, scores, why, chosenAt, stage } = decisionOf(sim, goblin);
      if (option === 'none') {
        expect(stage === 'alerted' && sim.tick > 60 && chosenAt === 0).toBe(false);
        return;
      }
      if (chosenAt !== sim.tick) return;
      chosen += 1;
      expect(Object.keys(scores).sort()).toEqual([...OPTIONS].sort());
      for (const { score, why: reason } of Object.values(scores)) {
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(1);
        expect(reason).not.toBe('');
      }
      const best = Math.max(...Object.values(scores).map(({ score }) => score));
      expect(scores[option].score).toBeGreaterThanOrEqual(best * (1 - 0.15) - 1e-12);
      expect(why).toBe(scores[option].why);
    },
  );
  expect(chosen).toBeGreaterThan(20);
});

it('describes itself with plain data, as a copy, and is part of the hash', () => {
  const { sim, goblin } = meeting();
  runFor(sim, 200);
  const decision = decisionOf(sim, goblin);
  const hash = hashSim(sim);

  expect(JSON.parse(JSON.stringify(decision))).toEqual(decision);
  (decision.scores.attack as { score: number }).score = 99;
  (decision.answer as { at: number }).at = 99;
  expect(hashSim(sim)).toBe(hash);
  const { mind } = (sim as RunningSim).brains[goblin] ?? {};
  if (mind) mind.side = -mind.side;
  expect(hashSim(sim)).not.toBe(hash);
});

it('strikes when the enemy recovers, and has struck before it could strike again', () => {
  const records = spars(20, rush, MINUTE);
  const punished = records.flatMap(({ choices }) =>
    choices.filter(({ why }) => why === 'the enemy recovers'),
  );

  expect(punished.length).toBeGreaterThan(20);
  expect(count(records, (event) => event.kind === 'hit' && event.by === 1)).toBeGreaterThan(40);
});

it('answers threats: it parries, blocks and dodges, and walks out of reach', () => {
  const records = spars(20, rush, MINUTE);

  expect(count(records, ({ kind }) => kind === 'parried')).toBeGreaterThan(5);
  expect(count(records, ({ kind }) => kind === 'blocked')).toBeGreaterThan(5);
  expect(count(records, ({ kind }) => kind === 'dodged')).toBeGreaterThan(5);
  const walked = records.flatMap(({ choices }) =>
    choices.filter(({ why }) => why === 'it can walk out of their reach'),
  );
  expect(walked.length).toBeGreaterThan(5);
});

it('does not strike into a raised guard at first, and feints more once it has met it', () => {
  // Holding it costs nothing here, or it would not last until the goblin has met it often enough.
  const { guard } = RULES.combat;
  const rules = { ...RULES, combat: { ...RULES.combat, guard: { ...guard, drain: 0 } } };
  const records = spars(20, hide, MINUTE, { rules });
  const starts = records.flatMap(({ events }) =>
    events.filter((event) => event.kind === 'skillStarted' && event.tick < 150),
  );
  expect(starts).toEqual([]);

  // In the end it wears the guard down.
  expect(count(records, ({ kind }) => kind === 'guardBroken')).toBeGreaterThan(20);
  expect(count(records, ({ kind }) => kind === 'feinted')).toBeGreaterThan(20);
  const watched = spars(20, watch, MINUTE);
  expect(count(watched, ({ kind }) => kind === 'feinted')).toBeLessThan(
    count(records, ({ kind }) => kind === 'feinted'),
  );
});

it('breaks a guard that is held until the energy is gone', () => {
  const records = spars(20, hide, MINUTE);

  for (const { events } of records) {
    expect(ofKind(events, 'guardBroken').length).toBeGreaterThan(1);
  }
});

it('strikes at once past a guard that faces another way, and at a back', () => {
  for (const [facing, up, why] of [
    [90, true, 'its guard faces another way'],
    [0, false, 'the enemy looks away'],
  ] as const) {
    const { sim, warrior, goblin } = meeting({ warrior: { x: 3, facing } });

    runFor(sim, 46, () => givenTo(warrior, [{ kind: 'guard', up }]));

    expect(decisionOf(sim, goblin).scores.heavyAttack).toEqual({ score: 0.95, why });
  }
});

it('backs off while its energy is low, and comes back', () => {
  const records = spars(20, watch, MINUTE);
  const rested = records.flatMap(({ choices }) =>
    choices.filter(({ option, why }) => option === 'retreat' && why.includes('energy')),
  );

  expect(rested.length).toBeGreaterThan(20);
  expect(total(records, 'attack')).toBeGreaterThan(0);
});

/** One blow of the Warrior at a goblin that does nothing but answer, and what came of it. */
function answerTo(
  skill: string,
  seed: number,
  overrides: Parameters<typeof personalityOf>[0],
  x = 1.8,
) {
  const personality = personalityOf({
    lapses: 0,
    keepDistance: 1.8,
    ...overrides,
    weights: {
      approach: 0,
      circle: 0,
      retreat: 0,
      attack: 0,
      heavyAttack: 0,
      feint: 0,
      ...overrides?.weights,
    },
  });
  const { sim, warrior, goblin } = meeting({ seed, personality, warrior: { x } });
  // Long enough to be alerted: 1 + 30 ticks, one reaction and a decision.
  runFor(sim, 60);
  const start = sim.tick + 1;
  const events: (SimEvent & { tick: number })[] = [];
  runFor(
    sim,
    80,
    (tick) =>
      tick === start
        ? givenTo(warrior, [
            { kind: 'aim', x: 0, z: 0 },
            { kind: 'use', skill },
          ])
        : [],
    () => {
      for (const event of sim.events) events.push({ ...event, tick: sim.tick - start });
    },
  );
  return { events, start, sim, goblin };
}

describe('the answer to a blow', () => {
  const strikes = secondsToTicks(CLEAVE.windup);

  it('parries at the last moment when it means to, and otherwise blocks', () => {
    const parry = answerTo('cleave', 1, { parryShare: 1, timingError: 0, weights: { dodge: 0 } });
    const block = answerTo('cleave', 1, { parryShare: 0, timingError: 0, weights: { dodge: 0 } });

    expect(parry.events.map(({ kind }) => kind)).toContain('parried');
    expect(block.events.map(({ kind }) => kind)).toContain('blocked');
  });

  it('dodges the blow in the ticks in which no hit lands', () => {
    const { events } = answerTo('cleave', 1, { timingError: 0, weights: { block: 0 } });

    expect(events.find(({ kind }) => kind === 'dodged')?.tick).toBe(strikes - 2);
    expect(events.map(({ kind }) => kind)).not.toContain('hit');
  });

  it('is off by no more than the timing error, and reaches both ends of it', () => {
    const at = (timingError: number) =>
      Array.from({ length: 60 }, (_, seed) =>
        answerTo('cleave', seed, { timingError, weights: { block: 0 } }).events.find(
          ({ kind }) => kind === 'dodged',
        ),
      ).flatMap((event) => (event ? [event.tick - (strikes - 2)] : []));

    expect(new Set(at(0))).toEqual(new Set([0]));
    // An answer that is too late meets a goblin that the blow has already staggered.
    const off = new Set(at(0.05));
    expect(Math.min(...off)).toBe(-3);
    expect(Math.max(...off)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...off)).toBeLessThanOrEqual(3);
  });

  it('is left out on a lapse', () => {
    const { events } = answerTo('cleave', 1, { lapses: 1 });

    expect(events.map(({ kind }) => kind)).toContain('hit');
    expect(events.map(({ kind }) => kind)).not.toContain('dodged');

    const { sim, goblin, start } = answerTo('cleave', 1, { lapses: 1 });
    expect(sim.tick).toBeGreaterThan(start);
    // Once the blow has passed there is nothing left to let pass.
    expect(decisionOf(sim, goblin).lapsed).toBe(false);
  });

  it('is dropped with the attack: a feint ends it', () => {
    const personality = personalityOf({
      lapses: 0,
      parryShare: 1,
      timingError: 0,
      weights: {
        approach: 0,
        circle: 0,
        retreat: 0,
        attack: 0,
        heavyAttack: 0,
        feint: 0,
        dodge: 0,
      },
    });
    const { sim, warrior, goblin } = meeting({ personality, warrior: { x: 1.8 } });
    runFor(sim, 60);
    runFor(sim, 1, () => givenTo(warrior, [{ kind: 'use', skill: 'cleave' }]));
    runFor(sim, 13);
    expect(decisionOf(sim, goblin).answer.kind).toBe('parry');

    runFor(sim, 1, () => givenTo(warrior, [{ kind: 'guard', up: true }]));
    runFor(sim, 13);

    expect(decisionOf(sim, goblin).answer.kind).toBe('none');
  });

  it('never blocks what would break its guard while it can dodge it', () => {
    for (let seed = 0; seed < 20; seed += 1) {
      const { events } = answerTo('overhead-smash', seed, { timingError: 0 });
      const kinds = events.map(({ kind }) => kind);
      expect(kinds).toContain('dodged');
      expect(kinds).not.toContain('guardBroken');
      expect(kinds).not.toContain('hit');
    }
    expect(SMASH.guardCost * 1.5).toBeGreaterThan(70);
  });

  it.each([
    ['at it', 180, true],
    ['at something else', 0, false],
  ])('is given to a blow that is aimed %s', (_where, facing, answered) => {
    // It can only answer, so that nothing else hides whether it does.
    const only = { approach: 0, circle: 0, retreat: 0, attack: 0, heavyAttack: 0, feint: 0 };
    const { sim, warrior, goblin } = meeting({
      warrior: { x: 1.8, facing },
      personality: personalityOf({ lapses: 0, keepDistance: 1.8, weights: only }),
    });
    runFor(sim, 60);
    let planned = false;
    runFor(
      sim,
      33,
      (tick) => (tick === 61 ? givenTo(warrior, [{ kind: 'use', skill: 'cleave' }]) : []),
      () => (planned ||= decisionOf(sim, goblin).answer.kind !== 'none'),
    );

    expect(planned).toBe(answered);
  });

  it('is not given to a blow that is too far away', () => {
    const { events } = answerTo('cleave', 1, { keepDistance: 4.5 }, 4.5);

    expect(events.map(({ kind }) => kind)).toEqual(['skillStarted', 'committed']);
  });
});

it('decides at once when a blow first shows, one reaction after it began', () => {
  // Otherwise it would score only every 2 seconds.
  const personality = personalityOf({
    decideEvery: 2,
    keepDistance: 1.8,
    weights: { attack: 0, heavyAttack: 0, feint: 0 },
  });
  const { sim, warrior, goblin } = meeting({ personality, warrior: { x: 1.8 } });
  runFor(sim, 60);
  const start = sim.tick + 1;
  runFor(sim, 1, () => givenTo(warrior, [{ kind: 'use', skill: 'cleave' }]));
  runFor(sim, 11);
  expect(decisionOf(sim, goblin).chosenAt).toBeLessThan(start);

  step(sim);

  expect(decisionOf(sim, goblin).chosenAt).toBe(start + 12);
});

it('lands its own skills from where it starts them', () => {
  const records = spars(20, watch, MINUTE);
  const meant = records.flatMap(startsOf).filter(({ option }) => option !== 'feint');
  const hits = count(records, ({ kind }) => kind === 'hit');

  // One who stands still is hardly ever missed.
  expect(hits / meant.length).toBeGreaterThan(0.9);
});

describe('a feint', () => {
  it('that is cut short leaves the next attack alone', () => {
    const personality = personalityOf({ weights: only('feint') });
    const { sim, goblin, warrior } = meeting({ personality, warrior: { x: 1.8 } });
    const { characters, combat } = sim as RunningSim;
    const kinds: string[] = [];
    const note = () => {
      for (const event of sim.events) if (event.kind !== 'noticed') kinds.push(event.kind);
    };
    while (combat[goblin]?.action !== 'attack') runFor(sim, 1);
    expect(mindOf(sim, goblin).feintAt).toBeGreaterThan(sim.tick);
    const it = characters[goblin];
    if (it) stagger(sim as RunningSim, it, RULES, 6, warrior);

    // From here on it means what it does.
    Object.assign(viewOf(sim, goblin).personality.weights, only('attack'));
    runFor(sim, 60, undefined, note);

    expect(kinds.slice(0, 3)).toEqual(['skillStarted', 'committed', 'hit']);
  });

  it('is the only thing that drops an attack, but for an answer to a blow', () => {
    const seen = new Set<string | undefined>();
    for (const player of [hide, rush, poke]) {
      for (const { events, optionAt } of spars(40, player, MINUTE)) {
        for (const { kind, tick } of events) if (kind === 'feinted') seen.add(optionAt[tick - 1]);
      }
    }

    expect([...seen].sort()).toEqual(['block', 'feint']);
  });
});

describe('a guard that is bound to break', () => {
  /** A goblin that can only block, with so much energy, before a Cleave that costs it 30. */
  function cornered(energy: number, armed: boolean, parryShare = 0.2) {
    const personality = personalityOf({
      parryShare,
      lapses: 0,
      timingError: 0,
      keepDistance: 1.8,
      weights: only('block'),
    });
    const { sim, goblin, warrior } = meeting({ personality, warrior: { x: 1.8 } });
    runFor(sim, 60);
    const fighter = (sim as RunningSim).combat[goblin];
    if (!fighter) throw new Error('It does not fight');
    if (!armed) fighter.guard.armedAt = sim.tick + 1000;
    const kinds: string[] = [];
    let raised = false;
    runFor(
      sim,
      40,
      (tick) => {
        fighter.energy = energy;
        return tick === 61 ? givenTo(warrior, [{ kind: 'use', skill: 'cleave' }]) : [];
      },
      () => {
        for (const event of sim.events) kinds.push(event.kind);
        raised ||= fighter.guard.up;
      },
    );
    return { kinds, raised };
  }

  it('is not raised when it could not parry', () => {
    const { kinds, raised } = cornered(20, false);

    expect(raised).toBe(false);
    expect(kinds).toContain('hit');
    // It is raised by one who can pay, or who means to parry and can.
    expect(cornered(31, false).raised).toBe(true);
    expect(cornered(20, true, 0).raised).toBe(false);
    expect(cornered(20, true, 1).kinds).toContain('parried');
  });

  it('is scored 0, also when dropping its own attack would take the energy', () => {
    const { sim, goblin, warrior } = meeting({
      personality: personalityOf({ lapses: 0 }),
      warrior: { x: 1.8 },
    });
    runFor(sim, 60);
    runFor(sim, 14, (tick) =>
      tick === 61 ? givenTo(warrior, [{ kind: 'use', skill: 'cleave' }]) : [],
    );
    const view = viewOf(sim, goblin);
    const mind = mindOf(sim, goblin);
    const blockWith = (own: Partial<typeof view.own>) => {
      const free = {
        action: 'free',
        committed: false,
        commitsAt: Infinity,
        energy: 70,
        armedAt: 0,
      };
      Object.assign(view.own, free, own);
      scoreOptions(view, mind);
      return mind.scores.block;
    };
    const doomed = { score: 0, why: 'the blow would break its guard' };

    expect(blockWith({}).score).toBeGreaterThan(0);
    expect(blockWith({ energy: 30, armedAt: 1000 })).toEqual(doomed);
    expect(blockWith({ energy: 41, action: 'attack' }).score).toBeGreaterThan(0);
    expect(blockWith({ energy: 40, action: 'attack' })).toEqual(doomed);

    // What it costs to hold the guard until the blow lands is gone by then.
    const { rearm, drain } = view.lore;
    const held = { guardUp: true, armedAt: view.tick + rearm, parriesUntil: 0 };
    const lost = (landsOn(view.blow) - view.tick) * drain;
    expect(lost).toBeGreaterThan(0);
    expect(blockWith({ ...held, energy: 30 + lost })).toEqual(doomed);
    expect(blockWith({ ...held, energy: 30.1 + lost }).score).toBeGreaterThan(0);
  });
});

it('dodges the way it chose, though its guard cannot come down at once', () => {
  const personality = personalityOf({ lapses: 0, timingError: 0, weights: only('dodge') });
  const { sim, goblin, warrior } = meeting({ personality, warrior: { x: 1.8 } });
  runFor(sim, 60);
  let dodged = 0;

  // The guard goes up 10 ticks before the dodge, and has to stay up for 12.
  const { characters, combat } = sim as RunningSim;
  runFor(
    sim,
    40,
    (tick) => [
      ...(tick === 61 ? givenTo(warrior, [{ kind: 'use', skill: 'cleave' }]) : []),
      ...(tick === 76 ? givenTo(goblin, [{ kind: 'guard', up: true }]) : []),
    ],
    () => {
      if (!sim.events.some(({ kind }) => kind === 'dodged')) return;
      dodged += 1;
      const { x, z } = combat[goblin]?.dodge ?? {};
      // One who does not say where goes straight back.
      expect(characters[goblin]?.intent.move).toEqual({ x, z });
    },
  );

  expect(dodged).toBe(1);
});

it('asks once for a skill that it is refused, until it chooses again', () => {
  const start = () =>
    meeting({
      personality: personalityOf({ weights: only('interrupt') }),
      goblin: { skills: [BASH] },
      warrior: { x: 1.4 },
    });
  const first = start();
  while (!first.sim.events.some(({ kind }) => kind === 'skillStarted')) runFor(first.sim, 1);

  const { sim, warrior } = start();
  runFor(sim, first.sim.tick - 1);
  // He is gone, and it will know that only one reaction later.
  Object.assign((sim as RunningSim).characters[warrior]?.position ?? {}, { x: 900 });
  let refused = 0;
  runFor(sim, 12, undefined, () => {
    for (const { kind } of sim.events) if (kind === 'refused') refused += 1;
  });

  expect(refused).toBeGreaterThan(0);
  expect(refused).toBeLessThanOrEqual(2);
});

it('does not back away from a place where it no longer sees anyone', () => {
  const { sim, goblin } = meeting();
  runFor(sim, 60);
  const view = viewOf(sim, goblin);
  const mind = mindOf(sim, goblin);
  const retreatAt = (seen: boolean) => {
    Object.assign(view, { distance: 0.2 });
    Object.assign(view.known, { seen });
    scoreOptions(view, mind);
    return mind.scores.retreat;
  };

  expect(retreatAt(true)).toMatchObject({ why: 'the enemy is too near' });
  expect(retreatAt(false)).toEqual({ score: 0, why: 'it does not see the enemy' });
});
