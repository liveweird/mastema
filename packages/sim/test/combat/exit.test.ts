// Leaving a run by an exit, and what ends a run that has one (docs/design/simulation.md#leaving).
import type { Effect, RoomExit } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  type CharacterSpawn,
  type Command,
  createRecorder,
  createSim,
  describeCombat,
  describeEffects,
  handOf,
  hashSim,
  replay,
  type Setup,
  type Sim,
  type SimEvent,
  type SimRules,
  step,
  workOf,
} from '../../src';
import { beginFall } from '../../src/combat/fall';
import { give } from '../../src/effects';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { WITH_EFFECTS } from '../effects/fixtures';
import { flickering } from '../fixtures';
import { archer, ARCHERY, SHOT } from '../projectiles/fixtures';
import { slab } from '../walks';
import {
  aim,
  dodge,
  GOBLIN,
  guard,
  move,
  placed,
  type Placed,
  RULES,
  run,
  STAB,
  use,
  WARRIOR,
} from './fixtures';

/** The ticks of leaving, by `RULES`. */
const WORK = 120;

const FLOOR = slab(-10, 10, -10, 10, 0);
/** A grate across x, a metre wide, whose middle is at `x`: thin along x. */
const grateAt = (x: number): RoomExit => ({
  centre: { x, y: 1, z: 0 },
  size: { x: 0.1, y: 2, z: 1 },
  side: 'adventurers',
});
/** A metre ahead of a Warrior at the origin, who faces +x. */
const EXIT = grateAt(1);
/** A goblin within the reach of its Stab of the Warrior, ahead of him and a little aside. */
const BESIDE: Placed = { stats: GOBLIN, x: 1.2, z: 0.6, facing: 210 };
/** One far off, who is in nobody's way. */
const FAR: Placed = { stats: GOBLIN, x: 8, z: 8, facing: 180 };
const BLEEDING: Effect = {
  id: 'bleeding',
  name: 'Bleeding',
  multiplies: {
    speed: 1,
    dodgeDistance: 1,
    windup: 1,
    sightCone: 1,
    sightRange: 1,
    stagger: 1,
  },
  harm: { health: 2, every: 0.5 },
  lasts: null,
  stacks: 3,
  wound: false,
  bandage: true,
  rolledOut: false,
  canDodge: true,
};

const RULED = {
  ...RULES,
  effects: { ...WITH_EFFECTS.effects, bleeding: BLEEDING },
  ammunition: ARCHERY.ammunition,
};

interface Options {
  readonly exits?: readonly RoomExit[] | undefined;
}

/** A flame that flickers, out of everyone's reach: it changes in a run even while nobody does. */
const FLAME = { source: flickering, position: { x: -6, y: 2.5, z: -6 }, lit: true };

function setup(characters: readonly Placed[], options: Options = { exits: [EXIT] }): Setup {
  return {
    seed: 1,
    boxes: [FLOOR],
    lights: [FLAME],
    rules: RULED,
    characters: characters.map((each): CharacterSpawn => placed(each)),
    ...(options.exits && { exits: options.exits }),
  };
}

function scene(characters: readonly Placed[], options?: Options): Sim {
  const made = setup(characters, options);
  return createSim({ ...made, world: new FakeWorld(made.boxes) });
}

const interact = (character: number): Command => ({ kind: 'interact', character });
const running = (sim: Sim): RunningSim => sim as RunningSim;
const combat = (sim: Sim, id = 0) => describeCombat(sim, id);
const places = (sim: Sim) => sim.characters.map(({ position }) => ({ ...position }));

type Told = readonly (SimEvent & { tick: number })[];
/** What was told of leaving and of the end, each with its tick. */
const ends = (events: Told): (string | number | null)[][] =>
  events.flatMap((event): (string | number | null)[][] => {
    if (event.kind === 'left') return [[event.tick, 'left', event.character]];
    return event.kind === 'ended' ? [[event.tick, 'ended', event.winner]] : [];
  });
const of = (events: Told, kind: SimEvent['kind']) => events.filter((event) => event.kind === kind);

