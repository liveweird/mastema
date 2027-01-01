// The Warrior walks from the entrance of a dungeon to its exit (slice 14 of docs/milestones/m4.md):
// commands alone, in the game's own world. He walks it alone: those whom its kind puts there would
// stand in his way, and whether he gets past them is not asked here. That every body reaches every
// room over a thousand seeds is another proof.
import { vitalsOf } from '@mastema/sim';
import { expect, it } from 'vitest';

import { createFight } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { worldBoxesOf } from '../src/world/pieces';
import { createWorld } from '../src/world/world';
import { BURNABLES, PIECES } from '../src/content';
import { setDoorsAlight } from './alight';
import { withoutHeld } from './rooms';
import { walkTo } from './walker';

const SEEDS = Array.from({ length: 20 }, (_, index) => index + 1);

it.each(SEEDS)('walks from the start to the exit of dungeon %d', async (seed) => {
  const { room, plan } = dungeonOf(seed);
  const exit = plan.marks.find(({ mark }) => mark === 'exit')?.position;
  if (!exit) throw new Error('A dungeon has an exit');
  const world = await createWorld(worldBoxesOf(room, PIECES, BURNABLES));
  try {
    const alone = withoutHeld({ ...room, spawns: room.spawns.slice(0, 1) });
    const sim = createFight(alone, seed, world);
    let fell = 0;
    let opened = 0;
    const walk = walkTo(sim, exit, ({ events }) => {
      for (const { kind } of events) {
        if (kind === 'fell') fell += 1;
        if (kind === 'opened') opened += 1;
      }
    });

    expect(walk.arrived, `?dungeon=${String(seed)} at ${String(sim.tick)}`).toBe(true);
    expect(fell).toBe(0);
    // The exit room is behind a door.
    expect(opened).toBeGreaterThan(0);
  } finally {
    world.destroy();
  }
});

it('stands back from a door that burns, and walks on once it is gone, unscorched', async () => {
  const { room, plan } = dungeonOf(1);
  const exit = plan.marks.find(({ mark }) => mark === 'exit')?.position;
  if (!exit) throw new Error('A dungeon has an exit');
  const world = await createWorld(worldBoxesOf(room, PIECES, BURNABLES));
  try {
    const alone = withoutHeld({ ...room, spawns: room.spawns.slice(0, 1) });
    const sim = createFight(alone, 1, world);
    setDoorsAlight(sim);
    let burnt = 0;

    const walk = walkTo(sim, exit, ({ events }) => {
      burnt += events.filter(({ kind }) => kind === 'burntThrough').length;
    });

    expect(walk.arrived).toBe(true);
    expect(burnt).toBeGreaterThan(0);
    expect(vitalsOf(sim, 0).health).toBe(sim.characters[0]?.stats.health);
  } finally {
    world.destroy();
  }
});
