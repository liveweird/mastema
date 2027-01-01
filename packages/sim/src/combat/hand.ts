// What a character does with its free hand: it picks up an arrow, a torch or a find, takes a
// treasure, lights a light and puts one out, strikes its flint, opens or shuts a door, drinks what it
// carries or changes to a weapon of it, puts its torch away or takes it again, and leaves a run by an
// exit. A web across a way it cuts as it opens a
// door, one over a thing it cuts too, and with a lit torch it burns either, or sets alight a thing
// that burns, and with an arrow in his quiver lights it at a fire. docs/design/combat.md says the
// same in words.
import type { Drink, Wield } from '@mastema/contracts';

import { fits, wield } from '../arms';
import { ignite } from '../burnables';
import { leftBy, letDownTorches, pickUp, stowedOf, swapTorch, torchOf } from '../carried';
import { ofCharacter, placeOf, type RunningCharacter, type SimCharacter } from '../characters';
import { flipDoor, handleOf, inTheWay } from '../doors';
import { letDownPools } from '../flasks';
import { give } from '../effects';
import { exitHandle, isWayOut } from '../exits';
import { canCarry, itemAt, itemOfFind, liesAt } from '../finds';
import { holdsFlame, isFire, putOutOf, setLit } from '../fires';
import { atRest, isNearer, shakeLoose } from '../projectiles';
import { canLightArrow, lightArrow } from '../projectiles/alight';
import { takes } from '../projectiles/ammunition';
import { flareUp } from '../senses';
import type { RunningLight, RunningSim, Sim, SimRules } from '../sim';
import { secondsToTicks } from '../time';
import { handleOnFloor } from '../treasures';
import { bareThing, handleOfWeb, webOver } from '../webbed';
import { CLEARANCE, type Point } from '../world-query';
import type { Fighter } from './actions';
import { hold, wantsAnew } from './channel';
import { heal } from './damage';
import { fallThrough } from './fall';
import { inHand, isNearHand } from './reach';

/**
 * To pick up an arrow, a torch or a find, to take a treasure, to put out a light or to light one with
 * the torch in the hand, to strike a light with the flint at one that stays (`flint`) or at that torch
 * (`flintTorch`), to light that torch at a fire, to open or shut a door, to cut a web over a
 * thing (`strip`) or burn it (`burnOff`), to burn one across a way (`burn`), to set a thing that burns
 * alight (`ignite`) or to light his torch at one that does (`relightAt`), to light his next arrow at
 * a fire that stands (`lightArrow`) or at a thing that burns (`lightArrowAt`), to leave, or to drink an
 * item, to change to a weapon or from it or to put his torch away or take it again (`swap`), which
 * the hand does not find: a command asks for each. To cut a web across a way is to `open` it.
 */
export type Work =
  | 'none'
  | 'arrow'
  | 'torch'
  | 'treasure'
  | 'find'
  | 'quench'
  | 'kindle'
  | 'relight'
  | 'flint'
  | 'flintTorch'
  | 'open'
  | 'shut'
  | 'strip'
  | 'burnOff'
  | 'burn'
  | 'ignite'
  | 'relightAt'
  | 'lightArrow'
  | 'lightArrowAt'
  | 'leave'
  | 'drink'
  | 'wield'
  | 'swap';

/** What a hand is at. Plain data, for the hash walks it. */
export interface HandState {
  work: Work;
  /**
   * The place of the thing among the arrows of the run, its lights, its treasures, its finds, its
   * doorways, its webs over things, its things that burn, its exits or the items of its rules; -1 for
   * none.
   */
  thing: number;
  /** How far it is heard, in metres. */
  noise: number;
}

export const createHand = (): HandState => ({ work: 'none', thing: -1, noise: 0 });

const eyes = { x: 0, y: 0, z: 0 };

/** Whether its hand can get at a thing, with nothing solid between. */
function reaches(
  sim: RunningSim,
  { position, facing, stats }: SimCharacter,
  rules: SimRules,
  thing: Point,
): boolean {
  return inHand(position, facing, thing, rules.combat.hand) && isOpen(sim, position, stats, thing);
}

/**
 * Whether nothing solid stands between the eyes of one who stands there and a thing, in this world:
 * for a flame that is `lightWorld`.
 */
export function isOpen(
  sim: RunningSim,
  position: Point,
  { eyeHeight }: SimCharacter['stats'],
  thing: Point,
  world = sim.world,
): boolean {
  eyes.x = position.x;
  eyes.y = position.y + eyeHeight;
  eyes.z = position.z;
  return world.lineOfSight(eyes, thing);
}

/** What there is for a character to do at a light. */
function workAt(sim: RunningSim, character: SimCharacter, light: RunningLight): Work {
  const { id, stats } = character;
  const { source, lit, lastCarrier } = light;
  if (light.carriedBy !== null || light.thrown) return 'none';
  const torch = torchOf(sim, id);
  if (lastCarrier !== null) {
    // A torch on the floor. Its own side picks it up, and the other stamps it out.
    const own = ofCharacter(sim.characters, lastCarrier).stats.side === stats.side;
    // One torch each: one that is put away is still his.
    if (own) return torch || stowedOf(sim, id) ? 'none' : 'torch';
    return lit ? 'quench' : 'none';
  }
  if (!lit) return holdsFlame(sim, id) && source.kindle ? 'kindle' : 'none';
  if (torch && !torch.lit) return isFire(source) && torch.source.kindle ? 'relight' : 'none';
  // With a free hand his next arrow goes before putting the fire out.
  if (!torch && isFire(source) && canLightArrow(sim, character)) return 'lightArrow';
  return source.putOut ? 'quench' : 'none';
}

/**
 * What there is for a character to do at a web over a thing. As with a treasure, the hand of no
 * brain finds it: nor then what is under it.
 */
