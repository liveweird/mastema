// What a brain works out from what its senses show: whom it attends to, when the enemy will be free,
// how its own attacks fared, and which of its skills is which.
import type { Skill } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { createSim, secondsToTicks } from '../../src';
import { moveFor } from '../../src/brain/options';
import type { RunningSim } from '../../src/sim';
import {
  BASH,
  CLEAVE,
  GOBLIN,
  GOBLIN_SKILLS,
  LUNGE,
  placed,
  SMASH,
  STAB,
  WARRIOR,
} from '../combat/fixtures';
import { open, RULES } from '../fixtures';
import {
  decisionOf,
  givenTo,
  GOBLINS,
  LIT,
  meeting,
  mindOf,
  only,
  personalityOf,
  runFor,
  viewOf,
} from './scenes';

describe('the skills of a brain', () => {
  const chosen = (skills: readonly Skill[]) => {
    const { sim, goblin } = meeting({ goblin: { skills } });
    const view = (sim as RunningSim).views[goblin];
    if (!view) throw new Error('It has no view');
    return (['attack', 'heavyAttack', 'interrupt', 'feint', 'circle'] as const).map(
      (option) => moveFor(view, mindOf(sim, goblin), option)?.id ?? null,
    );
  };

  it('are named by kind: the quickest, the hardest other, one that interrupts', () => {
    expect(chosen(GOBLIN_SKILLS)).toEqual([STAB.id, LUNGE.id, null, STAB.id, null]);
    expect(chosen([LUNGE, STAB])).toEqual([STAB.id, LUNGE.id, null, STAB.id, null]);
    expect(chosen([CLEAVE, BASH, SMASH])).toEqual([CLEAVE.id, SMASH.id, BASH.id, CLEAVE.id, null]);
    expect(chosen([SMASH, LUNGE, STAB])).toEqual([STAB.id, SMASH.id, null, STAB.id, null]);
  });

  it('are the hardest that it can use at once, or else the hardest of all', () => {
    const slam = { ...SMASH, id: 'brute-slam', damage: 60, energy: 40, cooldown: 6 };
    const sweep = { ...SMASH, id: 'brute-sweep', damage: 30, energy: 25 };
    const { sim, goblin } = meeting({ goblin: { skills: [slam, STAB, sweep] } });
    const view = (sim as RunningSim).views[goblin];
    if (!view) throw new Error('It has no view');
    const heavy = (energy: number, slamReady: number) => {
      Object.assign(view.own, { energy, readyAt: [slamReady, 0, 0] });
      return moveFor(view, mindOf(sim, goblin), 'heavyAttack')?.id;
    };

    expect(heavy(100, 0)).toBe('brute-slam');
    expect(heavy(100, view.tick + 1)).toBe('brute-sweep');
    expect(heavy(100, view.tick)).toBe('brute-slam');
    expect(heavy(39, 0)).toBe('brute-sweep');
    expect(heavy(40, 0)).toBe('brute-slam');
    expect(heavy(25, 0)).toBe('brute-sweep');
    expect(heavy(24, 0)).toBe('brute-slam');
  });

  it('are kept from the choice to the blow, though another becomes ready meanwhile', () => {
    const slam = { ...SMASH, id: 'brute-slam', damage: 60, energy: 10, cooldown: 60 };
    const sweep = { ...SMASH, id: 'brute-sweep', damage: 30, energy: 10 };
    const { sim, goblin } = meeting({
      personality: personalityOf({ weights: only('heavyAttack'), decideEvery: 60 }),
      goblin: { skills: [slam, STAB, sweep] },
    });
    const fighter = (sim as RunningSim).combat[goblin];
    if (!fighter) throw new Error('It does not fight');
    fighter.readyAt[0] = 100_000;
    const begun: string[] = [];
    runFor(sim, 400, undefined, () => {
      // The Slam is ready again as soon as it has chosen the Sweep.
      if (mindOf(sim, goblin).option === 'heavyAttack') fighter.readyAt[0] = 0;
      for (const event of sim.events) {
        if (event.kind === 'skillStarted' && event.character === goblin) begun.push(event.skill);
      }
    });

    expect(begun[0]).toBe('brute-sweep');
  });

  it('stay the same while one is under way, though it is no longer ready', () => {
    // It takes long to wind up, so that a blow of its foe makes it choose again before it commits.
    const slam = { ...SMASH, id: 'brute-slam', damage: 60, energy: 10, windup: 2, cooldown: 60 };
    const sweep = { ...SMASH, id: 'brute-sweep', damage: 30, energy: 10 };
    const { sim, warrior, goblin } = meeting({
      personality: personalityOf({ weights: only('heavyAttack'), lapses: 0 }),
      goblin: { skills: [slam, STAB, sweep] },
    });
    const fighter = (sim as RunningSim).combat[goblin];
    if (!fighter) throw new Error('It does not fight');
    const goneBy = new Set<number>();
    const chosenOn = new Set<number>();
    const slams = () => fighter.action === 'attack' && fighter.skill === 0;
    runFor(
      sim,
      400,
      () => (slams() ? [{ kind: 'use', character: warrior, skill: SMASH.id }] : []),
      () => {
        const { blow, chosenAt, option } = mindOf(sim, goblin);
        if (!slams() || option !== 'heavyAttack') return;
        goneBy.add(blow);
        chosenOn.add(chosenAt);
      },
    );

    expect(chosenOn.size).toBeGreaterThan(1);
    expect([...goneBy]).toEqual([0]);
  });

  it('may be only one, or none', () => {
    expect(chosen([STAB])).toEqual([STAB.id, null, null, STAB.id, null]);
    expect(chosen([BASH])).toEqual([BASH.id, null, BASH.id, BASH.id, null]);
    expect(chosen([])).toEqual([null, null, null, null, null]);
  });

  it('leave one that has none to walk about, and to say why', () => {
    const { sim, goblin } = meeting({ goblin: { skills: [] } });

    runFor(sim, 200);

    const { option, scores } = decisionOf(sim, goblin);
    expect(['approach', 'circle', 'retreat']).toContain(option);
    expect(scores.attack).toEqual({ score: 0, why: 'it has no such skill' });
  });

  it('are used with a target aim and a circle too: a Warrior can think as well', () => {
    const used = new Set<string>();
    for (let seed = 1; seed <= 6; seed += 1) {
      const sim = createSim({
        seed,
        world: open,
        lights: LIT,
        rules: RULES,
        characters: [
          { ...placed({ stats: WARRIOR, control: 'brain' }), personality: GOBLINS },
          {
            ...placed({ stats: GOBLIN, x: 5, facing: 180, control: 'brain' }),
            personality: GOBLINS,
          },
        ],
      });
      runFor(sim, 2400, undefined, () => {
        for (const event of sim.events) {
          if (event.kind === 'skillStarted') used.add(event.skill);
          expect(event.kind).not.toBe('refused');
        }
        // Nobody dies, so that there is time for everything.
        for (const fighter of (sim as RunningSim).combat) fighter.health = 60;
      });
    }

    expect([...used].sort()).toEqual([CLEAVE, BASH, SMASH, STAB, LUNGE].map(({ id }) => id).sort());
  });
});

