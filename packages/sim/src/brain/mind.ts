// What a brain keeps from one tick to the next: what it has worked out about its enemy, what it has
// chosen and why, and the answer it has planned. Plain data, for the hash walks it.
import { cosDegrees } from '../angles';
import { createRoute, type Route } from './path';
import { strikesAtFoe } from './roles';
import { flies, flightOf, goesPast, landsOn, noteArrow } from './shots';
import { type Awareness, type Blow, type Care, isLevel, type Move } from './view';
import { type Other, type Role, type View, wayTo } from './view';

/** What a brain can choose while it fights. Each has its weight in the personality. */
export const OPTIONS = [
  'approach',
  'circle',
  'retreat',
  'attack',
  'heavyAttack',
  'interrupt',
  'feint',
  'block',
  'dodge',
  'treat',
  'buff',
  'fetch',
  'call',
  'snuff',
  'flee',
] as const;

export type Option = (typeof OPTIONS)[number];

/** One option as it was last scored. */
export interface Scored {
  /** The weight times what speaks for it: 0 when it is out of the question. */
  score: number;
  /** The one thing that decided the score, in words. */
  why: string;
}

/** What it does about a blow that is coming, planned to the tick. */
export interface Answer {
  kind: 'none' | 'block' | 'parry' | 'dodge';
  /** The tick on which it raises its guard or dodges. */
  at: number;
  /** The first tick after it. */
  until: number;
}

/** What a brain has seen one enemy do, and what it made of that enemy's last blow. */
export interface Mark {
  /** What it last knew it to be doing, and the tick on which that began. */
  doing: string;
  phase: Awareness['phase'];
  since: number;
  /** The start of the attack whose lapse has been drawn, and what was drawn. */
  weighed: number;
  lapsed: boolean;
  parries: boolean;
  /** Of an ally: the tick on which it last began a blow at the enemy; far back before the first. */
  struckAt: number;
}

/** An arrow that it could fetch. */
export interface Quarry {
  known: boolean;
  /** The tick from which it has known of this one. */
  since: number;
  x: number;
  y: number;
  z: number;
}

export interface Mind {
  stage: Awareness['stage'];
  /** The tick on which it learned of that stage. */
  stageSince: number;
  /** The id of the enemy it attends to; -1 when it has none. */
  foe: number;
  /** The tick on which it turned to it, or first was in touch with it; -1 before that. */
  foeSince: number;
  /** For each character of the run, by its id. */
  readonly marks: readonly Mark[];

  /** What it last knew that enemy to be doing, and the tick on which that began. */
  doing: string;
  phase: Awareness['phase'];
  since: number;
  /** The tick on which that enemy last raised its guard. */
  guardedAt: number;
  /** For a stagger: the first tick on which the enemy is free, as far as it can tell. */
  staggerEnds: number;
  /** Whether it has chosen anew since it saw that stagger. */
  pounced: boolean;
  /** The start of the attack whose lapse has been drawn last, whose it was, and whether it was one. */
  weighed: number;
  weighedFoe: number;
  lapsed: boolean;
  /** Whether it means to parry that attack, if it can. */
  parries: boolean;

  /** The place of the skill it used last; -1 before the first. */
  used: number;
  /** The tick on which its own attack struck, until it has seen what became of it; or 0. */
  struckAt: number;
  /** The tick as of which it last read what its enemy did. */
  readTo: number;
  /** Whether its last attack is over but for the recovery, so that a miss is counted once. */
  swung: boolean;
  /** How many of its attacks in a row were stopped by a guard or met nothing, up to `MOST_FOILED`. A
   * feint, or some time, takes one off. */
  foiled: number;
  /** The tick on which that last changed. */
  foiledAt: number;
  /** The tick on which it last meant an attack. */
  attackedAt: number;
  /** Whether it is winning back its energy. */
  resting: boolean;

  /** Its part in the fight, why, against whom, and the tick on which it last worked that out. */
  role: Role;
  roleWhy: string;
  roleFoe: number;
  roleSince: number;
  /** Whether one ally was nearer to the enemy then. */
  second: boolean;
  /** Whether it runs away, and the tick on which that ends at the latest. */
  flees: boolean;
  fleesUntil: number;
  /** Where it was in its flight, and when, to see whether it gets away at all. */
  readonly fledPast: { x: number; z: number; tick: number };
  /** The most that it feared in its last flight; 0 before the first. */
  fledWith: number;
  /** The place of the blow that it has chosen, among its skills; -1 for none. */
  blow: number;
  /** The tick on which it last called its allies; far back before the first. */
  calledAt: number;