describe('the hand at an exit', () => {
  it('finds it for one of its side that no brain commands', () => {
    const sim = scene([{}, FAR]);

    expect(handOf(sim, 0)).toEqual({ work: 'leave', thing: 0 });
  });

  it.each([
    ['one of another side', [{ stats: { ...WARRIOR, side: 'greenskins' } }, FAR]],
    ['one that a brain commands', [{ control: 'brain' }, FAR]],
    ['one out of its reach', [{ x: -1.6 }, FAR]],
    ['one with his back to it', [{ facing: 180 }, FAR]],
  ] as const)('finds nothing for %s', (_who, characters) => {
    const sim = scene(characters);

    expect(handOf(sim, 0).work).toBe('none');
    const events = run(sim, 2, interact(0));
    expect(of(events, 'refused')).toHaveLength(1);
    expect(workOf(sim, 0)).toBe('none');
  });

  it('finds it whichever way he faces for one who stands right at it', () => {
    const sim = scene([{ x: 0.6, facing: 180 }, FAR]);

    expect(handOf(sim, 0).work).toBe('leave');
  });

  // Its middle is 1.4 m along the grate from these, and beside them or behind: not in the hand.
  it.each([
    [0.3, -1.4, 0],
    [0.3, 1.4, 0],
    [1.7, -0.4, 180],
  ])('gets at the face towards him where it is nearest (x %d, z %d)', (x, z, facing) => {
    const wide: RoomExit = { ...EXIT, size: { x: 0.1, y: 2, z: 3 } };
    const sim = scene([{ x, z, facing }, FAR], { exits: [wide] });

    expect(handOf(sim, 0).work).toBe('leave');
  });

  it('gets at no more of it than its ends', () => {
    // 1.6 m along from the end of the grate, further than a hand reaches.
    expect(handOf(scene([{ x: 0.9, z: 2.1, facing: 270 }, FAR]), 0).work).toBe('none');
  });

  it('finds nothing in a run without an exit', () => {
    expect(handOf(scene([{}, FAR], { exits: [] }), 0).work).toBe('none');
    expect(handOf(scene([{}, FAR], {}), 0).work).toBe('none');
  });

  it('does not get at one behind a wall', () => {
    const made = setup([{}, FAR]);
    const wall = { centre: { x: 0.6, y: 1.5, z: 0 }, size: { x: 0.1, y: 3, z: 2 } };
    const sim = createSim({ ...made, world: new FakeWorld([...made.boxes, wall]) });

    expect(handOf(sim, 0).work).toBe('none');
  });
});

