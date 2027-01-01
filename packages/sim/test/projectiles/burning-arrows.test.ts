// An arrow that burns (docs/design/combat.md#arrows): it sets alight what it hits, and whom, burns
// on for a while where it comes to rest and is always lost.
import type { RoomDoorway } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  arrowFlame,
  burnableOf,
  type Command,
  createRecorder,
  createSim,
  doorOf,
  hashSim,
  replay,
  type Sim,
  step,
} from '../../src';
import { ignite } from '../../src/burnables';
import { kindleByArrow } from '../../src/heat';
import { createArrows } from '../../src/projectiles';
import { FakeWorld } from '../../src/testing/fake-world';
import { between, RUNS, source } from '../fixtures';
import { hashByBytes } from '../reference/hash-by-bytes';
import {
  barrel,
  boxOf,
  burns as isBurning,
  caught,
  doorThing,
  FLOOR,
  lightOn,
  pyre,
  RADIUS,
  stageOf,
  taken,
} from '../combat/fire';
import {
  aim,
  dodge,
  GOBLIN,
  guard,
  health,
  move,
  ofKind,
  placed,
  type Placed,
  play,
  run,
  use,
} from '../combat/fixtures';
import { block, slab } from '../walks';
import { arrowsIn, SHOT } from './fixtures';
import {
  ARCHERY_BY_FIRE,
  AWAY,
  bowman,
  BURNS_FOR,
  DRAW,
  flameOf,
  foe,
  hasLit,
  light,
  loosed,
  range,
  type Range,
  running,
} from './lit';

const shoot = (archer = 0): Command => use(archer, SHOT);
const chance = (sim: Sim): number => running(sim).chance.state();
const alight = (sim: Sim, thing = 0): number => running(sim).burnables?.by[thing] ?? -2;

/** An archer with a lit arrow, who may aim, and those before him. */
function volley(
  others: readonly Placed[] = [],
  options: Range = {},
  at: readonly [number, number] | null = null,
): Sim {
  const sim = range([bowman(0), ...(others.length > 0 ? others : [AWAY])], {
    // Far off, so that the run has its flames.
    burnables: [barrel(-15, 15)],
    ...options,
  });
  light(sim);
  if (at) run(sim, 60, aim(0, ...at));
  return sim;
}

/** Shoots, and steps until the arrow is at rest or has struck a body. Gives the events. */
function flight(sim: Sim, ...first: Command[]) {
  const events = run(sim, DRAW + 1, shoot(), ...first);
  while (loosed(sim).state === 'flight') events.push(...run(sim, 1));
  return events;
}

const HIT = { character: 1, by: 0, skill: SHOT.id };

describe('a burning arrow that gets through', () => {
  it('sets its target burning on that tick, by the archer, and takes what the shot takes', () => {
    const dark = range([bowman(0), foe(5)], { burnables: [barrel(-15, 15)] });
    flight(dark);
    const sim = volley([foe(5)]);

    const events = flight(sim);

    const [hit] = ofKind(events, 'hit');
    expect(hit).toMatchObject(HIT);
    expect(health(sim, 1)).toBe(health(dark, 1));
    const gave = ofKind(events, 'afflicted').filter(({ effect }) => effect === 'burning');
    expect(gave).toMatchObject([{ character: 1, by: 0, tick: hit?.tick }]);
    expect(isBurning(dark, 1)).toBe(false);
  });

  it('gives nothing where it is blocked', () => {
    const sim = volley([foe(5)]);

    const events = flight(sim, guard(1));

    expect(ofKind(events, 'blocked')).toHaveLength(1);
    expect(isBurning(sim, 1)).toBe(false);
  });

  it('gives nothing where it is parried', () => {
    const met = flight(volley([foe(5)])).find(({ kind }) => kind === 'hit')?.tick ?? expect.fail();
    const sim = volley([foe(5)]);
    const loose = sim.tick + 1 + DRAW;

    const events = [
      ...run(sim, DRAW + 1, shoot()),
      ...play(sim, met + 1, { [met - 3]: [guard(1)] }),
    ];

    expect(met).toBeGreaterThan(loose);
    expect(ofKind(events, 'parried')).toHaveLength(1);
    expect(isBurning(sim, 1)).toBe(false);
  });

  it('passes one who dodges, and burns on', () => {
    const met = flight(volley([foe(5)])).find(({ kind }) => kind === 'hit')?.tick ?? expect.fail();
    const sim = volley([foe(5)], { boxes: [FLOOR, block(9, 9.3, -3, 3)] });

    const events = play(sim, met + 60, {
      [sim.tick + 1]: [shoot()],
      [met - 3]: [move(1, 0, 1), dodge(1)],
    });

    expect(ofKind(events, 'hit')).toEqual([]);
    expect(isBurning(sim, 1)).toBe(false);
    expect(loosed(sim).state).toBe('broken');
    expect(flameOf(sim)).toBeGreaterThan(0);
  });

  it('gives nothing to one whose last health it takes', () => {
    const sim = volley([foe(5)]);
    const other = running(sim).combat[1] ?? expect.fail();
    other.health = 12;

    const events = flight(sim);

    expect(ofKind(events, 'died')).toMatchObject([{ character: 1, by: 0 }]);
    expect(caught(events)).toEqual([]);
  });

  it('kills by the archer when the burning takes the last health', () => {
    const sim = volley([foe(5)]);
    const other = running(sim).combat[1] ?? expect.fail();
    other.health = 14;

    const events = [...flight(sim), ...run(sim, 120)];

    expect(taken(events, 'burning', 1)).toHaveLength(1);
    expect(ofKind(events, 'died')).toMatchObject([{ character: 1, by: 0 }]);
  });

  it('lends the target a light in a run in which no flame was used before', () => {
    const sim = volley([foe(5)]);
    expect(lightOn(sim, 1)).toBeUndefined();

    flight(sim);

    expect(lightOn(sim, 1)?.lit).toBe(true);
  });
});

