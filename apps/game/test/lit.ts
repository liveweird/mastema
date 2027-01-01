// The Hunter in the room of fire as the shots of his burning arrow play him.
import { FakeWorld } from '@mastema/sim/testing';

import { CLASSES } from '../src/classes';
import { BURNABLES, entry, PIECES, ROOMS } from '../src/content';
import { scripted, setupOfShot, type Shot, SHOTS } from '../src/debug/shots';
import { createDuel, type Duel, withClass } from '../src/duel';
import { worldBoxesOf } from '../src/world/pieces';

export const HUNTERS = withClass(entry(ROOMS, 'fire'), entry(CLASSES, 'hunter'));
export const huntersWorld = (): FakeWorld =>
  new FakeWorld(worldBoxesOf(HUNTERS, PIECES, BURNABLES));

export const shotNamed = (name: string): Shot => {
  const shot = SHOTS[name];
  if (!shot) throw new Error(`There is no shot ${name}`);
  return shot;
};

export interface LitRun {
  readonly duel: Duel;
  /** Runs one tick of the shot. */
  readonly next: () => void;
  /** Runs to this tick. */
  readonly to: (tick: number) => void;
}

export function litArrow(name: string): LitRun {
  const shot = shotNamed(name);
  const duel = createDuel({
    room: HUNTERS,
    seed: shot.seed,
    world: huntersWorld(),
    adapt: setupOfShot(shot),
  });
  const next = scripted(duel, shot);
  const to = (tick: number): void => {
    while (duel.sim.tick < tick) next();
  };
  return { duel, next, to };
}