describe('leaving', () => {
  it('takes the seconds of the rules, is heard all the while and ends the run', () => {
    const sim = scene([{}, FAR]);

    const began = run(sim, 1, interact(0));
    expect([workOf(sim, 0), sim.characters[0]?.noise]).toEqual(['leave', 6]);
    const waited = run(sim, WORK - 1);
    expect(ends([...began, ...waited])).toEqual([]);
    expect(sim.characters[0]?.noise).toBe(6);

    expect(ends(run(sim, 1))).toEqual([
      [WORK + 1, 'left', 0],
      [WORK + 1, 'ended', 'adventurers'],
    ]);
  });

  it('is told where he stood', () => {
    const sim = scene([{}, FAR]);

    const events = run(sim, WORK + 1, interact(0));

    expect(of(events, 'left')).toEqual([
      { kind: 'left', character: 0, at: { x: 0, y: 0, z: 0 }, tick: WORK + 1 },
    ]);
  });

  it.each([
    ['a step', move(0, -1, 0)],
    ['a step along the grate', move(0, 0, 1)],
    ['the guard', guard(0)],
    ['a dodge', dodge(0)],
  ])('is broken off by %s', (_what, breaksOff) => {
    const sim = scene([{}, FAR]);
    run(sim, 10, interact(0));

    const events = run(sim, WORK, breaksOff);

    expect(ends(events)).toEqual([]);
    expect(workOf(sim, 0)).toBe('none');
  });

  it('is broken off by a blow that lands', () => {
    const sim = scene([{}, BESIDE]);
    run(sim, 1, interact(0));

    const events = run(sim, WORK + 30, use(1, STAB));

    expect(of(events, 'hit')).toHaveLength(1);
    expect(ends(events)).toEqual([]);
    expect(workOf(sim, 0)).toBe('none');
  });

  it('is broken off by a blow that gets through, though nothing staggers him', () => {
    const sim = scene([{}, BESIDE]);
    give(running(sim), RULED, running(sim).characters[0] ?? expect.fail(), 'hold-ground', 0);
    run(sim, 1, interact(0));

    const events = run(sim, WORK + 30, use(1, STAB));

    expect(of(events, 'hit')).toHaveLength(1);
    expect(of(events, 'staggered')).toEqual([]);
    expect(ends(events)).toEqual([]);
    expect(workOf(sim, 0)).toBe('none');
  });

  it.each([true, false])('is broken off by an arrow (he holds his ground: %s)', (held) => {
    const sim = scene([{}, archer(8)]);
    const him = running(sim).characters[0] ?? expect.fail();
    if (held) give(running(sim), RULED, him, 'hold-ground', 0);

    const events = run(sim, 1, interact(0), aim(1, 0, 0), use(1, SHOT));
    events.push(...run(sim, WORK + 30));

    expect(of(events, 'hit')).toHaveLength(1);
    if (held) expect(of(events, 'staggered')).toEqual([]);
    expect(ends(events)).toEqual([]);
    expect(workOf(sim, 0)).toBe('none');
  });

  it('is broken off by a fall', () => {
    const sim = scene([{}, FAR]);
    run(sim, 1, interact(0));
    const him = running(sim).characters[0] ?? expect.fail();
    him.position.y = 1;

    beginFall(running(sim), him, RULED, 0);

    expect(ends(run(sim, WORK + 60))).toEqual([]);
  });

  it('can be begun again after it was broken off', () => {
    const sim = scene([{}, FAR]);
    run(sim, 10, interact(0));
    run(sim, 1, guard(0));
    run(sim, 1, guard(0, false));

    // Longer than the work: a wish that comes as the guard goes down waits a little.
    const events = run(sim, WORK + 30, interact(0));

    expect(ends(events).map(([, kind]) => kind)).toEqual(['left', 'ended']);
  });
});

// The hand is done before anyone moves or strikes, so what comes on that very tick comes too late.
describe('what comes on the tick of leaving', () => {
  /** The tick on which he asks, so that he leaves on `ASKED + WORK`. */
  const ASKED = 1;
  /** A Stab begins to hurt so many ticks after it is asked for. */
  const WINDUP = 24;

  /** Plays to the end of the work, with the goblin's Stab landing `early` ticks before it. */
  function stabbed(early: number, warriorFirst: boolean, exits = true) {
    const sim = scene(warriorFirst ? [{}, BESIDE] : [BESIDE, {}], exits ? undefined : {});
    const [warrior, goblin] = warriorFirst ? [0, 1] : [1, 0];
    const events: (SimEvent & { tick: number })[] = [];
    events.push(...run(sim, ASKED, interact(warrior)));
    events.push(...run(sim, WORK - WINDUP - early - ASKED));
    events.push(...run(sim, WINDUP + early + 1 + ASKED, use(goblin, STAB)));
    return { sim, events, warrior };
  }

  it.each([true, false])('is aimed to land on it (the Warrior listed first: %s)', (first) => {
    // Without the exit the same blow lands on the very tick that the work would be done.
    const { events } = stabbed(0, first, false);

    expect(of(events, 'hit').map(({ tick }) => tick)).toEqual([ASKED + WORK]);
  });

  it.each([true, false])(
    'is no blow, for he is out before it (the Warrior listed first: %s)',
    (first) => {
      const { sim, events, warrior } = stabbed(0, first);

      expect(of(events, 'hit')).toEqual([]);
      expect(ends(events).map(([tick, kind]) => [tick, kind])).toEqual([
        [ASKED + WORK, 'left'],
        [ASKED + WORK, 'ended'],
      ]);
      expect(combat(sim, warrior).health).toBe(WARRIOR.health);
    },
  );

  it.each([true, false])(
    'is a blow a tick earlier, and holds him (the Warrior listed first: %s)',
    (first) => {
      const { events } = stabbed(1, first);

      expect(of(events, 'hit').map(({ tick }) => tick)).toEqual([ASKED + WORK - 1]);
      expect(ends(events)).toEqual([]);
    },
  );

  it.each([
    ['a step', move(0, -1, 0)],
    ['the guard', guard(0)],
    ['a dodge', dodge(0)],
  ])('is not held back by %s on that tick', (_what, command) => {
    const sim = scene([{}, FAR]);
    run(sim, ASKED, interact(0));
    run(sim, WORK - 1);

    const events = run(sim, 1, command);

    expect(ends(events).map(([, kind]) => kind)).toEqual(['left', 'ended']);
    expect(places(sim)[0]).toEqual({ x: 0, y: 0, z: 0 });
  });
});

