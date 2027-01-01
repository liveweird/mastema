// A brain that lights again what it has seen dark (rules 12 to 18 of step 11 of the fire steps): it
// walks there while nothing is amiss, lights it at its torch and walks back.
import type { RoomDoorway, UtilityPersonality } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  type Box,
  type CharacterSpawn,
  createSim,
  describeBrain,
  type LightPlacement,
  type Point,
  type Sim,
  step,
} from '../../src';
import type { Stage } from '../../src/senses/awareness';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { GOBLIN, GOBLIN_SKILLS, placed, type Placed, RULES, WARRIOR } from '../combat/fixtures';
import { source } from '../fixtures';
import { block, slab } from '../walks';
import { mindOf, ordersOf, personalityOf, tell } from './scenes';

const KEEPER = personalityOf({ weights: { snuff: 1 } });

const keeper = (who: Placed = {}, personality: UtilityPersonality = KEEPER): CharacterSpawn => ({
  ...placed({ stats: GOBLIN, skills: GOBLIN_SKILLS, ...who, control: 'brain' }),
  personality,
});

/** The player, far off: nobody notices anybody. */
const AWAY = placed({ stats: WARRIOR, x: -40 });

const brazier = (x: number, z = 0, over: Partial<LightPlacement> = {}): LightPlacement => ({
  source: source({ reach: 6 }),
  position: { x, y: 1.5, z },
  ...over,
});

const FLOOR = slab(-45, 20, -12, 12, 0);

interface Scene {
  readonly lights?: readonly LightPlacement[];
  readonly characters?: readonly CharacterSpawn[];
  /** By character id: who holds a torch, which comes after the room's own lights. */
  readonly bearers?: readonly number[];
  readonly boxes?: readonly Box[];
  readonly torchLit?: boolean;
  readonly doorways?: readonly RoomDoorway[];
}

function scene({
  lights = [brazier(5)],
  characters = [keeper(), AWAY],
  bearers = [0],
  boxes = [],
  torchLit = true,
  doorways,
}: Scene = {}): Sim {
  const solid = [FLOOR, ...boxes];
  return createSim({
    seed: 1,
    world: new FakeWorld(solid),
    boxes: solid,
    ...(doorways ? { doorways } : {}),
    lights: [
      ...lights,
      ...bearers.map((carriedBy) => ({
        source: source(),
        position: { x: 0, y: 0, z: 0 },
        carriedBy,
        lit: torchLit,
      })),
    ],
    rules: RULES,
    characters,
  });
}

const inside = (sim: Sim): RunningSim => sim as RunningSim;

function putOut(sim: Sim, light = 0): void {
  const found = inside(sim).lights[light];
  if (!found) throw new Error(`No light ${String(light)}`);
  found.lit = false;
  found.brightness = 0;
}

const placeOf = (sim: Sim, id = 0): Point => {
  const found = sim.characters[id];
  if (!found) throw new Error(`No character ${String(id)}`);
  return { ...found.position };
};

/** How far from where it started one stands, seen from above. */
const off = (sim: Sim, post: Point, id = 0): number => {
  const { x, z } = placeOf(sim, id);
  return Math.hypot(x - post.x, z - post.z);
};

interface Told {
  /** The ticks on which a brain asked its hand. */
  readonly asked: { tick: number; character: number }[];
  readonly kindled: { tick: number; character: number; light: number }[];
  quenched: number;
  /** The farthest that the one listed first came from where it started. */
  farthest: number;
}

function run(sim: Sim, ticks: number, before: () => void = () => undefined): Told {
  const told: Told = { asked: [], kindled: [], quenched: 0, farthest: 0 };
  const post = placeOf(sim);
  for (let count = 0; count < ticks; count += 1) {
    before();
    step(sim);
    for (const order of ordersOf(sim)) {
      if (order.kind === 'interact')
        told.asked.push({ tick: sim.tick, character: order.character });
    }
    for (const event of sim.events) {
      if (event.kind === 'kindled') {
        const { character, light } = event;
        told.kindled.push({ tick: sim.tick, character, light });
      }
      if (event.kind === 'quenched') told.quenched += 1;
    }
    told.farthest = Math.max(told.farthest, off(sim, post));
  }
  return told;
}