function workAtWeb(sim: RunningSim, { id, control }: SimCharacter): Work {
  if (control === 'brain') return 'none';
  return holdsFlame(sim, id) ? 'burnOff' : 'strip';
}

/**
 * What there is for a character to do at a thing that burns: he sets a whole one alight with a flame,
 * and lights at one in flames a dark torch, or with a free hand his next arrow, whether a light is
 * lent to it or not. No brain's hand finds any of it, as at a web. A door is found by its handle.
 */
function workAtBurnable(sim: RunningSim, character: SimCharacter, thing: number): Work {
  const { id, control } = character;
  if (control === 'brain' || (sim.burnables?.doors[thing] ?? -1) >= 0) return 'none';
  const stage = sim.burnables?.stage[thing];
  if (stage === 'whole') return holdsFlame(sim, id) ? 'ignite' : 'none';
  if (stage !== 'burning') return 'none';
  const torch = torchOf(sim, id);
  if (torch) return lightsDarkTorch(torch) ? 'relightAt' : 'none';
  return canLightArrow(sim, character) ? 'lightArrowAt' : 'none';
}

const lightsDarkTorch = ({ lit, source }: RunningLight): boolean => !lit && source.kindle !== null;

/**
 * Whether he holds his torch to a door rather than opens it: no brain commands him, his torch burns
 * and he holds the guard key. It chooses as a work begins, so to let the key go then changes nothing.
 */
const holdsTo = (sim: RunningSim, { id, control, intent }: SimCharacter): boolean =>
  control !== 'brain' && intent.guard && holdsFlame(sim, id);

/**
 * What there is for a character to do at the door of a doorway. `burns` says whether he means to set a
 * wooden one alight. While one burns the only work there is to light a dark torch at it.
 */
function workAtDoor(
  sim: RunningSim,
  character: SimCharacter,
  door: number,
  burns = holdsTo(sim, character),
): Work {
  const { id, control } = character;
  const { doors, tick } = sim;
  const doorway = doors?.doorways[door];
  if (!doors || !doorway || doorway.door === 'none') return 'none';
  // Nothing is begun at one that has just changed: who pressed to open it does not shut it instead.
  if (doors.since[door] === tick) return 'none';
  const stage = sim.burnables?.stage[doors.things[door] ?? -1];
  if (stage === 'burning') {
    const torch = control === 'brain' ? undefined : torchOf(sim, id);
    return torch && lightsDarkTorch(torch) ? 'relightAt' : 'none';
  }
  // One that has burnt through is a gap for good.
  if (doorway.door !== 'web' && doors.burned[door] === 1) return 'none';
  // To cut a whole web is to open it, but who holds a flame burns it instead.
  if (doors.shut[door] === 1) {
    if (doorway.door === 'web') return holdsFlame(sim, id) ? 'burn' : 'open';
    return stage === 'whole' && burns ? 'ignite' : 'open';
  }
  // No brain shuts a door, or two could open and shut one for ever. Nobody closes a cut web.
  return control === 'brain' || doorway.door === 'web' ? 'none' : 'shut';
}

interface Found {
  work: Work;
  thing: number;
}

// Scratch, made once so that one who asks on every frame allocates nothing.
const found: Found = { work: 'none', thing: -1 };
const towards = { x: 0, y: 0, z: 0 };
const handle = { x: 0, y: 0, z: 0 };
const nearestHandle = { x: 0, y: 0, z: 0 };
/** Where a find lies, as `liesAt` writes it. */
const lies = { x: 0, y: 0, z: 0 };
const lyingThere = { position: lies };
/** The top of a thing that burns, as `seekStanding` asks for it. */
const standingThere = { position: lies as Point };

/**
 * Takes a door for `found` whose handle the hand can get at and that is nearer to where it aims than
 * `best`, the place of what was found so far. It returns the place of what is found now.
 */
function seekDoor(
  sim: RunningSim,
  character: SimCharacter,
  rules: SimRules,
  best: Point | null,
): Point | null {
  const { doors } = sim;
  if (!doors) return best;
  const { position, stats } = character;
  // Only the doors about it, for this is asked on every frame. A handle is that little off its box.
  const count = doors.near.find(position, position, rules.combat.hand.reach + CLEARANCE);
  for (let at = 0; at < count; at += 1) {
    const door = doors.near.found[at] ?? 0;
    const doorway = doors.doorways[door];
    const work = workAtDoor(sim, character, door);
    if (!doorway || work === 'none') continue;
    handleOf(doorway, position, stats.eyeHeight, handle);
    if (best && !isNearer(towards, handle, best)) continue;
    if (!reaches(sim, character, rules, handle)) continue;
    best = Object.assign(nearestHandle, handle);
    found.work = work;
    // What fire does at a door goes by the thing that the door is.
    found.thing = work === 'ignite' || work === 'relightAt' ? (doors.things[door] ?? -1) : door;
  }
  return best;
}

/** As `seekDoor`, for a way out that is one for him. */
function seekExit(
  sim: RunningSim,
  character: SimCharacter,
  rules: SimRules,
  best: Point | null,
): void {
  const { exits } = sim;
  if (!exits) return;
  for (let place = 0; place < exits.places.length; place += 1) {
    const exit = exits.places[place];
    if (!exit || !isWayOut(exit, character)) continue;
    exitHandle(exit, character.position, character.stats.eyeHeight, handle);
    if (best && !isNearer(towards, handle, best)) continue;
    if (!reaches(sim, character, rules, handle)) continue;
    best = Object.assign(nearestHandle, handle);
    found.work = 'leave';
    found.thing = place;
  }
}

