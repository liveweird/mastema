// Whose light is whose among what burns (docs/design/light.md#things-that-burn): there are few spare
// lights, so fires that stand together share one, which grows with their number. That of a thing stands
// by the flame of one of those that share it, and goes on to another when that one is burnt. That of a
// creature goes with it, until it burns no more. A door that burns shares with nothing.
import { apartSquared, type Burnables, inLine } from './burnables';
import { glideTo, hold, standAt } from './carried';
import type { RunningCharacter } from './characters';
import { goOut, isAlight, isOwn, takeFlame } from './fires';
import { byPlace, type Flames } from './flames';
import { flickeredBrightness } from './light';
import type { RunningLight, RunningSim } from './sim';
import { TICKS_PER_SECOND } from './time';
import type { Point } from './world-query';

/** The light of a thing that its own has left behind, within a tick: `lend` settles it. */
const LEFT = -2;

/** Whether the thing in this place is a door. */
const isDoor = ({ burnables }: RunningSim, thing: number): boolean =>
  (burnables?.doors[thing] ?? -1) >= 0;

type Fire = NonNullable<NonNullable<RunningSim['rules']>['combat']['fire']>;

/** Has a spare light shine as this source does: with its own copy of that. */
function shineAs({ sources }: Flames, spare: number, light: RunningLight, source = ''): void {
  light.source = sources[spare]?.get(source) ?? light.source;
}

/**
 * The thing that a spare light goes on to: of those that share it and to which there is a clear line
 * from where it stands, the one that will burn the longest, and then the nearest. -1 for none.
 */
function heir(sim: RunningSim, burnables: Burnables, place: number, light: RunningLight): number {
  const { order, stage, fuel, flames } = burnables;
  let found = -1;
  for (let at = 0; at < order.length; at += 1) {
    const thing = order[at] ?? 0;
    const flame = flames[thing];
    if (!flame || stage[thing] !== 'burning' || burnables.light[thing] !== place) continue;
    if (!inLine(sim.world, light.position, flame)) continue;
    const best = flames[found];
    const left = (fuel[thing] ?? 0) - (fuel[found] ?? 0);
    if (best && left < 0) continue;
    if (best && left === 0) {
      if (apartSquared(flame, light.position) >= apartSquared(best, light.position)) continue;
    }
    found = thing;
  }
  return found;
}

/** Whether a light by one flame is near enough to another for the two to share it. */
const isInShare = (
  { world }: RunningSim,
  flame: Point,
  other: Point,
  { share, rise }: Fire,
): boolean =>
  apartSquared(flame, other) <= share * share &&
  Math.abs(flame.y - other.y) <= rise &&
  inLine(world, flame, other);

/** Puts out a light that nothing burns by any more. It is free again. */
function giveBack({ host, swell }: Flames, spare: number, light: RunningLight): void {
  goOut(light);
  light.burnsOn = null;
  host[spare] = -1;
  swell[spare] = 1;
}

/** Puts out the light of each creature that burns no more, or has died. */
function endBodies(sim: RunningSim, flames: Flames): void {
  for (let spare = 0; spare < flames.spares.length; spare += 1) {
    const lent = sim.lights[flames.spares[spare] ?? -1];
    if (lent?.burnsOn == null || isAlight(sim, lent.burnsOn)) continue;
    giveBack(flames, spare, lent);
  }
}

/**
 * Takes each light whose thing is burnt on to another that shares it, or puts it out. It lets go of
 * those from which it has gone too far on: they are lent one as if they had just caught, or burn on
 * without.
 */
function handOn(sim: RunningSim, flames: Flames, burnables: Burnables, fire: Fire): void {
  const { stage, light, by, places } = burnables;
  const { spares, host } = flames;
  for (let spare = 0; spare < spares.length; spare += 1) {
    const held = host[spare] ?? -1;
    if (held < 0 || stage[held] === 'burning') continue;
    const place = spares[spare] ?? -1;
    const lent = sim.lights[place];
    if (!lent) continue;
    const next = heir(sim, burnables, place, lent);
    const onto = burnables.flames[next];
    for (let thing = 0; thing < light.length; thing += 1) {
      const flame = burnables.flames[thing];
      if (light[thing] !== place || thing === next || !flame) continue;
      if (!onto || !isInShare(sim, flame, onto, fire)) light[thing] = LEFT;
    }
    if (next < 0) {
      giveBack(flames, spare, lent);
      continue;
    }
    host[spare] = next;
    shineAs(flames, spare, lent, places[next]?.source.id);
    takeFlame(lent, by[next] ?? -1);
  }
}

