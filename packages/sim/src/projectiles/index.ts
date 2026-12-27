// The arrows of a run. All of them are there from the start, each in a quiver, in flight, at rest or
// broken: none is made and none is lost. `step` lets them fly after the bodies have moved, and what
// they hit is dealt with the blows of the tick. docs/design/combat.md says the same in words.
import type { Skill } from '@mastema/contracts';

import { cosDegrees, sinDegrees } from '../angles';
import { ofCharacter, type RunningCharacter, type SimCharacter } from '../characters';
import type { Fighter } from '../combat/actions';
import { invulnerable } from '../combat/dodge';
import { restOf } from '../rest';
import { hasNoticed } from '../senses';
import type { RunningSim, Sim, SimRules } from '../sim';
import { TICKS_PER_SECOND } from '../time';
import type { Box, Point } from '../world-query';
import {
  ammunitionOf,
  atRest,
  type Harm,
  inQuiver,
  isNearer,
  looses,
  shotHarm,
} from './ammunition';
import { entersBody } from './flight';

export { atRest, isNearer };

/** One arrow. Plain data, for the hash walks it. */
export interface Arrow {
  /** What it is, by the id of its ammunition. */
  readonly ammunition: string;
  /**
   * In a quiver, in flight, stuck in stone, lying on the floor, or broken. Only one that is stuck or
   * lies there can be picked up.
   */
  state: 'quiver' | 'flight' | 'stuck' | 'lying' | 'broken';
  /** Whose quiver it is in, or who loosed it while it flies; -1 when it is nobody's. */
  owner: number;
  /** Where its head is. In a quiver it stays where it last was. */
  readonly position: { x: number; y: number; z: number };
  /** The way it flies or flew, a unit vector. */
  readonly way: { x: number; y: number; z: number };
  /** How far it has flown, in metres. */
  flown: number;
  /** The skill that loosed it. */
  skill: string;
}

/** An arrow that met a body on this tick. The hits of the tick deal with it. */
export interface ArrowHit {
  readonly arrow: Arrow;
  readonly by: number;
  readonly target: number;
}

/** How far in front of a face an arrow comes to rest, in metres, so that it can be seen there. */
const CLEAR = 0.02;

/** All the arrows of a run, in the quivers of those who start with them. */
export function createArrows(
  characters: readonly SimCharacter[],
  rules: SimRules | undefined,
): Arrow[] {
  return characters.flatMap(({ id, base, position, skills }) => {
    // Asked now, so that a run never stops on the tick of a shot.
    if (rules) for (const { ammunition } of skills) if (ammunition) ammunitionOf(rules, ammunition);
    return base.supplies.ammunition.flatMap(({ kind, count }) => {
      if (count > 0 && !looses(skills, kind)) {
        throw new Error(
          `Character ${String(id)} has ammunition '${kind}' and no skill that looses it`,
        );
      }
      return Array.from({ length: count }, () => ({
        ammunition: kind,
        state: 'quiver' as const,
        owner: id,
        position: { x: position.x, y: position.y, z: position.z },
        way: { x: 0, y: 0, z: 0 },
        flown: 0,
        skill: '',
      }));
    });
  });
}

/**
 * What the arrow of each skill that shoots does, worked out once, so that no tick has to. A skill
 * looses one ammunition alone, and no run changes either.
 */
export function createShots(
  characters: readonly SimCharacter[],
  rules: SimRules | undefined,
): ReadonlyMap<Skill, Harm> {
  const shots = new Map<Skill, Harm>();
  if (!rules) return shots;
  for (const { skills } of characters) {
    for (const skill of skills) {
      const { ammunition } = skill;
      if (ammunition !== null) shots.set(skill, shotHarm(skill, ammunitionOf(rules, ammunition)));
    }
  }
  return shots;
}

/** How many arrows a character has, of one kind or of any. */
export function arrowsOf(sim: Sim, character: number, ammunition: string | null = null): number {
  return inQuiver((sim as RunningSim).arrows, character, ammunition);
}

/** Writes into `into`, for each skill of a character by its place, how many arrows it has for it. */
export function countArrows(sim: Sim, { id, skills }: SimCharacter, into: number[]): void {
  for (let place = 0; place < skills.length; place += 1) {
    const kind = skills[place]?.ammunition ?? null;
    into[place] = kind === null ? 0 : arrowsOf(sim, id, kind);
  }
}

/** Whether one place comes before another: an order that no list decides. */
const before = (a: Point, b: Point): boolean =>
  a.x < b.x || (a.x === b.x && (a.z < b.z || (a.z === b.z && a.y < b.y)));

/** Puts a short list in the order of the places of its items. In place, so that it allocates nothing. */
function byPlace(items: { readonly position: Point }[]): void {
  for (let i = 1; i < items.length; i += 1) {
    for (let j = i; j > 0; j -= 1) {
      const one = items[j - 1];
      const two = items[j];
      if (!one || !two || !before(two.position, one.position)) break;
      items[j - 1] = two;
      items[j] = one;
    }
  }
}

