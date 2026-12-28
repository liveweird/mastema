// The treasure of a run and the hand that takes it (docs/design/combat.md#the-free-hand).
import type { RoomExit, RoomTreasure } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  type CharacterSpawn,
  createRecorder,
  createSim,
  describeCombat,
  handOf,
  hashSim,
  replay,
  type Setup,
  type Sim,
  type SimEvent,
  treasureOf,
  workOf,
  worthOf,
} from '../../src';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box } from '../../src/world-query';
import { source } from '../fixtures';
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
} from './fixtures';

/** The ticks of taking, by `RULES`: the 0.6 s of picking a thing up. */
const WORK = 36;
/** The ticks of leaving, by `RULES`. */
const LEAVING = 120;

const FLOOR = slab(-10, 10, -10, 10, 0);
/** A metre ahead of a Warrior at the origin, who faces +x. */
const RELIQUARY: RoomTreasure = { position: { x: 1, y: 0, z: 0 }, worth: 250 };
/** One far off, who is in nobody's way. */
const FAR: Placed = { stats: GOBLIN, x: 8, z: 8, facing: 180 };
/** A goblin within the reach of its Stab of the Warrior, ahead of him and a little aside. */
const BESIDE: Placed = { stats: GOBLIN, x: 1.2, z: 0.6, facing: 210 };

interface Options {
  readonly treasures?: readonly RoomTreasure[] | undefined;
  readonly exits?: readonly RoomExit[];
  readonly boxes?: readonly Box[];
  /** Whether the first of them carries a lit torch. */
  readonly carries?: boolean;
}

function setup(
  characters: readonly Placed[],
  { boxes = [FLOOR], exits, carries = false, ...rest }: Options = {},
): Setup {
  const treasures = 'treasures' in rest ? rest.treasures : [RELIQUARY];
  return {
    seed: 1,
    boxes,
    lights: carries
      ? [{ source: source(), position: { x: 0, y: 1.5, z: 0 }, lit: true, carriedBy: 0 }]
      : [],
    rules: RULES,
    characters: characters.map((each): CharacterSpawn => placed(each)),
    ...(treasures && { treasures }),
    ...(exits && { exits }),
  };
}

function scene(characters: readonly Placed[], options?: Options): Sim {
  const made = setup(characters, options);
  return createSim({ ...made, world: new FakeWorld(made.boxes) });
}

const interact = (character: number) => ({ kind: 'interact', character }) as const;
const places = (sim: Sim) => sim.characters.map(({ position }) => ({ ...position }));

type Told = readonly (SimEvent & { tick: number })[];
/** Who took what, each with its tick. */
const takes = (events: Told): (string | number)[][] =>
  events.flatMap((event) =>
    event.kind === 'took' ? [[event.tick, event.character, event.item]] : [],
  );
const of = (events: Told, kind: SimEvent['kind']) => events.filter((event) => event.kind === kind);

