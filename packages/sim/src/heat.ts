// What sets a thing alight besides a hand (docs/design/light.md#things-that-burn): the heat of a fire
// near it, and a torch that comes down beside it. No chance is drawn, and neither turns on the order
// in which things, lights or characters are listed.
import { apartSquared, ignite, inLine, type Burnables, type Warmer } from './burnables';
import { leftBy } from './carried';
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
 * One tick of heat: a whole thing near a fire warms by one, and any other whole one cools by one. One
 * that has stood in it for as long as its kind says catches, and it is the doing of whoever set the
 * nearest of those fires alight. Two fires warm it no faster. Before the fuel is taken, so it goes by
 * the stages as they were before the tick.
 */
export function stepHeat(sim: RunningSim): void {
  const { burnables } = sim;
  if (!burnables) return;
  const { stage, warmth, places } = burnables;
  for (let thing = 0; thing < stage.length; thing += 1) {
    if (stage[thing] !== 'whole') continue;
    const warmer = warmerOf(sim, burnables, thing);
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

/** Scratch: the place over a torch at the height of a flame. */
const over = { x: 0, y: 0, z: 0 };

/**
 * The whole thing that a torch which has come down sets alight: the nearest, within `near` of its
 * middle seen from above, that it can touch, lying no lower than its foot and no higher than on it.
 * As with heat, nothing solid may stand between, at the height at which its flame would be: lower
 * down the thing itself is in the way. A shut door is solid. -1 for none.
 */
function touched(
  sim: RunningSim,
  { places, tops, flames, order, stage }: Burnables,
  { position }: RunningLight,
  near: number,
): number {
  const lies = sim.rules?.combat.torch.lies ?? 0;
  let found = -1;
  let nearest = near * near;
  for (let at = 0; at < order.length; at += 1) {
    const thing = order[at] ?? 0;
    const place = places[thing];
    const top = tops[thing];
    const flame = flames[thing];
    if (!place || !top || !flame || stage[thing] !== 'whole') continue;
    if (position.y < place.position.y || position.y > top.y + lies + TOUCH) continue;
    const apart = apartSquared(position, place.position);
    if (apart > nearest || (found >= 0 && apart === nearest)) continue;
    over.x = position.x;
    over.y = flame.y;
    over.z = position.z;
    if (!inLine(sim.world, over, flame)) continue;
    found = thing;
    nearest = apart;
  }
  return found;
}

/** Whether one torch has a better claim to a thing than another: nearer, or else by where it lies. */
function isBefore(a: RunningLight, b: RunningLight, at: Point): boolean {
  const apart = apartSquared(a.position, at) - apartSquared(b.position, at);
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
  const { kindlers, places } = burnables;
  let any = false;
  for (let place = 0; place < lights.length; place += 1) {
    const light = lights[place];
    if (!light || !cameDown(sim, light, place)) continue;
    const thing = touched(sim, burnables, light, fire.landed);
    const at = places[thing]?.position;
    if (!at) continue;
    const other = lights[kindlers[thing] ?? -1];
    if (!other || isBefore(light, other, at)) kindlers[thing] = place;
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