describe('a light that a bearer sees to be dark', () => {
  it('is lit again, a reaction and a walk later, and he walks back and turns as he stood', () => {
    const sim = scene();
    run(sim, 30);
    putOut(sim);
    const dark = sim.tick + 1;
    const post = placeOf(sim);
    const told = run(sim, 600);

    expect(told.asked).toHaveLength(1);
    // A reaction of 12 ticks, and over 3 m of walk at 3.4 m/s.
    expect(told.asked[0]?.tick).toBeGreaterThan(dark + 12 + 50);
    // The second that the light asks for.
    expect(told.kindled).toEqual([
      { tick: (told.asked[0]?.tick ?? 0) + 60, character: 0, light: 0 },
    ]);
    expect(told.quenched).toBe(0);
    expect(sim.lights[0]?.lit).toBe(true);
    expect(told.farthest).toBeGreaterThan(3);
    expect(off(sim, post)).toBeLessThan(0.15);
    expect(sim.characters[0]?.facing.x).toBeGreaterThan(0.999);
    expect(mindOf(sim, 0).stage).toBe('unaware');
  });

  it('is lit without a number drawn', () => {
    const sim = scene();
    putOut(sim);
    const drawn = () => [describeBrain(sim, 0).random, inside(sim).chance.state()];
    const before = drawn();
    expect(run(sim, 300).kindled).toHaveLength(1);
    expect(drawn()).toEqual(before);
  });

  it('is lit by one who gave up a search, on his way home', () => {
    const sim = scene();
    const { position } = inside(sim).characters[0] ?? { position: { x: 0, z: 0 } };
    position.z = 4;
    tell(sim, 'gaveUp', { x: -40, y: 0, z: 0 }, 0, 1);
    putOut(sim);
    // He looks for the post, which lies to the side: his first look is to the brazier.
    const facing = inside(sim).characters[0]?.facing as { x: number; z: number };
    facing.x = 5 / Math.hypot(5, 4);
    facing.z = -4 / Math.hypot(5, 4);
    const told = run(sim, 30);
    expect(mindOf(sim, 0).stage).toBe('gaveUp');
    told.kindled.push(...run(sim, 600).kindled);
    expect(told.kindled).toHaveLength(1);
    expect(off(sim, { x: 0, y: 0, z: 0 })).toBeLessThan(0.35);
    expect(mindOf(sim, 0).stage).toBe('unaware');
  });

  it.each<[Stage]>([['suspicious'], ['searching'], ['alerted']])(
    'is left by one who is %s',
    (stage) => {
      const sim = scene({
        characters: [keeper({}, personalityOf({ weights: { snuff: 1, attack: 0 } })), AWAY],
      });
      putOut(sim);
      // Where he takes his foe to be is the brazier itself: he comes to it, and lets it be.
      const told = run(sim, 600, () => {
        tell(sim, stage, { x: 5, y: 0, z: 0 }, 0, 1);
      });
      expect(told.asked).toEqual([]);
      expect(sim.lights[0]?.lit).toBe(false);
    },
  );

  it.each<[string, Scene]>([
    ['behind his back', { characters: [keeper({ facing: 180 }), AWAY] }],
    ['behind a wall', { boxes: [block(2, 2.3, -3, 3)] }],
    ['beyond his sight', { lights: [brazier(16)] }],
    [
      'on a ledge that no hand gets up to',
      {
        boxes: [block(4, 6, -1, 1, 2.8)],
        lights: [brazier(4.2, 0, { position: { x: 4.2, y: 3, z: 0 } })],
      },
    ],
    [
      'an orc, whose weight on lights is 0',
      { characters: [keeper({}, personalityOf({ weights: { snuff: 0 } })), AWAY] },
    ],
    ['one whose torch is dark', { torchLit: false }],
    ['one with a free hand', { bearers: [] }],
  ])('is left: %s', (_what, given) => {
    const sim = scene(given);
    putOut(sim);
    const told = run(sim, 600);
    expect(told.asked).toEqual([]);
    expect(told.kindled).toEqual([]);
    // Nor does he take a step towards it.
    expect(told.farthest).toBeLessThan(0.01);
  });

  it('is left dark that was dark at the start', () => {
    const sim = scene({ lights: [brazier(5, 0, { lit: false })] });
    const told = run(sim, 600);
    expect(told.asked).toEqual([]);
    expect(told.farthest).toBeLessThan(0.01);
  });

  it('is not asked for through a wall that he could reach round', () => {
    // 1.4 m from him, within the reach of a hand, and a thin wall between.
    const sim = scene({ lights: [brazier(1.4)], boxes: [block(0.6, 0.8, -0.6, 0.6)] });
    const notes = inside(sim).tending?.known[0];
    if (!notes) throw new Error('No notes');
    notes[0] = 1;
    putOut(sim);
    const told = run(sim, 600);
    expect(told.asked).toHaveLength(1);
    expect(told.kindled).toHaveLength(1);
  });

  it('is come to through a door on the way, which he opens', () => {
    const walls = [block(2, 2.3, -12, -1), block(2, 2.3, 1, 12)];
    const sim = scene({
      boxes: walls,
      doorways: [
        {
          centre: { x: 2.15, y: 1.5, z: 0 },
          size: { x: 0.3, y: 3, z: 2 },
          between: [0, 1],
          door: 'shut',
        },
      ],
    });
    // He knows of it from before the door was shut.
    const notes = inside(sim).tending?.known[0];
    if (!notes) throw new Error('No notes');
    notes[0] = 1;
    putOut(sim);
    const told = run(sim, 900);
    expect(told.asked).toHaveLength(2);
    expect(told.kindled).toHaveLength(1);
    expect(inside(sim).doors?.shut[0]).toBe(0);
    expect(off(sim, { x: 0, y: 0, z: 0 })).toBeLessThan(0.15);
  });
});

