// What a character is doing, read from the fight for its stance. It decides too what shows on the
// player's own figure alone. No engine here, so that tests run it in Node.
import {
  type Action,
  actionOf,
  type ActiveEffect,
  type Attack,
  attackOf,
  type Dodge,
  dodgeOf,
  effectsOf,
  type Guard,
  guardOf,
  type Vitals,
  vitalsOf,
  wieldedOf,
  workOf,
} from '@mastema/sim';

import type { Duel } from '../../duel';
import type { Posed } from './stance';

/** Room for the simulation to write into, for one character. */
interface Room {
  attack?: Attack;
  dodge?: Dodge;
}

const createPosed = (): Posed => ({
  kind: 'free',
  skill: null,
  elapsed: 0,
  left: 0,
  windup: 0,
  active: 0,
  recovery: 0,
  every: 0,
  fallen: 0,
  part: 1,
  own: false,
  sneaking: false,
  parrying: false,
  invulnerable: false,
  poisoned: false,
  alongX: 0,
  alongZ: 0,
  tick: 0,
  jarred: null,
  torch: false,
  atDoor: false,
  drinking: false,
  wields: null,
});

/**
 * Reads what every character is doing after each tick, and returns a function that gives it, `part`
 * of the way from the tick before the last to the last. Of one that is not `live` it keeps what was
 * read last: what goes on out of sight does not show.
 */
export function createPosedReader(
  duel: Duel,
  live: (id: number) => boolean,
): (id: number, part: number) => Posed {
  const action: Action = { kind: 'free', phase: null, skill: null };
  const vitals: Vitals = { health: 0, energy: 0, elapsed: 0, left: 0 };
  const guard: { -readonly [K in keyof Guard]: Guard[K] } = { elapsed: 0, parrying: false };
  const rooms: Room[] = duel.sim.characters.map(() => ({}));
  /** By id. */
  const all: Posed[] = duel.sim.characters.map(createPosed);

  /** What lies on the player's own. */
  const active: ActiveEffect[] = [];
  const isPoisoned = (id: number): boolean => {
    effectsOf(duel.sim, id, active);
    for (let i = 0; i < active.length; i++) if (active[i]?.effect === 'poison') return true;
    return false;
  };

  /** By id: the tick on which a blow last met its guard. */
  const met: (number | undefined)[] = [];
  /** By id: the tick of the blow that staggered it last. */
  const staggered: (number | undefined)[] = [];
  duel.listen({
    ticked: (sim) => {
      for (let i = 0; i < sim.events.length; i++) {
        const event = sim.events[i];
        if (event?.kind === 'blocked') met[event.character] = sim.tick;
        else if (event?.kind === 'staggered') staggered[event.character] = sim.tick;
      }
      for (let id = 0; id < all.length; id++) if (live(id)) readAt(id);
    },
    restarted: () => {
      met.length = 0;
      staggered.length = 0;
      for (let id = 0; id < all.length; id++) readAt(id);
    },
  });

  const readAttack = (id: number, room: Room, posed: Posed): void => {
    const attack = attackOf(duel.sim, id, room.attack);
    if (!attack) return;
    room.attack = attack;
    posed.windup = attack.ticks.windup;
    posed.active = attack.ticks.active;
    posed.recovery = attack.ticks.recovery;
    posed.every = attack.ticks.every;
  };

  const readGuard = (id: number, posed: Posed): void => {
    const up = guardOf(duel.sim, id, guard);
    if (!up) return;
    posed.elapsed = up.elapsed;
    posed.parrying = up.parrying;
    const blow = met[id];
    // A blow that met the guard before this one has nothing to do with it.
    if (blow !== undefined && duel.sim.tick - blow <= up.elapsed) {
      posed.jarred = duel.sim.tick - blow;
    }
  };

  /** A blow in the middle of a stagger starts it again in the picture, so that it shows as a blow. */
  const readStagger = (id: number, posed: Posed): void => {
    const blow = staggered[id];
    if (blow !== undefined) posed.elapsed = Math.min(posed.elapsed, duel.sim.tick - blow);
  };

  const readDodge = (id: number, room: Room, posed: Posed): void => {
    const dodge = dodgeOf(duel.sim, id, room.dodge);
    const facing = duel.sim.characters[id]?.facing;
    if (!dodge || !facing) return;
    room.dodge = dodge;
    posed.elapsed = dodge.elapsed;
    posed.active = dodge.ticks.move;
    posed.recovery = dodge.ticks.recovery;
    posed.invulnerable = dodge.invulnerable;
    const { x, z } = dodge.direction;
    // Turned into the body's own view, which faces +z with its left at +x.
    posed.alongX = x * facing.z - z * facing.x;
    posed.alongZ = x * facing.x + z * facing.z;
  };

  /** Whether it carries a light, which a torch alone can be. */
  const carries = (id: number): boolean => {
    const { lights } = duel.sim;
    for (let i = 0; i < lights.length; i++) if (lights[i]?.carriedBy === id) return true;
    return false;
  };

  /** Whether the work of its hand is one that it does upright, but for drinking. */
  const isUpright = (id: number): boolean => {
    const work = workOf(duel.sim, id);
    return work === 'open' || work === 'shut' || work === 'leave' || work === 'wield';
  };

  const readAt = (id: number): void => {
    const { sim } = duel;
    const posed = all[id];
    const character = sim.characters[id];
    if (!posed || !character) return;
    const room = rooms[id] ?? {};
    actionOf(sim, id, action);
    vitalsOf(sim, id, vitals);
    const died = duel.diedAt(id);
    // A fall has no clip of its own yet: it shows as a stagger.
    const shows = action.kind === 'fall' ? 'stagger' : action.kind;
    posed.kind = shows === 'channel' ? 'attack' : shows;
    posed.skill = action.skill;
    posed.elapsed = vitals.elapsed;
    posed.left = vitals.left;
    posed.fallen = died === null ? 0 : sim.tick - died;
    posed.own = character.control === 'player';
    posed.poisoned = posed.own && isPoisoned(id);
    posed.sneaking =
      character.intent.pace === 'sneak' && (action.kind === 'free' || action.kind === 'guard');
    posed.parrying = false;
    posed.invulnerable = false;
    posed.alongX = 0;
    posed.alongZ = 0;
    posed.tick = sim.tick;
    posed.jarred = null;
    posed.torch = carries(id);
    posed.atDoor = action.kind === 'interact' && isUpright(id);
    posed.drinking = action.kind === 'interact' && workOf(sim, id) === 'drink';
    posed.wields = wieldedOf(sim, id);
    if (posed.kind === 'attack') readAttack(id, room, posed);
    else if (action.kind === 'guard') readGuard(id, posed);
    else if (action.kind === 'dodge') readDodge(id, room, posed);
    else if (action.kind === 'stagger') readStagger(id, posed);
  };
  for (let id = 0; id < all.length; id++) readAt(id);

  return (id, part) => {
    const posed = all[id];
    if (!posed) throw new Error(`There is no character ${String(id)}`);
    posed.part = part;
    return posed;
  };
}