/**
 * Takes a thing that stands on a floor for `found` if the hand can get at it and it is nearer to
 * where it aims than `best`. It returns the place of what is found now. It needs no facing: such a
 * thing stands up from its floor, so the floor under a cursor that rests on it lies behind it, and
 * behind the back of one who stands on the far side of it, close by.
 */
function seekStanding(
  sim: RunningSim,
  { position, stats }: SimCharacter,
  rules: SimRules,
  thing: { readonly position: Point },
  work: Work,
  place: number,
  best: Point | null,
): Point | null {
  handleOnFloor(thing, handle);
  if (best && !isNearer(towards, handle, best)) return best;
  if (!isNearHand(position, handle, rules.combat.hand)) return best;
  if (!isOpen(sim, position, stats, handle)) return best;
  found.work = work;
  found.thing = place;
  return Object.assign(nearestHandle, handle);
}

/**
 * As `seekDoor`, for what stands or lies on a floor, before all else: a treasure or the web over it,
 * which stands in its place, a find that he has room for, and a thing that he can set alight, or light
 * his torch or an arrow at. A find that he has no room for is none for his hand, and hides nothing further off,
 * and nor is a thing that burns with which he can do neither. The hand of no brain gets at any of
 * them.
 */
function seekLying(sim: RunningSim, character: SimCharacter, rules: SimRules): Point | null {
  const { treasures, finds } = sim;
  let best: Point | null = null;
  if (character.control === 'brain') return best;
  for (let place = 0; treasures && place < treasures.places.length; place += 1) {
    const treasure = treasures.places[place];
    if (!treasure || treasures.takenBy[place] !== -1) continue;
    const web = webOver(sim.webbed, 'treasure', place);
    best =
      web < 0
        ? seekStanding(sim, character, rules, treasure, 'treasure', place, best)
        : seekStanding(sim, character, rules, treasure, workAtWeb(sim, character), web, best);
  }
  for (let place = 0; finds && place < finds.places.length; place += 1) {
    const find = finds.places[place];
    if (!find || !liesAt(sim, place, lies) || !canCarry(sim, character.id, find)) continue;
    best = seekStanding(sim, character, rules, lyingThere, 'find', place, best);
  }
  const { burnables } = sim;
  for (let thing = 0; burnables && thing < burnables.tops.length; thing += 1) {
    const top = burnables.tops[thing];
    const work = workAtBurnable(sim, character, thing);
    if (!top || work === 'none') continue;
    standingThere.position = top;
    best = seekStanding(sim, character, rules, standingThere, work, thing, best);
  }
  return best;
}

/**
 * Takes for `found` what he can strike a light on with his flint, where his hand found nothing else:
 * of the dark lights that stay where they are and can be lit, the nearest to where he aims, and
 * failing that the dark torch in his hand. It is for one whom no brain commands, who holds no flame
 * and does not wish to walk. At a door that has just changed nothing is begun, and no light beside it.
 * Nor is anything at a find that he has no room for: the press there is for the find, and he is `full`.
 */
function seekFlint(sim: RunningSim, character: SimCharacter, rules: SimRules): void {
  const { id, control, intent } = character;
  if (control === 'brain' || intent.move.x !== 0 || intent.move.z !== 0) return;
  if (holdsFlame(sim, id) || atAChangedDoor(sim, character, rules)) return;
  if (atAFindTooMany(sim, character, rules)) return;
  let best: Point | null = null;
  for (let place = 0; place < sim.lights.length; place += 1) {
    const light = sim.lights[place];
    if (!light || light.lit || (best && !isNearer(towards, light.position, best))) continue;
    // Not a torch, in a hand or out of one, and no light that is lent to what burns.
    if (light.lastCarrier !== null || light.carriedBy !== null || light.thrown) continue;
    if (light.source.kindle === null || sim.flames?.spares.includes(place)) continue;
    // A web over a light stands in its place, and is cut first.
    if (webOver(sim.webbed, 'light', place) >= 0) continue;
    if (!reaches(sim, character, rules, light.position)) continue;
    best = light.position;
    found.work = 'flint';
    found.thing = place;
  }
  if (best) return;
  const torch = torchOf(sim, id);
  if (!torch || !lightsDarkTorch(torch)) return;
  found.work = 'flintTorch';
  found.thing = sim.lights.indexOf(torch);
}

/**
 * Writes into `found` what the hand of a character would do now. Of all that it can get at it is the
 * nearest to where it aims, or to itself while it has not aimed; of two as near, the one that comes
 * first by where it is. But what stands or lies on a floor goes before every light that stays where
 * it is: a wall torch behind a reliquary is nearer to the floor under a cursor on its roof than the
 * reliquary is. His flint comes after all of it (`seekFlint`).
 */
function seek(sim: RunningSim, character: SimCharacter, rules: SimRules): void {
  const { position, intent } = character;
  towards.x = intent.aiming ? intent.aim.x : position.x;
  towards.z = intent.aiming ? intent.aim.z : position.z;
  found.work = 'none';
  found.thing = -1;
  if (atAJustBaredThing(sim, character, rules) || atAJustLitThing(sim, character, rules)) return;
  let best = seekLying(sim, character, rules);
  const lying = best !== null;
  for (let place = 0; place < sim.arrows.length; place += 1) {
    const arrow = sim.arrows[place];
    if (!arrow || !atRest(arrow)) continue;
    if (best && !isNearer(towards, arrow.position, best)) continue;
    if (!reaches(sim, character, rules, arrow.position)) continue;
    // One that he cannot take is none for his hand, and hides nothing further off.
    if (!takes(sim.arrows, character, arrow.ammunition)) continue;
    best = arrow.position;
    found.work = 'arrow';
    found.thing = place;
  }
  for (let place = 0; place < sim.lights.length; place += 1) {
    const light = sim.lights[place];
    if (!light || (best && !isNearer(towards, light.position, best))) continue;
    if (lying && light.lastCarrier === null) continue;
    // One that is lent stands by the flame of one thing for all that share it, and the hand goes to
    // those; or it burns on somebody.
    if (sim.flames?.spares.includes(place)) continue;
    // Not there yet for him, or he who is listed later would find it and no other.
    const by = leftBy(sim, place);
    if (by !== undefined && by !== character.id) continue;
    // A web over a light stands in its place for the hand, torch or no torch.
    const web = webOver(sim.webbed, 'light', place);
    const work = web < 0 ? workAt(sim, character, light) : workAtWeb(sim, character);
    if (work === 'none' || !reaches(sim, character, rules, light.position)) continue;
    best = light.position;
    found.work = work;
    found.thing = web < 0 ? place : web;
  }
  seekExit(sim, character, rules, seekDoor(sim, character, rules, best));
  if (found.work === 'none') seekFlint(sim, character, rules);
}

