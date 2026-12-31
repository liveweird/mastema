// Height in what is no blow (decisions 21 to 25 of docs/milestones/m4.md): the hand, the torch that
// is let go or thrown, the arrow that comes down, the fire and the post.
import { describe, expect, it } from 'vitest';

import {
  type Box,
  type CharacterSpawn,
  type Command,
  createSim,
  describeEffects,
  handOf,
  type LightPlacement,
  lightLevelAt,
  type Sim,
  step,
  STEP,
} from '../src';
import type { Arrow } from '../src/projectiles';
import type { RunningSim } from '../src/sim';
import { FakeWorld } from '../src/testing/fake-world';
import {
  aim,
  GOBLIN,
  ofKind,
  placed,
  type Placed,
  play,
  run,
  STAB,
  use,
  WARRIOR,
} from './combat/fixtures';
import { effect, EFFECTS } from './effects/fixtures';
import { RULES, source, spawn } from './fixtures';
import { archer, arrowsIn, rulesWith, SHOT, taking } from './projectiles/fixtures';
import { known, sense } from './senses/scenes';
import { block, pit, platform, slab, stair } from './walks';

/** How high its feet are. */
type High = Placed & { readonly y?: number };

function at({ y = 0, ...rest }: High): CharacterSpawn {
  const spawn = placed(rest);
  return { ...spawn, position: { ...spawn.position, y } };
}

const HARDY = { ...WARRIOR, health: 10_000 };
const FLOOR = [slab(-30, 30, -10, 10, 0)];

const torch = (rest: Partial<LightPlacement> = {}): LightPlacement => ({
  source: source(),
  position: { x: 0, y: 0, z: 0 },
  carriedBy: 0,
  ...rest,
});

interface Options {
  readonly boxes?: readonly Box[];
  readonly lights?: readonly LightPlacement[];
  readonly characters?: readonly High[];
  readonly rules?: typeof RULES;
}

/** A sim of these boxes, which it is told of, as the game is. */
function scene({
  boxes = FLOOR,
  lights = [],
  characters = [{ stats: HARDY }],
  rules = { ...RULES, ammunition: rulesWith().ammunition, effects: EFFECTS },
}: Options = {}): Sim {
  return createSim({
    seed: 1,
    world: new FakeWorld(boxes),
    boxes,
    lights,
    rules,
    characters: characters.map(at),
  });
}

const drop: Command = { kind: 'drop', character: 0 };
const throwIt: Command = { kind: 'throw', character: 0 };
const interact: Command = { kind: 'interact', character: 0 };

const lightOf = (sim: Sim) => (sim as RunningSim).lights[0] ?? expect.fail();
const lies = (sim: Sim) => ({ ...lightOf(sim).position });

/** Lets fall what the first one carries, and gives where it lies. */
function letGo(sim: Sim) {
  step(sim, [drop]);
  return lies(sim);
}

/** Throws what the first one carries at a point, and gives where it comes to lie. */
function thrown(sim: Sim, x: number, z = -0.25) {
  run(sim, 50, aim(0, x, z), throwIt);
  expect(lightOf(sim).thrown).toBeNull();
  return lies(sim);
}

const LIES = RULES.combat.torch.lies;

