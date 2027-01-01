// Wooden doors that burn through (step 9 of docs/milestones/m8.md).
import type { RoomDoorway, Skill } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  awareness,
  type BurnablePlacement,
  burnableOf,
  canQuenchThing,
  createSim,
  doorOf,
  handOf,
  hashSim,
  type LightPlacement,
  lightLevelAt,
  seesPlace,
  type Setup,
  type Sim,
  soundDistance,
  step,
} from '../../src';
import { ignite, putOut } from '../../src/burnables';
import { flipDoor } from '../../src/doors';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box } from '../../src/world-query';
import { between, RUNS, source } from '../fixtures';
import { hashByBytes } from '../reference/hash-by-bytes';
import { block } from '../walks';
import { barrel, boxOf, doorThing, FLOOR, interact, pyre, SNUFF, setup } from './fire';
import { aim, CLEAVE, GOBLIN, guard, move, ofKind, type Placed, play, run, use } from './fixtures';

const DOORWAY: RoomDoorway = {
  centre: { x: 0, y: 1.5, z: 0 },
  size: { x: 0.3, y: 3, z: 2 },
  between: [0, 1],
  door: 'shut',
};

/** The ticks of heat after which a door catches, and of its burning. */
const WARMS = 180;
const LASTS = 900;

/** A wall along x = 0 with the doorway in it. */
const WALLS: Box[] = [block(-0.15, 0.15, -20, -0.95), block(-0.15, 0.15, 0.95, 20)];

const AREAS = [
  { centre: { x: -10, y: 1.5, z: 0 }, size: { x: 20, y: 5, z: 40 } },
  { centre: { x: 10, y: 1.5, z: 0 }, size: { x: 20, y: 5, z: 40 } },
];

/** One who is in nobody's way. */
const AWAY: Placed = { stats: GOBLIN, x: 15, z: 15, facing: 180 };

interface Hall {
  /** The things beside the door. The door comes after them in the list. */
  readonly things?: readonly BurnablePlacement[];
  readonly door?: RoomDoorway['door'];
  readonly doorways?: readonly RoomDoorway[];
  readonly torches?: readonly ('lit' | 'unlit' | null)[];
  readonly lights?: readonly LightPlacement[];
  readonly boxes?: readonly Box[];
}

function made(characters: readonly Placed[] = [AWAY], options: Hall = {}): Setup {
  const { things = [], door = 'shut', torches = [null], lights = [], boxes = [] } = options;
  const { doorways = [{ ...DOORWAY, door }] } = options;
  return {
    ...setup(characters, {
      torches,
      lights,
      burnables: [...things, doorThing(DOORWAY)],
      boxes: [FLOOR, ...WALLS, ...boxes, ...things.map(boxOf)],
      doorways,
      solid: false,
    }),
    areas: AREAS,
  };
}

/** Without the grids of the paths, which nobody here asks for and which take long to build. */
function hall(characters?: readonly Placed[], options?: Hall): Sim {
  const { boxes, ...given } = made(characters, options);
  return createSim({ ...given, world: new FakeWorld(boxes) });
}

const running = (sim: Sim): RunningSim => sim as RunningSim;
const burning = (sim: Sim) => running(sim).burnables ?? expect.fail();
const stage = (sim: Sim, thing = 0) => burnableOf(sim, thing)?.stage;
const shut = (sim: Sim) => doorOf(sim, 0)?.shut;
const alight = (sim: Sim, thing = 0, by = -1): void => {
  ignite(running(sim), thing, by);
};

/** As `alight`, but caught on the next tick, at whose end it is lent its light. */
const lightUp = (sim: Sim, thing = 0): void => {
  alight(sim, thing);
  burning(sim).since[thing] = sim.tick + 1;
};

/** A torch that nobody holds and that comes down at this place on the next tick. */
const TORCH: LightPlacement = { source: source(), position: { x: -15, y: 0.1, z: -15 } };
function laid(sim: Sim, x: number, y: number, z: number, place = 0): void {
  const light = running(sim).lights[place] ?? expect.fail();
  Object.assign(light.position, { x, y, z });
  light.lastCarrier = 0;
  light.landedAt = sim.tick + 1;
}

