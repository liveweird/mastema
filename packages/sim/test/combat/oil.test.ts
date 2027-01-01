// The flask of oil (docs/design/combat.md#oil): it is thrown as a torch is, breaks where it comes
// down and leaves a pool, which is a thing that burns (docs/design/light.md#things-that-burn).
import type { Character, RoomDoorway } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  createRecorder,
  createSim,
  describeCombat,
  describeSenses,
  doorOf,
  flaskOf,
  handOf,
  hashSim,
  hasLitArrow,
  replay,
  type Sim,
  step,
  webOf,
} from '../../src';
import { layPool, spill as lay } from '../../src/burnables';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box } from '../../src/world-query';
import { between, RUNS, source } from '../fixtures';
import {
  ARCHERY_BY_FIRE,
  AWAY,
  bowman,
  DRAW,
  light,
  LIGHTING,
  range,
  type Range,
} from '../projectiles/lit';
import { SHOT } from '../projectiles/fixtures';
import { hashByBytes } from '../reference/hash-by-bytes';
import { block } from '../walks';
import {
  barrel,
  boxOf,
  DOOR,
  doorThing,
  FAR,
  FLOOR,
  kindle,
  pyre,
  scene as fireScene,
  scorched,
  SNUFF,
  stageOf,
} from './fire';
import {
  aim,
  CLEAVE,
  GOBLIN,
  guard,
  move,
  ofKind,
  type Placed,
  run,
  use,
  WARRIOR,
} from './fixtures';
import {
  BURNS_FOR,
  FLASK,
  flasks,
  flasksOf,
  FLIES,
  OIL_WARMS,
  oiled,
  OILED,
  oilSetup,
  pool,
  thing,
  toss,
  tossAt,
} from './oil';

/** A Warrior at the origin who faces +x and carries flasks. */
const thrower = (count = 1, rest: Placed = {}): Placed => ({ carries: flasks(count), ...rest });
/** One of the other side, who takes little harm. */
const goblin = (x: number, z = 0, rest: Placed = {}): Placed => ({
  stats: { ...GOBLIN, health: 1000 },
  x,
  z,
  facing: 180,
  ...rest,
});
const interact = (character: number) => ({ kind: 'interact' as const, character });
const toTorch = (character: number) => ({ kind: 'throw' as const, character });

/** The tick after the landing of a flask that was thrown on the first. */
const LANDS = 1 + FLIES;

/** Runs until the tick `tick`. */
const to = (sim: Sim, tick: number): void => {
  while (sim.tick < tick) step(sim);
};

/** Throws a flask of the first to (x, z) and runs until it has broken. */
function spill(sim: Sim, x: number, z = 0): Sim {
  run(sim, 1 + FLIES, ...tossAt(x, z));
  return sim;
}

const wall = (x: number, top = 3): Box => ({
  centre: { x, y: top / 2, z: 0 },
  size: { x: 0.2, y: top, z: 8 },
});
const doorway = (x: number, top = 3, door: RoomDoorway['door'] = 'shut'): RoomDoorway => ({
  centre: { x, y: top / 2, z: 0 },
  size: { x: 0.2, y: top, z: 2 },
  between: [0, 1],
  door,
});