describe('the hand at a treasure', () => {
  it('finds it for one whom no brain commands, whatever his side', () => {
    expect(handOf(scene([{}, FAR]), 0)).toEqual({ work: 'treasure', thing: 0 });
    expect(handOf(scene([{ stats: GOBLIN }, FAR]), 0).work).toBe('treasure');
  });

  it.each([
    ['one that a brain commands', [{ control: 'brain' }, FAR]],
    ['one out of its reach', [{ x: -0.6 }, FAR]],
  ] as const)('finds nothing for %s', (_who, characters) => {
    const sim = scene(characters);

    expect(handOf(sim, 0).work).toBe('none');
    const events = run(sim, WORK + 2, interact(0));
    expect(of(events, 'refused')).toHaveLength(1);
    expect(takes(events)).toEqual([]);
    expect(treasureOf(sim, 0)).toBe(-1);
  });

  // A cursor that rests on a reliquary lies on the floor behind it: behind his back, for one who
  // stands close by on the far side.
  it.each([
    [0, 90],
    [0, 180],
    [-0.4, 180],
    [0, 270],
  ])('finds it whichever way he faces (x %d, facing %d)', (x, facing) => {
    expect(handOf(scene([{ x, facing }, FAR]), 0).work).toBe('treasure');
  });

  it('gives way to what lies nearer to the aim, though it needs no facing', () => {
    // A torch thrown ahead of him, the reliquary behind his back.
    const sim = scene([{ x: 1.8 }, FAR], { carries: true });
    run(sim, 1, aim(0, 2.8, 0), { kind: 'throw', character: 0 });
    run(sim, 90);
    const lying = sim.lights[0]?.position;
    expect(lying?.x).toBeGreaterThan(2.3);

    run(sim, 1, aim(0, lying?.x ?? 0, lying?.z ?? 0));
    expect(handOf(sim, 0).work).toBe('torch');
    run(sim, 1, aim(0, 1, 0));
    expect(handOf(sim, 0).work).toBe('treasure');
  });

  it('does not get at one behind a wall', () => {
    const wall = { centre: { x: 0.6, y: 1.5, z: 0 }, size: { x: 0.1, y: 3, z: 2 } };
    const sim = scene([{}, FAR], { boxes: [FLOOR, wall] });

    expect(handOf(sim, 0).work).toBe('none');
  });

  // Its place is on the top of its floor, where a line from the eyes would end in the stone, if the
  // top of the box came out a rounding error higher than the place.
  it.each([0, 3, 6])('gets at one on a floor %s m up, whatever the rounding', (height) => {
    const floor = slab(-10, 10, -10, 10, height + 1e-12);
    const made = setup([{}, FAR], {
      boxes: [floor],
      treasures: [{ ...RELIQUARY, position: { x: 1, y: height, z: 0 } }],
    });
    const characters = made.characters.map((spawn) => ({
      ...spawn,
      position: { ...spawn.position, y: height },
    }));
    const sim = createSim({ ...made, characters, world: new FakeWorld(made.boxes) });

    expect(handOf(sim, 0).work).toBe('treasure');
  });

  it('finds nothing in a run without a treasure', () => {
    expect(handOf(scene([{}, FAR], { treasures: [] }), 0).work).toBe('none');
    expect(handOf(scene([{}, FAR], { treasures: undefined }), 0).work).toBe('none');
    expect(treasureOf(scene([{}, FAR], { treasures: [] }), 0)).toBeNull();
    expect(treasureOf(scene([{}, FAR]), 1)).toBeNull();
  });
});

describe('taking a treasure', () => {
  it('takes as long as picking a thing up, is heard by nobody and is told', () => {
    const sim = scene([{}, FAR]);

    const began = run(sim, 1, interact(0));
    expect([workOf(sim, 0), sim.characters[0]?.noise]).toEqual(['treasure', 0]);
    const waited = run(sim, WORK - 1);
    expect(takes([...began, ...waited])).toEqual([]);
    expect(treasureOf(sim, 0)).toBe(-1);

    const events = run(sim, 1);

    expect(events.filter(({ kind }) => kind === 'took')).toEqual([
      { kind: 'took', character: 0, item: 'treasure', at: { x: 0, y: 0, z: 0 }, tick: WORK + 1 },
    ]);
    expect(treasureOf(sim, 0)).toBe(0);
  });

  it('leaves nothing for a hand, his own or another', () => {
    const sim = scene([{}, { x: 1, z: 1, facing: 270 }, FAR]);
    run(sim, WORK + 1, interact(0));

    expect([handOf(sim, 0).work, handOf(sim, 1).work]).toEqual(['none', 'none']);
    const events = run(sim, WORK + 2, interact(1));
    expect(takes(events)).toEqual([]);
    expect(treasureOf(sim, 0)).toBe(0);
  });

  // As any picking up: only a dodge or a blow takes so short a work away.
  it.each([
    ['a step', move(0, -1, 0)],
    ['the guard', guard(0)],
  ])('is not broken off by %s', (_what, command) => {
    const sim = scene([{}, FAR]);
    run(sim, 10, interact(0));

    expect(takes(run(sim, WORK, command))).toHaveLength(1);
  });

  it.each([
    ['a dodge', [{}, FAR], dodge(0)],
    ['a blow that lands', [{}, BESIDE], use(1, STAB)],
  ] as const)('is broken off by %s', (_what, characters, command) => {
    const sim = scene(characters);
    run(sim, 1, interact(0));

    const events = run(sim, WORK + 30, command);

    expect(takes(events)).toEqual([]);
    expect(treasureOf(sim, 0)).toBe(-1);
  });

  it('can be done by one who fights on the same ground, and takes no health and no energy', () => {
    const sim = scene([{}, FAR]);
    const before = describeCombat(sim, 0);

    run(sim, WORK + 1, interact(0));

    const after = describeCombat(sim, 0);
    expect([after.health, after.energy]).toEqual([before.health, before.energy]);
    expect(places(sim)[0]).toEqual({ x: 0, y: 0, z: 0 });
  });
});

