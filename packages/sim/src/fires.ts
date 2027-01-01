// What burns: which lights are lit, whom a fire scorches and who catches fire. `lit` changes in this
// file alone.
// docs/design/light.md says the same in words.
import type { LightSource } from '@mastema/contracts';

import { apartSquared, inLine } from './burnables';
import { torchOf } from './carried';
import { placeOf, type RunningCharacter } from './characters';
import { give, renew, takeOff } from './effects';
import { byPlace } from './flames';
import { flickeredBrightness } from './light';
import type { LightPlacement, RunningLight, RunningSim, Sim, SimRules } from './sim';
import { secondsToTicks } from './time';
import type { Point } from './world-query';

/** A round place that burns whoever stands in it, at the height of its flame. */
export interface Fire {
  readonly x: number;
  /** The height of the flame. */
  readonly y: number;
  readonly z: number;
  /** In metres, seen from above and in height. */
  readonly radius: number;
  /** How near it the edge of a broad body burns, in metres (`reachOf`). */
  readonly edge: number;
  /**
   * How far from it a brain keeps, in metres, where that is farther than it burns: only of a fire as
   * one brain takes it, and left out elsewhere (`roundOf`).
   */
  readonly keeps?: number;
}

/** Whether a flame can be taken from a light: from one that can be put out, or that burns. */
export const isFire = ({ putOut, burns }: LightSource): boolean =>
  putOut !== null || burns !== null;

/** Whether a character holds a flame: a torch that is lit, in its hand. */
export const holdsFlame = (sim: Sim, character: number): boolean =>
  torchOf(sim as RunningSim, character)?.lit === true;

/**
 * Lights a light, or puts it out, and tells who did it and how far that was heard. Its light level
 * changes on this very tick.
 */
export function setLit(
  sim: RunningSim,
  character: RunningCharacter,
  light: RunningLight,
  lit: boolean,
  noise: number,
): void {
  light.lit = lit;
  light.brightness = lit ? flickeredBrightness(light.source, light.flicker) : 0;
  if (lit) light.litBy = character.id;
  sim.events.push({
    kind: lit ? 'kindled' : 'quenched',
    character: character.id,
    light: sim.lights.indexOf(light),
    noise,
    at: placeOf(character),
  });
}

/**
 * Lights a light that is lent to what burns, or keeps it alight by another thing: for the one who set
 * the thing alight, with -1 for nobody, or for the one on whom it burns. Nothing is told: what is
 * heard and shown goes by the thing (`burnables.ts`) and by the effect.
 */
export function takeFlame(light: RunningLight, by: number): void {
  light.lit = true;
  light.brightness = flickeredBrightness(light.source, light.flicker);
  light.litBy = by < 0 ? null : by;
}

/** Puts out a light that is given back. It stays where it was. */
export function goOut(light: RunningLight): void {
  light.lit = false;
  light.brightness = 0;
}

/** The fires of a new run that the ways have to go round. Those that burn cannot be put out. */
export const firesOf = (lights: readonly LightPlacement[]): Fire[] =>
  lights.flatMap(({ source: { burns }, position: { x, y, z }, lit = true }) =>
    burns && lit ? [{ x, y, z, radius: burns.radius, edge: burns.edge }] : [],
  );

/**
 * How far from a flame, seen from above, the middle of a body of this radius is while the fire burns
 * it: the radius of the fire, or `edge` beyond the body where that is farther, so that a broad body
 * burns as its edge comes near. The one rule of it: whom a fire burns and which ways lead through
 * one.
 */
export const reachOf = ({ radius, edge }: Pick<Fire, 'radius' | 'edge'>, body: number): number =>
  Math.max(radius, body + edge);

/**
 * How far from a flame a brain with a body of this radius keeps its middle: as far as the fire burns
 * it, or `keeps` where that is farther. Ways go round it; whom it burns goes by `reachOf` alone.
 */
export const roundOf = (fire: Pick<Fire, 'radius' | 'edge' | 'keeps'>, body: number): number =>
  Math.max(reachOf(fire, body), fire.keeps ?? 0);

/**
 * Whether a fire reaches up or down to a body of this height with its feet at `feet`: some height
 * between its feet and its head within the radius of that of the flame. The one rule of it: it says
 * whom a fire burns, and which ways lead through one.
 */
export function reachesHeight(
  flame: number,
  radius: number,
  feet: number,
  height: number,
): boolean {
  return Math.max(feet - flame, flame - feet - height, 0) <= radius;
}

/**
 * Whether a body comes within the fire: its middle within its reach of the flame, seen from above,
 * and the flame near enough to it in height (`reachesHeight`).
 */
function isIn(
  { position, stats }: RunningCharacter,
  flame: Point,
  burns: Pick<Fire, 'radius' | 'edge'>,
): boolean {
  const x = position.x - flame.x;
  const z = position.z - flame.z;
  const reach = reachOf(burns, stats.radius);
  return (
    reachesHeight(flame.y, burns.radius, position.y, stats.height) && x * x + z * z <= reach * reach
  );
}

/**
 * Whether one flame is nearer to a body than another, seen from above, or as near and before it by
 * where it stands.
 */
const isNearer = (a: Point, b: Point, body: Point): boolean =>
  (apartSquared(a, body) - apartSquared(b, body) || byPlace(a, b)) < 0;

/** Writes one place over another, without anything new. */
function copyPlace(to: { x: number; y: number; z: number }, { x, y, z }: Point): void {
  to.x = x;
  to.y = y;
  to.z = z;
}