describe('two hands at one exit', () => {
  const NEAR: Placed = { x: 0.5 };
  const FARTHER: Placed = { x: 1, z: 1.2, facing: 270 };

  it.each([
    ['first', [NEAR, FARTHER], 0],
    ['last', [FARTHER, NEAR], 1],
  ] as const)('the nearer leaves, listed %s', (_listed, characters, nearer) => {
    const sim = scene([...characters, FAR]);

    const events = run(sim, WORK + 1, interact(0), interact(1));

    expect(ends(events)).toEqual([
      [WORK + 1, 'left', nearer],
      [WORK + 1, 'ended', 'adventurers'],
    ]);
  });

  it.each([true, false])('two exits make one end, listed either way (%s)', (first) => {
    const other = grateAt(-5);
    // The one at the other stands 1.4 m from it, the one at the first 1 m.
    const characters = [{}, { x: -6.4 }];
    const sim = scene([...(first ? characters : [...characters].reverse()), FAR], {
      exits: [EXIT, other],
    });

    const events = run(sim, WORK + 1, interact(0), interact(1));

    expect(ends(events)).toEqual([
      [WORK + 1, 'left', first ? 0 : 1],
      [WORK + 1, 'ended', 'adventurers'],
    ]);
  });
});

describe('after one has left', () => {
  /** A Warrior who bleeds, with a goblin in the middle of its Stab as he leaves. */
  function gone(): Sim {
    const sim = scene([{}, BESIDE]);
    const him = running(sim).characters[0] ?? expect.fail();
    give(running(sim), RULED, him, 'bleeding', 1);
    run(sim, 1, interact(0));
    run(sim, WORK - 10);
    run(sim, 10, use(1, STAB));
    return sim;
  }

  it('everyone has let go of what he was at, and nothing lies on him', () => {
    const sim = gone();

    expect([combat(sim, 0).action, combat(sim, 1).action]).toEqual(['free', 'free']);
    expect(workOf(sim, 0)).toBe('none');
    expect(describeEffects(sim, 0)).toEqual([]);
  });

  it('only the tick is counted: nothing hurts, moves or is told', () => {
    const sim = gone();
    const { tick } = sim;
    const before = { places: places(sim), health: combat(sim, 0).health, hash: hashSim(sim) };

    const events = run(sim, 600, use(1, STAB), move(1, -1, 0), move(0, 1, 0), dodge(0));

    expect(sim.tick).toBe(tick + 600);
    expect(events).toEqual([]);
    expect(sim.events).toEqual([]);
    expect(sim.characters.map(({ noise }) => noise)).toEqual([0, 0]);
    // With its tick put back, the run is to the last bit as it was: not even a flame has flickered.
    running(sim).tick = tick;
    expect({ places: places(sim), health: combat(sim, 0).health, hash: hashSim(sim) }).toEqual(
      before,
    );
  });
});