  /** What it has chosen, on which tick and why. `none` while it does not fight. */
  option: Option | 'none';
  chosenAt: number;
  why: string;
  readonly scores: Record<Option, Scored>;
  /** The tick on which it last put its hand to something; far back before the first. */
  bentAt: number;
  /** Whether it has asked for a skill since it chose. */
  asked: boolean;
  readonly answer: Answer;
  /** The id of the enemy whose blow that answers. */
  against: number;
  /** Whether on the last tick a second blow followed that its guard could not cover. */
  pinched: boolean;
  /** The tick on which it drops the attack it feints with; 0 when it feints with none. */
  feintAt: number;
  /** The tick on which it last began a feint; 0 before the first. */
  feintedAt: number;
  /** Whether it was busy on the last tick: once that ends, it scores at once. */
  busy: boolean;

  /** Which way round it circles, and dodges: 1 or -1. */
  side: number;
  /** Until which tick the way round its foe is shut to a flanker, for a `side` of -1 and of 1. */
  readonly shutUntil: { left: number; right: number };
  /** Which way it goes round what is in its way: 1 or -1, or 0 while nothing is. */
  veer: number;
  /** The way it goes while it roams, a unit vector; 0, 0 when it has not set out. */
  readonly way: { x: number; z: number };
  /** Where it last saw an arrow lie that it could fetch, while it has none. */
  readonly quarry: Quarry;
  /** The way round walls that it goes by to the place it makes for. */
  readonly route: Route;
}

/** A mind for one of a run of `characters`. */
export function createMind(characters = 0): Mind {
  const scores = Object.fromEntries(
    OPTIONS.map((option) => [option, { score: 0, why: '' }]),
  ) as Record<Option, Scored>;
  return {
    stage: 'unaware',
    stageSince: 0,
    foe: -1,
    foeSince: -1,
    marks: Array.from({ length: characters }, () => ({
      doing: 'none',
      phase: 'none' as const,
      since: 0,
      weighed: 0,
      lapsed: false,
      parries: false,
      struckAt: -1000,
    })),
    doing: 'none',
    phase: 'none',
    since: 0,
    guardedAt: 0,
    staggerEnds: 0,
    pounced: false,
    weighed: 0,
    weighedFoe: -1,
    lapsed: false,
    parries: false,
    used: -1,
    struckAt: 0,
    readTo: 0,
    swung: true,
    foiled: 0,
    foiledAt: 0,
    attackedAt: 0,
    resting: false,
    role: 'engage',
    roleWhy: '',
    roleFoe: -1,
    roleSince: 0,
    second: false,
    flees: false,
    fleesUntil: 0,
    fledPast: { x: 0, z: 0, tick: 0 },
    fledWith: 0,
    blow: -1,
    calledAt: -1000,
    option: 'none',
    chosenAt: 0,
    why: '',
    scores,
    bentAt: -1000,
    asked: false,
    answer: { kind: 'none', at: 0, until: 0 },
    against: -1,
    pinched: false,
    feintAt: 0,
    feintedAt: 0,
    busy: false,
    side: 1,
    shutUntil: { left: 0, right: 0 },
    veer: 0,
    way: { x: 0, z: 0 },
    quarry: { known: false, since: 0, x: 0, y: 0, z: 0 },
    route: createRoute(),
  };
}

/** The skill of a fighter by the name of what it does, or `null`. */
function moveNamed({ moves }: Other, doing: string): Move | null {
  for (const move of moves) if (move.id === doing) return move;
  return null;
}

/** The skill that the enemy it attends to is known to be using, or `null`. */
export function foesMove({ foe }: View, { doing }: Mind): Move | null {
  return foe ? moveNamed(foe, doing) : null;
}

/** The skill that the enemy whose blow it answers is still known to be using, or `null`. */
export function answeredMove(view: View, mind: Mind): Move | null {
  if (mind.against === view.foe?.id) return foesMove(view, mind);
  for (const other of view.others) {
    if (other.id !== mind.against) continue;
    return moveNamed(other, mind.marks[other.id]?.doing ?? 'none');
  }
  return null;
}