const WALL = block(6, 6.3, -3, 3);

describe('a burning arrow at rest', () => {
  it.each<[string, readonly Placed[], Range]>([
    ['in stone', [], { boxes: [FLOOR, WALL] }],
    ['at the feet of the one it struck', [foe(5)], {}],
    ['on the floor, at the end of its flight', [], { boxes: [slab(-20, 40, -20, 20, 0)] }],
  ])('is always lost %s, and draws no chance', (_where, others, options) => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const sim = volley(others, { ...options, seed });
      run(sim, DRAW + 1, shoot());
      const before = chance(sim);

      run(sim, 90);

      expect(loosed(sim).state).toBe('broken');
      expect(chance(sim)).toBe(before);
      expect(flameOf(sim)).toBeGreaterThan(0);
    }
  });

  it('burns for 5 s where it lies, and then no more', () => {
    const sim = volley([], { boxes: [FLOOR, WALL] });
    const events = flight(sim);
    const [struck] = ofKind(events, 'struck');
    const rested = struck?.tick ?? expect.fail();

    expect(struck).toMatchObject({ broke: true });
    expect(flameOf(sim)).toBe(BURNS_FOR);
    run(sim, rested + BURNS_FOR - 1 - sim.tick);
    expect(flameOf(sim)).toBe(1);
    run(sim, 1);
    expect(flameOf(sim)).toBe(0);
    run(sim, 100);
    expect(flameOf(sim)).toBe(0);
  });

  it('is levelled at a thing, sticks in it and sets it alight, for the archer', () => {
    const sim = volley([], { burnables: [barrel(5)] }, [5, 0]);

    const events = flight(sim);

    const rested = ofKind(events, 'struck')[0]?.tick;
    expect(loosed(sim).way.y).toBeLessThan(0);
    expect(loosed(sim).position.x).toBeCloseTo(5 - RADIUS - 0.02, 2);
    expect(loosed(sim).position.y).toBeLessThan(1);
    expect(burnableOf(sim, 0)).toMatchObject({ stage: 'burning', since: rested });
    expect(alight(sim)).toBe(0);
  });

  it('is levelled at the whole thing nearest to the aim', () => {
    const sim = volley([], { burnables: [barrel(5), barrel(5, 1.5)] }, [5, 1.4]);

    flight(sim);

    expect(loosed(sim).way.y).toBeLessThan(0);
    expect([stageOf(sim, 0), stageOf(sim, 1)]).toEqual(['whole', 'burning']);
  });

  it('is levelled at an enemy where one is nearer to the aim', () => {
    const goblin: Placed = { stats: { ...GOBLIN, side: 'adventurers' }, x: 5, facing: 180 };
    const sim = volley([goblin], { burnables: [barrel(5, 1.5)] }, [5, 0.3]);

    run(sim, DRAW + 1, shoot());

    const { way } = loosed(sim);
    // To the middle of the goblin, 5 m off.
    expect(way.y / way.x).toBeCloseTo((0.6 - 1.05) / 5, 2);
  });

  it('is levelled at no thing farther from the aim than an enemy may be', () => {
    // 3 m is as far as a mark may be from the aim.
    const slopeAt = (off: number): number => {
      const sim = volley([], { burnables: [barrel(8, off)] }, [8, 0]);
      run(sim, DRAW + 1, shoot());
      return loosed(sim).way.y;
    };

    expect(slopeAt(2.95)).toBeLessThan(0);
    expect(slopeAt(3.05)).toBe(0);
  });

  it('is levelled at no thing behind him or beside him, however near to the aim', () => {
    for (const behind of [barrel(-0.8), barrel(0, 1)]) {
      const sim = volley([], { burnables: [behind] }, [1.5, 0]);

      run(sim, DRAW + 1, shoot());

      expect(loosed(sim).way.y).toBe(0);
    }
  });

  it('flies level over a barrel when it is not lit', () => {
    const sim = range([bowman(0), AWAY], { burnables: [barrel(5)] });
    run(sim, 60, aim(0, 5, 0));

    run(sim, DRAW + 60, shoot());

    expect(loosed(sim).way.y).toBe(0);
    expect(loosed(sim).position.x).toBeGreaterThan(8);
    expect(stageOf(sim)).toBe('whole');
  });

  it('is levelled at no thing that no line from the eyes reaches', () => {
    const wall = block(3, 3.3, -3, 3);
    const sim = volley([], { burnables: [barrel(5)], boxes: [FLOOR, wall] }, [5, 0]);

    run(sim, DRAW + 1, shoot());

    expect(loosed(sim).way.y).toBe(0);
  });

  it('sets alight the barrel that the one it struck stands by', () => {
    const goblin: Placed = { stats: { ...GOBLIN, side: 'adventurers' }, x: 5, facing: 180 };
    const sim = volley([goblin], { burnables: [barrel(5, 0.75)] }, [5, 0]);

    const events = flight(sim);

    expect(ofKind(events, 'hit')).toHaveLength(1);
    expect(stageOf(sim)).toBe('burning');
    expect(alight(sim)).toBe(0);
  });

  it('sets alight the nearest whole thing within half a metre of its side, none farther', async () => {
    const reach = RADIUS + 0.5;
    await fc.assert(
      fc.property(between(-1.2, 1.2), between(-1.2, 1.2), (x, z) => {
        const sim = range([bowman(-10), AWAY], { burnables: [barrel(0)] });

        kindleByArrow(running(sim), { x, y: 0.02, z }, 0);

        expect(stageOf(sim)).toBe(x * x + z * z <= reach * reach ? 'burning' : 'whole');
      }),
      RUNS,
    );
  });

  it('gives it to the nearer of two', () => {
    for (const order of [
      [barrel(0), barrel(1.5)],
      [barrel(1.5), barrel(0)],
    ]) {
      const sim = range([bowman(-10), AWAY], { burnables: order });

      kindleByArrow(running(sim), { x: 0.7, y: 0.02, z: 0 }, 0);

      const nearer = order[0]?.position.x === 0 ? 0 : 1;
      expect([stageOf(sim, nearer), stageOf(sim, 1 - nearer)]).toEqual(['burning', 'whole']);
    }
  });

  it('sets alight nothing whose foot is over it, nor that it lies far over', () => {
    const sim = range([bowman(-10), AWAY], { burnables: [barrel(0, 0, 0)] });
    for (const y of [-0.5, 1.6, 3]) kindleByArrow(running(sim), { x: 0.6, y, z: 0 }, 0);

    expect(stageOf(sim)).toBe('whole');
    // As high as half a metre over its top.
    kindleByArrow(running(sim), { x: 0.3, y: 1.5, z: 0 }, 0);
    expect(stageOf(sim)).toBe('burning');
  });

  it('sets alight nothing through a wall or a shut door', () => {
    const wall = block(0.5, 0.6, -3, 3);
    const door: RoomDoorway = {
      centre: { x: 0.55, y: 1.5, z: 0 },
      size: { x: 0.1, y: 3, z: 3 },
      between: [0, 1],
      door: 'shut',
    };
    for (const options of [{ boxes: [FLOOR, wall] }, { doorways: [door] }]) {
      const sim = range([bowman(-10), AWAY], { burnables: [barrel(0)], ...options });

      kindleByArrow(running(sim), { x: 0.75, y: 0.02, z: 0 }, 0);

      expect(stageOf(sim)).toBe('whole');
    }
  });

  it('leaves what burns or is burnt as it is', () => {
    const sim = range([bowman(-10), AWAY], { burnables: [barrel(0)] });
    ignite(running(sim), 0, 7);
    step(sim);

    kindleByArrow(running(sim), { x: 0.6, y: 0.02, z: 0 }, 0);

    expect(alight(sim)).toBe(7);
    run(sim, 200);
    kindleByArrow(running(sim), { x: 0.6, y: 0.02, z: 0 }, 0);
    expect(stageOf(sim)).toBe('burnt');
  });

  it('lies on the floor of a pit and burns there', () => {
    const boxes = [slab(-20, 2, -5, 5, 0), slab(2, 30, -5, 5, -2)];
    const sim = volley([], { boxes, burnables: [barrel(-15, 4)] });

    flight(sim);

    expect(loosed(sim).state).toBe('broken');
    expect(loosed(sim).position.y).toBeCloseTo(-1.98, 9);
    expect(flameOf(sim)).toBeGreaterThan(0);
  });

  it('gives a thing to the one of two that comes first by its place, in either order', () => {
    const left = bowman(-5);
    const right = bowman(5, 0, { facing: 180 });
    for (const order of [
      [left, right],
      [right, left],
    ]) {
      const sim = range(order, { burnables: [barrel(0)] });
      light(sim, 0);
      light(sim, 1);
      run(sim, 60, aim(0, 0, 0), aim(1, 0, 0));

      run(sim, DRAW + 60, shoot(0), shoot(1));

      expect(arrowsIn(sim).filter(({ state }) => state === 'broken')).toHaveLength(2);
      expect(alight(sim)).toBe(order.indexOf(left));
    }
  });
});