/** Whether a torch that comes down there sets the door alight. */
function kindles(x: number, y: number, z: number, options: Hall = {}): boolean {
  const sim = hall([AWAY], { lights: [TORCH], ...options });
  laid(sim, x, y, z);
  step(sim);
  return stage(sim) === 'burning';
}

describe('a shut door and a torch that lands', () => {
  it('catches within 1 m of the middle of a leaf, on either side, and no farther', async () => {
    await fc.assert(
      fc.property(
        between(0.2, 1.5),
        fc.constantFrom(-1, 1),
        between(-0.9, 0.9),
        (away, side, along) => {
          const far = Math.sqrt(away * away + (Math.abs(along) - 0.5) * (Math.abs(along) - 0.5));
          fc.pre(Math.abs(far - 1) > 0.001);

          expect(kindles(side * away, 0.1, along)).toBe(far < 1);
        },
      ),
      RUNS,
    );
    expect(kindles(-1.1, 0.1, 0.5)).toBe(false);
    expect(kindles(1.1, 0.1, -0.5)).toBe(false);
  });

  it('catches by one on top of it', () => {
    expect(kindles(0, 3, 0.2)).toBe(true);
  });

  it('catches by none beyond a wall or another shut door', () => {
    expect(kindles(-0.8, 0.1, 0.5)).toBe(true);
    expect(kindles(-0.8, 0.1, 0.5, { boxes: [block(-0.5, -0.4, -1, 1)] })).toBe(false);

    const other: RoomDoorway = {
      ...DOORWAY,
      centre: { x: -0.5, y: 1.5, z: 0 },
      size: { x: 0.1, y: 3, z: 2 },
    };
    expect(kindles(-0.8, 0.1, 0.5, { doorways: [DOORWAY, other] })).toBe(false);
  });
});

describe('an open door', () => {
  const FIRE_BY_IT = pyre(-1, 0.5);

  it('catches by nothing', () => {
    const sim = hall([AWAY], { door: 'open', lights: [TORCH, FIRE_BY_IT] });
    laid(sim, 0.5, 0.1, 0.5);
    run(sim, 2 * WARMS);

    expect(stage(sim)).toBe('whole');
    expect(burning(sim).warmth[0]).toBe(0);
    expect(() => {
      alight(sim);
    }).toThrow();
  });

  it('cools tick by tick when a warm one is opened, and warms on when shut', () => {
    const sim = hall([AWAY], { lights: [FIRE_BY_IT] });
    const doors = running(sim).doors ?? expect.fail();
    run(sim, 60);
    expect(burning(sim).warmth[0]).toBe(60);

    flipDoor(doors, 0, sim.tick);
    run(sim, 2);
    expect(burning(sim).warmth[0]).toBe(58);

    flipDoor(doors, 0, sim.tick);
    run(sim, 1);
    expect(burning(sim).warmth[0]).toBe(59);
  });
});

describe('a door by a fire', () => {
  const CRATE = barrel(-1, 0.5, 0, { lasts: 10 });

  it('catches after 3 s and not a tick sooner, by whoever set the nearest fire alight', () => {
    const sim = hall([AWAY], { things: [CRATE] });
    alight(sim, 0, 0);
    run(sim, WARMS - 1);
    expect(stage(sim, 1)).toBe('whole');
    run(sim, 1);
    expect(stage(sim, 1)).toBe('burning');
    expect(burning(sim).by[1]).toBe(0);
  });

  it('warms no faster by two fires', () => {
    const sim = hall([AWAY], { things: [CRATE], lights: [pyre(1, -0.5)] });
    alight(sim, 0);
    run(sim, WARMS - 1);
    expect(stage(sim, 1)).toBe('whole');
    run(sim, 1);
    expect(stage(sim, 1)).toBe('burning');
  });

  it('warms a crate on the far side while it burns, though it is shut', () => {
    const sim = hall([AWAY], { things: [barrel(1, 0.5)] });
    alight(sim, 1);
    run(sim, 60);

    expect(stage(sim, 0)).toBe('burning');
    expect(shut(sim)).toBe(true);
  });
});