describe('a torch that is let go', () => {
  it('lies in the pit when it is held over the rim of it', () => {
    // His middle is on the floor and his torch, 0.25 m ahead of it, is over the pit.
    const sim = scene({ boxes: pit(3), lights: [torch()], characters: [{ x: -0.1 }] });
    expect(letGo(sim)).toEqual({ x: 0.15, y: -2 + LIES, z: -0.25 });
  });

  it('lies on the floor when it is held short of the rim', () => {
    const sim = scene({ boxes: pit(3), lights: [torch()], characters: [{ x: -1 }] });
    expect(letGo(sim).y).toBe(LIES);
  });

  it('lies in the pit when its carrier hangs over it on the rim', () => {
    const sim = scene({ boxes: pit(3), lights: [torch()], characters: [{ x: 0.2 }] });
    expect(letGo(sim).y).toBe(-2 + LIES);
    expect(sim.characters[0]?.position.y).toBe(0);
  });

  it('lies on what is under its own place, not under its carrier', () => {
    const rubble = block(0.2, 1, -1, 1, 0.2);
    const sim = scene({ boxes: [...FLOOR, rubble], lights: [torch()], characters: [{ x: 0.1 }] });
    expect(letGo(sim).y).toBeCloseTo(0.2 + LIES, 9);
  });

  it('lies on the tread that it is held over', () => {
    // The stair rises along +x from 0: he stands on its foot and holds it over the first tread.
    const sim = scene({
      boxes: stair(8, 0.125, 0.3),
      lights: [torch()],
      characters: [{ x: -0.1 }],
    });
    expect(letGo(sim).y).toBeCloseTo(0.125 + LIES, 9);
  });

  it('lights the floor of a pit that it lies in, and not what the rim hides', () => {
    const sim = scene({ boxes: pit(6), lights: [torch()], characters: [{ x: -0.1 }] });
    letGo(sim);
    expect(lightLevelAt(sim, { x: 1, y: -1.9, z: -0.25 })).toBeGreaterThan(0.9);
    expect(lightLevelAt(sim, { x: -3, y: 0.1, z: -0.25 })).toBe(0);
    // Across the pit and well up, past the far rim, a little of it is seen.
    expect(lightLevelAt(sim, { x: 6.5, y: 2, z: -0.25 })).toBeGreaterThan(0);
  });
});

describe('a torch that is thrown', () => {
  it('lies on a sarcophagus that it comes down on', () => {
    const tomb = block(4.5, 5.5, -2, 2, 0.95);
    const sim = scene({ boxes: [...FLOOR, tomb], lights: [torch()] });
    // Thrown as far as it goes, it passes over the near edge and comes down on the lid.
    const { x, y } = thrown(sim, 10.25);
    expect(x).toBeGreaterThan(4.5);
    expect(x).toBeLessThan(5.5);
    expect(y).toBeCloseTo(0.95 + LIES, 9);
  });

  it('lies on top of a low thing that it is aimed at', () => {
    const slabs = [...FLOOR, block(4, 6, -1, 1, 0.2)];
    const { x, y } = thrown(scene({ boxes: slabs, lights: [torch()] }), 5);
    expect(x).toBeCloseTo(5, 9);
    expect(y).toBeCloseTo(0.2 + LIES, 9);
  });

  it('comes down into a pit that it is aimed over, and flies over one that it is not', () => {
    const boxes = [slab(-10, 20, -10, 10, -2), slab(-10, 4, -10, 10, 0), slab(6, 20, -10, 10, 0)];
    expect(thrown(scene({ boxes, lights: [torch()] }), 5).y).toBeCloseTo(-2 + LIES, 9);
    expect(thrown(scene({ boxes, lights: [torch()] }), 8).y).toBeCloseTo(LIES, 9);
  });

  it('comes down from a gallery to the floor below', () => {
    const sim = scene({ boxes: platform(3), lights: [torch()], characters: [{ x: -1, y: 3 }] });
    const { x, y } = thrown(sim, 4);
    expect(x).toBeCloseTo(4, 9);
    expect(y).toBeCloseTo(LIES, 9);
  });

  it('is stopped by a parapet, and lies on the gallery', () => {
    const parapet = { centre: { x: -0.15, y: 3.5, z: 0 }, size: { x: 0.3, y: 1, z: 20 } };
    const sim = scene({
      boxes: [...platform(3), parapet],
      lights: [torch()],
      characters: [{ x: -6, y: 3 }],
    });
    // From so far off it is too low to clear the parapet, 1 m high, when it gets there.
    const { x, y } = thrown(sim, 1.5);
    expect(x).toBeLessThan(-0.3);
    expect(y).toBeCloseTo(3 + LIES, 9);
  });

  it('falls at the foot of a gallery that it is thrown at from below', () => {
    const sim = scene({
      boxes: platform(3),
      lights: [torch()],
      characters: [{ x: 4, facing: 180 }],
    });
    const { x, y } = thrown(sim, -2, 0.25);
    expect(x).toBeGreaterThan(0);
    expect(y).toBeCloseTo(LIES, 9);
  });

  it('lies on the tread before the riser that it meets on a stair', () => {
    const sim = scene({
      boxes: stair(24, 0.125, 0.3),
      lights: [torch()],
      characters: [{ x: -4 }],
    });
    const { x, y } = thrown(sim, 4);
    const tread = Math.floor(x / 0.3) + 1;
    expect(tread).toBeGreaterThan(0);
    expect(y).toBeCloseTo(tread * 0.125 + LIES, 9);
  });

  it('gets up on a low thing only where there is room', () => {
    const low = block(2.85, 3.5, -1, 1, 0.2);
    // Its way passes under the shelf and ends below it.
    const shelf = { centre: { x: 3.15, y: 0.45, z: 0 }, size: { x: 0.7, y: 0.1, z: 2 } };
    const height = (...boxes: Box[]) =>
      thrown(scene({ boxes: [...FLOOR, ...boxes], lights: [torch()] }), 3).y;
    expect(height(low)).toBeCloseTo(0.2 + LIES, 9);
    expect(height(low, shelf)).toBeCloseTo(LIES, 9);
  });

  it('comes to rest at the bottom where nothing is under it', () => {
    const boxes = [slab(-10, 2, -10, 10, 0), slab(20, 30, -10, 10, -1)];
    const { x, y } = thrown(scene({ boxes, lights: [torch()] }), 6);
    expect(x).toBeCloseTo(6, 9);
    expect(y).toBe(-1 + LIES);
  });
});