/**
 * What a hand would do if asked now, and at which arrow, light, treasure, find, doorway, web over a
 * thing, thing that burns or exit by its place in the run, for the picture. It gives the same object, filled again. It
 * does not say whether the character is free.
 */
export function handOf(sim: Sim, character: number): Readonly<Found> {
  const running = sim as RunningSim;
  const who = ofCharacter(running.characters, character);
  found.work = 'none';
  found.thing = -1;
  if (running.rules && !who.dead) seek(running, who, running.rules);
  return found;
}

/** What the hand of a character is at after the last tick, for the picture; `none` at nothing. */
export const workOf = (sim: Sim, character: number): Work =>
  ofCharacter((sim as RunningSim).combat, character).hand.work;

const NO_NOISE = 0;

/** How long a work takes, in seconds, and how far it is heard. */
function costOf(
  sim: RunningSim,
  rules: SimRules,
  character: SimCharacter,
  { work, thing }: Found,
): { readonly seconds: number; readonly noise: number } | null {
  const light = sim.lights[thing];
  switch (work) {
    case 'arrow':
    case 'torch':
    case 'treasure':
    case 'find':
      return { seconds: rules.combat.hand.pickUp, noise: NO_NOISE };
    case 'quench':
      return light ? putOutOf(light, rules) : null;
    case 'kindle':
      return light?.source.kindle ?? null;
    case 'flint':
    case 'flintTorch':
      return rules.combat.torch.flint;
    case 'relight':
    case 'relightAt':
      return torchOf(sim, character.id)?.source.kindle ?? null;
    case 'open':
    case 'shut':
    case 'strip':
      // Settled as the work begins: a change of pace later changes neither its time nor its noise.
      return character.intent.pace === 'sneak' ? rules.combat.door.quiet : rules.combat.door;
    case 'burn':
    case 'burnOff':
      // At any pace. A run with a web has them: `createSim` sees to it.
      return rules.combat.web?.burn ?? null;
    case 'ignite':
      // At any pace.
      return sim.burnables?.places[thing]?.kind.kindle ?? null;
    case 'lightArrow':
    case 'lightArrowAt':
      return rules.combat.fire?.arrow.kindle ?? null;
    case 'leave':
      // A run with an exit has them: `createSim` sees to it.
      return rules.combat.exit ?? null;
    case 'drink':
    case 'wield':
    case 'swap':
    case 'none':
      return null;
  }
}

/** Whether its hand gets at a door that opened or shut on this very tick. */
function atAChangedDoor(sim: RunningSim, character: SimCharacter, rules: SimRules): boolean {
  const { doors } = sim;
  if (!doors) return false;
  const { position, stats } = character;
  const count = doors.near.find(position, position, rules.combat.hand.reach + CLEARANCE);
  for (let at = 0; at < count; at += 1) {
    const door = doors.near.found[at] ?? 0;
    const doorway = doors.doorways[door];
    if (!doorway || doors.since[door] !== sim.tick) continue;
    handleOf(doorway, position, stats.eyeHeight, handle);
    if (reaches(sim, character, rules, handle)) return true;
  }
  return false;
}

/**
 * Whether its hand gets at where a web over a thing hung that went on this very tick. Nothing is begun
 * then, as at a door: not at the thing, and not at another beside it, for the press was for the web.
 */
function atAJustBaredThing(sim: RunningSim, character: SimCharacter, rules: SimRules): boolean {
  const { webbed, tick } = sim;
  if (!webbed || character.control === 'brain') return false;
  const { position, stats } = character;
  for (let web = 0; web < webbed.places.length; web += 1) {
    if (webbed.since[web] !== tick || !handleOfWeb(sim, web, handle)) continue;
    // As the hand finds them: he need not face a treasure, but a light.
    const near =
      webbed.places[web]?.over === 'treasure'
        ? isNearHand(position, handle, rules.combat.hand) && isOpen(sim, position, stats, handle)
        : reaches(sim, character, rules, handle);
    if (near) return true;
  }
  return false;
}

/** Writes into `handle` where its hand gets at a thing that burns: a door at its handle. */
function handleOfThing(sim: RunningSim, { position, stats }: SimCharacter, thing: number): boolean {
  const door = sim.doors?.doorways[sim.burnables?.doors[thing] ?? -1];
  const top = sim.burnables?.tops[thing];
  if (door) handleOf(door, position, stats.eyeHeight, handle);
  else if (top) {
    standingThere.position = top;
    handleOnFloor(standingThere, handle);
  }
  return top !== undefined;
}