describe('a light that its own side has lit again', () => {
  /** One who puts lights out, the player, and one of his side who bears and stands out of it. */
  function relitBy(who: 'player' | 'bearer'): Sim {
    const sim = scene({
      characters: [
        keeper({}, personalityOf({ weights: { snuff: 1, attack: 0 } })),
        AWAY,
        keeper({ x: -10, z: -10, facing: 180 }),
      ],
      bearers: [2],
    });
    const light = inside(sim).lights[0];
    if (!light) throw new Error('No light');
    const relight = (by: number) => {
      light.lit = true;
      light.brightness = 1;
      light.litBy = by;
    };
    const dark = () => {
      putOut(sim);
      run(sim, 30);
    };
    // The player lights it, and that is news to the goblin.
    dark();
    relight(1);
    run(sim, 30);
    if (who === 'player') return sim;
    // He puts it out again, and the bearer lights it.
    dark();
    relight(2);
    run(sim, 30);
    return sim;
  }

  it.each<[Stage, 'player' | 'bearer', number]>([
    ['suspicious', 'bearer', 0],
    ['searching', 'bearer', 0],
    ['suspicious', 'player', 1],
    ['searching', 'player', 1],
  ])('one who is %s puts it out, where the %s lit it, %i times', (stage, who, times) => {
    const sim = relitBy(who);
    const told = run(sim, 600, () => {
      tell(sim, stage, { x: 5, y: 0, z: 0 }, 0, 1);
    });
    expect(told.quenched).toBe(times);
    expect(sim.lights[0]?.lit).toBe(times === 0);
  });
});

describe('of two bearers', () => {
  const NEAR: Placed = { x: 2, z: 0 };
  const FAR: Placed = { x: 0, z: 3 };

  function both(first: Placed, second: Placed) {
    const sim = scene({
      characters: [keeper(first), keeper(second), AWAY],
      bearers: [0, 1],
    });
    putOut(sim);
    const told = run(sim, 900);
    const where = (id: number) => placeOf(sim, id);
    return { sim, told, where };
  }

  it('each goes, and the farther one turns back once the nearer has lit it, either way round', () => {
    const one = both(NEAR, FAR);
    const other = both(FAR, NEAR);

    // Both asked their hands: the farther one too, who was at it when the nearer was done.
    expect(one.told.asked.map(({ character }) => character)).toEqual([0, 1]);
    expect(other.told.asked.map(({ character }) => character)).toEqual([1, 0]);
    expect(one.told.asked.map(({ tick }) => tick)).toEqual(other.told.asked.map((a) => a.tick));
    // One lit it, and the other left off.
    expect(one.told.kindled.map(({ character }) => character)).toEqual([0]);
    expect(other.told.kindled.map(({ character }) => character)).toEqual([1]);
    expect(one.told.kindled[0]?.tick).toBe(other.told.kindled[0]?.tick);
    expect(one.told.quenched + other.told.quenched).toBe(0);
    // Each is home again.
    expect(one.where(0)).toEqual(other.where(1));
    expect(one.where(1)).toEqual(other.where(0));
    expect(one.where(0).x).toBeCloseTo(2, 0);
    expect(one.where(1).z).toBeCloseTo(3, 0);
  });

  it('who are done on the same tick: the hand gives it to one, by where he stands', () => {
    const up: Placed = { x: 1, z: 2 };
    const down: Placed = { x: 1, z: -2 };
    const one = both(up, down);
    const other = both(down, up);
    for (const { told, sim } of [one, other]) {
      expect(told.asked).toHaveLength(2);
      expect(told.asked[0]?.tick).toBe(told.asked[1]?.tick);
      expect(told.kindled).toHaveLength(1);
      expect(told.quenched).toBe(0);
      expect(sim.lights[0]?.lit).toBe(true);
    }
    // The same one of the two places, whoever is listed first.
    expect([one.told.kindled[0]?.character, other.told.kindled[0]?.character]).toEqual([1, 0]);
    expect(one.where(0)).toEqual(other.where(1));
    expect(one.where(1)).toEqual(other.where(0));
  });
});