/** An arrow that lies at a place, for a test of who gets at it. */
function arrowAt(y: number, x = 0.5, sim = handScene(0)): Sim {
  const arrow = arrowsIn(sim)[0] ?? expect.fail();
  Object.assign(arrow, { state: 'lying', owner: -1 } satisfies Partial<Arrow>);
  Object.assign(arrow.position, { x, y, z: 0 });
  return sim;
}

/**
 * A Warrior who would take an arrow up, by the rim of a pit or on a floor at this height, and an
 * archer far off.
 */
function handScene(y: number): Sim {
  return scene({
    boxes: pit(3),
    characters: [{ ...taking(WARRIOR, [STAB]), x: -0.1, y }, archer(20, 5, { facing: 0 })],
  });
}

describe('a hand', () => {
  it('does not take an arrow out of a pit 2 m deep', () => {
    expect(handOf(arrowAt(-2 + 0.02), 0).work).toBe('none');
    expect(handOf(arrowAt(0.02), 0).work).toBe('arrow');
  });

  it.each([0, 3])('reaches from 0.5 m under its feet to 2.5 m over them, at %s m', (floor) => {
    const work = (above: number) => handOf(arrowAt(floor + above, 0.5, handScene(floor)), 0).work;
    expect(RULES.combat.hand).toMatchObject({ above: 2.5, below: 0.5 });
    expect(work(-0.5)).toBe('arrow');
    expect(work(-0.51)).toBe('none');
    expect(work(2.5)).toBe('arrow');
    expect(work(2.51)).toBe('none');
  });

  it('does nothing at a light that has come out of its reach while it was at work', () => {
    const sim = scene({ lights: [{ source: source(), position: { x: 0.5, y: 2.2, z: 0 } }] });
    step(sim, [interact]);
    (lightOf(sim).position as { y: number }).y = 3;
    const events = run(sim, 60);
    expect(ofKind(events, 'quenched')).toEqual([]);
    expect(lightOf(sim).lit).toBe(true);
  });

  it.each([
    ['first', [0, 2], 0],
    ['second', [2, 0], 1],
  ])('gives a thing that two reach at once to the lower one, listed %s', (_, floors, lower) => {
    const sim = scene({
      lights: [{ source: source(), position: { x: 0.5, y: 2, z: 0 } }],
      characters: floors.map((y) => ({ stats: HARDY, x: 0, y })),
    });
    const events = play(sim, 60, { 1: [interact, { kind: 'interact', character: 1 }] });
    expect(ofKind(events, 'quenched')).toMatchObject([{ character: lower }]);
  });

  it('gets at a torch on the wall from below, and not at one hung too high', () => {
    const wall = (y: number): LightPlacement => ({
      source: source(),
      position: { x: 0.5, y, z: 0 },
    });
    expect(handOf(scene({ lights: [wall(2.2)] }), 0).work).toBe('quench');
    expect(handOf(scene({ lights: [wall(2.6)] }), 0).work).toBe('none');
  });
});