describe('a flask of oil that is thrown', () => {
  it('is spent as it leaves the hand, is told, and breaks 42 ticks later at the aim', () => {
    const sim = oiled([thrower(2), FAR]);

    const first = run(sim, 1, ...tossAt(5));

    expect(ofKind(first, 'threw')).toEqual([
      { kind: 'threw', character: 0, item: FLASK.id, at: { x: 0, y: 0, z: 0 }, tick: 1 },
    ]);
    expect(flasksOf(sim)).toBe(1);
    expect(stageOf(sim)).toBe('away');

    const spilt = ofKind(run(sim, 60), 'spilt');

    expect(spilt).toEqual([expect.objectContaining({ character: 0, thing: 0, noise: 8 })]);
    expect(spilt[0]?.tick).toBe(LANDS);
    expect(spilt[0]?.at.x).toBeCloseTo(5);
    expect(spilt[0]?.at.y).toBeCloseTo(0);
    expect(thing(sim)).toMatchObject({
      kind: 'oil',
      stage: 'whole',
      since: LANDS,
      fuel: BURNS_FOR,
    });
    expect(thing(sim).flame.x).toBeCloseTo(5);
    expect(thing(sim).flame.y).toBeCloseTo(1.1);
  });

  it('is asked of by the picture from the hand to where it lies', () => {
    const sim = oiled([thrower(), FAR]);
    expect(flaskOf(sim, 0)).toBeNull();
    run(sim, 1, ...tossAt(5));
    const first = { ...flaskOf(sim, 0)?.position };
    to(sim, 20);
    const later = flaskOf(sim, 0);

    expect(later).toMatchObject({ item: FLASK.id, flying: true, thing: -1 });
    expect(later?.position.x).toBeGreaterThan(first.x ?? 0);
    to(sim, LANDS);
    expect(flaskOf(sim, 0)).toMatchObject({ flying: false, thing: 0 });
    expect(flaskOf(sim, 0)?.position.x).toBeCloseTo(5);
    expect(flaskOf(sim, 1)).toBeNull();
  });

  it('flies where a torch would, and over whoever stands in the way', () => {
    for (const [x, z] of [
      [5, 2],
      [30, 0],
      [-3, -4],
    ] as const) {
      const torched = oiled([{}, FAR], { torches: ['lit'] });
      run(torched, 70, aim(0, x, z), toTorch(0));
      const lies = torched.lights[0]?.position ?? { x: 0, y: 0, z: 0 };

      const sim = spill(oiled([thrower(), goblin(x / 2, z / 2)]), x, z);

      expect(thing(sim).flame.x).toBeCloseTo(lies.x, 9);
      expect(thing(sim).flame.z).toBeCloseTo(lies.z, 9);
    }
  });

  it('stops 5 cm before what is solid, and goes straight down', () => {
    const sim = spill(oiled([thrower(), FAR], { boxes: [FLOOR, wall(3)] }), 8);

    expect(thing(sim).flame.x).toBeCloseTo(2.85);
    expect(thing(sim).flame.y).toBeCloseTo(1.1);
  });

  it('flies straight ahead as far as it can without an aim', () => {
    const sim = oiled([thrower(), FAR]);
    run(sim, LANDS, toss());

    // From the hand, which is a little ahead of him.
    expect(thing(sim).flame.x).toBeGreaterThan(10);
    expect(thing(sim).flame.x).toBeLessThan(10.6);
  });

  it('is refused without one, and to one whom a brain commands', () => {
    const none = oiled([{}, thrower(1, { x: -3 }), FAR]);
    expect(ofKind(run(none, 1, toss()), 'refused')).toMatchObject([
      { skill: FLASK.id, reason: 'supplies' },
    ]);

    const commanded = oiled([thrower(1, { control: 'brain', everySeconds: 60 }), FAR]);
    expect(ofKind(run(commanded, 1, toss()), 'refused')).toMatchObject([
      { skill: FLASK.id, reason: 'unknown' },
    ]);
    expect(flasksOf(commanded)).toBe(1);
  });

  it('waits for an action to end, if that is soon, as a drink does', () => {
    // A Cleave is 57 ticks, and what is asked waits for 12 at most.
    for (const [after, thrown] of [
      [50, true],
      [20, false],
    ] as const) {
      const sim = oiled([thrower(), FAR]);
      run(sim, after, use(0, CLEAVE));

      const events = run(sim, 1, toss());

      expect(ofKind(events, 'threw')).toEqual([]);
      expect(flasksOf(sim)).toBe(1);
      const later = run(sim, 40);
      expect(ofKind(later, 'threw').length, `asked after ${String(after)} ticks`).toBe(
        thrown ? 1 : 0,
      );
      expect(ofKind([...events, ...later], 'refused')).toEqual([]);
    }
  });

  it('leaves the torch in the hand, and lowers the guard', () => {
    const sim = oiled([thrower(), FAR], { torches: ['lit'] });
    run(sim, 2, toss());
    expect(sim.lights[0]?.carriedBy).toBe(0);

    const held = oiled([thrower(), FAR]);
    run(held, 30, guard(0));
    const { armedAt } = describeCombat(held, 0).guard;

    run(held, 1, toss());

    // It was down for no time at all, and yet no raise opens a window right away.
    expect(describeCombat(held, 0).guard.armedAt).toBeGreaterThan(Math.max(armedAt, 31));
  });

  it('is heard where it breaks, and not 9 m from there', () => {
    // A goblin's hearing is 1.3, so the 8 m of the flask are 10.4 m to it: one by the ears of 1.
    const blind = { cone: 0, lit: 0, dark: 0, around: 0, flame: 0, readsLate: 0 };
    const ears: Character = { ...GOBLIN, hearing: 1, sight: blind };
    for (const [far, heard] of [
      [7, true],
      [9, false],
    ] as const) {
      const sim = oiled([thrower(), { stats: ears, x: 9, z: far, facing: 180 }], {
        rules: { ...OILED, senses: { ...OILED.senses, sneakerAround: 0 } },
      });
      spill(sim, 9);

      expect(describeSenses(sim, 1).others[0]?.sense === 'hearing', `at ${String(far)} m`).toBe(
        heard,
      );
    }
  });
});