describe('a door that burns through', () => {
  it('stands shut for 15 s and is then open for good, told once and with no noise', () => {
    const sim = hall();
    alight(sim);
    const before = run(sim, LASTS - 1);
    expect(stage(sim)).toBe('burning');
    expect(shut(sim)).toBe(true);
    expect(ofKind(before, 'burntThrough')).toEqual([]);

    const events = run(sim, 100);
    expect(ofKind(events, 'burntThrough')).toEqual([
      { kind: 'burntThrough', door: 0, thing: 0, by: -1, at: DOORWAY.centre, tick: LASTS },
    ]);
    expect(doorOf(sim, 0)).toMatchObject({ shut: false, burned: true, since: LASTS, thing: 0 });
    expect(running(sim).characters[0]?.noise).toBe(0);
  });

  it('cannot be shut again, and no hand finds work there', () => {
    const sim = hall([{ x: -1 }], { torches: ['lit'] });
    alight(sim);
    run(sim, LASTS + 10);

    expect(() => {
      flipDoor(running(sim).doors ?? expect.fail(), 0, sim.tick);
    }).toThrow();
    expect(handOf(sim, 0).work).toBe('none');
    run(sim, 1, guard(0));
    expect(handOf(sim, 0).work).toBe('none');
  });

  it('is opened by no hand while it burns, and a work begun before comes to nothing', () => {
    const sim = hall([{ x: -1 }]);
    expect(handOf(sim, 0).work).toBe('open');
    run(sim, 5, interact(0));
    alight(sim);

    expect(ofKind(run(sim, 60), 'opened')).toEqual([]);
    expect(shut(sim)).toBe(true);
    expect(handOf(sim, 0).work).toBe('none');
  });

  it('lights a dark torch while it burns', () => {
    const sim = hall([{ x: -1 }], { torches: ['unlit'] });
    alight(sim);
    run(sim, 1);
    expect(handOf(sim, 0)).toEqual({ work: 'relightAt', thing: 0 });

    run(sim, 70, interact(0));
    expect(sim.lights[0]?.lit).toBe(true);
    expect(shut(sim)).toBe(true);
  });

  it('scorches whoever is within 0.9 m of its middle, on either side, and none on top', () => {
    const scorchedOf = (who: readonly Placed[]): number[] => {
      const sim = hall(who);
      alight(sim);
      return ofKind(run(sim, 30), 'afflicted')
        .filter(({ effect }) => effect === 'scorched')
        .map(({ character }) => character)
        .sort();
    };

    expect(scorchedOf([{ x: -0.85 }, { stats: GOBLIN, x: 0.85, facing: 180 }])).toEqual([0, 1]);
    expect(scorchedOf([{ x: -0.95 }, { stats: GOBLIN, x: 0.95, facing: 180 }])).toEqual([]);
    expect(scorchedOf([{ x: 0, y: 3, z: 0.3 }])).toEqual([]);
  });
});

/** The tick of the hit of a Cleave across the doorway, through an open door. */
function hitTick(): number {
  const sim = hall(ACROSS, { door: 'open' });
  const [hit] = ofKind(run(sim, 120, use(0, CLEAVE)), 'hit');
  return hit?.tick ?? expect.fail();
}
const ACROSS: Placed[] = [{ x: -0.75 }, { stats: GOBLIN, x: 0.75, facing: 180 }];