/** How long it takes from the start of an attack to the start of its part. */
function before(move: Move, phase: Mind['phase']): number {
  if (phase === 'windup') return 0;
  return phase === 'active' ? move.opens : move.windup + move.active;
}

/**
 * The tick until which the enemy it attends to is busy with himself, as far as it can tell, or 0: he
 * dresses his wounds or makes ready.
 */
export function busyWithHimselfUntil({ foe }: View, { doing, phase, since }: Mind): number {
  for (const care of foe?.cares ?? []) if (care.id === doing) return since + leftOf(care, phase);
  return 0;
}

/** How long a skill on oneself still takes from the start of one of its parts. */
function leftOf({ windup, active, recovery }: Care, phase: Mind['phase']): number {
  if (phase === 'recovery') return recovery;
  return phase === 'active' ? active + recovery : windup + active + recovery;
}

/** Whether the guard of the enemy it sees, if it is up, covers the side on which it stands. */
export function guardCovers(view: View): boolean {
  return bearingOf(view) >= cosDegrees(view.foe?.guardHalf ?? 0);
}

/**
 * What a blow of its own met, as far as it saw. No guard covers every side, and one that it struck
 * and that now staggers is broken.
 */
function metBy(view: View, { doing }: Mind): 'body' | 'guard' | 'broken' {
  const { action } = view.known;
  if ((doing !== 'guard' && action !== 'guard') || !guardCovers(view)) return 'body';
  return action === 'stagger' ? 'broken' : 'guard';
}

/** Its blow at a place among its skills. */
export function blowAt({ own }: View, place: number): Move | undefined {
  for (const move of own.moves) if (move.place === place) return move;
  return undefined;
}

/**
 * Whether what it reads now is the first that it reads of the tick `tick`. In a light that changes it
 * may read the same tick again, or skip one.
 */
const reaches = ({ readTo }: Mind, seenAt: number, tick: number): boolean =>
  tick > 0 && seenAt >= tick && readTo < tick;

/**
 * For how long a stagger that it has seen will last. One that its own blow made on a body lasts as
 * long as the skill says, and that of a guard that it broke as long as the rules say. Else a parry of
 * its own made it, or somebody whom it does not know of: it reckons with the shorter.
 */
function staggerOf(view: View, mind: Mind): number {
  const { lore, seenAt } = view;
  if (!reaches(mind, seenAt, mind.struckAt)) return lore.longStagger;
  const met = metBy(view, mind);
  if (met === 'broken') return lore.breakStagger;
  return (met === 'body' ? blowAt(view, mind.used)?.stagger : undefined) ?? lore.longStagger;
}

export function foil(mind: Mind, times: number, tick: number): void {
  mind.foiled = Math.max(0, Math.min(MOST_FOILED, mind.foiled + times));
  mind.foiledAt = tick;
}

/**
 * Keeps what one enemy is seen to do, and when that began. Returns false when it is nothing new.
 */
function note(
  mark: Pick<Mark, 'doing' | 'phase' | 'since'>,
  foe: Other,
  { action, phase }: Awareness,
  seenAt: number,
): boolean {
  if (action === mark.doing && phase === mark.phase) return false;
  const sameAttack = action === mark.doing && phase !== 'windup';
  mark.doing = action;
  mark.phase = phase;
  const move = moveNamed(foe, action);
  // One seen from its first tick on is known to the tick when it will strike and end. Only a channel
  // may be over sooner.
  if (!move) mark.since = seenAt;
  else if (!sameAttack || (move.channelled && phase === 'recovery')) {
    mark.since = seenAt - before(move, phase);
  }
  return true;
}

/** Turns its attention to another enemy, with what it has seen that one do all along. */
function turnTo(view: View, mind: Mind, foe: Other): void {
  const { seenAt, lore } = view;
  const mark = mind.foe < 0 ? undefined : mind.marks[foe.id];
  mind.foe = foe.id;
  mind.foeSince = -1;
  mind.doing = mark?.doing ?? 'none';
  mind.phase = mark?.phase ?? 'none';
  mind.since = mark?.since ?? seenAt;
  if (!mark) return;
  // What it learned of the last one says nothing of this one.
  mind.struckAt = 0;
  mind.guardedAt = mark.doing === 'guard' ? mark.since : 0;
  mind.staggerEnds = mark.since + lore.longStagger;
}