describe('dark oil', () => {
  it('lies for the rest of the run, and does nothing', () => {
    const sim = spill(oiled([thrower(), goblin(5)]), 5);

    const events = run(sim, 1200);

    expect(stageOf(sim)).toBe('whole');
    expect(events.filter(({ kind }) => kind === 'afflicted' || kind === 'hurt')).toEqual([]);
    expect(sim.lights.some(({ lit }) => lit)).toBe(false);
  });

  it('burns from the tick on which it lands when he threw it with a lit torch, as his doing', () => {
    const sim = oiled([thrower(), FAR], { torches: ['lit'] });
    run(sim, LANDS, ...tossAt(5));

    expect(thing(sim)).toMatchObject({ stage: 'burning', since: LANDS, fuel: BURNS_FOR });
    expect((sim as RunningSim).burnables?.by[0]).toBe(0);

    const dark = oiled([thrower(), FAR], { torches: ['unlit'] });
    expect(stageOf(spill(dark, 5))).toBe('whole');
  });

  it('is set alight by a hand with a lit torch, in 1 s and heard 4 m', () => {
    // The flask of the second, thrown to the feet of the first.
    const sim = oiled([{}, thrower(1, { x: -4 }), FAR], { torches: ['lit'] });
    run(sim, LANDS, aim(1, 1.2, 0), toss(1), aim(0, 1.2, 0));

    const events = run(sim, 61, interact(0));

    expect(ofKind(events, 'ignited')).toMatchObject([{ character: 0, thing: 0, noise: 4 }]);
    expect(stageOf(sim)).toBe('burning');
  });

  it.each([
    [0.9, 'burning'],
    [1.1, 'whole'],
  ] as const)('is set alight by a torch that comes down %d m from its middle: %s', (off, stage) => {
    const sim = oiled([thrower(), { z: 3 }, FAR], { torches: [null, 'lit'] });
    spill(sim, 5);

    run(sim, LANDS, aim(1, 5 + off, 0), toTorch(1));

    expect(stageOf(sim)).toBe(stage);
    expect((sim as RunningSim).burnables?.by[0]).toBe(stage === 'burning' ? 1 : -1);
  });

  it('is set alight by a torch that lay there as it landed', () => {
    const sim = oiled([thrower(), { z: 3 }, FAR], { torches: [null, 'lit'] });
    run(sim, LANDS, aim(1, 5.9, 0), toTorch(1));

    spill(sim, 5);

    expect(thing(sim).stage).toBe('burning');
    expect((sim as RunningSim).burnables?.by[0]).toBe(1);
  });

  it('is not set alight by a torch that lay 1.1 m off as it landed', () => {
    const sim = oiled([thrower(), { z: 3 }, FAR], { torches: [null, 'lit'] });
    run(sim, LANDS, aim(1, 6.1, 0), toTorch(1));
    expect(sim.lights[0]?.position.x).toBeCloseTo(6.1);

    spill(sim, 5);

    expect(stageOf(sim)).toBe('whole');
  });

  it('is not set alight by a torch in a hand, beside where it lands or carried past', () => {
    // Held so low that it is at the height of the oil: only that it is held keeps it off.
    const stats = { ...GOBLIN, carry: { forward: 0.2, left: 0.2, height: 0.2 } };
    const sim = oiled([thrower(), { stats, x: 5, z: 0.9 }, FAR], { torches: [null, 'lit'] });
    spill(sim, 5);
    expect(sim.lights[0]?.position.y).toBeCloseTo(0.2);
    expect(stageOf(sim)).toBe('whole');

    run(sim, 300, move(1, 0, -1));

    expect(sim.characters[1]?.position.z).toBeLessThan(-1);
    expect(stageOf(sim)).toBe('whole');
  });

  it.each([
    [5.9, 5.5, 2],
    [5.5, 5.9, 1],
  ])(
    'is the doing of whoever had the nearer of two torches that lie there (%d and %d)',
    (first, second, by) => {
      const sim = oiled([thrower(), { z: 3 }, { z: -3 }], { torches: [null, 'lit', 'lit'] });
      run(sim, LANDS, aim(1, first, 0), toTorch(1), aim(2, second, 0), toTorch(2));

      spill(sim, 5);

      expect((sim as RunningSim).burnables?.by[0]).toBe(by);
    },
  );

  /** A range with a pool, and with burning arrows laid by hand: each where, and whose. */
  function littered(
    arrows: readonly (readonly [x: number, by: number])[],
    options: Range = {},
  ): Sim {
    // The two after him are there for an arrow to be theirs.
    const others = [AWAY, { ...AWAY, x: -27 }];
    const sim = range([bowman(0, 0, { carries: flasks(1) }), ...others], {
      rules: { ...ARCHERY_BY_FIRE, items: OILED.items ?? {} },
      burnables: [pool()],
      ...options,
    });
    const { arrows: all, flames, tick } = sim as RunningSim;
    arrows.forEach(([x, by], place) => {
      Object.assign(all[place] ?? {}, { state: 'broken', position: { x, y: 0, z: 0 } });
      Object.assign(flames?.arrows.until ?? [], { [place]: tick + 300 });
      Object.assign(flames?.arrows.by ?? [], { [place]: by });
    });
    return sim;
  }

  it.each([
    { first: [9, 1], second: [8.5, 2] },
    { first: [8.5, 2], second: [9, 1] },
  ] as const)(
    'is the doing of the archer of the nearer of two arrows, whichever is listed first',
    ({ first, second }) => {
      const sim = littered([first, second]);

      run(sim, LANDS, ...tossAt(8));

      expect((sim as RunningSim).burnables?.by[0]).toBe(2);
    },
  );

  it('is lit by a torch that lies there before an arrow that is nearer', () => {
    const torch = { source: source(), position: { x: 8.9, y: 0.3, z: 0 }, lit: true };
    const sim = littered([[8.2, 2]], { lights: [torch] });
    Object.assign(sim.lights[0] ?? {}, { lastCarrier: 1 });

    run(sim, LANDS, ...tossAt(8));

    expect((sim as RunningSim).burnables?.by[0]).toBe(1);
  });

  it('is set alight by a burning arrow that is loosed at it from 8 m', () => {
    const sim = range([bowman(0, 0, { carries: flasks(1) }), AWAY], {
      rules: { ...ARCHERY_BY_FIRE, items: OILED.items ?? {} },
      burnables: [pool()],
    });
    run(sim, FLIES + 1, ...tossAt(8));
    expect(stageOf(sim)).toBe('whole');
    light(sim);

    run(sim, DRAW + 60, aim(0, 8, 0), use(0, SHOT));

    expect(stageOf(sim)).toBe('burning');
    expect((sim as RunningSim).burnables?.by[0]).toBe(0);
  });

  it.each([
    [1.2, 'burning'],
    [1.3, 'whole'],
  ] as const)('lands %d m from an arrow that burns where it came to rest: %s', (off, stage) => {
    const sim = range([bowman(0, 0, { carries: flasks(1) }), AWAY], {
      rules: { ...ARCHERY_BY_FIRE, items: OILED.items ?? {} },
      burnables: [pool()],
    });
    // Laid there by hand: a shot at nothing flies level, over the floor.
    const { arrows, flames, tick } = sim as RunningSim;
    Object.assign(arrows[0] ?? {}, { state: 'broken', position: { x: 8 + off, y: 0, z: 0 } });
    Object.assign(flames?.arrows.until ?? [], { 0: tick + 300 });
    Object.assign(flames?.arrows.by ?? [], { 0: 1 });

    run(sim, LANDS, ...tossAt(8));

    expect(stageOf(sim)).toBe(stage);
    expect((sim as RunningSim).burnables?.by[0]).toBe(stage === 'burning' ? 1 : -1);
  });

  it('is set alight by heat, after 0.5 s within 1.5 m of a thing that burns', () => {
    for (const [x, caught] of [
      [6.4, true],
      [6.6, false],
    ] as const) {
      const sim = oiled([thrower(), FAR], { burnables: [barrel(x)] });
      kindle(sim);
      spill(sim, 5);

      to(sim, LANDS + OIL_WARMS - 1);
      expect(stageOf(sim, 1)).toBe('whole');
      step(sim);

      expect(stageOf(sim, 1), `at ${String(x)} m`).toBe(caught ? 'burning' : 'whole');
    }
  });

  it.each([
    [6.4, 'burning'],
    [6.6, 'whole'],
  ] as const)('%d m along is set alight by a burning pool at 5 m, or not: %s', (x, stage) => {
    // The first throws with his torch lit, and the second with a dark hand.
    const sim = oiled([thrower(), thrower(1, { z: 3 }), FAR], { torches: ['lit'] });
    run(sim, LANDS, ...tossAt(5), ...tossAt(x, 0, 1));
    const dark = [0, 1].find((place) => thing(sim, place).stage === 'whole');
    expect(dark).toBeDefined();

    to(sim, LANDS + OIL_WARMS - 1);
    expect(stageOf(sim, dark)).toBe('whole');
    step(sim);

    expect(stageOf(sim, dark)).toBe(stage);
  });

  it('is set alight by a pyre', () => {
    const sim = spill(oiled([thrower(), FAR], { lights: [pyre(6)] }), 5);

    to(sim, LANDS + OIL_WARMS);

    expect(stageOf(sim)).toBe('burning');
  });

  it('is not set alight by a brain’s hand', () => {
    const sim = oiled([thrower(), { x: -2, control: 'brain', everySeconds: 60 }, FAR], {
      torches: [null, 'lit'],
    });
    spill(sim, 5);
    Object.assign(sim.characters[1]?.position ?? {}, { x: 4, z: 0 });

    const events = run(sim, 90, aim(1, 5, 0), interact(1));

    expect(ofKind(events, 'ignited')).toEqual([]);
    expect(stageOf(sim)).toBe('whole');
  });
});

