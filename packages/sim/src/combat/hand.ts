// What a character does with its free hand: it picks up an arrow or a torch, lights a light and puts
// one out. docs/design/combat.md says the same in words.
import { pickUp, torchOf } from '../carried';
import { ofCharacter, placeOf, type RunningCharacter, type SimCharacter } from '../characters';
import { isFire, setLit } from '../fires';
import { atRest, isNearer } from '../projectiles';
import type { RunningLight, RunningSim, Sim, SimRules } from '../sim';
import { secondsToTicks } from '../time';
import type { Point } from '../world-query';
import type { Fighter } from './actions';
import { hold, wantsAnew } from './channel';
import { inHand, isNearHand } from './reach';

/**
 * To pick up an arrow or a torch, to put out a light or to light one with the torch in the hand, or
 * to light that torch at a fire.
 */
export type Work = 'none' | 'arrow' | 'torch' | 'quench' | 'kindle' | 'relight';

/** What a hand is at. Plain data, for the hash walks it. */
export interface HandState {
  work: Work;
  /** The place of the thing among the arrows of the run, or among its lights; -1 for none. */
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

/** Whether nothing solid stands between the eyes of one who stands there and a thing. */
function isOpen(
  { world }: RunningSim,
  position: Point,
  { eyeHeight }: SimCharacter['stats'],
  thing: Point,
): boolean {
  eyes.x = position.x;
  eyes.y = position.y + eyeHeight;
  eyes.z = position.z;
  return world.lineOfSight(eyes, thing);
}

/** What there is for a character to do at a light. */
function workAt(sim: RunningSim, { id, stats }: SimCharacter, light: RunningLight): Work {
  const { source, lit, lastCarrier } = light;
  if (light.carriedBy !== null || light.thrown) return 'none';
  const torch = torchOf(sim, id);
  if (lastCarrier !== null) {
    // A torch on the floor. Its own side picks it up, and the other stamps it out.
    const own = ofCharacter(sim.characters, lastCarrier).stats.side === stats.side;
    if (own) return torch ? 'none' : 'torch';
    return lit ? 'quench' : 'none';
  }
  if (!lit) return torch?.lit && source.kindle ? 'kindle' : 'none';
  if (torch && !torch.lit) return isFire(source) && torch.source.kindle ? 'relight' : 'none';
  return source.putOut ? 'quench' : 'none';
}

interface Found {
  work: Work;
  thing: number;
}

// Scratch, made once so that one who asks on every frame allocates nothing.
const found: Found = { work: 'none', thing: -1 };
const towards = { x: 0, y: 0, z: 0 };

/**
 * Writes into `found` what the hand of a character would do now. Of all that it can get at it is the
 * nearest to where it aims, or to itself while it has not aimed; of two as near, the one that comes
 * first by where it is.
 */
function seek(sim: RunningSim, character: SimCharacter, rules: SimRules): void {
  const { position, intent } = character;
  towards.x = intent.aiming ? intent.aim.x : position.x;
  towards.z = intent.aiming ? intent.aim.z : position.z;
  found.work = 'none';
  found.thing = -1;
  let best: Point | null = null;
  for (let place = 0; place < sim.arrows.length; place += 1) {
    const arrow = sim.arrows[place];
    if (!arrow || !atRest(arrow)) continue;
    if (best && !isNearer(towards, arrow.position, best)) continue;
    if (!reaches(sim, character, rules, arrow.position)) continue;
    best = arrow.position;
    found.work = 'arrow';
    found.thing = place;
  }
  for (let place = 0; place < sim.lights.length; place += 1) {
    const light = sim.lights[place];
    if (!light || (best && !isNearer(towards, light.position, best))) continue;
    const work = workAt(sim, character, light);
    if (work === 'none' || !reaches(sim, character, rules, light.position)) continue;
    best = light.position;
    found.work = work;
    found.thing = place;
  }
}

/**
 * What a hand would do if asked now, and at which arrow or light by its place in the run, for the
 * picture. It gives the same object, filled again. It does not say whether the character is free.
 */
export function handOf(sim: Sim, character: number): Readonly<Found> {
  const running = sim as RunningSim;
  const who = ofCharacter(running.characters, character);
  found.work = 'none';
  found.thing = -1;
  if (running.rules && !who.dead) seek(running, who, running.rules);
  return found;
}

const NO_NOISE = 0;

/** How long a work takes, in seconds, and how far it is heard. */
function costOf(
  sim: RunningSim,
  { combat }: SimRules,
  character: SimCharacter,
  { work, thing }: Found,
): { readonly seconds: number; readonly noise: number } | null {
  const light = sim.lights[thing];
  switch (work) {
    case 'arrow':
    case 'torch':
      return { seconds: combat.hand.pickUp, noise: NO_NOISE };
    case 'quench':
      return light && light.lastCarrier !== null
        ? combat.torch.putOut
        : (light?.source.putOut ?? null);
    case 'kindle':
      return light?.source.kindle ?? null;
    case 'relight':
      return torchOf(sim, character.id)?.source.kindle ?? null;
    case 'none':
      return null;
  }
}

/** Sets its hand to what there is to do. Returns false when there is nothing. */
export function beginWork(
  sim: RunningSim,
  character: RunningCharacter,
  rules: SimRules,
  fighter: Fighter,
): boolean {
  seek(sim, character, rules);
  const cost = costOf(sim, rules, character, found);
  if (!cost) return false;
  fighter.action = 'interact';
  fighter.since = sim.tick;
  fighter.until = sim.tick + secondsToTicks(cost.seconds);
  fighter.hand.work = found.work;
  fighter.hand.thing = found.thing;
  fighter.hand.noise = cost.noise;
  hold(fighter.held, character.intent);
  return true;
}

const picksUp = (work: Work): boolean => work === 'arrow' || work === 'torch';

/**
 * Whether it leaves a light alone after all, for it wants to walk or to guard. To pick something up
 * takes so short a time that nothing but a dodge breaks it off.
 */
export function leavesOff({ action, hand, held }: Fighter, { intent }: SimCharacter): boolean {
  return action === 'interact' && !picksUp(hand.work) && wantsAnew(held, intent);
}

/** Whether its hand is at a work that its own torch does. */
export const needsTorch = ({ action, hand }: Fighter): boolean =>
  action === 'interact' && (hand.work === 'kindle' || hand.work === 'relight');

/** Whether its work is done on this tick. */
const isDone = ({ action, until }: Fighter, tick: number): boolean =>
  action === 'interact' && tick >= until;

/** Where the thing is that a hand is at. */
const placeAt = (sim: RunningSim, { work, thing }: HandState): Point | undefined =>
  (work === 'arrow' ? sim.arrows : sim.lights)[thing]?.position;

/**
 * Whether another, whose hand is done with the same thing on this tick, is nearer to it. Two as near
 * go by their places, for the list decides nothing.
 */
function isBeaten(
  sim: RunningSim,
  character: SimCharacter,
  hand: HandState,
  thing: Point,
): boolean {
  const from = ({ position }: SimCharacter): number =>
    (position.x - thing.x) * (position.x - thing.x) +
    (position.z - thing.z) * (position.z - thing.z);
  const { position } = character;
  for (const other of sim.characters) {
    const fighter = ofCharacter(sim.combat, other.id);
    if (other === character || other.dead || !isDone(fighter, sim.tick)) continue;
    const { work, thing: its } = fighter.hand;
    if (its !== hand.thing || (work === 'arrow') !== (hand.work === 'arrow')) continue;
    // A flame that one takes is there for the next.
    if (work === 'relight' && hand.work === 'relight') continue;
    const by =
      from(other) - from(character) ||
      other.position.x - position.x ||
      other.position.z - position.z;
    if (by < 0) return true;
  }
  return false;
}

/** Does what a hand was at. Meanwhile it may have come to nothing. */
function finish(sim: RunningSim, character: RunningCharacter, { work, thing }: HandState): void {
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
  else if (work === 'relight') {
    const torch = torchOf(sim, character.id);
    if (torch) setLit(sim, character, torch, true);
  } else setLit(sim, character, light, work === 'kindle');
}

// Scratch, made once so that a tick in which no hand is done allocates nothing.
const done: RunningCharacter[] = [];

/** What the hands are done with on this tick. Before anyone is let go. */
export function finishWork(sim: RunningSim): void {
  done.length = 0;
  for (const character of sim.characters) {
    const fighter = ofCharacter(sim.combat, character.id);
    if (character.dead || !isDone(fighter, sim.tick)) continue;
    const thing = placeAt(sim, fighter.hand);
    if (thing && !isBeaten(sim, character, fighter.hand, thing)) done.push(character);
  }
  for (const character of done) finish(sim, character, ofCharacter(sim.combat, character.id).hand);
}