// Written anew for each question, so that a tick allocates nothing.
const eyes = { x: 0, y: 0, z: 0 };
const middle = { x: 0, y: 0, z: 0 };

/** Whether nothing solid stands between the eyes of one and the middle of another. */
function hasLine(sim: RunningSim, one: SimCharacter, other: SimCharacter): boolean {
  eyes.x = one.position.x;
  eyes.y = one.position.y + one.stats.eyeHeight;
  eyes.z = one.position.z;
  middle.x = other.position.x;
  middle.y = other.position.y + other.stats.height / 2;
  middle.z = other.position.z;
  return sim.world.lineOfSight(eyes, middle);
}

/**
 * The enemy that a shot is meant for: of those that the archer has noticed and whose middle he has a
 * clear line to, the nearest to where he aims.
 */
function markOf(sim: RunningSim, archer: SimCharacter, within: number): number {
  const { id, intent, stats } = archer;
  let found = -1;
  let nearest = within * within;
  if (!intent.aiming) return found;
  for (const other of sim.characters) {
    // Nobody notices the dead.
    if (other.stats.side === stats.side || !hasNoticed(sim, id, other.id)) continue;
    const x = other.position.x - intent.aim.x;
    const z = other.position.z - intent.aim.z;
    const far = x * x + z * z;
    const ties = far === nearest && found >= 0;
    if (
      far > nearest ||
      (ties && !before(other.position, ofCharacter(sim.characters, found).position))
    )
      continue;
    // The line last: a ray costs far more than the rest.
    if (!hasLine(sim, archer, other)) continue;
    found = other.id;
    nearest = far;
  }
  return found;
}

/** The least distance over which a shot is levelled at its mark, in metres. */
const LEAST_AWAY = 0.5;

/**
 * Lets an arrow fly from the eye of its archer, along its facing and off by the scatter of its skill:
 * up or down to the middle of the enemy that it is meant for, or level when there is none.
 */
function loose(sim: RunningSim, rules: SimRules, archer: RunningCharacter, skill: Skill): void {
  let arrow: Arrow | undefined;
  for (const one of sim.arrows) {
    if (one.state !== 'quiver' || one.owner !== archer.id) continue;
    if (one.ammunition === skill.ammunition) arrow ??= one;
  }
  if (!arrow) return;
  const { position, facing, stats } = archer;
  // Only a line states one. The draw is made all the same, for the order of the draws is kept.
  const scatter = skill.aim.kind === 'line' ? skill.aim.scatter : 0;
  const off = (2 * sim.chance.next() - 1) * scatter;
  const cos = cosDegrees(off);
  const sin = sinDegrees(off);
  const x = facing.x * cos - facing.z * sin;
  const z = facing.x * sin + facing.z * cos;
  const eyes = position.y + stats.eyeHeight;
  const mark = markOf(sim, archer, rules.combat.targetRadius);
  let slope = 0;
  if (mark >= 0) {
    const { position: its, stats: body } = ofCharacter(sim.characters, mark);
    const dx = its.x - position.x;
    const dz = its.z - position.z;
    const away = Math.max(LEAST_AWAY, Math.sqrt(dx * dx + dz * dz));
    slope = (its.y + body.height / 2 - eyes) / away;
  }
  const length = Math.sqrt(1 + slope * slope);
  arrow.state = 'flight';
  arrow.skill = skill.id;
  arrow.flown = 0;
  arrow.position.x = position.x;
  arrow.position.y = eyes;
  arrow.position.z = position.z;
  arrow.way.x = x / length;
  arrow.way.y = slope / length;
  arrow.way.z = z / length;
  sim.events.push({
    kind: 'loosed',
    character: archer.id,
    skill: skill.id,
    arrow: sim.arrows.indexOf(arrow),
    at: { ...arrow.position },
  });
}

/** The skill with which a character looses an arrow on this tick, or `null`. */
function loosing({ skills, dead }: SimCharacter, fighter: Fighter, tick: number): Skill | null {
  if (dead || fighter.action !== 'attack' || fighter.activeAt !== tick) return null;
  const skill = skills[fighter.skill];
  return skill && skill.ammunition !== null ? skill : null;
}

/** Leaves an arrow where it came to rest, or broken. */
function land(sim: RunningSim, arrow: Arrow, state: 'stuck' | 'lying', survives: number): void {
  arrow.state = sim.chance.next() < survives ? state : 'broken';
  arrow.owner = -1;
  arrow.skill = '';
}

/** Lets an arrow down to whatever is under it: the top of a box, or the bottom of the room. */
function fall(sim: RunningSim, { position }: Arrow): void {
  position.y = restOf(sim, position) + CLEAR;
}