/** Notes that a character stands in flames on this tick, in one fire or in several. */
function noteFlames(
  { flames, tick }: RunningSim,
  { id, position, stats }: RunningCharacter,
  flame: Point,
  burns: Pick<Fire, 'radius' | 'edge'>,
): void {
  if (!flames) return;
  const from = flames.from[id];
  const before = flames.before[id];
  if (!from || !before) return;
  // The first of the flames that it stands in on this tick.
  const opens = flames.felt[id] !== tick;
  if (opens) {
    copyPlace(before, from);
    flames.kept[id] = flames.first[id] ?? -1;
  }
  const last = flames.last[id] ?? -1;
  if (last !== tick && last !== tick - 1) flames.since[id] = tick;
  // It comes into flames. It knows the fire that it remembered from then on as before, if that is
  // among them, whichever of them comes first.
  if (flames.since[id] === tick) {
    if (opens) flames.first[id] = tick;
    const kept = flames.kept[id] ?? -1;
    if (kept >= 0 && byPlace(flame, before) === 0) flames.first[id] = kept;
  }
  if (opens || isNearer(flame, from, position)) {
    copyPlace(from, flame);
    flames.reach[id] = reachOf(burns, stats.radius);
  }
  flames.felt[id] = tick;
  flames.last[id] = tick;
  Object.assign(flames.at[id] ?? {}, position);
  flames.used = true;
}

/** Whether a character burns. */
export function isAlight(sim: Sim, character: number): boolean {
  const { rules, effects } = sim as RunningSim;
  const burning = rules?.combat.fire?.catches.effect;
  if (burning === undefined) return false;
  // A loop, for it is asked on every tick.
  for (const { effect } of effects[character] ?? []) if (effect === burning) return true;
  return false;
}

/**
 * Sets on fire whoever has stood in flames for long enough without leaving them. While one who burns
 * stands in any, his burning begins anew on every tick, and so does the time to its next harm: in
 * them only what the fire itself gives takes health, and the burning takes its own once he is out.
 */
function catchFire(sim: RunningSim, rules: SimRules): void {
  const { flames, tick } = sim;
  const catches = rules.combat.fire?.catches;
  if (!flames?.used || !catches) return;
  const after = secondsToTicks(catches.after);
  for (const character of sim.characters) {
    if (flames.last[character.id] !== tick || character.dead) continue;
    if (renew(sim, rules, character, catches.effect, true)) continue;
    if (tick - (flames.since[character.id] ?? tick) < after) continue;
    give(sim, rules, character, catches.effect, null);
  }
}

/** Takes off one who dodges what a dodge rolls out. In flames his time to catch begins anew. */
export function rollOut(sim: RunningSim, rules: SimRules, character: RunningCharacter): void {
  takeOff(sim, rules, character, 'rolledOut');
  if (sim.flames) sim.flames.last[character.id] = -1;
}

// Scratch, made once so that a tick allocates nothing.
const over = { x: 0, y: 0, z: 0 };

/**
 * Whether nothing solid, nor a shut door, stands between a flame and the place over the middle of a
 * body at the height of the flame.
 */
function isInSight({ world }: RunningSim, flame: Point, { position }: RunningCharacter): boolean {
  over.x = position.x;
  over.y = flame.y;
  over.z = position.z;
  return inLine(world, flame, over);
}

/**
 * Gives whoever stands in the flames at a place what they give. The flames of oil, which may lie right
 * before a wall or a door, give it only with a clear line (`lined`).
 */
function scorch(
  sim: RunningSim,
  rules: SimRules,
  flame: Point,
  burns: NonNullable<LightSource['burns']>,
  lined = false,
): void {
  for (const character of sim.characters) {
    if (character.dead || !isIn(character, flame, burns)) continue;
    if (lined && !isInSight(sim, flame, character)) continue;
    noteFlames(sim, character, flame, burns);
    // Told once, and not on every tick that it stands there.
    if (!renew(sim, rules, character, burns.effect)) {
      give(sim, rules, character, burns.effect, null);
    }
  }
}

/** Whether the light at this place is one of the run's own, and none of those that are lent. */
export const isOwn = ({ flames }: RunningSim, place: number): boolean =>
  !flames || place < (flames.spares[0] ?? Infinity);

/**
 * Gives whoever stands in a fire what it gives: in that of a light of the run's own, and in that of a
 * thing that burns, at its own flame, whatever light it shares or has none. Then whoever has stood in
 * one for long enough catches fire. After the hits, so that its harm is of this tick.
 */
export function stepFires(sim: RunningSim): void {
  const { rules, burnables, lights } = sim;
  if (!rules) return;
  for (let place = 0; place < lights.length; place += 1) {
    const light = lights[place];
    // The spare lights only show what burns.
    if (!light?.lit || !light.source.burns || !isOwn(sim, place)) continue;
    scorch(sim, rules, light.position, light.source.burns);
  }
  for (let thing = 0; burnables && thing < burnables.stage.length; thing += 1) {
    if (burnables.stage[thing] !== 'burning') continue;
    const flame = burnables.flames[thing];
    const place = burnables.places[thing];
    const burns = place?.source.burns;
    if (flame && burns) scorch(sim, rules, flame, burns, place.loose);
  }
  catchFire(sim, rules);
}

/** How long putting out a light takes and how far it is heard; `null` when nobody can. */
export const putOutOf = (
  { lastCarrier, source }: Pick<RunningLight, 'lastCarrier' | 'source'>,
  { combat }: Pick<SimRules, 'combat'>,
): LightSource['putOut'] => (lastCarrier === null ? source.putOut : combat.torch.putOut);