describe('two hands at one treasure', () => {
  const NEAR: Placed = { x: 0.5 };
  const FARTHER: Placed = { x: 1, z: 1.2, facing: 270 };

  it.each([
    ['first', [NEAR, FARTHER], 0],
    ['last', [FARTHER, NEAR], 1],
  ] as const)('the nearer takes it, listed %s', (_listed, characters, nearer) => {
    const sim = scene([...characters, FAR]);

    const events = run(sim, WORK + 1, interact(0), interact(1));

    expect(takes(events)).toEqual([[WORK + 1, nearer, 'treasure']]);
    expect(treasureOf(sim, 0)).toBe(nearer);
  });

  it.each([true, false])(
    'one who began later gets nothing, though his hand was at it (listed first: %s)',
    (first) => {
      const sim = scene([...(first ? [NEAR, FARTHER] : [FARTHER, NEAR]), FAR]);
      const [early, late] = first ? [1, 0] : [0, 1];
      const events: (SimEvent & { tick: number })[] = [];
      events.push(...run(sim, 5, interact(early)));
      events.push(...run(sim, WORK + 10, interact(late)));

      expect(takes(events)).toEqual([[WORK + 1, early, 'treasure']]);
      expect(treasureOf(sim, 0)).toBe(early);
    },
  );

  it('two at two of them both have theirs', () => {
    const other: RoomTreasure = { position: { x: -5, y: 0, z: 0 }, worth: 100 };
    const sim = scene([{}, { x: -6 }, FAR], { treasures: [RELIQUARY, other] });

    const events = run(sim, WORK + 1, interact(0), interact(1));

    expect(takes(events)).toEqual([
      [WORK + 1, 0, 'treasure'],
      [WORK + 1, 1, 'treasure'],
    ]);
    expect([treasureOf(sim, 0), treasureOf(sim, 1)]).toEqual([0, 1]);
  });
});

describe('a treasure and leaving', () => {
  /** A way out behind him, and another to take the reliquary. */
  const EXIT: RoomExit = {
    centre: { x: -4, y: 1, z: 0 },
    size: { x: 0.1, y: 2, z: 1 },
    side: 'adventurers',
  };
  const LEAVER: Placed = { x: -5 };

  /** The leaver asks first, and the taker `late` ticks before the leaving is done. */
  function both(late: number, takerFirst: boolean): { sim: Sim; events: Told; taker: number } {
    const sim = scene(takerFirst ? [{}, LEAVER, FAR] : [LEAVER, {}, FAR], { exits: [EXIT] });
    const [taker, leaver] = takerFirst ? [0, 1] : [1, 0];
    const events: (SimEvent & { tick: number })[] = [];
    events.push(...run(sim, 1, interact(leaver)));
    events.push(...run(sim, LEAVING - late - 1));
    events.push(...run(sim, late + WORK + 5, interact(taker)));
    return { sim, events, taker };
  }

  it.each([true, false])(
    'after one has left nothing is taken (the taker listed first: %s)',
    (first) => {
      const { sim, events } = both(WORK - 1, first);

      expect(of(events, 'left')).toHaveLength(1);
      expect(takes(events)).toEqual([]);
      expect(treasureOf(sim, 0)).toBe(-1);
    },
  );

  it.each([true, false])(
    'what is done on the tick of leaving is done (the taker listed first: %s)',
    (first) => {
      const { sim, events, taker } = both(WORK, first);

      expect(of(events, 'left').map(({ tick }) => tick)).toEqual([LEAVING + 1]);
      expect(takes(events)).toEqual([[LEAVING + 1, taker, 'treasure']]);
      expect(treasureOf(sim, 0)).toBe(taker);
    },
  );
});