describe('with several enemies', () => {
  /** A goblin in the middle, a friend of it, and two Warriors. */
  const crowd = (order: readonly number[]) => {
    const spawns = [
      { ...placed({ stats: GOBLIN, control: 'brain' }), personality: GOBLINS },
      { ...placed({ stats: GOBLIN, z: 2, control: 'player' }), personality: GOBLINS },
      placed({ stats: WARRIOR, x: 6, z: -1, facing: 180 }),
      placed({ stats: WARRIOR, x: 4, z: 1, facing: 180 }),
    ];
    const sim = createSim({
      seed: 1,
      world: open,
      lights: LIT,
      rules: RULES,
      characters: order.flatMap((index) => spawns[index] ?? []),
    });
    return { sim, at: (index: number) => order.indexOf(index) };
  };

  it.each([[[0, 1, 2, 3]], [[3, 2, 1, 0]], [[2, 0, 3, 1]]])(
    'it attends to the nearest it sees, never to its own side: %j',
    (order) => {
      const { sim, at } = crowd(order);

      runFor(sim, 45);

      expect(decisionOf(sim, at(0)).foe).toBe(at(3));
    },
  );

  it('attends first to the one that struck it', () => {
    const { sim, at } = crowd([0, 1, 2, 3]);
    const { characters } = sim as RunningSim;
    const further = characters[at(2)];
    // The further one steps up behind it and strikes.
    if (further) Object.assign(further.position, { x: -1.5, z: 0 });
    runFor(sim, 28, (tick) =>
      tick === 1
        ? givenTo(at(2), [
            { kind: 'aim', x: 0, z: 0 },
            { kind: 'use', skill: 'cleave' },
          ])
        : [],
    );

    runFor(sim, 13);

    expect(decisionOf(sim, at(0)).foe).toBe(at(2));
  });

  it('has nobody to attend to when it is alone', () => {
    const sim = createSim({
      seed: 1,
      world: open,
      lights: [],
      rules: RULES,
      characters: [{ ...placed({ stats: GOBLIN, control: 'brain' }), personality: GOBLINS }],
    });

    runFor(sim, 60);

    expect(decisionOf(sim, 0)).toMatchObject({ stage: 'unaware', foe: -1, option: 'none' });
  });
});