/** As `atAJustBaredThing`, at a thing that caught on this very tick. */
function atAJustLitThing(sim: RunningSim, character: SimCharacter, rules: SimRules): boolean {
  const { burnables, tick } = sim;
  if (!burnables || character.control === 'brain') return false;
  const { position, stats } = character;
  for (let thing = 0; thing < burnables.tops.length; thing += 1) {
    if (burnables.stage[thing] !== 'burning' || burnables.since[thing] !== tick) continue;
    if (!handleOfThing(sim, character, thing)) continue;
    // As the hand finds them: he need not face what stands on a floor, but a door.
    const near =
      (burnables.doors[thing] ?? -1) < 0
        ? isNearHand(position, handle, rules.combat.hand) && isOpen(sim, position, stats, handle)
        : reaches(sim, character, rules, handle);
    if (near) return true;
  }
  return false;
}

/**
 * Whether its hand gets at a find that lies somewhere now: it is near enough, and open to the eyes.
 */
function getsAtFind(
  sim: RunningSim,
  { position, stats }: SimCharacter,
  rules: SimRules,
  find: number,
): boolean {
  if (!liesAt(sim, find, lies)) return false;
  handleOnFloor(lyingThere, handle);
  return isNearHand(position, handle, rules.combat.hand) && isOpen(sim, position, stats, handle);
}

/**
 * Whether there is a find that its hand could take, had it room for what lies there. Of one that does
 * not fit it there is nothing to tell.
 */
function atAFindTooMany(sim: RunningSim, character: SimCharacter, rules: SimRules): boolean {
  const { finds } = sim;
  const { control, id } = character;
  if (!finds || control === 'brain') return false;
  for (let place = 0; place < finds.places.length; place += 1) {
    const find = finds.places[place];
    if (!find || !fits(sim, id, find.item) || canCarry(sim, id, find)) continue;
    if (getsAtFind(sim, character, rules, place)) return true;
  }
  return false;
}

/**
 * Sets its hand to what there is to do, or says why it does not. A press that finds only a door which
 * has changed on this tick, or a thing whose web has just gone, is `unsaid`: it is spent, and there is
 * nothing true to tell of it. One that finds nothing but a find that he has no room for is told that
 * he is `full`.
 */
export function beginWork(
  sim: RunningSim,
  character: RunningCharacter,
  rules: SimRules,
  fighter: Fighter,
): 'nothing' | 'full' | 'blocked' | 'unsaid' | null {
  seek(sim, character, rules);
  const cost = costOf(sim, rules, character, found);
  if (!cost) {
    if (
      atAChangedDoor(sim, character, rules) ||
      atAJustBaredThing(sim, character, rules) ||
      atAJustLitThing(sim, character, rules)
    ) {
      return 'unsaid';
    }
    return atAFindTooMany(sim, character, rules) ? 'full' : 'nothing';
  }
  if (found.work === 'shut' && inTheWay(sim, found.thing)) return 'blocked';
  begin(sim, character, fighter, found, cost);
  return null;
}

/** Starts a work of the hand on this tick. */
function begin(
  sim: RunningSim,
  character: SimCharacter,
  fighter: Fighter,
  { work, thing }: Found,
  { seconds, noise }: { readonly seconds: number; readonly noise: number },
): void {
  fighter.action = 'interact';
  fighter.since = sim.tick;
  fighter.until = sim.tick + secondsToTicks(seconds);
  fighter.hand.work = work;
  fighter.hand.thing = thing;
  fighter.hand.noise = noise;
  hold(fighter.held, character.intent);
}

/** Sets its hand to drinking the item at this place among those of the rules. */
export function beginDrink(
  sim: RunningSim,
  character: SimCharacter,
  fighter: Fighter,
  item: number,
  { seconds }: Drink,
): void {
  begin(sim, character, fighter, { work: 'drink', thing: item }, { seconds, noise: NO_NOISE });
}

/** Sets its hand to changing to the weapon at this place among the items, or from it. */
export function beginWield(
  sim: RunningSim,
  character: SimCharacter,
  fighter: Fighter,
  item: number,
  { seconds }: Wield,
): void {
  begin(sim, character, fighter, { work: 'wield', thing: item }, { seconds, noise: NO_NOISE });
}

/** Sets its hand to putting away, or taking again, the torch at this place among the lights. */
export function beginSwap(
  sim: RunningSim,
  character: SimCharacter,
  fighter: Fighter,
  light: number,
  { seconds }: { readonly seconds: number },
): void {
  begin(sim, character, fighter, { work: 'swap', thing: light }, { seconds, noise: NO_NOISE });
}

const picksUp = (work: Work): boolean =>
  work === 'arrow' || work === 'torch' || work === 'treasure' || work === 'find';

/** The id of the item that the hand of a character is at with this work, or `null`. */
function itemInHand(sim: Sim, character: number, work: 'drink' | 'wield'): string | null {
  const running = sim as RunningSim;
  const { action, hand } = ofCharacter(running.combat, character);
  if (action !== 'interact' || hand.work !== work || !running.rules) return null;
  return itemAt(running.rules, hand.thing).id;
}

/** The id of the item that a character drinks after the last tick, or `null`. */
export const drinkOf = (sim: Sim, character: number): string | null =>
  itemInHand(sim, character, 'drink');

/** The id of the weapon that a character changes to or from after the last tick, or `null`. */
export const wieldOf = (sim: Sim, character: number): string | null =>
  itemInHand(sim, character, 'wield');

/** The id of the item that a character is picking up after the last tick, or `null`. */
export function pickingUp(sim: Sim, character: number): string | null {
  const { action, hand } = ofCharacter((sim as RunningSim).combat, character);
  return action === 'interact' && hand.work === 'find' ? itemOfFind(sim, hand.thing) : null;
}

/**
 * Whether it leaves a light, a door, a way out, a drink, a change of weapon or its torch alone after
 * all, for it wants to walk or to guard anew. To pick something up takes so short a time that nothing but a dodge
 * breaks it off.
 */
export function leavesOff({ action, hand, held }: Fighter, { intent }: SimCharacter): boolean {
  return action === 'interact' && !picksUp(hand.work) && wantsAnew(held, intent);
}

