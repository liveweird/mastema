// What the overlay shows of a fight: read from what the senses, the brain and combat describe, and
// nothing decided here. No DOM, so that tests run it in Node.
import {
  describeBrain,
  describeCombat,
  describeSenses,
  guardOf,
  isAlight,
  lightLevelAt,
  type Decision,
  type Point,
  type Sim,
  type SimCharacter,
  sightRange,
  type Stage,
} from '@mastema/sim';

import type { Duel } from '../duel';

export interface Sight {
  /** The whole angle of the cone, in degrees. */
  readonly arc: number;
  /** How far it sees in the cone now, and how near on every side, in metres. */
  readonly range: number;
  readonly around: number;
}

const enemiesOf = (sim: Sim, { stats }: SimCharacter): SimCharacter[] =>
  sim.characters.filter((other) => other.stats.side !== stats.side);

/** The distance on the floor, squared. */
const apart = (a: Point, b: Point): number => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

/**
 * The sight cone of a living character, as far as it would see its nearest living enemy where that
 * one stands: the range goes by the light on the other, not on the one who looks.
 */
export function sightOf(sim: Sim, id: number): Sight | null {
  const who = sim.characters[id];
  if (!who || who.dead) return null;
  let nearest: SimCharacter | undefined;
  for (const enemy of enemiesOf(sim, who)) {
    if (enemy.dead) continue;
    const nearer =
      !nearest || apart(who.position, enemy.position) < apart(who.position, nearest.position);
    if (nearer) nearest = enemy;
  }
  if (!nearest) return null;
  const { x, y, z } = nearest.position;
  // One who burns counts as in full light.
  const level = isAlight(sim, nearest.id)
    ? 1
    : lightLevelAt(sim, { x, y: y + nearest.stats.height / 2, z });
  const { sight } = who.stats;
  return { arc: sight.cone, around: sight.around, range: sightRange(sight, level) };
}

export interface Memory {
  readonly other: number;
  readonly stage: Stage;
  /** The last place noticed, or `null` when there is none to remember. */
  readonly place: Point | null;
  readonly sense: string;
  /** How many ticks ago that was. */
  readonly ago: number;
}

/** What a character keeps about each of its enemies now. */
export function memoryOf(sim: Sim, id: number): Memory[] {
  const who = sim.characters[id];
  if (!who) return [];
  const { others } = describeSenses(sim, id);
  return enemiesOf(sim, who).flatMap((enemy) => {
    const known = others[enemy.id];
    if (!known) return [];
    const { stage, sense, tick, place } = known;
    const none = sense === 'none';
    return [
      {
        other: enemy.id,
        stage,
        place: none ? null : place,
        sense,
        ago: none ? 0 : sim.tick - tick,
      },
    ];
  });
}

export interface ScoreRow {
  readonly option: string;
  readonly score: number;
  /** The length of its bar, from 0 to 1. */
  readonly share: number;
  readonly why: string;
  readonly chosen: boolean;
}

export interface DecisionShown {
  /** The stage as the brain knows it: one reaction late. */
  readonly stage: Stage;
  readonly option: string;
  readonly why: string;
  readonly rows: readonly ScoreRow[];
  /** What else it has in mind. */
  readonly notes: readonly string[];
}

/** What the brain of a character has decided, or `null` for one that does not score its options. */
export function decisionOf(sim: Sim, id: number): DecisionShown | null {
  const { decision } = describeBrain(sim, id);
  if (!decision) return null;
  const { stage, option, why, scores, answer, lapsed, foiled, resting } = decision;
  const listed = Object.entries(scores);
  // The longest bar is a score of 1, unless a weight has lifted one above that.
  const longest = Math.max(1, ...listed.map(([, { score }]) => score));
  const notes: string[] = [];
  if (answer.kind !== 'none') {
    notes.push(`plans to ${answer.kind} in ${String(answer.at - sim.tick)} ticks`);
  }
  if (lapsed) notes.push('lets this blow pass');
  if (foiled > 0) notes.push(`foiled ${String(foiled)} times`);
  if (resting) notes.push('resting');
  return {
    stage,
    option,
    why,
    rows: listed.map(([name, scored]) => ({
      option: name,
      score: scored.score,
      share: scored.score / longest,
      why: scored.why,
      chosen: name === option,
    })),
    notes,
  };
}

/** A call for help that a brain goes by. */
export interface Heeded {
  /** Where the call came from. */
  readonly place: Point;
  /** For how many more ticks it goes by it. */
  readonly left: number;
}

/** What one that a brain moves does among others, and why. */
export interface GroupShown {
  /** The id of the enemy that it attends to, or `null` while it knows of none. */
  readonly foe: number | null;
  /** Its part in the fight and the reason in words; `null` and '' while it has none or runs. */
  readonly role: Decision['role'] | null;
  readonly roleWhy: string;
  /** How much it fears and how much it bears, from 0 to 1, and whether it runs. */
  readonly fear: number;
  readonly courage: number;
  readonly flees: boolean;
  /** Where it still has to pass on its way, each at the height it has there. */
  readonly waypoints: readonly Point[];
  readonly heeds: Heeded | null;
}

/**
 * The call that a character goes by. A call leaves a sign with a time to go by it, and what it then
 * notices itself takes the place of the sign.
 */