describe('what it makes of the enemy', () => {
  /** A goblin that only watches, 1.8 m from the Warrior and alerted. */
  const watching = () => {
    const none = Object.fromEntries(
      Object.keys(GOBLINS.weights).map((option) => [option, 0]),
    ) as typeof GOBLINS.weights;
    const fight = meeting({
      personality: personalityOf({ keepDistance: 1.8, weights: none }),
      warrior: { x: 1.8 },
    });
    runFor(fight.sim, 60);
    return { ...fight, mind: mindOf(fight.sim, fight.goblin) };
  };

  it('knows to the tick when an attack began, once it has seen it begin', () => {
    const { sim, mind, warrior } = watching();
    const start = sim.tick + 1;
    runFor(sim, 1, () => givenTo(warrior, [{ kind: 'use', skill: 'cleave' }]));
    runFor(sim, 11);
    expect(mind.doing).toBe('none');

    for (let tick = 0; tick < 50; tick += 1) {
      runFor(sim, 1);
      expect(mind).toMatchObject({ doing: 'cleave', since: start });
    }
  });

  it.each(['active', 'recovery'] as const)(
    'works the start out when it first sees the %s',
    (phase) => {
      const { sim, mind, warrior } = watching();
      const start = sim.tick + 1;
      runFor(sim, 1, () => givenTo(warrior, [{ kind: 'use', skill: 'overhead-smash' }]));

      // As if it had looked away until then: nothing of what came before is in what it keeps.
      for (let tick = 0; tick < 100 && mind.phase !== phase; tick += 1) {
        Object.assign(mind, { doing: 'none', phase: 'none', since: 0 });
        runFor(sim, 1);
      }

      expect(mind).toMatchObject({ doing: 'overhead-smash', phase, since: start });
    },
  );

  it('counts an attack that met nobody as a failure, once', () => {
    const { sim, goblin, warrior } = meeting({ warrior: { x: 3 } });
    const mind = mindOf(sim, goblin);
    const { combat, characters } = sim as RunningSim;
    while (!combat[goblin]?.committed) runFor(sim, 1);
    // He is out of its reach before the blow, and still in sight.
    Object.assign(characters[warrior]?.position ?? {}, { x: 9 });
    expect(mind.foiled).toBe(0);

    while (combat[goblin].action === 'attack') runFor(sim, 1);

    expect(mind.foiled).toBe(1);
  });

  it('counts its attacks that meet a guard, and forgets them in time', () => {
    const fight = (up: boolean, x: number) => {
      const scene = meeting({ personality: personalityOf({ lapses: 0 }), warrior: { x } });
      const mind = mindOf(scene.sim, scene.goblin);
      runFor(scene.sim, 1, () => givenTo(scene.warrior, [{ kind: 'guard', up }]));
      return { ...scene, mind };
    };
    const blocked = fight(true, 3);
    let most = 0;
    runFor(blocked.sim, 1500, undefined, () => (most = Math.max(most, blocked.mind.foiled)));
    expect(most).toBeGreaterThan(0);

    const hit = fight(false, 3);
    most = 0;
    runFor(hit.sim, 300, undefined, () => (most = Math.max(most, hit.mind.foiled)));
    expect(most).toBe(0);

    Object.assign(hit.mind, { foiled: 2, foiledAt: hit.sim.tick, attackedAt: hit.sim.tick });
    const { weights } = (hit.sim.characters[hit.goblin]?.personality ?? {}) as typeof GOBLINS;
    Object.assign(weights, { attack: 0, heavyAttack: 0, feint: 0 });
    runFor(hit.sim, 200);
    expect(hit.mind.foiled).toBe(1);
  });
});

