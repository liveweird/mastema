// Goblins with torches, with the numbers of content/ (step 11 of docs/milestones/m8.md): the fight key
// `torches` and the fight that has one, what a bearer sees and shows by his torch, and what the fire
// that it starts does to his own fight. The rules one by one, and what a torch sets alight, are in
// packages/sim/test/brain/bearer.test.ts.
import type { Fight, Room } from '@mastema/contracts';
import {
  actionOf,
  burnableOf,
  describeCombat,
  describeSenses,
  isAlight,
  secondsToTicks,
  type Sim,
  step,
} from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, CONTENT, entry, FIGHTS, PIECES, ROOMS } from '../apps/game/src/content';
import { createFight, type FightContent, roomOf, setupOf } from '../apps/game/src/duel';
import { worldBoxesOf } from '../apps/game/src/world/pieces';
import { withBot } from '../apps/game/test/difficulty/batch';
import type { RunningSim } from '../packages/sim/src/sim';

it.each(Object.values(FIGHTS).filter(({ torches }) => torches.length === 0))(
  'the fight $id, which hands out no torch, is set up as its room with its spawns',
  (fight) => {
    const room: Room = { ...entry(ROOMS, fight.room), spawns: fight.spawns };

    expect(JSON.stringify(setupOf(roomOf(fight), 1))).toBe(JSON.stringify(setupOf(room, 1)));
  },
);

const running = (sim: Sim): RunningSim => sim as RunningSim;
const positionOf = (sim: Sim, id: number) => sim.characters[id]?.position ?? expect.fail();
const dropped = (sim: Sim): boolean => sim.events.some(({ kind }) => kind === 'dropped');

describe('the fight torch-one-goblin', () => {
  const fight = entry(FIGHTS, 'torch-one-goblin');
  const duel = entry(ROOMS, 'duel');

  it('is the duel, in which the goblin holds a lit torch, the last of the lights', () => {
    const lights = roomOf(fight).lights;
    const torch = lights.at(-1);

    expect(fight.spawns).toEqual(duel.spawns);
    expect({ ...roomOf(fight), lights: lights.slice(0, -1) }).toEqual(duel);
    expect(torch).toMatchObject({ source: 'torch', mount: 'hand', lit: true, carriedBy: 1 });
    expect(setupOf(roomOf(fight), 1).characters).toEqual(setupOf(duel, 1).characters);
  });

  it.each([1, 2, 3])(
    'has him let it fall as he is alerted to the bot, and fight: seed %d',
    (seed) => {
      const room = withBot(roomOf(fight));
      const sim = createFight(room, seed, new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES)));
      const torch = room.lights.length - 1;
      let alerted = 0;
      let fell = 0;
      let struck = false;
      while (sim.tick < secondsToTicks(fight.timeOut) && !struck) {
        step(sim);
        if (running(sim).brains[1]?.mind?.stage === 'alerted') alerted ||= sim.tick;
        if (dropped(sim)) fell ||= sim.tick;
        struck = fell > 0 && actionOf(sim, 1).kind === 'attack';
      }

      expect(alerted).toBeGreaterThan(0);
      expect(fell).toBe(alerted);
      expect(sim.lights[torch]).toMatchObject({ lit: true, carriedBy: null, lastCarrier: 1 });
      expect(struck).toBe(true);
    },
  );
});

/** A floor with room for all that is asked here, no wall and no light but the torches. */
const HALL: Room = {
  ...entry(ROOMS, 'duel'),
  boxes: [{ stone: 'floor', centre: { x: 0, y: -0.15, z: 0 }, size: { x: 60, y: 0.3, z: 30 } }],
  lights: [],
};

type Spawn = Fight['spawns'][number];

const spawn = (
  character: string,
  x: number,
  z: number,
  facing = 0,
  control: Spawn['control'] = 'brain',
): Spawn => ({
  character,
  control,
  personality: control === 'brain' ? character : 'training-dummy',
  position: { x, y: 0, z },
  facing,
});

/** The Warrior, who stands where he is put: nobody gives him a command. */
const warrior = (x: number, z = 0): Spawn => spawn('warrior', x, z, 180, 'player');