/** Where the fire is by which a lent light burns: a thing's flame, or on somebody; `null` if free. */
function fireOf(sim: RunningSim, { spares, host }: Flames, spare: number): Point | null {
  const flame = sim.burnables?.flames[host[spare] ?? -1];
  if (flame) return flame;
  const lent = sim.lights[spares[spare] ?? -1];
  return lent && lent.burnsOn !== null ? lent.position : null;
}

/**
 * The spare whose light a flame shares: that of the nearest fire by which one burns, within `share`
 * seen from above, within `rise` in height and in a clear line. -1 for none. A thing shares only with
 * things, for a creature takes its light away with it. Nothing shares the light of a door.
 */
function shared(
  sim: RunningSim,
  flames: Flames,
  flame: Point,
  fire: Fire,
  of: 'thing' | 'creature',
): number {
  let found = -1;
  let nearest = Infinity;
  let best: Point | null = null;
  for (let spare = 0; spare < flames.host.length; spare += 1) {
    const host = flames.host[spare] ?? -1;
    if ((of === 'thing' && host < 0) || isDoor(sim, host)) continue;
    const other = fireOf(sim, flames, spare);
    if (!other) continue;
    const apart = apartSquared(flame, other);
    if (apart > nearest) continue;
    // Of two as near, the one by where it stands first.
    if (best && apart === nearest && byPlace(other, best) >= 0) continue;
    if (!isInShare(sim, flame, other, fire)) continue;
    found = spare;
    nearest = apart;
    best = other;
  }
  return found;
}

/**
 * A spare light to burn by a new fire, dark: a free one, and for a thing, which burns the longer, else
 * the last of those that burn on somebody, who then only glows. -1 for none.
 */
function free(sim: RunningSim, flames: Flames, of: 'thing' | 'creature'): number {
  let taken = -1;
  for (let spare = 0; spare < flames.spares.length; spare += 1) {
    if (!fireOf(sim, flames, spare)) return spare;
    if (of === 'thing' && (flames.host[spare] ?? -1) < 0) taken = spare;
  }
  const lent = sim.lights[flames.spares[taken] ?? -1];
  if (lent) giveBack(flames, taken, lent);
  return taken;
}

/**
 * Takes back the light that a door still holds as it is to be lent one: put out and set alight again
 * on one tick, it was never seen to be dark by `handOn`, and would hold two.
 */
function takeBack(sim: RunningSim, flames: Flames, thing: number): void {
  const held = flames.host.indexOf(thing);
  const lent = sim.lights[flames.spares[held] ?? -1];
  if (lent) giveBack(flames, held, lent);
}

/** Stands a spare light by the flame of a thing and lights it. Returns it, or -1 with none. */
function take(sim: RunningSim, flames: Flames, burnables: Burnables, thing: number): number {
  const flame = burnables.flames[thing];
  const spare = free(sim, flames, 'thing');
  const lent = sim.lights[flames.spares[spare] ?? -1];
  if (!lent || !flame) return -1;
  flames.host[spare] = thing;
  shineAs(flames, spare, lent, burnables.places[thing]?.source.id);
  standAt(lent, flame);
  takeFlame(lent, burnables.by[thing] ?? -1);
  flames.used = true;
  return spare;
}

/**
 * Gives each thing that has caught on this tick, or that its light has left behind, a light: one that
 * stands near enough, or a free one, and a door only a free one. Without either it burns on and gives
 * none, and never gets one.
 */
function lend(sim: RunningSim, flames: Flames, burnables: Burnables, fire: Fire): void {
  const { order, stage, since, light } = burnables;
  for (let at = 0; at < order.length; at += 1) {
    const thing = order[at] ?? 0;
    const flame = burnables.flames[thing];
    if (!flame || stage[thing] !== 'burning') continue;
    if (since[thing] !== sim.tick && light[thing] !== LEFT) continue;
    const door = isDoor(sim, thing);
    if (door) takeBack(sim, flames, thing);
    let spare = door ? -1 : shared(sim, flames, flame, fire, 'thing');
    if (spare < 0) spare = take(sim, flames, burnables, thing);
    light[thing] = flames.spares[spare] ?? -1;
  }
}

/** Scratch: where one who burns would hold his light. */
const flameOn = { x: 0, y: 0, z: 0 };