describe('a blow at a door on its last tick', () => {
  /** A blow across a door that burns and has this many ticks left. */
  function struck(left: number) {
    const sim = hall(ACROSS);
    alight(sim);
    burning(sim).fuel[0] = left;
    return { sim, hits: ofKind(run(sim, 120, use(0, CLEAVE)), 'hit') };
  }

  it('hits nothing through it while it burns, nor on the tick on which it goes', () => {
    const tick = hitTick();
    expect(struck(900).hits).toEqual([]);

    // The blow is still there when the door has gone, and lands then, but not before.
    const { hits } = struck(tick);
    expect(hits.filter((hit) => hit.tick <= tick)).toEqual([]);
  });

  it('hits on the tick after', () => {
    const tick = hitTick();
    const { sim, hits } = struck(tick - 1);

    expect(hits).toHaveLength(1);
    expect(shut(sim)).toBe(false);
  });
});

describe('what a door that goes held up', () => {
  it('comes down on that tick: one who stood on it falls', () => {
    const sim = hall([{ y: 3 }]);
    alight(sim);
    const events = run(sim, LASTS + 60);

    expect(ofKind(events, 'fell').map(({ tick }) => tick)).toEqual([LASTS]);
    expect(sim.characters[0]?.position.y).toBe(0);
  });

  it('comes down: a torch lands and sets alight what it then lies by', () => {
    // It warms too slowly for the heat of the door to do it.
    const sim = hall([AWAY], { things: [barrel(0.9, 0.5, 0, { warms: 60 })], lights: [TORCH] });
    laid(sim, 0, 3, 0.5);
    alight(sim, 1);
    run(sim, LASTS - 1);
    expect(stage(sim, 0)).toBe('whole');
    run(sim, 90);

    expect(sim.lights[0]?.position.y).toBeLessThan(1);
    expect(stage(sim, 0)).toBe('burning');
  });
});

describe('the light of a door that burns', () => {
  const of = (sim: Sim, thing: number): number => burning(sim).light[thing] ?? -1;

  it('is its own, beside a burning pile, and shares with nothing', () => {
    const sim = hall([AWAY], { things: [barrel(-0.9, 0.5, 0, { lasts: 10 })] });
    lightUp(sim, 1);
    run(sim, 2);
    lightUp(sim, 0);
    run(sim, 2);

    expect(of(sim, 1)).toBeGreaterThanOrEqual(0);
    expect(of(sim, 0)).toBeGreaterThanOrEqual(0);
    expect(of(sim, 0)).not.toBe(of(sim, 1));
    expect(sim.lights[of(sim, 1)]?.position).toEqual({ x: 0, y: 1.5, z: 0 });
  });

  it('is one still where the door is put out and set alight again on one tick', () => {
    const sim = hall();
    lightUp(sim, 0);
    run(sim, 2);
    const before = sim.lights.filter(({ lit }) => lit).length;

    putOut(running(sim), 0);
    lightUp(sim, 0);
    run(sim, 2);

    expect(of(sim, 0)).toBeGreaterThanOrEqual(0);
    expect(sim.lights.filter(({ lit }) => lit)).toHaveLength(before);
    expect(running(sim).flames?.host.filter((thing) => thing === 0)).toHaveLength(1);
  });

  it('is none where none is free, and the door burns on', () => {
    const far = { lasts: 10 };
    const sim = hall([AWAY], {
      things: [barrel(8, 0, 0, far), barrel(8, 6, 0, far), barrel(8, -6, 0, far)],
    });
    [0, 1, 2].forEach((thing) => {
      lightUp(sim, thing);
    });
    run(sim, 2);
    lightUp(sim, 3);
    run(sim, 2);

    expect(of(sim, 3)).toBe(-1);
    expect(stage(sim, 3)).toBe('burning');
  });
});

