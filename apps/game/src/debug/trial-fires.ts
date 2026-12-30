// The trial of step 1 of version 0.3 (docs/milestones/m8.md): spare fire lights that wait dark from
// the load, and that a test or the debug panel lights and puts out while the run goes (`fires=`).
// The run takes a lit one for a brazier: guards who see it come and put it out, and `F` works on it.
// No rule lights one. No engine here, so that tests run it in Node.
import type { Room } from '@mastema/contracts';
import type { Point, SimLight } from '@mastema/sim';

import { type Duel, playerOf } from '../duel';
import { SPARE_FLAME } from '../scene/light-looks';

/** What a spare fire is as a light: that of a brazier, as the plan has it. */
const SOURCE = 'brazier';
/** How far under the start of the player a spare waits: out of everyone's sight and reach. */
const PARKED = 100;
/** How far before the player the panel lights one. */
const AHEAD = 2;

/**
 * The room with this many spare lights at the end of its list, dark, so that no flicker of another
 * light moves and nothing that names a light by its place is moved. As it is for none.
 */
export function withSpareFires(room: Room, spares: number): Room {
  if (spares === 0) return room;
  const { x, y, z } = room.spawns[playerOf(room) ?? 0]?.position ?? { x: 0, y: 0, z: 0 };
  const spare: Room['lights'][number] = {
    source: SOURCE,
    position: { x, y: y - PARKED, z },
    lit: false,
    mount: 'none',
    towards: null,
    carriedBy: null,
  };
  return { ...room, lights: [...room.lights, ...Array.from({ length: spares }, () => spare)] };
}

/** A light of a run that is written to. */
type Written = { -readonly [K in keyof SimLight]: SimLight[K] };

export interface TrialFires {
  /**
   * Lights the spare of this number, from 0, with its flame at `at`, or puts it out with `null`. It
   * flickers and casts its shadow from the next tick on.
   */
  readonly set: (spare: number, at: Point | null) => void;
  /** Lights a spare that is out, before the player, for the panel. Says what it did. */
  readonly light: () => string;
  /** Puts out the last of those that burn, for the panel. Says what it did. */
  readonly putOut: () => string;
}

/**
 * The hands on the spares of the run that `duel` has: the last `spares` of the first `lights`, which
 * are those of its room. A run with things that burn has its own dark ones after them. They write
 * the run directly, which no command does: a recording of such a run does not run again, and it is
 * not saved (page/save.ts).
 */
export function createTrialFires(
  duel: Pick<Duel, 'sim'>,
  spares: number,
  lights: number,
): TrialFires {
  /** Read each time, for a restart brings new lights. */
  const spareAt = (spare: number): Written => {
    const light =
      Number.isInteger(spare) && spare >= 0 && spare < spares
        ? duel.sim.lights[lights - spares + spare]
        : undefined;
    if (!light) throw new Error(`There is no spare fire ${String(spare)}`);
    return light;
  };
  /** Where each waited before it was first moved. It goes back there, and is as at the start. */
  const waits = new WeakMap<SimLight, Point>();
  const set: TrialFires['set'] = (spare, at) => {
    const light = spareAt(spare);
    const waited = waits.get(light) ?? { ...light.position };
    waits.set(light, waited);
    const { x, y, z } = at ?? waited;
    Object.assign(light.position, { x, y, z });
    light.lit = at !== null;
    light.brightness = light.lit ? light.source.brightness : 0;
  };

  /** Where the panel lights one: before the player if he can see there, and else at him. */
  const byPlayer = (): Point => {
    const player = duel.sim.characters.find(({ control }) => control === 'player');
    if (!player) return { x: 0, y: SPARE_FLAME, z: 0 };
    const { position, facing, stats } = player;
    const eyes = { x: position.x, y: position.y + stats.eyeHeight, z: position.z };
    const ahead = {
      x: position.x + facing.x * AHEAD,
      y: position.y + SPARE_FLAME,
      z: position.z + facing.z * AHEAD,
    };
    return duel.sim.world.lineOfSight(eyes, ahead)
      ? ahead
      : { x: position.x, y: ahead.y, z: position.z };
  };
  const numbers = Array.from({ length: spares }, (_, spare) => spare);
  const named = (spare: number): string => `fire ${String(spare + 1)} of ${String(spares)}`;

  return {
    set,
    light: () => {
      const spare = numbers.find((one) => !spareAt(one).lit);
      if (spare === undefined) return `All ${String(spares)} fires burn`;
      set(spare, byPlayer());
      return `Lit ${named(spare)}`;
    },
    putOut: () => {
      const spare = numbers.findLast((one) => spareAt(one).lit);
      if (spare === undefined) return 'No fire burns';
      set(spare, null);
      return `Put out ${named(spare)}`;
    },
  };
}