describe('an arrow', () => {
  const short = rulesWith({ range: 6 });

  /** An archer at the origin that shoots level along +x, at nobody. */
  const shoot = (boxes: readonly Box[], y = 0): Arrow => {
    const sim = scene({
      boxes,
      rules: short,
      characters: [{ ...archer(0, 0, { facing: 0 }), y }],
    });
    step(sim);
    play(sim, 130, { 2: [use(0, SHOT)] });
    return arrowsIn(sim)[0] ?? expect.fail();
  };

  it('shot over a pit comes down in it', () => {
    const boxes = [slab(-10, 20, -10, 10, -2), slab(-10, 4, -10, 10, 0), slab(8, 20, -10, 10, 0)];
    const arrow = shoot(boxes);
    expect(arrow.state).toBe('lying');
    expect(arrow.position.x).toBeCloseTo(6, 9);
    expect(arrow.position.y).toBeCloseTo(-2 + 0.02, 9);
  });

  it('that comes down over nothing comes to rest at the bottom', () => {
    const arrow = shoot([slab(-10, 2, -10, 10, 0), slab(20, 30, -10, 10, -1)]);
    expect(arrow.position.y).toBeCloseTo(-1 + 0.02, 9);
  });

  it('whose range ends over a low block comes down on it', () => {
    const arrow = shoot([...FLOOR, block(5, 7, -1, 1, 0.5)]);
    expect(arrow.state).toBe('lying');
    expect(arrow.position.x).toBeCloseTo(6, 9);
    expect(arrow.position.y).toBeCloseTo(0.5 + 0.02, 9);
  });

  it('that hits one on a gallery comes down at his feet', () => {
    const sim = scene({
      boxes: platform(3),
      rules: rulesWith(),
      characters: [
        { ...archer(-6, 0, { facing: 0 }), y: 3 },
        { stats: HARDY, x: -2, y: 3, facing: 180 },
      ],
    });
    step(sim);
    const events = play(sim, 130, { 2: [aim(0, -2, 0), use(0, SHOT)] });
    expect(ofKind(events, 'hit')).toMatchObject([{ character: 1, by: 0 }]);
    expect(arrowsIn(sim)[0]?.position.y).toBeCloseTo(3 + 0.02, 9);
  });

  it('shot down into the bottom lies there, and is not stuck in it', () => {
    const sim = scene({
      rules: rulesWith({ survives: { body: 1, stone: 1 } }),
      characters: [
        { ...archer(0, 0, { facing: 0 }), y: 3 },
        { stats: HARDY, x: 4, facing: 180 },
      ],
    });
    step(sim);
    play(sim, 3, { 2: [aim(0, 4, 0), use(0, SHOT)] });
    const arrow = arrowsIn(sim)[0] ?? expect.fail();
    while (sim.tick < 130 && arrow.state !== 'flight') step(sim);
    // It has left the bow on its way down to him.
    expect(arrow.way.y).toBeLessThan(0);
    // He steps out of its way, and it goes on down to the floor behind him.
    ((sim as RunningSim).characters[1]?.position ?? expect.fail()).z = 8;
    play(sim, 130);
    expect(arrow.state).toBe('lying');
    // Its way meets the floor long before its range is over.
    expect(arrow.position.x).toBeGreaterThan(4.5);
    expect(arrow.position.x).toBeLessThan(7);
    expect(arrow.position.y).toBeCloseTo(0.02, 9);
  });

  it('shot from a gallery comes down on the floor below', () => {
    const arrow = shoot(platform(3), 3);
    expect(arrow.state).toBe('lying');
    expect(arrow.position.y).toBeCloseTo(0.02, 9);
  });

  it('flies down past the height 0 to one who stands in a pit', () => {
    const boxes = pit(6);
    const sim = scene({
      boxes,
      rules: rulesWith(),
      characters: [archer(-0.1, 0, { facing: 0 }), { stats: HARDY, x: 3, y: -2, facing: 180 }],
    });
    step(sim);
    const events = play(sim, 130, { 2: [aim(0, 3, 0), use(0, SHOT)] });
    expect(ofKind(events, 'struck')).toEqual([]);
    expect(ofKind(events, 'hit')).toMatchObject([{ character: 1, by: 0 }]);
  });
});