/** A doorway across the way of an arrow, and who opens it from beyond. */
function across(door: RoomDoorway['door']): Sim {
  const doorway: RoomDoorway = {
    centre: { x: 3, y: 1.5, z: 0 },
    size: { x: 0.3, y: 3, z: 2 },
    between: [0, 1],
    door,
  };
  // The archer stands on a block, so that his arrow sticks high in the door.
  const platform = block(-3, 0.5, -1, 1, 1);
  const sim = range([bowman(0, 0, { y: 1 }), foe(4)], {
    boxes: [FLOOR, platform],
    doorways: [doorway],
    burnables: [barrel(2.35, 0.5)],
  });
  light(sim);
  return sim;
}

describe.each<RoomDoorway['door']>(['shut', 'web'])('a burning arrow in a %s way', (door) => {
  it('sticks there and leaves it whole while it burns out', () => {
    const sim = across(door);
    // Without the barrel in the way of the flame.
    flight(sim);

    expect(loosed(sim).state).toBe('broken');
    expect(loosed(sim).position.y).toBeGreaterThan(1.5);
    run(sim, BURNS_FOR);
    expect(doorOf(sim, 0)?.shut).toBe(true);
    expect(stageOf(sim)).toBe('whole');
  });

  it('comes down when the way opens, and sets alight what it then lies by', () => {
    const sim = across(door);
    flight(sim);
    const high = loosed(sim).position.y;
    expect(stageOf(sim)).toBe('whole');

    run(sim, 60, { kind: 'interact', character: 1 });

    expect(doorOf(sim, 0)?.shut).toBe(false);
    expect(loosed(sim).state).toBe('broken');
    expect(loosed(sim).position.y).toBeLessThan(high);
    expect(stageOf(sim)).toBe('burning');
    expect(alight(sim)).toBe(0);
  });

  it('stays up once it has burnt out', () => {
    const sim = across(door);
    flight(sim);
    const high = loosed(sim).position.y;
    run(sim, BURNS_FOR);

    run(sim, 60, { kind: 'interact', character: 1 });

    expect(loosed(sim).position.y).toBe(high);
    expect(stageOf(sim)).toBe('whole');
  });
});