function heededBy(sim: Sim, who: SimCharacter): Heeded | null {
  const { others } = describeSenses(sim, who.id);
  for (const enemy of enemiesOf(sim, who)) {
    const known = others[enemy.id];
    if (known?.sense === 'sign' && known.heeds > sim.tick) {
      return { place: known.place, left: known.heeds - sim.tick };
    }
  }
  return null;
}

/** For a living character that a brain moves and that scores its options; else `null`. */
export function groupOf(sim: Sim, id: number): GroupShown | null {
  const who = sim.characters[id];
  if (!who || who.dead || who.control !== 'brain' || who.personality.brain !== 'utility') {
    return null;
  }
  const { decision } = describeBrain(sim, id);
  if (!decision) return null;
  const { stage, foe, role, roleWhy, fear, flees, waypoints } = decision;
  // The brain keeps its last part when it stops fighting.
  const fights = stage === 'alerted' && !flees && roleWhy !== '';
  return {
    foe: foe < 0 || stage === 'unaware' ? null : foe,
    role: fights ? role : null,
    roleWhy: fights ? roleWhy : '',
    fear,
    courage: who.personality.courage,
    flees,
    waypoints,
    heeds: heededBy(sim, who),
  };
}

export interface PhasePart {
  readonly phase: string;
  /** Where it starts and ends, as shares of the whole action. */
  readonly from: number;
  readonly to: number;
}

export interface Phases {
  /** The skill, or what else it does. */
  readonly name: string;
  readonly parts: readonly PhasePart[];
  /** Where an attack is committed, as a share of the whole, and `null` for what is no attack. */
  readonly commit: number | null;
  readonly committed: boolean;
  /** How far it has got, from 0 to 1. */
  readonly at: number;
}

const idle = (name: string): Phases => ({ name, parts: [], commit: null, committed: false, at: 0 });

/** The names of the parts of an action, with the tick on which each ends. */
function partsOf({ action, activeAt, recoversAt, until }: ReturnType<typeof describeCombat>) {
  if (action === 'attack' || action === 'channel') {
    return [
      ['windup', activeAt],
      ['active', recoversAt],
      ['recovery', until],
    ] as const;
  }
  if (action === 'dodge') {
    return [
      ['move', recoversAt],
      ['recovery', until],
    ] as const;
  }
  return [[action, until]] as const;
}

/** The phases of what a character is doing. */
export function phasesOf(sim: Sim, id: number): Phases {
  const who = sim.characters[id];
  if (!who || who.dead) return idle('dead');
  const fighter = describeCombat(sim, id);
  const { action, since, until, commitsAt, committed, skill } = fighter;
  if (action === 'free') {
    const guard = guardOf(sim, id);
    if (!guard) return idle('free');
    return idle(guard.parrying ? 'guard, parry window' : 'guard');
  }
  const long = until - since;
  const share = (tick: number): number => (long > 0 ? (tick - since) / long : 0);
  let from = 0;
  const parts = partsOf(fighter).map(([phase, end]) => {
    const part = { phase, from, to: share(end) };
    from = part.to;
    return part;
  });
  const attacks = action === 'attack' || action === 'channel';
  return {
    name: attacks ? (who.skills[skill]?.id ?? action) : action,
    parts,
    commit: attacks ? share(commitsAt) : null,
    committed: attacks && committed,
    at: Math.min(1, share(sim.tick)),
  };
}

/** How long a noise is still shown, in ticks: a blow is heard for one tick only. */
export const LINGER = 30;

export interface Noise {
  /** Who made it, and who may hear it. */
  readonly character: number;
  readonly listener: number;
  /** How far it carries to that listener, in metres: the noise times its hearing. */
  readonly reach: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** How many ticks ago it was made. */
  readonly age: number;
}

interface Made {
  readonly character: number;
  /** As the simulation has it: how far it carries to a listener of normal hearing, in metres. */
  readonly noise: number;
  x: number;
  y: number;
  z: number;
  tick: number;
}

/** A noise once for each living enemy, as far as that one hears it. */
function asHeard(sim: Sim, { character, noise, x, y, z, tick }: Made): Noise[] {
  const maker = sim.characters[character];
  if (!maker) return [];
  return enemiesOf(sim, maker)
    .filter(({ dead }) => !dead)
    .map(({ id, stats }) => ({
      character,
      listener: id,
      reach: noise * stats.hearing,
      x,
      y,
      z,
      age: sim.tick - tick,
    }));
}

/**
 * Gathers the noises of the fight while `listening`: of each character the last of each loudness.
 * Returns a function that gives those still to be shown.
 */
export function createNoises(
  duel: Pick<Duel, 'listen'>,
  listening: () => boolean,
): (sim: Sim) => Noise[] {
  let made: Made[] = [];
  const keep = (tick: number, { id, noise, position }: SimCharacter): void => {
    let found = made.find((each) => each.character === id && each.noise === noise);
    if (!found) {
      found = { character: id, noise, x: 0, y: 0, z: 0, tick };
      made.push(found);
    }
    found.x = position.x;
    found.y = position.y;
    found.z = position.z;
    found.tick = tick;
  };
  duel.listen({
    ticked: (sim) => {
      if (!listening()) return;
      for (const character of sim.characters) {
        if (character.noise > 0) keep(sim.tick, character);
      }
    },
    restarted: () => {
      made = [];
    },
  });
  return (sim) => {
    made = made.filter(({ tick }) => sim.tick - tick < LINGER);
    return made.flatMap((noise) => asHeard(sim, noise));
  };
}
