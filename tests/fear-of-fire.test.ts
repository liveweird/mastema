// Goblins fear fire, with the real numbers (docs/design/ai.md#fear-of-fire): a crate that burns in a
// doorway holds them off and lets the orc through, and for all that they are not harmless.
import type { Room } from '@mastema/contracts';
import { arrowsOf, createSim, isAlight, secondsToTicks, type Sim, step } from '@mastema/sim';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS } from '../apps/game/src/content';
import { setupOf } from '../apps/game/src/duel';
import { worldBoxesOf } from '../apps/game/src/world/pieces';
import { putOut } from '../packages/sim/src/burnables';
import type { RunningSim } from '../packages/sim/src/sim';
import { FakeWorld } from '../packages/sim/src/testing/fake-world';
import { kindle } from '../packages/sim/test/combat/fire';

type RoomSpawn = Room['spawns'][number];

const room: Room = entry(ROOMS, 'fire');
const { lasts } = entry(BURNABLES, 'crate');
/** How long the crate burns, in ticks. */
const BURNS = secondsToTicks(lasts);
/** No goblin comes nearer to the flame than this, in metres. */
const OFF = 2.7;
/** Half the width of the gap, and where the crate stands at one of its jambs. */
const GAP = 1.3;
const CRATE = { x: 0, y: 0, z: -0.95 };

/** A wall across the hall at x = 0, on one side of the gap. */
const jamb = (side: number) => ({
  stone: 'wall' as const,
  centre: { x: 0, y: 1.35, z: (side * (5.9 + GAP)) / 2 },
  size: { x: 0.3, y: 3.3, z: 5.9 - GAP },
});

const brazier = (x: number) => ({
  source: 'brazier',
  position: { x, y: 2.2, z: 3 },
  lit: true,
  mount: 'none' as const,
  towards: null,
  carriedBy: null,
});

const spawn = (character: string, x: number, z: number): RoomSpawn => ({
  character,
  control: 'brain',
  personality: character,
  position: { x, y: 0, z },
  facing: 180,
});

/** The Warrior, who stands where he is put: nobody gives him a command. */
const warrior = (x: number, z: number): RoomSpawn => ({
  character: 'warrior',
  control: 'player',
  personality: 'training-dummy',
  position: { x, y: 0, z },
  facing: 0,
});

/** The hall of the room of fire with a wall and its gap across it, and a crate at one jamb alight. */
function doorway(spawns: RoomSpawn[], seed = 1): Sim {
  const hall: Room = {
    ...room,
    boxes: [...room.boxes, jamb(-1), jamb(1)],
    lights: [brazier(-4), brazier(4)],
    burnables: [{ kind: 'crate', position: CRATE, turn: 0 }],
    spawns,
  };
  const sim = createSim({
    ...setupOf(hall, seed),
    world: new FakeWorld(worldBoxesOf(hall, PIECES, BURNABLES)),
  });
  kindle(sim);
  return sim;
}

const offFlame = (sim: Sim, id: number): number => {
  const { x, z } = sim.characters[id]?.position ?? expect.fail();
  return Math.hypot(x - CRATE.x, z - CRATE.z);
};
const attacks = (sim: Sim, id: number): boolean =>
  (sim as RunningSim).combat[id]?.action === 'attack';

describe('a crate that burns in a doorway', () => {
  it('holds the goblins off it and lets the orc through, who does not catch fire', () => {
    const sim = doorway([
      warrior(-3.5, 0),
      spawn('goblin-skirmisher', 4.5, -1),
      spawn('goblin-skirmisher', 5, 1.5),
      spawn('goblin-archer', 6.5, 0),
      spawn('orc-warrior', 4, 0.5),
    ]);
    let nearest = Infinity;
    let through = 0;
    let caught = false;
    for (let tick = 0; tick < BURNS; tick += 1) {
      step(sim);
      nearest = Math.min(nearest, offFlame(sim, 1), offFlame(sim, 2), offFlame(sim, 3));
      if ((sim.characters[4]?.position.x ?? 0) < -0.5) through ||= sim.tick;
      caught ||= isAlight(sim, 4);
    }

    expect(nearest).toBeGreaterThan(OFF);
    expect(through).toBeGreaterThan(0);
    expect(through).toBeLessThanOrEqual(secondsToTicks(6));
    expect(caught).toBe(false);
  });
});