describe('a burning arrow and a wooden door', () => {
  const DOORWAY: RoomDoorway = {
    centre: { x: 3, y: 1.5, z: 0 },
    size: { x: 0.3, y: 3, z: 2 },
    between: [0, 1],
    door: 'shut',
  };
  const shooting = (): Sim => {
    const sim = range([bowman(0, 0, { y: 1 }), foe(4)], {
      boxes: [FLOOR, block(-3, 0.5, -1, 1, 1)],
      doorways: [DOORWAY],
      burnables: [doorThing(DOORWAY)],
    });
    light(sim);
    return sim;
  };

  it('sets it alight where it sticks, for the archer', () => {
    const sim = shooting();
    flight(sim);

    expect(stageOf(sim)).toBe('burning');
    expect(alight(sim)).toBe(0);
    expect(doorOf(sim, 0)?.shut).toBe(true);
  });

  it('is never levelled at it', () => {
    const sim = shooting();
    run(sim, 60, aim(0, 3, 0));
    flight(sim);

    // Level, from the eyes: a shot at the middle of the door would slope down to 1.5 m.
    expect(loosed(sim).position.y).toBeCloseTo(1 + (bowman(0).stats ?? expect.fail()).eyeHeight, 5);
  });
});

describe('the hash and an arrow that burns', () => {
  /** A run in which a pyre has scorched, so that its flames are used. */
  function used(): Sim {
    const sim = range([bowman(0), AWAY], { lights: [pyre(0)] });
    run(sim, 30);
    return sim;
  }

  it('is as before until an arrow is lit, also where flames were used', () => {
    const sim = used();
    const flames = running(sim).flames ?? expect.fail();
    expect(flames.used).toBe(true);
    const before = hashSim(sim);

    flames.arrows.until[0] = 99;
    flames.arrows.by[0] = 3;

    expect(hashSim(sim)).toBe(before);
    expect(hashSim(sim)).toBe(hashByBytes(sim));
  });

  it('differs by each of what it keeps', () => {
    const sim = used();
    const flames = running(sim).flames ?? expect.fail();
    flames.arrows.used = true;
    const first = hashSim(sim);

    flames.arrows.until[1] = 99;
    const second = hashSim(sim);
    flames.arrows.by[1] = 3;

    expect(new Set([first, second, hashSim(sim)]).size).toBe(3);
    expect(hashSim(sim)).toBe(hashByBytes(sim));
  });

  it('keeps as many as the run has arrows', () => {
    const sim = used();
    const archers = running(sim).characters;

    expect(running(sim).flames?.arrows.until).toHaveLength(createArrows(archers, undefined).length);
  });

  it('comes out the same replayed, and taken up while one is lit, flies and lies', () => {
    const boxes = [FLOOR, ...[barrel(5)].map(boxOf)];
    const made = {
      seed: 1,
      boxes,
      lights: [{ source: source(), position: { x: 1, y: 1.5, z: 0 }, lit: true }],
      rules: ARCHERY_BY_FIRE,
      characters: [bowman(0), AWAY].map(placed),
      burnables: [barrel(5)],
    };
    const sim = createSim({ ...made, world: new FakeWorld(made.boxes) });
    const recorder = createRecorder('test', made);
    const script: Record<number, Command[]> = {
      2: [{ kind: 'interact', character: 0 }],
      50: [aim(0, 5, 0)],
      80: [shoot()],
    };
    const files = new Map<string, ReturnType<typeof recorder.file>>();
    while (sim.tick < 500) {
      const given = script[sim.tick + 1] ?? [];
      step(sim, given);
      recorder.note(sim, given);
      if (!files.has('lit') && hasLit(sim)) files.set('lit', recorder.file(sim));
      const arrow = arrowsIn(sim).find(({ state }) => state !== 'quiver');
      if (arrow?.state === 'flight' && !files.has('flies')) files.set('flies', recorder.file(sim));
      if (arrow?.state === 'broken' && !files.has('lies')) files.set('lies', recorder.file(sim));
    }
    expect([...files.keys()]).toEqual(['lit', 'flies', 'lies']);
    expect(stageOf(sim)).not.toBe('whole');
    expect(arrowFlame(sim, 0)).toBe(0);

    const again = replay(recorder.file(sim), new FakeWorld(made.boxes));
    expect(again.differsAt).toBeNull();
    expect(hashSim(again.sim)).toBe(hashSim(sim));
    for (const file of files.values()) {
      const resumed = replay(file, new FakeWorld(made.boxes));
      expect(resumed.differsAt).toBeNull();
      while (resumed.sim.tick < sim.tick) step(resumed.sim, script[resumed.sim.tick + 1] ?? []);
      expect(hashSim(resumed.sim)).toBe(hashSim(sim));
    }
  });

  it('takes the lists once an arrow that was lit is loosed', () => {
    const plain = used();
    const lit = used();
    light(lit);
    run(plain, DRAW + 1, shoot());
    run(lit, DRAW + 1, shoot());

    expect(running(plain).flames?.arrows.used).toBe(false);
    expect(running(lit).flames?.arrows.used).toBe(true);
    expect(hashSim(lit)).toBe(hashByBytes(lit));
    expect(hashSim(lit)).not.toBe(hashSim(plain));
  });
});