const PYRE = source({
  id: 'pyre',
  putOut: null,
  kindle: null,
  burns: { radius: 0.9, edge: 0.45, effect: 'scorched' },
});
const SCORCHED = effect('scorched', { harm: { health: 5, every: 0.5 }, lasts: 0.5 });

/** Whether the pyre, its flame 1.6 m up, burns one whose feet are at this height. */
function burns(y: number, stats = HARDY): boolean {
  const sim = createSim({
    seed: 1,
    world: new FakeWorld([]),
    lights: [{ source: PYRE, position: { x: 0.5, y: 1.6, z: 0 } }],
    rules: { ...RULES, effects: { ...EFFECTS, scorched: SCORCHED } },
    characters: [at({ stats, y })],
  });
  step(sim);
  return describeEffects(sim, 0).length > 0;
}

describe('a fire', () => {
  it('burns one whose body comes within its radius of the flame', () => {
    expect(burns(0)).toBe(true);
    // The head of one in a hole, 0.9 m under the flame and no more.
    expect(burns(1.6 - 0.9 - WARRIOR.height + 0.01)).toBe(true);
    expect(burns(1.6 - 0.9 - WARRIOR.height - 0.01)).toBe(false);
    // The feet of one above.
    expect(burns(1.6 + 0.9 - 0.01)).toBe(true);
    expect(burns(1.6 + 0.9 + 0.01)).toBe(false);
  });

  it('does not burn one on the gallery above it, nor one in a pit under it', () => {
    expect(burns(3)).toBe(false);
    expect(burns(-2)).toBe(false);
    expect(burns(-2, { ...GOBLIN, health: 10_000 })).toBe(false);
  });
});

describe('an observer and its post', () => {
  /** A goblin that has lost its enemy and given up, at its post. */
  function givenUp(): Sim {
    const made = createSim({
      seed: 1,
      world: new FakeWorld([]),
      lights: [],
      rules: RULES,
      characters: [spawn(GOBLIN, 0, 0, 0, 'brain'), spawn(WARRIOR, 4, 0, 180)],
    });
    sense(made);
    const warrior = (made as RunningSim).characters[1] ?? expect.fail();
    warrior.position.x = -40;
    const goblin = (made as RunningSim).characters[0] ?? expect.fail();
    // Away from its post, so that it does not forget at once.
    goblin.position.z = 3;
    for (let tick = 0; tick < 1200 && known(made, 0, 1).stage !== 'gaveUp'; tick += 1) sense(made);
    expect(known(made, 0, 1).stage).toBe('gaveUp');
    goblin.position.z = 0;
    return made;
  }

  /** What the goblin makes of the enemy after a tick on its post, with its feet at this height. */
  function stageAt(y: number): string {
    const sim = givenUp();
    ((sim as RunningSim).characters[0]?.position ?? expect.fail()).y = y;
    sense(sim);
    return known(sim, 0, 1).stage;
  }

  it('is not at its post on the floor above it, nor below', () => {
    expect(stageAt(0)).toBe('unaware');
    expect(stageAt(STEP)).toBe('unaware');
    expect(stageAt(-STEP)).toBe('unaware');
    expect(stageAt(3)).toBe('gaveUp');
    expect(stageAt(-2)).toBe('gaveUp');
    expect(stageAt(0.31)).toBe('gaveUp');
  });
});