describe('oil that burns', () => {
  /** A pool alight at (5, 0), which the first threw with his torch. */
  function burning(others: readonly Placed[] = [FAR], options = {}): Sim {
    const sim = oiled([thrower(), ...others], { torches: ['lit'], ...options });
    run(sim, LANDS, ...tossAt(5));
    return sim;
  }

  it('burns for 6 s and then never again', () => {
    const sim = burning();
    to(sim, LANDS + BURNS_FOR - 1);
    expect(stageOf(sim)).toBe('burning');

    step(sim);

    expect(thing(sim)).toMatchObject({ stage: 'burnt', fuel: 0 });
    run(sim, 600);
    expect(stageOf(sim)).toBe('burnt');
  });

  it('scorches whoever has his middle within 0.75 m, and burns him after 0.5 s', () => {
    for (const [off, hit] of [
      [0.7, true],
      [0.8, false],
    ] as const) {
      const sim = burning([goblin(5 + off)]);
      const events = run(sim, 60);

      expect(scorched(events).length > 0, `at ${String(off)} m`).toBe(hit);
      // A flask breaks after the fires of its tick have scorched, so he is in the flames from the tick
      // after, and catches 0.5 s, 30 ticks, later.
      const caught = ofKind(events, 'afflicted').filter(({ effect }) => effect === 'burning');
      expect(caught.map(({ tick }) => tick)).toEqual(hit ? [LANDS + 31] : []);
    }
  });

  it('is where an archer lights his next arrow', () => {
    const sim = range([bowman(0), AWAY], { burnables: [pool()] });
    lay(sim as RunningSim, 0, { x: 1, y: 0, z: 0 });
    kindle(sim);
    // Nothing is offered at a thing on the tick on which it catches.
    run(sim, 2);
    expect(handOf(sim, 0)).toEqual({ work: 'lightArrowAt', thing: 0 });

    run(sim, LIGHTING + 1, interact(0));

    expect(hasLitArrow(sim, 0)).toBe(true);
  });

  it('is where a dark torch is lit', () => {
    const sim = fireScene([{}, FAR], { burnables: [pool()], torches: ['unlit'] });
    lay(sim as RunningSim, 0, { x: 1, y: 0, z: 0 });
    kindle(sim);
    // Nothing is offered at a thing on the tick on which it catches.
    run(sim, 2);
    expect(handOf(sim, 0)).toEqual({ work: 'relightAt', thing: 0 });

    run(sim, 90, interact(0));

    expect(sim.lights[0]).toMatchObject({ lit: true, carriedBy: 0 });
  });

  it('leaves a web over a thing right above it whole', () => {
    const made = oilSetup([thrower(), FAR], { torches: ['lit'] });
    const sim = createSim({
      ...made,
      treasures: [{ position: { x: 5, y: 0, z: 0 }, worth: 250 }],
      webs: [{ over: 'treasure', thing: 0 }],
      world: new FakeWorld(made.boxes),
    });

    run(sim, LANDS + BURNS_FOR, ...tossAt(5));

    expect(stageOf(sim)).toBe('burnt');
    expect(webOf(sim, 0)).toMatchObject({ whole: true, burned: false });
  });

  it('burns the thrower too', () => {
    const sim = oiled([thrower()], { torches: ['lit'] });
    const events = run(sim, LANDS + 40, ...tossAt(0.5));

    expect(scorched(events).map(({ character }) => character)).toEqual([0]);
  });

  it('burns nobody through stone or a shut door', () => {
    // The pool lies 5 cm before what stopped the flask, and one stands 0.5 m off its middle beyond.
    for (const options of [{ boxes: [FLOOR, wall(5)] }, { doorways: [doorway(5)] }]) {
      const sim = burning([goblin(5.45)], options);
      const events = run(sim, 120);

      expect(stageOf(sim)).toBe('burning');
      expect(thing(sim).flame.x).toBeCloseTo(4.85);
      expect(scorched(events)).toEqual([]);
    }
    const open = burning([goblin(5.45)]);
    expect(scorched(run(open, 60)).length).toBeGreaterThan(0);
  });

  it('lights a barrel that the flask broke on after 3 s, and catches from one that burns', () => {
    const slow = barrel(3, 0, 0, { warms: 3, lasts: 20 });
    const sim = oiled([thrower(), FAR], { torches: ['lit'], burnables: [slow] });
    run(sim, LANDS, ...tossAt(3));
    expect(thing(sim, 1).flame.x).toBeCloseTo(2.6);

    to(sim, LANDS + 179);
    expect(stageOf(sim)).toBe('whole');
    step(sim);
    expect(stageOf(sim)).toBe('burning');

    const other = oiled([thrower(), FAR], { burnables: [slow] });
    kindle(other);
    spill(other, 3);
    to(other, LANDS + OIL_WARMS);
    expect(stageOf(other, 1)).toBe('burning');
  });

  it('lights a shut door 5 cm from it after 3 s', () => {
    const door = doorway(5);
    const sim = oiled([thrower(), FAR], {
      torches: ['lit'],
      doorways: [door],
      burnables: [
        {
          ...barrel(5, 0, 0, { warms: 3, scatter: null }),
          position: { x: 5, y: 0, z: 0 },
          height: 1.5,
          radius: 0.5,
          doorway: 0,
        },
      ],
      solid: false,
    });
    run(sim, LANDS, ...tossAt(8));

    to(sim, LANDS + 179);
    expect(stageOf(sim)).toBe('whole');
    step(sim);

    expect(stageOf(sim)).toBe('burning');
  });

  it('is put out by a skill that quenches, with the fuel that is left, and burns only that', () => {
    const sim = oiled([thrower(1, { skills: [SNUFF] }), FAR], { torches: ['lit'] });
    run(sim, LANDS, ...tossAt(3));
    to(sim, LANDS + 100);

    run(sim, 30, aim(0, 3, 0), use(0, SNUFF));

    expect(stageOf(sim)).toBe('whole');
    const { fuel } = thing(sim);
    expect(fuel).toBeLessThan(BURNS_FOR - 100);
    expect(fuel).toBeGreaterThan(BURNS_FOR - 130);
    kindle(sim);
    const from = sim.tick + 1;
    to(sim, from + fuel - 1);
    expect(stageOf(sim)).toBe('burning');
    step(sim);
    expect(stageOf(sim)).toBe('burnt');
  });

  it('takes a light, shares one within 2.5 m, and with none free only glows and still scorches', () => {
    const sim = oiled([thrower(2), FAR], { torches: ['lit'], burnables: [barrel(-15)] });
    run(sim, 1, ...tossAt(4));
    run(sim, LANDS, ...tossAt(6));

    expect([thing(sim, 1).light, thing(sim, 2).light]).toEqual(
      [2, 2].map(() => thing(sim, 1).light),
    );
    expect(thing(sim, 1).light).toBeGreaterThan(0);

    const far = oiled([thrower(1, { z: 0 }), goblin(8, 3)], {
      torches: ['lit'],
      burnables: [barrel(8, -6), barrel(8, -3), barrel(8, 0)],
    });
    for (let place = 0; place < 3; place += 1) kindle(far, place);
    run(far, 1);
    const events = run(far, LANDS + 10, ...tossAt(8, 3));

    expect(thing(far, 3)).toMatchObject({ stage: 'burning', light: -1 });
    expect(scorched(events).some(({ character }) => character === 1)).toBe(true);
  });

  it('is a scorch mark when it is burnt, and nothing to anybody', () => {
    const sim = burning([goblin(9)]);
    to(sim, LANDS + BURNS_FOR);
    Object.assign(sim.characters[1]?.position ?? {}, { x: 5 });

    expect(scorched(run(sim, 120))).toEqual([]);
  });
});

