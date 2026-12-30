// Whose light is whose among the things that burn (docs/design/light.md#things-that-burn): there are
// few spare lights, so things that stand together share one, which grows with their number. It stands
// by the flame of one of them, and goes on to another when that one is burnt.
import { apartSquared, type Burnables, byPlace, inLine } from './burnables';
import { glideTo, standAt } from './carried';
import { goOut, takeFlame } from './fires';
import { flickeredBrightness } from './light';
import type { RunningLight, RunningSim } from './sim';
import { TICKS_PER_SECOND } from './time';
import type { Point } from './world-query';

/** The light of a thing that its own has left behind, within a tick: `lend` settles it. */
const LEFT = -2;

type Fire = NonNullable<NonNullable<RunningSim['rules']>['combat']['fire']>;

/** The source that a spare light has by the flame of a thing: its own copy of that of the kind. */
function shineAs(
  { places, sources }: Burnables,
  spare: number,
  light: RunningLight,
  thing: number,
) {
  const kind = places[thing]?.kind.id ?? '';
  light.source = sources[spare]?.get(kind) ?? light.source;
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

/** Whether a light by one flame is near enough to another for its thing to share it. */
const isInShare = (
  { world }: RunningSim,
  flame: Point,
  other: Point,
  { share, rise }: Fire,
): boolean =>
  apartSquared(flame, other) <= share * share &&
  Math.abs(flame.y - other.y) <= rise &&
  inLine(world, flame, other);

/**
 * Takes each light whose thing is burnt on to another that shares it, or puts it out. It lets go of
 * those from which it has gone too far on: they are lent one as if they had just caught, or burn on
 * without.
 */
function handOn(sim: RunningSim, burnables: Burnables, fire: Fire): void {
  const { stage, flames, light, by, spares, host, swell } = burnables;
  for (let spare = 0; spare < spares.length; spare += 1) {
    const held = host[spare] ?? -1;
    if (held < 0 || stage[held] === 'burning') continue;
    const place = spares[spare] ?? -1;
    const lent = sim.lights[place];
    if (!lent) continue;
    const next = heir(sim, burnables, place, lent);
    host[spare] = next;
    const onto = flames[next];
    for (let thing = 0; thing < light.length; thing += 1) {
      const flame = flames[thing];
      if (light[thing] !== place || thing === next || !flame) continue;
      if (!onto || !isInShare(sim, flame, onto, fire)) light[thing] = LEFT;
    }
    if (next >= 0) {
      shineAs(burnables, spare, lent, next);
      takeFlame(lent, by[next] ?? -1);
      continue;
    }
    goOut(lent);
    swell[spare] = 1;
  }
}

/**
 * The spare whose light a thing shares: that of the nearest thing by whose flame one stands, within
 * `share` seen from above, within `rise` in height and in a clear line. -1 for none.
 */
function shared(sim: RunningSim, { flames, host }: Burnables, thing: number, fire: Fire): number {
  const flame = flames[thing];
  let found = -1;
  let nearest = Infinity;
  for (let spare = 0; flame && spare < host.length; spare += 1) {
    const held = host[spare] ?? -1;
    const other = flames[held];
    if (!other) continue;
    const apart = apartSquared(flame, other);
    if (apart > nearest) continue;
    const best = flames[host[found] ?? -1];
    // Of two as near, the one by where it stands first.
    if (best && apart === nearest && byPlace(other, best) >= 0) continue;
    if (!isInShare(sim, flame, other, fire)) continue;
    found = spare;
    nearest = apart;
  }
  return found;
}

/** Stands a free spare light by the flame of a thing and lights it. Returns it, or -1 with none. */
function take(sim: RunningSim, burnables: Burnables, thing: number): number {
  const { flames, by, spares, host, swell } = burnables;
  const spare = host.indexOf(-1);
  const lent = sim.lights[spares[spare] ?? -1];
  const flame = flames[thing];
  if (!lent || !flame) return -1;
  host[spare] = thing;
  swell[spare] = 1;
  shineAs(burnables, spare, lent, thing);
  standAt(lent, flame);
  takeFlame(lent, by[thing] ?? -1);
  return spare;
}

/**
 * Gives each thing that has caught on this tick, or that its light has left behind, a light: one that
 * stands near enough, or a free one. Without either it burns on and gives none, and never gets one.
 */
function lend(sim: RunningSim, burnables: Burnables, fire: Fire): void {
  const { order, stage, since, light, spares } = burnables;
  for (let at = 0; at < order.length; at += 1) {
    const thing = order[at] ?? 0;
    if (stage[thing] !== 'burning') continue;
    if (since[thing] !== sim.tick && light[thing] !== LEFT) continue;
    let spare = shared(sim, burnables, thing, fire);
    if (spare < 0) spare = take(sim, burnables, thing);
    light[thing] = spares[spare] ?? -1;
  }
}

/** How many things burn by a light. */
function sharing({ stage, light }: Burnables, place: number): number {
  let count = 0;
  for (let thing = 0; thing < light.length; thing += 1) {
    if (light[thing] === place && stage[thing] === 'burning') count += 1;
  }
  return count;
}

/**
 * Takes a lent light on towards the flame by which it is to stand, and grows or shrinks it towards
 * what suits the number that share it.
 */
function shine(sim: RunningSim, burnables: Burnables, spare: number, fire: Fire): void {
  const { places, flames, spares, host, swell } = burnables;
  const held = host[spare] ?? -1;
  const place = spares[spare] ?? -1;
  const lent = sim.lights[place];
  const flame = flames[held];
  const plain = places[held]?.source;
  if (!lent || !flame || !plain) return;
  glideTo(lent, flame, fire.glides / TICKS_PER_SECOND);
  const wanted = Math.min(fire.most, 1 + fire.grows * (sharing(burnables, place) - 1));
  const now = swell[spare] ?? 1;
  const step = fire.swells / TICKS_PER_SECOND;
  const next = Math.abs(wanted - now) <= step ? wanted : now + Math.sign(wanted - now) * step;
  swell[spare] = next;
  lent.source.brightness = plain.brightness * next;
  lent.source.reach = plain.reach * next;
  lent.brightness = flickeredBrightness(lent.source, lent.flicker);
}

/**
 * One tick of the lights of what burns, at its end: each whose thing is burnt goes on to another or
 * goes out, what has just caught gets one, and each lent one moves and grows.
 */
export function stepFireLights(sim: RunningSim): void {
  const { burnables, rules } = sim;
  const fire = rules?.combat.fire;
  if (!burnables || !fire) return;
  handOn(sim, burnables, fire);
  lend(sim, burnables, fire);
  for (let spare = 0; spare < burnables.spares.length; spare += 1) {
    shine(sim, burnables, spare, fire);
  }
}
