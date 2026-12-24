// What a character is doing, read from the fight for its stance. It decides too what shows on the
// player's own figure alone. No engine here, so that tests run it in Node.
import {
  type Action,
  actionOf,
  type Attack,
  attackOf,
  type Dodge,
  dodgeOf,
  type Guard,
  guardOf,
  type Vitals,
  vitalsOf,
} from '@mastema/sim';

import type { Duel } from '../../duel';
import type { Posed } from './stance';

/** Room for the simulation to write into, for one character. */
interface Room {
  attack?: Attack;
  dodge?: Dodge;
}

/**
 * Returns a function that reads what a character is doing, `part` of the way from the tick before
 * the last to the last. It gives the same object, filled again, on every call.
 */
export function createPosedReader(duel: Duel): (id: number, part: number) => Posed {
  const action: Action = { kind: 'free', phase: null, skill: null };
  const vitals: Vitals = { health: 0, energy: 0, elapsed: 0, left: 0 };
  const guard: { -readonly [K in keyof Guard]: Guard[K] } = { elapsed: 0, parrying: false };
  const rooms: Room[] = duel.sim.characters.map(() => ({}));
  const posed: Posed = {
    kind: 'free',
    skill: null,
    elapsed: 0,
    left: 0,
    windup: 0,
    active: 0,
    recovery: 0,
    fallen: 0,
    part: 1,
    own: false,
    parrying: false,
    invulnerable: false,
    alongX: 0,
    alongZ: 0,
    tick: 0,
    jarred: null,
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
    },
    restarted: () => {
      met.length = 0;
      staggered.length = 0;
    },
  });

  const readAttack = (id: number, room: Room): void => {
    const attack = attackOf(duel.sim, id, room.attack);
    if (!attack) return;
    room.attack = attack;
    posed.windup = attack.ticks.windup;
    posed.active = attack.ticks.active;
    posed.recovery = attack.ticks.recovery;
  };

  const readGuard = (id: number): void => {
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
  const readStagger = (id: number): void => {
    const blow = staggered[id];
    if (blow !== undefined) posed.elapsed = Math.min(posed.elapsed, duel.sim.tick - blow);
  };

  const readDodge = (id: number, room: Room): void => {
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

  return (id, part) => {
    const { sim } = duel;
    const room = rooms[id] ?? {};
    actionOf(sim, id, action);
    vitalsOf(sim, id, vitals);
    const died = duel.diedAt(id);
    posed.kind = action.kind;
    posed.skill = action.skill;
    posed.elapsed = vitals.elapsed;
    posed.left = vitals.left;
    posed.fallen = died === null ? 0 : sim.tick - died;
    posed.part = part;
    posed.own = sim.characters[id]?.control === 'player';
    posed.parrying = false;
    posed.invulnerable = false;
    posed.alongX = 0;
    posed.alongZ = 0;
    posed.tick = sim.tick;
    posed.jarred = null;
    if (action.kind === 'attack') readAttack(id, room);
    else if (action.kind === 'guard') readGuard(id);
    else if (action.kind === 'dodge') readDodge(id, room);
    else if (action.kind === 'stagger') readStagger(id);
    return posed;
  };
}