describe('a pool and a door', () => {
  /** An open door whose box the pool lies in. */
  const open = doorway(5, 3, 'open');
  const scene = (options = {}): Sim => {
    const sim = oiled([thrower(), { x: 5, z: -1.45, facing: 90 }, FAR], {
      doorways: [open],
      ...options,
    });
    spill(sim, 5);
    return sim;
  };
  const shut = (sim: Sim) => run(sim, 40, aim(1, 5, 0), interact(1));
  /** The same room before any flask has broken. */
  const sceneless = (): Sim =>
    oiled([thrower(), { x: 5, z: -1.45, facing: 90 }, FAR], { doorways: [open] });

  it('holds it open, dark or burning, and not once it is burnt', () => {
    const bare = sceneless();
    shut(bare);
    expect(doorOf(bare, 0)?.shut).toBe(true);

    const dark = scene();
    expect(ofKind(shut(dark), 'refused')).toMatchObject([{ character: 1, reason: 'blocked' }]);
    expect(doorOf(dark, 0)?.shut).toBe(false);

    const alight = scene();
    kindle(alight);
    run(alight, 1);
    expect(ofKind(shut(alight), 'refused')).toMatchObject([{ reason: 'blocked' }]);

    to(dark, dark.tick);
    kindle(dark);
    run(dark, BURNS_FOR + 2);
    expect(stageOf(dark)).toBe('burnt');
    Object.assign(dark.characters[1]?.position ?? {}, { x: 5, z: -1.45 });
    shut(dark);
    expect(doorOf(dark, 0)?.shut).toBe(true);
  });

  it('is held open by a flask that flies through it', () => {
    const sim = oiled([thrower(), { x: 5, z: -1.45, facing: 90 }, FAR], { doorways: [open] });
    run(sim, 1, ...tossAt(9), aim(1, 5, 0));

    const events = run(sim, 20, interact(1));

    expect(ofKind(events, 'refused')).toMatchObject([{ reason: 'blocked' }]);
  });

  it('comes down with what a door held up', () => {
    const low = doorway(5, 1.2);
    const sim = oiled([thrower(), { x: 3.8, z: 0 }, FAR], { doorways: [low] });
    spill(sim, 5);
    // Laid on the door by hand: no throw from this floor gets there.
    const burnables = (sim as RunningSim).burnables ?? expect.fail();
    layPool(burnables, 0, { x: 5, y: 1.2, z: 0 });
    expect(thing(sim).flame.y).toBeCloseTo(2.3);

    run(sim, 60, aim(1, 5, 0), interact(1));

    expect(doorOf(sim, 0)?.shut).toBe(false);
    expect(burnables.places[0]?.position.y).toBeCloseTo(0);
    expect(thing(sim).flame.y).toBeCloseTo(1.1);
  });

  it('is not shut over by a web across the way, which stops the flask and stays whole', () => {
    const web = doorway(5, 3, 'web');
    const sim = oiled([thrower(), FAR], { torches: ['lit'], doorways: [web] });
    run(sim, LANDS + 120, ...tossAt(8));

    expect(thing(sim).flame.x).toBeCloseTo(4.85);
    expect(stageOf(sim)).toBe('burning');
    expect(doorOf(sim, 0)?.shut).toBe(true);
  });
});