interface Scene {
  readonly spawns: Spawn[];
  readonly torches?: number[];
  readonly burnables?: Room['burnables'];
  readonly seed?: number;
  readonly content?: FightContent;
}

function scene({ spawns, torches = [1], burnables = [], seed = 1, content }: Scene): Sim {
  const made = roomOf(
    { id: 'hall', room: 'hall', timeOut: 90, spawns, torches },
    { hall: { ...HALL, burnables } },
  );
  const world = new FakeWorld(worldBoxesOf(made, PIECES, BURNABLES));
  return createFight(made, seed, world, content);
}

describe('what one sees by a goblin’s torch', () => {
  // Without the flicker, which moves each of these by some tenths of a metre.
  const torch = entry(CONTENT['light-sources'], 'torch');
  const steady: FightContent = {
    ...CONTENT,
    'light-sources': {
      ...CONTENT['light-sources'],
      torch: { ...torch, flicker: { amount: 0, perSecond: 0 } },
    },
  };
  /** Whether the spawn `observer` sees the Warrior, with everyone standing as put. */
  function sees(observer: number, spawns: Spawn[], torches: number[]): boolean {
    const sim = scene({ spawns, torches, content: steady });
    step(sim);
    return describeSenses(sim, observer).others[0]?.seen ?? false;
  }
  const goblin = spawn('goblin-skirmisher', 0, 0, 0, 'player');

  it.each([
    [6, [], true],
    [7.5, [], false],
    [7.5, [1], true],
    [8, [1], false],
  ])('the bearer, of one %f m before him, with the torches %j: %s', (apart, torches, seen) => {
    expect(sees(1, [warrior(apart), goblin], torches)).toBe(seen);
  });

  it.each([
    [12.5, [1], true],
    [12.8, [1], false],
    [12.5, [], false],
  ])(
    'his friend, of one 3 m from the torch, from %f m, with the torches %j: %s',
    (apart, torches, seen) => {
      // Where the torch is held, and 3 m on.
      const [x, z] = [3.2, -0.2];
      const friend = spawn('goblin-skirmisher', x + apart, z, 180, 'player');

      expect(sees(2, [warrior(x, z), goblin, friend], torches)).toBe(seen);
    },
  );
});

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
/** How far a flame of wood scorches a goblin, from middle to middle, in metres. */
const FLAMES = 0.9;
/** He keeps 3 m from a fire, and comes back to it from no nearer than 0.3 m under that. */
const OFF = 2.7;
/** He burns from the touch, rolls it out and takes flight, which lasts this long at the least. */
const FLIGHT = secondsToTicks(4);

/** A barrel so far from where the goblin stands, at so many degrees from the way he faces, leftwards. */
function barrel(apart: number, degrees: number): Room['burnables'][number] {
  const turn = (degrees * Math.PI) / 180;
  const position = { x: apart * Math.cos(turn), y: 0, z: -apart * Math.sin(turn) };
  return { kind: 'barrel', position, turn: 0 };
}

/** What becomes of a bearer who lets his torch fall beside a barrel, with the Warrior 5 m before him. */
function lights(thing: Room['burnables'][number], seed: number) {
  const sim = scene({
    spawns: [warrior(5), spawn('goblin-skirmisher', 0, 0)],
    burnables: [thing],
    seed,
  });
  const full = describeCombat(sim, 1).health;
  let fell = 0;
  let nearest = Infinity;
  let off = Infinity;
  let acted = Infinity;
  let alight = false;
  while (sim.tick < secondsToTicks(10)) {
    step(sim);
    alight ||= isAlight(sim, 1);
    if (dropped(sim)) fell ||= sim.tick;
    if (!fell) continue;
    const { x, z } = positionOf(sim, 1);
    const far = Math.hypot(x - thing.position.x, z - thing.position.z);
    nearest = Math.min(nearest, far);
    if (far >= OFF) off = Math.min(off, sim.tick - fell);
    const does = actionOf(sim, 1).kind === 'attack' || describeCombat(sim, 1).guard.up;
    if (does && sim.tick > fell) acted = Math.min(acted, sim.tick - fell);
  }
  return {
    burns: burnableOf(sim, 0)?.stage !== 'whole',
    nearest,
    off,
    acted,
    alight,
    lost: full - describeCombat(sim, 1).health,
  };
}