/** Whether a flame is near enough to a light of the run's own that burns, such as a pyre. */
function isByOwn(sim: RunningSim, flame: Point, fire: Fire): boolean {
  for (let place = 0; place < sim.lights.length && isOwn(sim, place); place += 1) {
    const light = sim.lights[place];
    if (!light?.lit || !light.source.burns) continue;
    if (isInShare(sim, flame, light.position, fire)) return true;
  }
  return false;
}

/**
 * Gives one who burns a light that goes with him, unless he is near enough to a fire that gives one:
 * then he only makes that grow, if it is lent. With none free he only glows, and is asked for again on
 * the next tick.
 */
function lendTo(sim: RunningSim, flames: Flames, character: RunningCharacter, fire: Fire): void {
  hold(flameOn, character);
  const near = shared(sim, flames, flameOn, fire, 'creature');
  if (near >= 0) {
    flames.bodies[near] = (flames.bodies[near] ?? 0) + 1;
    return;
  }
  if (isByOwn(sim, flameOn, fire)) return;
  const spare = free(sim, flames, 'creature');
  const lent = sim.lights[flames.spares[spare] ?? -1];
  if (!lent) return;
  lent.burnsOn = character.id;
  shineAs(flames, spare, lent, flames.body.id);
  standAt(lent, flameOn);
  takeFlame(lent, character.id);
}

/**
 * Lends to those who burn and have no light of their own, in the order of where they stand: whoever is
 * listed first must not matter.
 */
function lendToBodies(sim: RunningSim, flames: Flames, fire: Fire): void {
  const { waits, bodies, spares } = flames;
  bodies.fill(0);
  for (const { id } of sim.characters) waits[id] = isAlight(sim, id) ? 1 : 0;
  for (let spare = 0; spare < spares.length; spare += 1) {
    const bearer = sim.lights[spares[spare] ?? -1]?.burnsOn ?? null;
    if (bearer !== null) waits[bearer] = 0;
  }
  for (;;) {
    let next: RunningCharacter | null = null;
    for (const character of sim.characters) {
      if (waits[character.id] === 0) continue;
      if (!next || byPlace(character.position, next.position) < 0) next = character;
    }
    if (!next) return;
    waits[next.id] = 0;
    lendTo(sim, flames, next, fire);
  }
}

/** How many burn by a light: things, and creatures on this tick. */
function sharing(sim: RunningSim, { spares, host, bodies }: Flames, spare: number): number {
  let count = bodies[spare] ?? 0;
  if ((host[spare] ?? -1) < 0) return count + 1;
  const place = spares[spare] ?? -1;
  const { stage = [], light = [] } = sim.burnables ?? {};
  for (let thing = 0; thing < light.length; thing += 1) {
    if (light[thing] === place && stage[thing] === 'burning') count += 1;
  }
  return count;
}

/**
 * Takes a lent light on towards the flame by which it is to stand, unless it goes with somebody, and
 * grows or shrinks it towards what suits the number that share it.
 */
function shine(sim: RunningSim, flames: Flames, spare: number, fire: Fire): void {
  const held = flames.host[spare] ?? -1;
  const lent = sim.lights[flames.spares[spare] ?? -1];
  const flame = fireOf(sim, flames, spare);
  if (!lent || !flame) return;
  const plain = sim.burnables?.places[held]?.source ?? flames.body;
  if (held >= 0) glideTo(lent, flame, fire.glides / TICKS_PER_SECOND);
  const wanted = Math.min(fire.most, 1 + fire.grows * (sharing(sim, flames, spare) - 1));
  const now = flames.swell[spare] ?? 1;
  const step = fire.swells / TICKS_PER_SECOND;
  const next = Math.abs(wanted - now) <= step ? wanted : now + Math.sign(wanted - now) * step;
  flames.swell[spare] = next;
  lent.source.brightness = plain.brightness * next;
  lent.source.reach = plain.reach * next;
  lent.brightness = flickeredBrightness(lent.source, lent.flicker);
}

/**
 * One tick of the lights of what burns, at its end: that of a creature that burns no more goes out,
 * each whose thing is burnt goes on to another or goes out, what has just caught gets one, the things
 * before the creatures, and each lent one moves and grows.
 */
export function stepFireLights(sim: RunningSim): void {
  const { flames, burnables, rules } = sim;
  const fire = rules?.combat.fire;
  if (!flames || !fire) return;
  if (flames.used) endBodies(sim, flames);
  if (burnables) {
    handOn(sim, flames, burnables, fire);
    lend(sim, flames, burnables, fire);
  }
  if (!flames.used) return;
  lendToBodies(sim, flames, fire);
  for (let spare = 0; spare < flames.spares.length; spare += 1) shine(sim, flames, spare, fire);
}