/**
 * Keeps what everyone is seen to do: so no blow of an enemy is learned of late, and none of an ally's at
 * its own enemy is missed.
 */
function noteOthers(view: View, mind: Mind): void {
  for (const other of view.others) {
    const mark = mind.marks[other.id];
    if (!mark) continue;
    if (!other.hostile) {
      const fresh = note(mark, other, other.known, other.seenAt);
      if (fresh && moveNamed(other, mark.doing) && strikesAtFoe(view, other)) {
        mark.struckAt = mark.since;
      }
    } else if (other !== view.foe) note(mark, other, other.known, other.seenAt);
    else {
      mark.doing = mind.doing;
      mark.phase = mind.phase;
      mark.since = mind.since;
    }
  }
}

/** Takes in what the senses showed of the enemy: when what it does began, and how its own blows fared. */
function takeInFoe(view: View, mind: Mind, foe: Other): void {
  const { known, tick, seenAt, own } = view;
  if (mind.foe !== foe.id) {
    turnTo(view, mind, foe);
    mind.readTo = seenAt - 1;
  }
  // It holds to no enemy that it has merely listed first: only to one it sees or hears.
  if (mind.foeSince < 0 && (known.seen || known.heard)) mind.foeSince = tick;
  if (mind.stage !== known.stage) {
    mind.stage = known.stage;
    mind.stageSince = tick;
    mind.way.x = 0;
    mind.way.z = 0;
    if (known.stage !== 'alerted') stopFighting(mind);
  }

  // Its own blow landed on the last tick. What that did to the enemy it sees one reaction later.
  if (!own.struck) mind.struckAt = 0;
  else if (mind.struckAt === 0) mind.struckAt = tick - 1;
  if (reaches(mind, seenAt, mind.struckAt) && known.seen) {
    const met = metBy(view, mind);
    if (met === 'body') mind.foiled = 0;
    // The guard that met it was a parry, if it staggers from it. That it learns at once for good. One
    // that broke did not let it through, but did not stop it either.
    else if (met === 'guard') foil(mind, own.action === 'stagger' ? MOST_FOILED : 1, tick);
  }
  // That a blow of its own has passed and met nobody it knows at once. A channel works on its last
  // tick too.
  if (!mind.swung && tick >= own.recoversAt && own.action !== 'channel') {
    mind.swung = true;
    // What became of an arrow it does not learn so.
    const shot = blowAt(view, mind.used);
    if (own.action === 'attack' && !own.landed && !(shot && flies(shot))) foil(mind, 1, tick);
  }
  if (mind.foiled > 0 && tick - mind.foiledAt >= FORGETS_AFTER) foil(mind, -1, tick);

  if (known.action !== mind.doing || known.phase !== mind.phase) {
    // Asked before `doing` changes: it goes by the blow of its own that made the stagger.
    if (known.action === 'stagger') mind.staggerEnds = seenAt + staggerOf(view, mind);
    note(mind, foe, known, seenAt);
    if (known.action === 'guard') mind.guardedAt = seenAt;
  }
  mind.readTo = seenAt;
}

/** Takes in what the senses showed of its enemies. */
export function takeIn(view: View, mind: Mind): void {
  if (!view.foe) return;
  noteArrow(view, mind);
  takeInFoe(view, mind, view.foe);
  noteOthers(view, mind);
}

/** Forgets what it had chosen and planned. */
export function stopFighting(mind: Mind): void {
  mind.option = 'none';
  mind.why = '';
  mind.answer.kind = 'none';
  mind.pinched = false;
  mind.feintAt = 0;
  mind.resting = false;
  for (const option of OPTIONS) {
    mind.scores[option].score = 0;
    mind.scores[option].why = '';
  }
}

/** After how many ticks without another it forgets one failure. */
const FORGETS_AFTER = 180;
/** How many failures in a row it counts. */
export const MOST_FOILED = 3;
/** How far beyond its reach an attack is still minded, in metres. */
const MARGIN = 0.25;
/** An enemy that faces further from it than this strikes at something else, in degrees. */
const TURNED_AWAY = 100;

/**
 * How far from where it last knew its enemy a brain is out of the reach of a blow that lands on the
 * tick `strikes`. The enemy may have come nearer all the time since `seenAt`, the tick as of which it
 * knows his place.
 */
export function dangerOf({ own }: View, seenAt: number, move: Move, strikes: number): number {
  const since = Math.max(0, strikes - seenAt);
  return move.reach + move.leap + move.creep * since + own.radius + MARGIN;
}