const BY_TORCH: readonly Work[] = [
  'kindle',
  'relight',
  'relightAt',
  'flintTorch',
  'burn',
  'burnOff',
  'ignite',
];

/** Whether its hand is at a work that its own torch does, or that is done to it. */
export const needsTorch = ({ action, hand }: Fighter): boolean =>
  action === 'interact' && BY_TORCH.includes(hand.work);

const strikes = (work: Work): boolean => work === 'flint' || work === 'flintTorch';

/** Whether its flint is striking a light. */
export const isStriking = ({ action, hand }: Fighter): boolean =>
  action === 'interact' && strikes(hand.work);

/** Whether the light that its flint strikes at burns by now: another has lit it. */
export const litMeanwhile = (sim: RunningSim, fighter: Fighter): boolean =>
  isStriking(fighter) && sim.lights[fighter.hand.thing]?.lit === true;

/** The ticks from one spark of the flint to the next, and from the start of the work to the first. */
const SPARK_EVERY = secondsToTicks(1);
const FIRST_SPARK = secondsToTicks(0.5);

/** Tells of a strike of the flint on this tick, if its hand is at one. It changes nothing. */
export function tellSparks(sim: RunningSim, character: SimCharacter, fighter: Fighter): void {
  if (!isStriking(fighter) || (sim.tick - fighter.since) % SPARK_EVERY !== FIRST_SPARK) return;
  const light = fighter.hand.thing;
  sim.events.push({ kind: 'sparked', character: character.id, light, at: placeOf(character) });
}

/** Whether its work is done on this tick. */
const isDone = ({ action, until }: Fighter, tick: number): boolean =>
  action === 'interact' && tick >= until;

/** Which list of the run the thing of a work is in. */
function listOf(
  work: Work,
):
  | 'arrows'
  | 'lights'
  | 'treasures'
  | 'finds'
  | 'doorways'
  | 'webs'
  | 'burnables'
  | 'exits'
  | 'items' {
  if (work === 'drink' || work === 'wield') return 'items';
  if (work === 'ignite' || work === 'relightAt' || work === 'lightArrowAt') return 'burnables';
  if (work === 'strip' || work === 'burnOff') return 'webs';
  if (work === 'arrow') return 'arrows';
  if (work === 'treasure') return 'treasures';
  if (work === 'find') return 'finds';
  if (work === 'leave') return 'exits';
  return work === 'open' || work === 'shut' || work === 'burn' ? 'doorways' : 'lights';
}

/**
 * Where the thing is that a hand is at: of a door or a way out the middle, of a web over a thing
 * where the thing is. `undefined` where there is none, as for a find that lies nowhere any more.
 */
function placeAt(sim: RunningSim, { work, thing }: HandState): Point | undefined {
  const list = listOf(work);
  if (list === 'doorways') return sim.doors?.doorways[thing]?.centre;
  if (list === 'exits') return sim.exits?.places[thing]?.centre;
  if (list === 'burnables') return sim.burnables?.tops[thing];
  if (list === 'webs') return handleOfWeb(sim, thing, handle) ?? undefined;
  if (list === 'treasures') return sim.treasures?.places[thing]?.position;
  if (list === 'finds') return liesAt(sim, thing, lies) ? lies : undefined;
  return (list === 'arrows' ? sim.arrows : sim.lights)[thing]?.position;
}

/**
 * Whether two hands are at one thing. A run ends once, so all of its exits are one thing to them.
 */
function atOne(a: HandState, b: HandState): boolean {
  const list = listOf(a.work);
  return list === listOf(b.work) && (list === 'exits' || a.thing === b.thing);
}

/** The works that take a flame from a fire: what one takes is there for the next. */
const TAKES_FLAME: readonly Work[] = ['relight', 'relightAt', 'lightArrow', 'lightArrowAt'];

/**
 * Whether another, whose hand is done with the same thing on this tick, is nearer to it, each to the
 * exit that he is at. Two as near go by their places, for the list decides nothing.
 */
function isBeaten(
  sim: RunningSim,
  character: SimCharacter,
  hand: HandState,
  thing: Point,
): boolean {
  const from = ({ position }: SimCharacter, at: Point): number =>
    (position.x - at.x) * (position.x - at.x) + (position.z - at.z) * (position.z - at.z);
  const { position } = character;
  for (const other of sim.characters) {
    const fighter = ofCharacter(sim.combat, other.id);
    if (other === character || other.dead || !isDone(fighter, sim.tick)) continue;
    const { work } = fighter.hand;
    if (!atOne(fighter.hand, hand)) continue;
    if (TAKES_FLAME.includes(work) && TAKES_FLAME.includes(hand.work)) continue;
    const by =
      from(other, placeAt(sim, fighter.hand) ?? thing) - from(character, thing) ||
      other.position.x - position.x ||
      other.position.z - position.z ||
      other.position.y - position.y;
    if (by < 0) return true;
  }
  return false;
}

/** Takes one out of the run by the exit that its hand was at, if it still gets at it. */
function leave(sim: RunningSim, character: RunningCharacter, place: number): void {
  const exit = sim.exits?.places[place];
  if (!sim.exits || !exit || !sim.rules || !isWayOut(exit, character)) return;
  const { position, stats } = character;
  exitHandle(exit, position, stats.eyeHeight, handle);
  if (!isNearHand(position, handle, sim.rules.combat.hand)) return;
  if (!isOpen(sim, position, stats, handle)) return;
  sim.exits.left = character.id;
  sim.events.push({ kind: 'left', character: character.id, at: placeOf(character) });
}

