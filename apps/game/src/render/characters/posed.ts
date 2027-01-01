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
  inHandOf,
  isAlight,
  TICKS_PER_SECOND,
  type Vitals,
  vitalsOf,
  wieldedOf,
  type Work,
  workOf,
} from '@mastema/sim';

import { entry, LOOKS } from '../../content';
import type { Duel } from '../../duel';
import { isEnemy } from '../../level-factors';
import type { Posed } from './stance';
import { createTiring, type Poise, rest, tire } from './tired';

/** Room for the simulation to write into, for one character. */
interface Room {
  attack?: Attack;
  dodge?: Dodge;
}

/** The works of a hand that one does upright, but for drinking. */
const UPRIGHT: ReadonlySet<Work> = new Set([
  'open',
  'shut',
  'strip',
  'burnOff',
  'burn',
  'ignite',
  'relightAt',
  'lightArrowAt',
  'leave',
  'wield',
  'swap',
  'flint',
  'flintTorch',
]);

/** What one who stands and does nothing is doing. */
export const createPosed = (): Posed => ({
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
  alight: false,
  alongX: 0,
  alongZ: 0,
  tick: 0,
  jarred: null,
  torch: false,
  atDoor: false,
  drinking: false,
  wields: null,
  spent: 0,
});

/** It may be out of breath only where nothing that it does has to be read. */
const poiseOf = (kind: Action['kind']): Poise =>
  kind === 'free' || kind === 'guard' ? kind : 'busy';

/**
 * Reads what every character is doing after each tick, and returns a function that gives it, `part`
 * of the way from the tick before the last to the last. Of one that is not `live` it keeps what was
 * read last: what goes on out of sight does not show.
 *
 * Whether an enemy is tired goes by every tick from the first, so it hears them all, those of a saved
 * run that is run again too (not `drawsOnly`).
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

  /** By id: how tired each is, followed for those out of sight too. */
  const tirings = duel.sim.characters.map(createTiring);
  /** By id: for how many ticks a blow shows in its guard, as its clip is long. */
  const recoils = duel.sim.characters.map(({ stats }) => {
    const { from, to } = entry(LOOKS, stats.id).clips.jarred;
    return Math.ceil((to - from) * TICKS_PER_SECOND);
  });
  /** By id: the same as it was read last. */
  const read = duel.sim.characters.map(() => ({ before: 0, now: 0 }));

  /** By id: the tick on which a blow last met its guard. */
  const met: (number | undefined)[] = [];
  /** By id: the tick on which it last parried one, which the picture of its guard does not show. */
  const parried: (number | undefined)[] = [];
  /** By id: the tick of the blow that staggered it last. */
  const staggered: (number | undefined)[] = [];
  duel.listen({
    ticked: (sim) => {
      for (let i = 0; i < sim.events.length; i++) {
        const event = sim.events[i];
        if (event?.kind === 'blocked') met[event.character] = sim.tick;
        else if (event?.kind === 'parried') parried[event.character] = sim.tick;
        else if (event?.kind === 'staggered') staggered[event.character] = sim.tick;
      }
      for (let id = 0; id < all.length; id++) {
        follow(id);
        if (live(id)) readAt(id);
      }
    },
    restarted: () => {
      met.length = 0;
      parried.length = 0;
      staggered.length = 0;
      for (const tiring of tirings) rest(tiring);
      for (let id = 0; id < all.length; id++) readAt(id);
    },
  });

  /** The player has his bar: of his side nobody is shown to tire. */
  const follow = (id: number): void => {
    const tiring = tirings[id];
    const stats = duel.sim.characters[id]?.stats;
    if (!tiring || !stats || !isEnemy(stats)) return;
    const { sim } = duel;
    const { energy } = vitalsOf(sim, id, vitals);
    // A parry leaves no recoil in the guard: the tick itself is all that there is of it.
    const parry = parried[id] === sim.tick ? 1 : 0;
    const blow = met[id] === sim.tick ? (recoils[id] ?? 0) : parry;
    tire(tiring, energy, stats.energy, poiseOf(actionOf(sim, id, action).kind), blow);
  };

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

  /** Whether it holds a light, which a torch alone can be. */
  const carries = (id: number): boolean => {
    const { lights } = duel.sim;
    for (let i = 0; i < lights.length; i++) {
      const light = lights[i];
      if (light && inHandOf(light) === id) return true;
    }
    return false;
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
    posed.alight = isAlight(sim, id);
    posed.sneaking =
      character.intent.pace === 'sneak' && (action.kind === 'free' || action.kind === 'guard');
    posed.parrying = false;
    posed.invulnerable = false;
    posed.alongX = 0;
    posed.alongZ = 0;
    posed.tick = sim.tick;
    posed.jarred = null;
    posed.torch = carries(id);
    posed.atDoor = action.kind === 'interact' && UPRIGHT.has(workOf(sim, id));
    posed.drinking = action.kind === 'interact' && workOf(sim, id) === 'drink';
    posed.wields = wieldedOf(sim, id);
    const tiring = tirings[id];
    const last = read[id];
    if (tiring && last) {
      last.before = tiring.before;
      last.now = tiring.now;
    }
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
    const last = read[id];
    posed.spent = last ? last.before + (last.now - last.before) * part : 0;
    return posed;
  };
}