describe('a bearer whose torch lights a barrel', () => {
  it.each(SEEDS)('beside his way, 1.2 m off, is never in its flames: seed %d', (seed) => {
    const his = lights(barrel(1.2, 80), seed);

    expect(his.burns).toBe(true);
    expect(his.nearest).toBeGreaterThan(FLAMES);
    expect(his.off).toBeLessThanOrEqual(secondsToTicks(1));
    expect(his.acted).toBeLessThanOrEqual(secondsToTicks(0.75));
    expect(his.lost).toBe(0);
  });

  // For one reaction he does not know of it, and walks on to his foe.
  it.each(SEEDS)(
    'on his way, 1.2 m off, catches as he passes and rolls it out: seed %d',
    (seed) => {
      const his = lights(barrel(1.2, 45), seed);

      expect(his.burns).toBe(true);
      expect(his.nearest).toBeLessThan(FLAMES);
      expect(his.alight).toBe(true);
      // Rolled out before its first harm.
      expect(his.lost).toBe(0);
      expect(his.off).toBeLessThanOrEqual(secondsToTicks(1));
      expect(his.acted).toBeGreaterThan(FLIGHT);
    },
  );

  it.each(
    SEEDS.flatMap((seed) => [
      [0, seed],
      [90, seed],
    ]),
  )('that he touches, %d degrees round, is out before it harms him: seed %d', (degrees, seed) => {
    const his = lights(barrel(0.67, degrees), seed);

    expect(his.burns).toBe(true);
    expect(his.alight).toBe(true);
    expect(his.lost).toBe(0);
    expect(his.off).toBeLessThanOrEqual(secondsToTicks(1));
  });
});

describe('the company of a bearer whose torch has lit a barrel', () => {
  const BEARER = spawn('goblin-skirmisher', 0, 0);
  const ARCHER = spawn('goblin-archer', -1.5, 0.5);
  const THING = barrel(1.2, 45);
  /** Where the goblins are held from then on: off the distance that they keep, and within `near`. */
  const POSTS = [
    { x: -2.5, z: 0.3 },
    { x: -2.5, z: 1.8 },
  ];

  /**
   * Whether one of the goblins takes flight, having lost this share of his health. The torch is let
   * fall, and then they are held side by side 3.5 m off the barrel, or off where one would be.
   */
  function flees(who: number, lost: number, company: Spawn[], fire: boolean, seed: number) {
    const sim = scene({
      spawns: [warrior(5), BEARER, ...company],
      burnables: fire ? [THING] : [],
      seed,
    });
    const fighter = running(sim).combat[who] ?? expect.fail();
    fighter.health *= 1 - lost;
    let held = false;
    let fled = false;
    while (sim.tick < secondsToTicks(10)) {
      if (held) {
        POSTS.slice(0, company.length + 1).forEach((post, at) => {
          Object.assign(positionOf(sim, at + 1), post);
        });
      }
      step(sim);
      held ||= dropped(sim);
      fled ||= sim.events.some((event) => event.kind === 'fled' && event.character === who);
    }
    expect(held).toBe(true);
    return fled;
  }

  it.each(SEEDS)('has its archer flee once he has lost a tenth of his health: seed %d', (seed) => {
    expect(flees(2, 0.1, [ARCHER], true, seed)).toBe(true);
    expect(flees(2, 0.1, [ARCHER], false, seed)).toBe(false);
  });

  it.each(SEEDS)('has the bearer flee once he has lost three tenths: seed %d', (seed) => {
    expect(flees(1, 0.3, [ARCHER], true, seed)).toBe(true);
    expect(flees(1, 0.3, [ARCHER], false, seed)).toBe(false);
  });

  it.each(SEEDS)('and none of it if the bearer came alone: seed %d', (seed) => {
    // With company he flees by this much, fire or none.
    expect(flees(1, 0.72, [ARCHER], false, seed)).toBe(true);
    expect(flees(1, 0.72, [], true, seed)).toBe(false);
  });
});