/** Gives one the treasure that its hand was at, if nobody has it. Nothing can have moved it. */
function take(sim: RunningSim, character: RunningCharacter, place: number): void {
  if (sim.treasures?.takenBy[place] !== -1) return;
  sim.treasures.takenBy[place] = character.id;
  sim.events.push({
    kind: 'took',
    character: character.id,
    item: 'treasure',
    at: placeOf(character),
  });
}

/**
 * Gives one the find that its hand was at, if it still gets at it: nobody has it, and a door may have
 * let it down meanwhile. It had room for it as it began.
 */
function pickUpFind(sim: RunningSim, character: RunningCharacter, place: number): void {
  const { finds, rules } = sim;
  if (!finds || !rules || !getsAtFind(sim, character, rules, place)) return;
  finds.takenBy[place] = character.id;
  finds.carried[character.id]?.push(finds.places[place]?.item ?? '');
  sim.events.push({
    kind: 'took',
    character: character.id,
    item: 'find',
    at: placeOf(character),
  });
}

/**
 * Spends one of the item: it gives back as much health as is missing, up to what it heals, and gives
 * its effect with himself as the one who gave it. A run in which one drinks has items.
 */
function drink(sim: RunningSim, character: RunningCharacter, place: number): void {
  const { finds, rules } = sim;
  if (!finds || !rules) return;
  const { id, drink: does } = itemAt(rules, place);
  if (!does) return;
  const carried = finds.carried[character.id];
  carried?.splice(carried.indexOf(id), 1);
  const fighter = ofCharacter(sim.combat, character.id);
  sim.events.push({
    kind: 'drank',
    character: character.id,
    item: id,
    health: does.heals === null ? 0 : heal(fighter, does.heals, character.stats.health),
    at: placeOf(character),
  });
  if (does.gives !== null) give(sim, rules, character, does.gives, character.id);
}

/** A torch that burns a web flares up, and whoever can see it notices. */
function flare(sim: RunningSim, character: number): void {
  const torch = torchOf(sim, character);
  if (torch) flareUp(sim, torch);
}

/**
 * Takes the web over a thing that its hand was at, if it is still whole and he still gets at it, and
 * by fire only while he holds a flame.
 */
function bare(
  sim: RunningSim,
  character: RunningCharacter,
  { work, thing, noise }: HandState,
): void {
  const { webbed, rules } = sim;
  if (!webbed || !rules || webbed.whole[thing] !== 1) return;
  const burned = work === 'burnOff';
  if (burned && !holdsFlame(sim, character.id)) return;
  const { position, stats } = character;
  if (!handleOfWeb(sim, thing, handle)) return;
  if (!isNearHand(position, handle, rules.combat.hand)) return;
  if (!isOpen(sim, position, stats, handle)) return;
  bareThing(webbed, thing, sim.tick, burned);
  const at = placeOf(character);
  sim.events.push({ kind: 'bared', web: thing, burned, character: character.id, noise, at });
  if (burned) flare(sim, character.id);
}

/**
 * Sets alight the thing that its hand was at, or lights his torch or his next arrow at it, if that is
 * still what there is to do there and he still gets at it.
 */
function burnAt(
  sim: RunningSim,
  character: RunningCharacter,
  { work, thing, noise }: HandState,
): void {
  const door = sim.burnables?.doors[thing] ?? -1;
  const there =
    door < 0
      ? workAtBurnable(sim, character, thing)
      : workAtDoor(sim, character, door, work === 'ignite');
  if (!sim.rules || there !== work || !handleOfThing(sim, character, thing)) return;
  const { position, stats } = character;
  if (!isNearHand(position, handle, sim.rules.combat.hand)) return;
  if (!isOpen(sim, position, stats, handle)) return;
  if (work === 'relightAt') {
    const torch = torchOf(sim, character.id);
    if (torch) setLit(sim, character, torch, true, noise);
    return;
  }
  if (work === 'lightArrowAt') {
    lightArrow(sim, sim.rules, character);
    return;
  }
  ignite(sim, thing, character.id);
  const at = placeOf(character);
  sim.events.push({ kind: 'ignited', character: character.id, thing, noise, at });
}

/**
 * Lights the light that its flint struck at, if it is still dark, and either still in his hand or
 * still fixed, near and open to his eyes.
 */
function strikeLight(sim: RunningSim, character: RunningCharacter, hand: HandState): void {
  const light = sim.lights[hand.thing];
  if (!sim.rules || !light || light.lit) return;
  const { position, stats } = character;
  if (hand.work === 'flintTorch') {
    if (torchOf(sim, character.id) !== light) return;
  } else {
    if (light.lastCarrier !== null) return;
    if (!isNearHand(position, light.position, sim.rules.combat.hand)) return;
    if (!isOpen(sim, position, stats, light.position)) return;
  }
  setLit(sim, character, light, true, hand.noise);
}

/** Whether a work is at what he alone has, which no other hand can be at. */
const isHisOwn = (work: Work): boolean => work === 'swap' || listOf(work) === 'items';