describe('light through a door that burns', () => {
  const LAMP: LightPlacement = { source: source({ reach: 8 }), position: { x: -3, y: 1.5, z: 0 } };
  const NEAR = { x: -2, y: 1, z: 0 };
  const FAR_SIDE = { x: 2, y: 1, z: 0 };

  it('comes from its own fire to both sides', () => {
    const sim = hall();
    expect([lightLevelAt(sim, NEAR), lightLevelAt(sim, FAR_SIDE)]).toEqual([0, 0]);
    lightUp(sim);
    run(sim, 2);

    expect(lightLevelAt(sim, NEAR)).toBeGreaterThan(0);
    expect(lightLevelAt(sim, FAR_SIDE)).toBeGreaterThan(0);
  });

  it('lets a flame behind it be seen, by the range and the cone as ever, and nothing else', () => {
    const near: Placed = { stats: GOBLIN, x: -3, z: 0 };
    const sim = hall([near, { ...near, z: 3, facing: 180 }]);
    const beyond = { x: 2, y: 1, z: 0 };
    expect(seesPlace(sim, 0, beyond, true)).toBe(false);
    lightUp(sim);
    run(sim, 2);

    expect(seesPlace(sim, 0, beyond, true)).toBe(true);
    // For all but a flame the door is a wall as it burns.
    expect(seesPlace(sim, 0, beyond)).toBe(false);
    // Out of its cone, behind a wall, and farther than anything is seen.
    expect(seesPlace(sim, 1, beyond, true)).toBe(false);
    expect(seesPlace(sim, 0, { x: 2, y: 1, z: 8 }, true)).toBe(false);
    expect(seesPlace(sim, 0, { x: 60, y: 1, z: 0 }, true)).toBe(false);
  });

  it('shines through it from another, and after it as through an open door', () => {
    const open = hall([AWAY], { door: 'open', lights: [LAMP] });
    const sim = hall([AWAY], { lights: [LAMP] });
    expect(lightLevelAt(sim, FAR_SIDE)).toBe(0);
    lightUp(sim);
    run(sim, 2);
    // Its own fire adds to the lamp.
    const dark = hall();
    lightUp(dark);
    run(dark, 2);
    expect(lightLevelAt(sim, FAR_SIDE)).toBeGreaterThan(lightLevelAt(dark, FAR_SIDE));

    run(sim, LASTS);
    expect(lightLevelAt(sim, FAR_SIDE)).toBe(lightLevelAt(open, FAR_SIDE));
  });

  it('lets one beyond see its flame and a torch behind it, and not who holds the torch', () => {
    const characters: Placed[] = [{ x: -3 }, { stats: GOBLIN, x: 3, facing: 180 }];
    const sim = hall(characters, { torches: ['lit'] });
    const noted = (place: number) => running(sim).senses[1]?.lights[place]?.tick ?? 0;
    run(sim, 5);
    expect(noted(0)).toBe(0);
    lightUp(sim);
    run(sim, 5);

    expect(noted(0)).toBeGreaterThan(0);
    expect(noted(burning(sim).light[0] ?? -1)).toBeGreaterThan(0);
    expect(awareness(sim, 1, 0).seen).toBe(false);
  });

  it('muffles sound while it burns, and not after', () => {
    const sim = hall();
    const heard = () =>
      soundDistance(running(sim).world, { x: -3, y: 1, z: 0 }, { x: 3, y: 1, z: 0 });
    lightUp(sim);
    run(sim, 2);
    expect(heard()).toBeGreaterThan(6);
    run(sim, LASTS);
    expect(heard()).toBe(6);
  });
});

describe('a door that Snuff puts out', () => {
  const ROGUE: Placed = { skills: [SNUFF], x: -3 };
  const LAMP: LightPlacement = { source: source({ reach: 8 }), position: { x: -3, y: 1.5, z: 3 } };
  const FAR_SIDE = { x: 2, y: 1, z: 0 };
  const snuff = (skill: Skill = SNUFF) => [aim(0, 0, 0), use(0, skill)];

  it('is whole and shut, keeps its fuel, is dark beyond, and burns only what was left', () => {
    const sim = hall([ROGUE], { lights: [LAMP] });
    alight(sim);
    run(sim, 100);
    expect(canQuenchThing(sim, 0, 0)).toBe(true);
    const events = run(sim, 60, ...snuff());

    expect(ofKind(events, 'putOut')).toHaveLength(1);
    expect(stage(sim)).toBe('whole');
    expect(shut(sim)).toBe(true);
    expect(lightLevelAt(sim, FAR_SIDE)).toBe(0);
    const left = burning(sim).fuel[0] ?? 0;
    expect(left).toBeLessThan(LASTS - 99);

    alight(sim);
    run(sim, left - 1);
    expect(stage(sim)).toBe('burning');
    run(sim, 1);
    expect(stage(sim)).toBe('burnt');
    expect(shut(sim)).toBe(false);
  });
});