describe('the end of a run with an exit', () => {
  /** A Warrior and a goblin with 1 health, whom one Stab-like blow of his fells. */
  const doomed: Placed = { ...BESIDE, stats: { ...GOBLIN, health: 1 } };
  const cleave: Command = { kind: 'use', character: 0, skill: 'cleave' };

  it('does not come with the death of the last enemy, and he can still leave', () => {
    const sim = scene([{}, doomed]);

    const fight = run(sim, 120, cleave);

    expect(of(fight, 'died')).toHaveLength(1);
    expect(ends(fight)).toEqual([]);
    expect(ends(run(sim, WORK + 1, interact(0))).map(([, kind]) => kind)).toEqual([
      'left',
      'ended',
    ]);
  });

  it('leaves a run without an exit to end by that death', () => {
    const fight = run(scene([{}, doomed], {}), 120, cleave);

    expect(ends(fight).map(([, kind, winner]) => [kind, winner])).toEqual([
      ['ended', 'adventurers'],
    ]);
  });

  it('comes with his death, with the other side as the winner', () => {
    const sim = scene([{ stats: { ...WARRIOR, health: 1 } }, BESIDE, FAR]);

    const events = run(sim, 120, use(1, STAB));

    expect(ends(events).map(([, kind, winner]) => [kind, winner])).toEqual([
      ['ended', 'greenskins'],
    ]);
  });

  it('comes with his death after that of every enemy too, with nobody as the winner', () => {
    const sim = scene([{ stats: { ...WARRIOR, health: 1 } }, doomed]);
    run(sim, 120, cleave);
    const him = running(sim).characters[0] ?? expect.fail();
    give(running(sim), RULED, him, 'bleeding', 1);

    const events = run(sim, 120);

    expect(ends(events).map(([, kind, winner]) => [kind, winner])).toEqual([['ended', null]]);
  });

  it.each([
    ['with an exit, a fall still harms him', true, 30],
    ['without one, nothing that is no blow does', false, 0],
  ])('after the last enemy has died, %s', (_what, exits, taken) => {
    const sim = scene([{}, doomed], exits ? undefined : {});
    run(sim, 120, cleave);
    const him = running(sim).characters[0] ?? expect.fail();
    him.position.y = 3;
    beginFall(running(sim), him, RULED, 0);

    run(sim, 120);

    expect(combat(sim, 0).health).toBe(WARRIOR.health - taken);
  });

  it.each([
    ['with an exit, bleeding still harms him', true, true],
    ['without one, it does not', false, false],
  ])('after the last enemy has died, %s', (_what, exits, harms) => {
    const sim = scene([{}, doomed], exits ? undefined : {});
    run(sim, 120, cleave);
    const him = running(sim).characters[0] ?? expect.fail();
    give(running(sim), RULED, him, 'bleeding', 1);

    run(sim, 120);

    expect(combat(sim, 0).health < WARRIOR.health).toBe(harms);
  });
});

describe('a run with an exit, as data', () => {
  it('needs the rules of leaving', () => {
    const combatRules: SimRules['combat'] = { ...RULES.combat };
    delete combatRules.exit;
    const rules = { ...RULES, combat: combatRules };
    const made = (options?: Options) => ({
      ...setup([{}, FAR], options),
      rules,
      world: new FakeWorld([FLOOR]),
    });

    expect(() => createSim(made())).toThrow(/exit/);
    // One without an exit needs none.
    expect(() => createSim(made({}))).not.toThrow();
  });

  it('keeps its hash without one as it was, and counts who left', () => {
    const none = scene([{}, FAR], {});
    const empty = scene([{}, FAR], { exits: [] });
    const one = scene([{}, FAR]);

    expect(hashSim(empty)).toBe(hashSim(none));
    expect(hashSim(one)).not.toBe(hashSim(none));
    const left = scene([{}, FAR]);
    (running(left).exits ?? expect.fail()).left = 0;
    expect(hashSim(left)).not.toBe(hashSim(one));
  });

  it('is replayed as it was run', () => {
    const made = setup([{}, BESIDE]);
    const sim = createSim({ ...made, world: new FakeWorld(made.boxes) });
    const recorder = createRecorder('hall', made);
    for (let tick = 0; tick < WORK + 90; tick++) {
      const commands = tick === 0 ? [interact(0)] : [];
      step(sim, commands);
      recorder.note(sim, commands);
    }

    const file = recorder.file(sim);
    const again = replay(file, new FakeWorld(made.boxes));

    expect(running(again.sim).exits?.left).toBe(0);
    expect(again.differsAt).toBeNull();
  });
});