/** Does what a hand was at. Meanwhile it may have come to nothing. */
function finish(sim: RunningSim, character: RunningCharacter, hand: HandState): void {
  const { work, thing, noise } = hand;
  if (work === 'leave') {
    leave(sim, character, thing);
    return;
  }
  if (work === 'treasure') {
    take(sim, character, thing);
    return;
  }
  if (work === 'strip' || work === 'burnOff') {
    bare(sim, character, hand);
    return;
  }
  if (work === 'ignite' || work === 'relightAt' || work === 'lightArrowAt') {
    burnAt(sim, character, hand);
    return;
  }
  if (work === 'find') {
    pickUpFind(sim, character, thing);
    return;
  }
  if (work === 'drink') {
    drink(sim, character, thing);
    return;
  }
  if (work === 'wield') {
    if (sim.rules) wield(sim, character, itemAt(sim.rules, thing));
    return;
  }
  if (work === 'swap') {
    swapTorch(sim, character);
    return;
  }
  if (strikes(work)) {
    strikeLight(sim, character, hand);
    return;
  }
  if (work === 'arrow') {
    const arrow = sim.arrows[thing];
    if (!arrow || !atRest(arrow)) return;
    arrow.state = 'quiver';
    arrow.owner = character.id;
    sim.events.push({
      kind: 'took',
      character: character.id,
      item: 'arrow',
      at: placeOf(character),
    });
    return;
  }
  const light = sim.lights[thing];
  if (!light || workAt(sim, character, light) !== work) return;
  // Meanwhile another may have carried the torch elsewhere. Which way he now faces is all the same.
  const { position, stats } = character;
  if (!sim.rules || !isNearHand(position, light.position, sim.rules.combat.hand)) return;
  if (!isOpen(sim, position, stats, light.position)) return;
  if (work === 'torch') pickUp(sim, character, light);
  else if (work === 'lightArrow') lightArrow(sim, sim.rules, character);
  else if (work === 'relight') {
    const torch = torchOf(sim, character.id);
    if (torch) setLit(sim, character, torch, true, noise);
  } else setLit(sim, character, light, work === 'kindle', noise);
}

/**
 * Whether the door that a hand was at gives way to it. The door must still want this work, and its
 * handle be near and open to the eyes. It says when something is in the way of shutting it.
 */
function givesWay(
  sim: RunningSim,
  character: RunningCharacter,
  { work, thing }: HandState,
): boolean {
  const doorway = sim.doors?.doorways[thing];
  // What a hand is at here never sets a door alight: that is a work at the thing that it is.
  if (!doorway || !sim.rules || workAtDoor(sim, character, thing, false) !== work) return false;
  const { position, stats } = character;
  handleOf(doorway, position, stats.eyeHeight, handle);
  if (!isNearHand(position, handle, sim.rules.combat.hand)) return false;
  if (!isOpen(sim, position, stats, handle)) return false;
  if (work !== 'shut' || !inTheWay(sim, thing)) return true;
  sim.events.push({
    kind: 'refused',
    character: character.id,
    skill: 'interact',
    reason: 'blocked',
    at: placeOf(character),
  });
  return false;
}

/** A door that gives way on this tick, and whose hand did it. */
interface Flip {
  readonly character: RunningCharacter;
  readonly work: Work;
  readonly door: number;
  readonly noise: number;
}

// Scratch, made once so that a tick in which no hand is done allocates nothing.
const done: RunningCharacter[] = [];
const flips: Flip[] = [];
/** The places of the doorways whose doors went away on this tick. */
const gone: number[] = [];

/**
 * Lets down what the doors of these doorways held up, for they have just gone, opened, cut or burnt:
 * arrows and torches that were stuck in one or lay on it, and who stood on it.
 */
export function letDown(sim: RunningSim, rules: SimRules, places: readonly number[]): void {
  if (places.length === 0) return;
  for (const place of places) {
    const doorway = sim.doors?.doorways[place];
    if (doorway) shakeLoose(sim, doorway);
  }
  fallThrough(sim, rules);
  letDownTorches(sim, rules);
  letDownPools(sim);
}

/**
 * Opens and shuts the doors that hands were at, all of them first, and only then lets down what those
 * that opened or were burnt held up. One who falls lets go of what its hand was at, so nothing is read from a hand
 * any more.
 */
function changeDoors(sim: RunningSim): void {
  const { doors, rules, tick } = sim;
  if (!doors || !rules) return;
  gone.length = 0;
  for (const { character, work, door, noise } of flips) {
    const isWeb = doors.doorways[door]?.door === 'web';
    // Two at the very same spot are both done at it. The first has cut or burnt it.
    if (isWeb && doors.shut[door] === 0) continue;
    // A hand has set it alight on this very tick: it stays as it stands.
    if (sim.burnables?.stage[doors.things[door] ?? -1] === 'burning') continue;
    flipDoor(doors, door, tick);
    if (work !== 'shut') gone.push(door);
    const opening = isWeb ? 'cut' : 'opened';
    const gives = work === 'open' ? opening : 'shut';
    const kind = work === 'burn' ? 'burned' : gives;
    sim.events.push({ kind, character: character.id, door, noise, at: placeOf(character) });
    if (kind !== 'burned') continue;
    doors.burned[door] = 1;
    flare(sim, character.id);
  }
  letDown(sim, rules, gone);
}

/**
 * What the hands are done with on this tick. Before anyone is let go. Every door is judged before
 * anything of this tick is changed, and changed after all the rest: so each hand meets the doors and
 * what lies in them as they stood, whoever is listed first.
 */
export function finishWork(sim: RunningSim): void {
  done.length = 0;
  flips.length = 0;
  for (const character of sim.characters) {
    const fighter = ofCharacter(sim.combat, character.id);
    if (character.dead || !isDone(fighter, sim.tick)) continue;
    // What he drinks or changes to is his own, and so is his torch.
    if (isHisOwn(fighter.hand.work)) {
      done.push(character);
      continue;
    }
    const thing = placeAt(sim, fighter.hand);
    if (thing && !isBeaten(sim, character, fighter.hand, thing)) done.push(character);
  }
  for (const character of done) {
    const { hand } = ofCharacter(sim.combat, character.id);
    const { work, thing, noise } = hand;
    if (listOf(work) === 'doorways' && givesWay(sim, character, hand)) {
      flips.push({ character, work, door: thing, noise });
    }
  }
  for (const character of done) {
    const { hand } = ofCharacter(sim.combat, character.id);
    if (listOf(hand.work) !== 'doorways') finish(sim, character, hand);
  }
  if (flips.length > 0) changeDoors(sim);
}