describe('two throws on one tick', () => {
  /** Where each pool lies and how it stands, by where it lies. */
  const pools = (sim: Sim) =>
    [0, 1]
      .map((place) => {
        const { flame, stage, since, fuel } = thing(sim, place);
        return [flame.x, flame.z, stage, since, fuel] as const;
      })
      .sort((a, b) => a[0] - b[0] || a[1] - b[1]);

  it('leave the same pools whoever is listed first', () => {
    const one = thrower(1, { x: 0, z: 0 });
    const other = thrower(1, { x: 10, z: 0, facing: 180 });
    const both = [
      [one, other],
      [other, one],
    ].map((order) => {
      const sim = oiled([...order, FAR]);
      const first = order.indexOf(one);
      run(sim, LANDS + 5, ...tossAt(4, 0, first), ...tossAt(6, 0, 1 - first));
      return pools(sim);
    });

    expect(both[0]).toEqual(both[1]);
  });

  it('gives the first pool to the throw from the first place', () => {
    const one = thrower(1, { x: 0, z: 0 });
    const other = thrower(1, { x: 10, z: 0, facing: 180 });
    for (const order of [
      [one, other],
      [other, one],
    ]) {
      const sim = oiled([...order, FAR]);
      const first = order.indexOf(one);
      run(sim, LANDS, ...tossAt(6, 0, first), ...tossAt(4, 0, 1 - first));

      expect(thing(sim, 0).flame.x).toBeCloseTo(4);
      expect(thing(sim, 1).flame.x).toBeCloseTo(6);
    }
  });
});