/** The cosine of how far the enemy it sees is turned from it: 1 when it looks straight at it. */
export function bearingOf({ known: { facing }, towards }: View): number {
  // `towards` runs to the enemy, so one who faces the brain faces against it.
  return -(facing.x * towards.x + facing.z * towards.z);
}

// Scratch for one enemy's blow, made once so that a tick allocates nothing.
const candidate: Blow = {
  foe: null,
  move: null,
  since: 0,
  distance: 0,
  towards: { x: 0, z: 0 },
  pinched: false,
};

/**
 * Writes into `candidate` the attack of one enemy, if it has not passed, would reach it where it
 * stands and is not turned away from it. Returns whether there is one.
 */
function threatens(view: View, mind: Mind, foe: Other): boolean {
  const attended = foe === view.foe;
  const known = attended ? view.known : foe.known;
  const mark = attended ? mind : mind.marks[foe.id];
  const move = mark ? moveNamed(foe, mark.doing) : null;
  if (!mark || !move || !known.seen) return false;
  // A blow from another floor does not reach it; a shot does.
  if (!flies(move) && !isLevel(view, known.place)) return false;
  const { towards } = candidate;
  if (attended) {
    candidate.distance = view.distance;
    towards.x = view.towards.x;
    towards.z = view.towards.z;
  } else candidate.distance = wayTo(view.own, known.place, towards);
  const strikes = mark.since + move.windup + flightOf(move, candidate.distance);
  if (view.tick >= strikes + move.active) return false;
  if (candidate.distance > dangerOf(view, foe.seenAt, move, strikes)) return false;
  // `towards` runs to the enemy, so one who faces the brain faces against it.
  if (-(known.facing.x * towards.x + known.facing.z * towards.z) <= cosDegrees(TURNED_AWAY)) {
    return false;
  }
  if (goesPast(view, foe, move, mark.since)) return false;
  candidate.foe = foe;
  candidate.move = move;
  candidate.since = mark.since;
  return true;
}

/** Whether `candidate` comes before `blow`. Ties go by where the two stand, never by the list. */
function sooner(blow: Blow): boolean {
  const by = landsOn(candidate) - landsOn(blow) || candidate.distance - blow.distance;
  if (by !== 0) return by < 0;
  return (candidate.towards.x - blow.towards.x || candidate.towards.z - blow.towards.z) < 0;
}

/** Whether another blow follows that a guard, turned to the first, cannot cover. */
function pinches(view: View, mind: Mind): boolean {
  const { blow, own, lore } = view;
  for (const other of view.others) {
    if (!other.hostile || other === blow.foe || !threatens(view, mind, other)) continue;
    if (landsOn(candidate) - landsOn(blow) > lore.hold) continue;
    const { x, z } = candidate.towards;
    if (x * blow.towards.x + z * blow.towards.z < cosDegrees(own.guardHalf)) return true;
  }
  return false;
}

/**
 * The blow that is coming at it, or `null`: of all the attacks of its enemies that would reach it,
 * the one that lands first. Writes into `view.blow` whose it is.
 */
export function threatOf(view: View, mind: Mind): Move | null {
  const { blow } = view;
  blow.foe = null;
  blow.move = null;
  blow.pinched = false;
  for (const other of view.others) {
    if (!other.hostile || !threatens(view, mind, other)) continue;
    if (blow.foe && !sooner(blow)) continue;
    blow.foe = candidate.foe;
    blow.move = candidate.move;
    blow.since = candidate.since;
    blow.distance = candidate.distance;
    blow.towards.x = candidate.towards.x;
    blow.towards.z = candidate.towards.z;
  }
  if (blow.foe) blow.pinched = pinches(view, mind);
  return blow.move;
}

/**
 * Whether a blow of the enemy that has not passed yet would reach it if it stood `distance` metres
 * away. One that has walked out of a blow has to stay out until it is over. To stay away from an
 * archer is no way out of its shots.
 */
export function wouldReach(view: View, mind: Mind, distance: number): boolean {
  const move = foesMove(view, mind);
  if (!move || flies(move) || view.tick >= mind.since + move.windup + move.active) return false;
  if (!isLevel(view, view.known.place)) return false;
  return distance < dangerOf(view, view.seenAt, move, view.seenAt);
}
