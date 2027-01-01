// What sets a thing alight besides a hand (docs/design/light.md#things-that-burn): the heat of a fire
// near it, a torch that comes down beside it, a burning arrow that comes to rest by it, and for oil
// that lands, either of the two that is there already. No chance is drawn, and none turns on the order
// in which things, lights, arrows or characters are listed.
import { canCatch, heatAway, ignite, inLine, type Burnables, type Warmer } from './burnables';
import { leftBy } from './carried';
import { faceTowards, isInDoor } from './doors';
import { arrowFlame } from './projectiles/alight';
import { byPlace } from './flames';
import type { RunningLight, RunningSim } from './sim';
import { TOUCH } from './sweep';
import { secondsToTicks } from './time';
import type { Point } from './world-query';

/**
 * The first of what can warm a thing that does so on this tick: a thing that was burning before it, or
 * a light that is lit. They are listed the nearest first.
 */
function warmerOf(sim: RunningSim, burnables: Burnables, thing: number): Warmer | undefined {
  const { stage, since, warmers } = burnables;
  const all = warmers[thing] ?? [];
  for (let at = 0; at < all.length; at += 1) {
    const warmer = all[at];
    if (!warmer) continue;
    if (warmer.of === 'light') {
      if (sim.lights[warmer.place]?.lit) return warmer;
    } else if (stage[warmer.place] === 'burning' && since[warmer.place] !== sim.tick) return warmer;
  }
  return undefined;
}

/** Whose doing a fire is: who set the thing alight, or lit the light; -1 for nobody. */
const doerOf = (sim: RunningSim, { by }: Burnables, { of, place }: Warmer): number =>
  (of === 'thing' ? by[place] : sim.lights[place]?.litBy) ?? -1;

/**
 * One tick of heat: a whole thing near a fire warms by one, and any other whole one cools by one, as
 * does a door that is open. One that has stood in it for as long as its kind says catches, and it is
 * the doing of whoever set the nearest of those fires alight. Two fires warm it no faster. Before the
 * fuel is taken, so what burns its last on this tick still warms. What a blow has scattered on this
 * tick warms no more (`scatter.ts`).
 */
export function stepHeat(sim: RunningSim): void {
  const { burnables } = sim;
  if (!burnables) return;
  const { stage, warmth, places } = burnables;
  for (let thing = 0; thing < stage.length; thing += 1) {
    if (stage[thing] !== 'whole') continue;
    const warmer = canCatch(sim, thing) ? warmerOf(sim, burnables, thing) : undefined;
    const heat = warmth[thing] ?? 0;
    if (!warmer) {
      if (heat > 0) warmth[thing] = heat - 1;
      continue;
    }
    warmth[thing] = heat + 1;
    if (heat + 1 >= secondsToTicks(places[thing]?.kind.warms ?? 0)) {
      ignite(sim, thing, doerOf(sim, burnables, warmer));
    }
  }
}

/** Whether a lit torch that nobody holds came down on this tick, thrown, let fall or let down. */
function cameDown(sim: RunningSim, light: RunningLight, place: number): boolean {
  if (!light.lit || light.lastCarrier === null || light.carriedBy !== null) return false;
  if (light.thrown) return false;
  return light.landedAt === sim.tick || leftBy(sim, place) !== undefined;
}

/** Scratch: the place over a torch at the height of a flame, and on the face of a door. */
const over = { x: 0, y: 0, z: 0 };
const face = { x: 0, y: 0, z: 0 };

/**
 * Whether nothing solid stands between a flame at `position` and a thing, at the height at which the
 * flame of the thing would be: lower down the thing itself is in the way. A shut door is solid. Of a
 * door the line goes to its face on that side, and one on it or in it needs none.
 */
function isClearTo(sim: RunningSim, burnables: Burnables, thing: number, position: Point): boolean {
  const flame = burnables.flames[thing];
  if (!flame) return false;
  over.x = position.x;
  over.y = flame.y;
  over.z = position.z;
  const door = sim.doors?.doorways[burnables.doors[thing] ?? -1];
  if (!door) return inLine(sim.world, over, flame);
  if (isInDoor(door, position)) return true;
  faceTowards(door, over, face);
  return inLine(sim.world, over, face);
}

/**
 * How far from a thing, seen from above, a flame at rest at `position` is that could set it alight,
 * squared: within `near` of its middle, or of a door's leaf, or of its side where `beside`, lying no
 * lower than its foot and no more than `above` over its top, and in a clear line. Else Infinity.
 */
function reachOfFlame(
  sim: RunningSim,
  burnables: Burnables,
  thing: number,
  position: Point,
  near: number,
  beside: boolean,
  above: number,
): number {
  const { places, tops, doors } = burnables;
  const place = places[thing];
  const top = tops[thing];
  if (!place || !top || !canCatch(sim, thing)) return Infinity;
  // The flame of a door is in its middle, so its top is its height further up.
  const crown = (doors[thing] ?? -1) < 0 ? top.y : top.y + place.height;
  // A pool is as flat as the floor, and what rests on that floor may be a hair under it.
  const under = place.loose ? TOUCH : 0;
  if (position.y < place.position.y - under || position.y > crown + above + TOUCH) return Infinity;
  const apart = heatAway(burnables, thing, position);
  const reach = beside ? place.radius + near : near;
  if (apart > reach * reach || !isClearTo(sim, burnables, thing, position)) return Infinity;
  return apart;
}