describe('a fire with flasks, doors and blows that scatter', () => {
  /** A shut door in a wall along x = 5. */
  const door = doorway(5);
  const walls = [block(4.9, 5.1, -10, -1), block(4.9, 5.1, 1, 10)];
  const things = [barrel(3, 1), barrel(3, -1), barrel(6.5, 0), doorThing(door)];
  const command = fc.oneof(
    {
      weight: 4,
      arbitrary: fc.tuple(between(-2, 7), between(-3, 3)).map(([x, z]) => tossAt(x, z)),
    },
    { weight: 3, arbitrary: fc.constant([use(0, CLEAVE)]) },
    { weight: 2, arbitrary: fc.constant([interact(0)]) },
    { weight: 1, arbitrary: fc.constant([toTorch(0)]) },
    { weight: 2, arbitrary: between(-1, 1).map((z) => [move(0, 1, z)]) },
    { weight: 1, arbitrary: between(-1, 1).map((z) => [move(0, -1, z)]) },
  );
  const script = fc.array(fc.tuple(command, fc.integer({ min: 1, max: 80 })), {
    minLength: 2,
    maxLength: 12,
  });
  /** The stages that a thing may be in after each. */
  const NEXT = {
    away: ['away', 'whole', 'burning'],
    whole: ['whole', 'burning'],
    burning: ['burning', 'burnt'],
    burnt: ['burnt'],
  } as const;

  it('always ends, and no fuel ever rises', async () => {
    await fc.assert(
      fc.property(script, (commands) => {
        const sim = oiled([thrower(2, { stats: { ...WARRIOR, health: 10_000 } }), FAR], {
          torches: ['lit'],
          doorways: [door],
          burnables: things,
          boxes: [FLOOR, ...walls, ...things.slice(0, 3).map(boxOf)],
          solid: false,
        });
        const last = [0, 1, 2, 3, 4, 5].map((place) => thing(sim, place));
        const tick = (given: Parameters<typeof step>[1] = []): void => {
          step(sim, given);
          for (const [place, before] of last.entries()) {
            const now = thing(sim, place);
            const may: readonly string[] = NEXT[before.stage];
            if (!may.includes(now.stage) || now.fuel > before.fuel) {
              expect.fail(`thing ${String(place)} at tick ${String(sim.tick)}`);
            }
            last[place] = now;
          }
        };
        for (const [given, ticks] of commands) {
          tick(given);
          for (let after = 1; after < ticks; after += 1) tick();
        }
        // The last command's work or throw, and then one thing after another at the slowest.
        const bound = sim.tick + 120 + last.length * (DOOR.warms + DOOR.lasts) * 60;
        while (sim.tick < bound) tick();
        expect(last.map(({ stage }) => stage)).not.toContain('burning');
        expect(sim.lights.slice(1).every(({ lit }) => !lit)).toBe(true);
      }),
      { ...RUNS, numRuns: 60 },
    );
  });
});