describe('a torch thrown onto a reliquary', () => {
  /** He throws his torch at its place, and the run goes on until it lies there. */
  function thrown(): Sim {
    const sim = scene([{}, FAR], { carries: true });
    run(sim, 1, aim(0, 1, 0), { kind: 'throw', character: 0 });
    run(sim, 90);
    const lying = sim.lights[0]?.position;
    expect([lying?.x, lying?.z].map((each) => Math.round((each ?? 0) * 100))).toEqual([100, 0]);
    return sim;
  }

  it('hides neither for good: one is taken and then the other', () => {
    const sim = thrown();

    // Both are at the point that he aims at: the lower one first.
    expect(handOf(sim, 0).work).toBe('treasure');
    run(sim, WORK + 1, interact(0));
    expect(handOf(sim, 0)).toEqual({ work: 'torch', thing: 0 });
    run(sim, WORK + 1, interact(0));
    expect([treasureOf(sim, 0), sim.lights[0]?.carriedBy]).toEqual([0, 0]);
  });

  it.each([
    ['nearer to the torch', 0.8, 'torch', 'treasure'],
    ['nearer to the reliquary', 1.2, 'treasure', 'torch'],
  ] as const)('beside one, the aim %s takes that first', (_what, x, first, second) => {
    const sim = scene([{}, FAR], { carries: true });
    // It lands a little short of the reliquary.
    run(sim, 1, aim(0, 0.8, 0), { kind: 'throw', character: 0 });
    run(sim, 90);
    run(sim, 1, aim(0, x, 0));

    expect(handOf(sim, 0).work).toBe(first);
    run(sim, WORK + 1, interact(0));
    expect(handOf(sim, 0).work).toBe(second);
  });
});

describe('the hash of a run with treasure', () => {
  it('is that of a run without any where there is none, to the last bit', () => {
    const without = scene([{}, FAR], { treasures: undefined });
    const empty = scene([{}, FAR], { treasures: [] });
    run(without, 30);
    run(empty, 30);

    expect(hashSim(empty)).toBe(hashSim(without));
  });

  it('says whether it has been taken', () => {
    const [sim, other] = [scene([{}, FAR]), scene([{}, FAR])];
    expect(hashSim(sim)).toBe(hashSim(other));

    (sim as unknown as { treasures: { takenBy: number[] } }).treasures.takenBy[0] = 0;

    expect(hashSim(sim)).not.toBe(hashSim(other));
  });

  it('comes out the same when a recording that takes one is replayed', () => {
    const made = setup([{}, FAR]);
    const sim = createSim({ ...made, world: new FakeWorld(made.boxes) });
    const recorder = createRecorder('test', made);
    for (let tick = 0; tick < 90; tick += 1) {
      const given = tick === 0 ? [interact(0)] : [];
      run(sim, 1, ...given);
      recorder.note(sim, given);
    }
    expect(treasureOf(sim, 0)).toBe(0);
    const file = recorder.file(sim);

    const again = replay(file, new FakeWorld(made.boxes));

    expect(again.differsAt).toBeNull();
    expect(treasureOf(again.sim, 0)).toBe(0);
    expect(file.setup.treasures).toEqual([RELIQUARY]);
  });
});

describe('the worth of a treasure', () => {
  const OTHER: RoomTreasure = { position: { x: -5, y: 0, z: 0 }, worth: 100 };

  it('is told of each, and null where there is no such one', () => {
    const sim = scene([{}, FAR], { treasures: [RELIQUARY, OTHER] });

    expect([0, 1, 2, -1].map((treasure) => worthOf(sim, treasure))).toEqual([250, 100, null, null]);
    expect(worthOf(scene([{}, FAR], { treasures: [] }), 0)).toBeNull();
    expect(worthOf(scene([{}, FAR], { treasures: undefined }), 0)).toBeNull();
  });

  it('runs nothing: two that differ in it alone have the same hash all the way', () => {
    const [rich, poor] = [250, 100].map((worth) =>
      scene([{}, FAR], { treasures: [{ ...RELIQUARY, worth }] }),
    ) as [Sim, Sim];

    for (let tick = 0; tick < WORK + 10; tick += 1) {
      const given = tick === 0 ? [interact(0)] : [];
      run(rich, 1, ...given);
      run(poor, 1, ...given);
      expect(hashSim(poor)).toBe(hashSim(rich));
    }
    expect([treasureOf(rich, 0), treasureOf(poor, 0)]).toEqual([0, 0]);
  });
});