describe('for all that, goblins are not harmless', () => {
  it('come at one behind the crate within 5 s of it burning out, on every of 20 seeds', () => {
    const late = Array.from({ length: 20 }, (_, seed) => seed + 1).filter((seed) => {
      const sim = doorway([warrior(-2, CRATE.z), spawn('goblin-skirmisher', 4.5, 0)], seed);
      while (sim.tick < BURNS) step(sim);
      while (sim.tick < BURNS + secondsToTicks(5)) {
        step(sim);
        if (attacks(sim, 1)) return false;
      }
      return true;
    });

    expect(late).toEqual([]);
  });

  it('loose their arrows over it', () => {
    const sim = doorway([warrior(-3.5, 0.4), spawn('goblin-archer', 5, 0.4)]);
    const arrows = arrowsOf(sim, 1);
    let nearest = Infinity;
    for (let tick = 0; tick < BURNS; tick += 1) {
      step(sim);
      nearest = Math.min(nearest, offFlame(sim, 1));
    }

    expect(arrowsOf(sim, 1)).toBeLessThan(arrows);
    expect(nearest).toBeGreaterThan(OFF);
  });

  it('strike from the edge of their distance at one who stands 1.5 m beside the flame', () => {
    const sim = doorway([warrior(1.5, CRATE.z), spawn('goblin-skirmisher', 5.5, -0.5)]);
    const health = (): number => (sim as RunningSim).combat[0]?.health ?? 0;
    const full = health();
    const from: number[] = [];
    let nearest = Infinity;
    for (let tick = 0; tick < BURNS; tick += 1) {
      step(sim);
      nearest = Math.min(nearest, offFlame(sim, 1));
      if (attacks(sim, 1)) from.push(offFlame(sim, 1));
    }

    expect(from.length).toBeGreaterThan(0);
    expect(nearest).toBeGreaterThan(OFF);
    expect(health()).toBeLessThan(full);
  });
});

describe('the crate put out, as Snuff puts it out', () => {
  /** 5 s into the fire: a goblin has long taken its place before it. */
  const HELD = secondsToTicks(5);

  function held(): RunningSim {
    const sim = doorway([warrior(-2, CRATE.z), spawn('goblin-skirmisher', 4.5, 0)]) as RunningSim;
    while (sim.tick < HELD) step(sim);
    expect(offFlame(sim, 1)).toBeGreaterThan(OFF);
    return sim;
  }

  it('is passed at once by a goblin that saw it go out', () => {
    const sim = held();

    putOut(sim, 0);
    while (sim.tick < HELD + secondsToTicks(2) && offFlame(sim, 1) > OFF - 1) step(sim);

    expect(offFlame(sim, 1)).toBeLessThan(OFF - 1);
  });

  it('is kept away from by one that did not, no longer than it remembers', () => {
    const sim = held();
    /** Close by the wall on its side, from where the crate is behind the jamb. */
    const hidden = { x: 0.6, z: -4.5 };
    const hold = (): void => {
      Object.assign(sim.characters[1]?.position ?? expect.fail(), hidden);
      step(sim);
    };
    const knows = (): number => sim.views[1]?.seen.count ?? 0;
    const remembers = sim.flames?.burnsFor ?? 0;
    hold();

    putOut(sim, 0);
    let forgot = 0;
    while (sim.tick < HELD + remembers + secondsToTicks(2)) {
      hold();
      if (knows() > 0) forgot = sim.tick;
    }

    // It does not know that the fire is out, and then it forgets it.
    expect(forgot).toBeGreaterThan(HELD + remembers - secondsToTicks(2));
    expect(forgot).toBeLessThanOrEqual(HELD + remembers + secondsToTicks(1));
    expect(knows()).toBe(0);
  });
});

describe('a run without any fire', () => {
  it('says nothing of a fear of it, so its setup is as before', () => {
    const without = JSON.stringify(setupOf(entry(ROOMS, 'duel'), 1));

    expect(without).not.toContain('fearsFire');
    expect(JSON.stringify(setupOf(room, 1))).toContain(
      '"fearsFire":{"keeps":3,"near":5,"fear":0.25}',
    );
  });
});