describe('a run with a flask', () => {
  it('throws where there are fewer pools than flasks', () => {
    const made = oilSetup([thrower(2), FAR]);
    const less = { ...made, burnables: made.burnables?.slice(1) ?? [] };

    expect(() => createSim({ ...less, world: new FakeWorld(made.boxes) })).toThrow(/pool/);
  });

  it('hashes as the reference does, and replays to the same number', async () => {
    await fc.assert(
      fc.property(between(-6, 9), between(-6, 6), fc.boolean(), (x, z, lit) => {
        const made = oilSetup([thrower(2), goblin(4, 1)], {
          torches: [lit ? 'lit' : 'unlit'],
          burnables: [barrel(3, -1)],
        });
        const sim = createSim({ ...made, world: new FakeWorld(made.boxes) });
        const recorder = createRecorder('test', made);
        for (let tick = 0; tick < 150; tick += 1) {
          const given = tick === 0 || tick === 60 ? tossAt(x, z) : [];
          step(sim, given);
          recorder.note(sim, given);
          if (tick % 10 === 0) expect(hashSim(sim)).toBe(hashByBytes(sim));
        }

        expect(replay(recorder.file(sim), new FakeWorld(made.boxes)).differsAt).toBeNull();
      }),
      { ...RUNS, numRuns: 30 },
    );
  });

  it('tells apart by its hash where a pool lies', () => {
    const [one, other] = [4, 4].map((x) => spill(oiled([thrower(), FAR]), x));
    if (!one || !other) throw new Error('There are two runs');
    expect(hashSim(other)).toBe(hashSim(one));

    // Moved by hand, and nothing else with it: not the throw, and not a stage or a fuel.
    Object.assign((other as RunningSim).burnables?.places[0]?.position ?? {}, { x: 4.5 });

    expect(hashSim(other)).not.toBe(hashSim(one));
  });

  it('lets one lie on the top of what it comes down on', () => {
    // Lower than a thrown thing comes down at, or it would stop before it.
    const table = block(4, 6, -1, 1, 0.2);
    const sim = spill(oiled([thrower(), FAR], { boxes: [FLOOR, table] }), 5);

    expect(thing(sim).flame.y).toBeCloseTo(1.3);
  });
});