describe('what it makes of a blow of its own', () => {
  /** How much later it reads in the dark, in ticks. */
  const LATEST = secondsToTicks(GOBLIN.sight.readsLate);
  /** It cannot see which of the two it was, and reckons with the shorter. */
  const LONG = Math.min(
    secondsToTicks(RULES.combat.parry.stagger),
    secondsToTicks(RULES.combat.guard.breakStagger),
  );

  /**
   * A goblin that has failed twice stabs a Warrior who holds his guard up, or raises it so many ticks
   * before the blow. Gives its mind as it is once it has seen what came of it.
   */
  function stab({ facing = 180, energy = 100, raisedBefore = 1000, darkFor = 0 }) {
    const { sim, goblin, warrior } = meeting({
      personality: personalityOf({ weights: only('attack') }),
      warrior: { x: 1.8, facing },
    });
    const mind = mindOf(sim, goblin);
    const { combat } = sim as RunningSim;
    const [him, it] = [combat[warrior], combat[goblin]];
    if (!him || !it) throw new Error('There are not two');
    const shine = (lit: boolean) => {
      for (const light of (sim as RunningSim).lights) light.lit = lit;
    };
    if (darkFor > 0) shine(false);
    const struck = () => it.struck.length > 0;
    while (!struck()) {
      const near = it.action === 'attack' && sim.tick + 1 >= it.activeAt - raisedBefore;
      const up = raisedBefore === 1000 || near;
      him.energy = energy;
      Object.assign(mind, { foiled: 2, foiledAt: sim.tick });
      runFor(sim, 1, () => givenTo(warrior, [{ kind: 'guard', up }]));
      expect(sim.tick).toBeLessThan(600);
    }
    const kinds = sim.events.map(({ kind }) => kind);
    const { tick } = sim;
    if (darkFor > 0) {
      runFor(sim, darkFor);
      shine(true);
    }
    runFor(sim, secondsToTicks(GOBLINS.reaction));
    return { mind, kinds, staggers: mind.staggerEnds - tick };
  }

  it.each([
    ['from the side', 90],
    ['from behind', 0],
  ])(
    'is a success when it gets past the guard %s, and staggers for as long as it says',
    (_, facing) => {
      const { mind, kinds, staggers } = stab({ facing });

      expect(kinds).toContain('hit');
      expect(mind.foiled).toBe(0);
      expect(staggers).toBe(secondsToTicks(STAB.stagger));
    },
  );

  // When the light comes back it reads several ticks at once, and that of the blow may be among them.
  it('is a success whenever the light comes back over the one it struck', () => {
    for (let darkFor = 1; darkFor <= 20; darkFor += 1) {
      const { mind, staggers } = stab({ facing: 0, darkFor });

      expect(mind.foiled, `dark for ${String(darkFor)}`).toBe(0);
      expect(Math.abs(staggers - secondsToTicks(STAB.stagger))).toBeLessThanOrEqual(LATEST);
    }
  });

  it('is neither a success nor a failure when it breaks the guard, and staggers for long', () => {
    const { mind, kinds, staggers } = stab({ energy: 5 });

    expect(kinds).toContain('guardBroken');
    expect(mind.foiled).toBe(2);
    expect(staggers).toBe(LONG);
  });

  it('is a failure when it is blocked, and settles the matter when it is parried', () => {
    const blocked = stab({});
    expect(blocked.kinds).toContain('blocked');
    expect(blocked.mind.foiled).toBe(3);

    const parried = stab({ raisedBefore: 2 });
    expect(parried.kinds).toContain('parried');
    expect(parried.mind.foiled).toBe(3);
  });
});

it('knows its own attack as committed on the very tick on which it is', () => {
  const { sim, goblin } = meeting({ warrior: { x: 2 } });
  const { combat } = sim as RunningSim;

  while (!combat[goblin]?.committed) runFor(sim, 1);

  expect(viewOf(sim, goblin).own).toMatchObject({ action: 'attack', committed: true });
});

it('knows when a guard that is still held up by force could parry again', () => {
  const { sim, goblin } = meeting({ personality: personalityOf({ weights: only('circle') }) });
  runFor(sim, 60);
  runFor(sim, 1, () => givenTo(goblin, [{ kind: 'guard', up: true }]));
  runFor(sim, 1);
  const { armedAt } = viewOf(sim, goblin).own;

  // It wants the guard down from the first tick on, and has to wait.
  runFor(sim, 20);

  expect((sim as RunningSim).combat[goblin]?.guard).toMatchObject({ up: false, armedAt });
});