/** How near the box of a door an arrow at rest counts as held by it, in metres. */
const HELD_BY = 2 * CLEAR;
/** An arrow exactly that far is held, whatever the rounding. */
const ROUNDING = 1e-9;

/** Whether a place is no further than `HELD_BY` from a box along any axis. */
const isBy = ({ x, y, z }: Point, { centre, size }: Box): boolean =>
  Math.abs(x - centre.x) <= size.x / 2 + HELD_BY + ROUNDING &&
  Math.abs(y - centre.y) <= size.y / 2 + HELD_BY + ROUNDING &&
  Math.abs(z - centre.z) <= size.z / 2 + HELD_BY + ROUNDING;

/**
 * Lets down every arrow at rest that the box of a door held, for the door has gone from there: one
 * stuck in it, and one that lies on its top. No chance is drawn. One at its foot stays where it is.
 */
export function shakeLoose(sim: RunningSim, box: Box): void {
  for (const arrow of sim.arrows) {
    if (!atRest(arrow) || !isBy(arrow.position, box)) continue;
    fall(sim, arrow);
    arrow.state = 'lying';
  }
}

// Scratch, made once so that a tick without arrows allocates nothing.
const to = { x: 0, y: 0, z: 0 };
const archers: RunningCharacter[] = [];
const flying: Arrow[] = [];

/** One tick of the flight of an arrow, up to the first thing that it meets. */
function fly(sim: RunningSim, rules: SimRules, arrow: Arrow): void {
  const { position, way, owner } = arrow;
  const { speed, range, survives } = ammunitionOf(rules, arrow.ammunition);
  const length = Math.min(speed / TICKS_PER_SECOND, range - arrow.flown);
  to.x = position.x + way.x * length;
  to.y = position.y + way.y * length;
  to.z = position.z + way.z * length;

  // The bottom of the room stops it as stone does.
  const { bottom } = sim;
  const floor = to.y < bottom ? (position.y - bottom) / (position.y - to.y) : Infinity;
  const stone = Math.min(floor, sim.world.ray(position, to));
  let struck: RunningCharacter | null = null;
  let nearest = Infinity;
  for (const other of sim.characters) {
    if (other.dead || other.id === owner) continue;
    // It passes one who is dodging, as a blow does.
    if (invulnerable(ofCharacter(sim.combat, other.id), sim.tick)) continue;
    const share = entersBody(position, to, other.position, other.stats);
    if (share > 1 || share > nearest) continue;
    if (struck && share === nearest && !before(other.position, struck.position)) continue;
    struck = other;
    nearest = share;
  }

  const met = Math.min(nearest, stone, 1);
  arrow.flown += length * met;
  position.x += (to.x - position.x) * met;
  position.y += (to.y - position.y) * met;
  position.z += (to.z - position.z) * met;
  if (struck && nearest <= stone) {
    sim.arrowHits.push({ arrow: { ...arrow, way: { ...way } }, by: owner, target: struck.id });
    fall(sim, arrow);
    land(sim, arrow, 'lying', survives.body);
    return;
  }
  const spent = arrow.flown >= range;
  if (stone > 1 && !spent) return;
  if (stone <= 1 && stone < floor) {
    // Out of the face again by a little, back along the way that it came.
    position.x -= way.x * CLEAR;
    position.y -= way.y * CLEAR;
    position.z -= way.z * CLEAR;
    land(sim, arrow, 'stuck', survives.stone);
  } else {
    fall(sim, arrow);
    land(sim, arrow, 'lying', survives.stone);
  }
  sim.events.push({
    kind: 'struck',
    by: owner,
    arrow: sim.arrows.indexOf(arrow),
    broke: arrow.state === 'broken',
    at: { ...position },
  });
}

/**
 * Looses the arrows of this tick and lets all fly that are in the air. Those that meet a body are
 * left in `sim.arrowHits`. All that draws on chance goes by places and not by the list.
 */
export function stepArrows(sim: RunningSim): void {
  const { rules, arrows, tick } = sim;
  sim.arrowHits.length = 0;
  if (!rules || arrows.length === 0) return;
  archers.length = 0;
  for (const character of sim.characters) {
    if (loosing(character, ofCharacter(sim.combat, character.id), tick)) archers.push(character);
  }
  byPlace(archers);
  for (const archer of archers) {
    const skill = loosing(archer, ofCharacter(sim.combat, archer.id), tick);
    if (skill) loose(sim, rules, archer, skill);
  }
  flying.length = 0;
  for (const arrow of arrows) if (arrow.state === 'flight') flying.push(arrow);
  byPlace(flying);
  for (const arrow of flying) fly(sim, rules, arrow);
}

/** All the arrows of a run, wherever each is. Read them and change none. */
export const arrowsIn = (sim: Sim): readonly Readonly<Arrow>[] => (sim as RunningSim).arrows;