describe('the run of a door that burns', () => {
  it('hashes as the reference does, and otherwise for another stage of the door', () => {
    const whole = hall();
    const lit = hall();
    alight(lit);
    run(whole, LASTS + 10);
    run(lit, LASTS + 10);

    expect(hashSim(lit)).toBe(hashByBytes(running(lit)));
    expect(hashSim(lit)).not.toBe(hashSim(whole));
  });

  it('is the same when it is run again', () => {
    const play100 = (): number => {
      const sim = hall([{ x: -1 }], { torches: ['lit'] });
      play(sim, 100, { 1: [guard(0)], 2: [interact(0)], 90: [guard(0, false), move(0, -1, 0)] });
      return hashSim(sim);
    };

    expect(play100()).toBe(play100());
  });
});

describe('a run with a door that burns', () => {
  it('is refused where there is no wooden door, or two things on one', () => {
    for (const door of ['none', 'web'] as const) {
      expect(() => hall([AWAY], { door }), door).toThrow();
    }
    expect(() => hall([AWAY], { things: [doorThing(DOORWAY)] })).toThrow();
  });
});

describe('a hand that holds its torch to a door', () => {
  const AT_IT: Placed = { x: -1 };
  const held = (options: Hall = {}, characters: readonly Placed[] = [AT_IT]): Sim => {
    const sim = hall(characters, { torches: ['lit'], ...options });
    run(sim, 1, guard(0));
    return sim;
  };

  it('sets it alight in 1 s, heard 4 m, with the guard key held', () => {
    const sim = held();
    expect(handOf(sim, 0)).toEqual({ work: 'ignite', thing: 0 });
    const events = run(sim, 100, interact(0));

    expect(ofKind(events, 'ignited')).toMatchObject([
      { character: 0, thing: 0, noise: 4, tick: 62 },
    ]);
    expect(stage(sim)).toBe('burning');
    expect(burning(sim).by[0]).toBe(0);
    expect(ofKind(events, 'opened')).toEqual([]);
  });

  it('keeps at it when the key is let go', () => {
    const sim = held();
    run(sim, 10, interact(0));
    run(sim, 60, guard(0, false));

    expect(stage(sim)).toBe('burning');
  });

  it('opens it without the key, with a dark torch, and where a brain commands him', () => {
    const without = hall([AT_IT], { torches: ['lit'] });
    expect(handOf(without, 0)).toEqual({ work: 'open', thing: 0 });

    expect(handOf(held({ torches: ['unlit'] }), 0).work).toBe('open');
    expect(handOf(held({}, [{ ...AT_IT, control: 'brain' }]), 0).work).toBe('open');
  });

  it.each([
    ['listed first', 0],
    ['listed second', 1],
  ])('burns it shut though another opens it on the same tick, %s', (_name, burner) => {
    const opener = 1 - burner;
    const characters: Placed[] = [{ x: -1 }, { x: 1, facing: 180 }];
    if (burner === 1) characters.reverse();
    const torches = burner === 0 ? (['lit', null] as const) : ([null, 'lit'] as const);
    const sim = hall(characters, { torches });
    // The door takes 30 ticks to open and 60 to set alight, so both are done on tick 62.
    const events = play(sim, 80, {
      1: [guard(burner)],
      2: [interact(burner)],
      32: [interact(opener)],
    });

    expect(ofKind(events, 'ignited')).toHaveLength(1);
    expect(ofKind(events, 'opened')).toEqual([]);
    expect(stage(sim)).toBe('burning');
    expect(shut(sim)).toBe(true);
  });
});