/**
 * The thing that can catch and that a flame at rest at `position` sets alight: the nearest, within
 * `near` of its middle, or of a door's leaf, seen from above, or of its side where `beside`, lying no
 * lower than its foot and no more than `above` over its top. -1 for none.
 */
function touched(
  sim: RunningSim,
  burnables: Burnables,
  position: Point,
  near: number,
  beside: boolean,
  above: number,
): number {
  const { order } = burnables;
  let found = -1;
  let nearest = Infinity;
  for (let at = 0; at < order.length; at += 1) {
    const thing = order[at] ?? 0;
    const apart = reachOfFlame(sim, burnables, thing, position, near, beside, above);
    if (apart >= nearest) continue;
    found = thing;
    nearest = apart;
  }
  return found;
}

/** Whether one torch has a better claim to a thing than another: nearer, or else by where it lies. */
function isBefore(burnables: Burnables, thing: number, a: RunningLight, b: RunningLight): boolean {
  const apart = heatAway(burnables, thing, a.position) - heatAway(burnables, thing, b.position);
  return apart < 0 || (apart === 0 && byPlace(a.position, b.position) < 0);
}

/**
 * Sets alight what a lit torch has come down beside, for the one who had it last. All torches of a
 * tick choose first, each the thing nearest to it, and then each thing chosen catches, by the nearest
 * of the torches at it. After the torches have moved.
 */
export function kindleByTorches(sim: RunningSim): void {
  const { burnables, rules, lights } = sim;
  const fire = rules?.combat.fire;
  if (!burnables || !fire) return;
  const { kindlers } = burnables;
  let any = false;
  for (let place = 0; place < lights.length; place += 1) {
    const light = lights[place];
    if (!light || !cameDown(sim, light, place)) continue;
    const lies = rules.combat.torch.lies;
    const thing = touched(sim, burnables, light.position, fire.landed, false, lies);
    if (thing < 0) continue;
    const other = lights[kindlers[thing] ?? -1];
    if (!other || isBefore(burnables, thing, light, other)) kindlers[thing] = place;
    any = true;
  }
  if (!any) return;
  for (let thing = 0; thing < kindlers.length; thing += 1) {
    const light = lights[kindlers[thing] ?? -1];
    if (!light) continue;
    kindlers[thing] = -1;
    ignite(sim, thing, light.lastCarrier ?? -1);
  }
}

/**
 * Sets alight what a burning arrow that has come to rest at a place sticks in or lies by, for the one
 * who loosed it: the nearest whole thing within `fire.arrow.near` of its side and no higher over its
 * top, as a torch that comes down does.
 */
export function kindleByArrow(sim: RunningSim, at: Point, by: number): void {
  const { burnables, rules } = sim;
  const near = rules?.combat.fire?.arrow.near;
  if (!burnables || near === undefined) return;
  const thing = touched(sim, burnables, at, near, true, near);
  if (thing >= 0) ignite(sim, thing, by);
}

/** The flame at rest that lights oil as it lands, as `kindleAsItLies` finds it. */
const lying = { apart: Infinity, by: -1, at: { x: 0, y: 0, z: 0 } };

/** Takes a flame at rest for `lying` if it is the nearest to the pool so far, or by where it is. */
function offer(apart: number, position: Point, by: number): void {
  if (apart === Infinity || apart > lying.apart) return;
  if (apart === lying.apart && byPlace(position, lying.at) >= 0) return;
  lying.apart = apart;
  lying.by = by;
  Object.assign(lying.at, position);
}

/**
 * Sets alight the pool that has just been laid, if a flame lies by it already: a lit torch that nobody
 * holds, as near as one that comes down, or else a burning arrow at rest. It is the doing of whoever
 * had the nearest of the torches last, or loosed the nearest of the arrows.
 */
export function kindleAsItLies(sim: RunningSim, thing: number): void {
  const { burnables, rules, lights, arrows, flames } = sim;
  const fire = rules?.combat.fire;
  if (!burnables || !fire) return;
  lying.apart = Infinity;
  const { lies } = rules.combat.torch;
  for (const { lit, carriedBy, thrown, lastCarrier, position } of lights) {
    if (!lit || lastCarrier === null || carriedBy !== null || thrown) continue;
    const apart = reachOfFlame(sim, burnables, thing, position, fire.landed, false, lies);
    offer(apart, position, lastCarrier);
  }
  // An arrow counts only where no torch does.
  const byArrows = lying.apart === Infinity;
  const { near } = fire.arrow;
  for (let place = 0; byArrows && place < arrows.length; place += 1) {
    const arrow = arrows[place];
    const left = arrowFlame(sim, place);
    // One in the air burns until it comes to rest, and lights what it lands by then.
    if (!arrow || left === 0 || left === Infinity) continue;
    const apart = reachOfFlame(sim, burnables, thing, arrow.position, near, true, near);
    offer(apart, arrow.position, flames?.arrows.by[place] ?? -1);
  }
  if (lying.apart < Infinity) ignite(sim, thing, lying.by);
}
