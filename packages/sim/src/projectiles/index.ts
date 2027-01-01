// The arrows of a run. All of them are there from the start, each in a quiver, in flight, at rest or
// broken: none is made and none is lost. `step` lets them fly after the bodies have moved, and what
// they hit is dealt with the blows of the tick. docs/design/combat.md says the same in words.
import type { Skill } from '@mastema/contracts';

import { ofCharacter, type RunningCharacter, type SimCharacter } from '../characters';
import type { Fighter } from '../combat/actions';
import { invulnerable } from '../combat/dodge';
import { restOf } from '../rest';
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
import { arrowFlame, fliesAlight, hasLitArrow, kindleFrom, restAlight, takeLit } from './alight';
import { before, levelAt, meet, met, slopeTo, turned } from './course';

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
  /** Whether it burns. */
  readonly alight: boolean;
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

// Written anew for each shot, so that a tick allocates nothing for it.
const aimed = { x: 0, z: 0 };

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
  turned(facing, (2 * sim.chance.next() - 1) * scatter, aimed);
  const { x, z } = aimed;
  const eyes = position.y + stats.eyeHeight;
  const { aiming, aim } = archer.intent;
  const lit = hasLitArrow(sim, archer.id);
  const toward = aiming ? aim : null;
  const at = levelAt(sim, archer, position, toward, rules.combat.targetRadius, lit);
  const slope = slopeTo(position, eyes, at);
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
  const place = sim.arrows.indexOf(arrow);
  sim.events.push({
    kind: 'loosed',
    character: archer.id,
    skill: skill.id,
    arrow: place,
    at: { ...arrow.position },
  });
  takeLit(sim, rules, archer, place);
}

/** The skill with which a character looses an arrow on this tick, or `null`. */
function loosing({ skills, dead }: SimCharacter, fighter: Fighter, tick: number): Skill | null {
  if (dead || fighter.action !== 'attack' || fighter.activeAt !== tick) return null;
  const skill = skills[fighter.skill];
  return skill && skill.ammunition !== null ? skill : null;
}

/**
 * Leaves an arrow where it came to rest, or broken. One that burns is always lost, no chance drawn,
 * and burns on there.
 */
function land(
  sim: RunningSim,
  rules: SimRules,
  place: number,
  arrow: Arrow,
  state: 'stuck' | 'lying',
  survives: number,
): void {
  const alight = fliesAlight(sim, place);
  arrow.state = !alight && sim.chance.next() < survives ? state : 'broken';
  arrow.owner = -1;
  arrow.skill = '';
  if (alight) restAlight(sim, rules, place);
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

// Scratch: the burning arrows that a door has let down.
const down: { readonly position: Point; readonly place: number }[] = [];

/**
 * Lets down every arrow at rest that a box held which has gone, that of a door that burnt through
 * or of a thing that fell apart: one stuck in it, and one that lies on its top, a lost one too while it still burns, which then sets
 * alight what it lies by. No chance is drawn. One at its foot stays where it is.
 */
export function shakeLoose(sim: RunningSim, box: Box): void {
  down.length = 0;
  for (let place = 0; place < sim.arrows.length; place += 1) {
    const arrow = sim.arrows[place];
    if (!arrow) continue;
    const burns = arrow.state === 'broken' && arrowFlame(sim, place) > 0;
    if (!(atRest(arrow) || burns) || !isBy(arrow.position, box)) continue;
    fall(sim, arrow);
    if (burns) down.push({ position: arrow.position, place });
    else arrow.state = 'lying';
  }
  // By where they lie, so that of two at one thing the list of the arrows decides nothing.
  byPlace(down);
  for (const { place } of down) kindleFrom(sim, place);
}

// Scratch, made once so that a tick without arrows allocates nothing.
const to = { x: 0, y: 0, z: 0 };
const archers: RunningCharacter[] = [];
const flying: Arrow[] = [];

/** An arrow passes one who is dodging, as a blow does. */
const dodging = (sim: RunningSim, { id }: RunningCharacter): boolean =>
  invulnerable(ofCharacter(sim.combat, id), sim.tick);

/** One tick of the flight of an arrow, up to the first thing that it meets. */
function fly(sim: RunningSim, rules: SimRules, arrow: Arrow): void {
  const { position, way, owner } = arrow;
  const { speed, range, survives } = ammunitionOf(rules, arrow.ammunition);
  const length = Math.min(speed / TICKS_PER_SECOND, range - arrow.flown);
  to.x = position.x + way.x * length;
  to.y = position.y + way.y * length;
  to.z = position.z + way.z * length;

  meet(sim, position, to, owner, dodging);
  const { floor, stone, struck, nearest } = met;
  const place = sim.arrows.indexOf(arrow);

  const share = Math.min(nearest, stone, 1);
  arrow.flown += length * share;
  position.x += (to.x - position.x) * share;
  position.y += (to.y - position.y) * share;
  position.z += (to.z - position.z) * share;
  if (struck && nearest <= stone) {
    const alight = fliesAlight(sim, place);
    sim.arrowHits.push({
      arrow: { ...arrow, way: { ...way } },
      by: owner,
      target: struck.id,
      alight,
    });
    fall(sim, arrow);
    land(sim, rules, place, arrow, 'lying', survives.body);
    return;
  }
  const spent = arrow.flown >= range;
  if (stone > 1 && !spent) return;
  if (stone <= 1 && stone < floor) {
    // Out of the face again by a little, back along the way that it came.
    position.x -= way.x * CLEAR;
    position.y -= way.y * CLEAR;
    position.z -= way.z * CLEAR;
    land(sim, rules, place, arrow, 'stuck', survives.stone);
  } else {
    fall(sim, arrow);
    land(sim, rules, place, arrow, 'lying', survives.stone);
  }
  sim.events.push({
    kind: 'struck',
    by: owner,
    arrow: place,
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
