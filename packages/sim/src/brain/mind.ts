// What a brain keeps from one tick to the next: what it has worked out about its enemy, what it has
// chosen and why, and the answer it has planned. Plain data, for the hash walks it.
import { cosDegrees } from '../angles';
import type { Awareness, Move, View } from './view';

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

export interface Mind {
  stage: Awareness['stage'];
  /** The tick on which it learned of that stage. */
  stageSince: number;
  /** The id of the enemy it attends to; -1 when it has none. */
  foe: number;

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
  /** The start of the attack whose lapse has been drawn, and whether it was one. */
  weighed: number;
  lapsed: boolean;
  /** Whether it means to parry that attack, if it can. */
  parries: boolean;

  /** The place of the skill it used last; -1 before the first. */
  used: number;
  /** The tick on which its own attack struck, until it has seen what became of it; or 0. */
  struckAt: number;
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

  /** What it has chosen, on which tick and why. `none` while it does not fight. */
  option: Option | 'none';
  chosenAt: number;
  why: string;
  readonly scores: Record<Option, Scored>;
  /** Whether it has asked for a skill since it chose. */
  asked: boolean;
  readonly answer: Answer;
  /** The tick on which it drops the attack it feints with; 0 when it feints with none. */
  feintAt: number;
  /** The tick on which it last began a feint; 0 before the first. */
  feintedAt: number;
  /** Whether it was busy on the last tick: once that ends, it scores at once. */
  busy: boolean;

  /** Which way round it circles, and dodges: 1 or -1. */
  side: number;
  /** Which way it goes round what is in its way: 1 or -1, or 0 while nothing is. */
  veer: number;
  /** The way it goes while it roams, a unit vector; 0, 0 when it has not set out. */
  readonly way: { x: number; z: number };
}

export function createMind(): Mind {
  const scores = Object.fromEntries(
    OPTIONS.map((option) => [option, { score: 0, why: '' }]),
  ) as Record<Option, Scored>;
  return {
    stage: 'unaware',
    stageSince: 0,
    foe: -1,
    doing: 'none',
    phase: 'none',
    since: 0,
    guardedAt: 0,
    staggerEnds: 0,
    pounced: false,
    weighed: 0,
    lapsed: false,
    parries: false,
    used: -1,
    struckAt: 0,
    swung: true,
    foiled: 0,
    foiledAt: 0,
    attackedAt: 0,
    resting: false,
    option: 'none',
    chosenAt: 0,
    why: '',
    scores,
    asked: false,
    answer: { kind: 'none', at: 0, until: 0 },
    feintAt: 0,
    feintedAt: 0,
    busy: false,
    side: 1,
    veer: 0,
    way: { x: 0, z: 0 },
  };
}

/** The skill that the enemy is known to be using, or `null`. */
export function foesMove({ foe }: View, { doing }: Mind): Move | null {
  if (!foe) return null;
  for (const move of foe.moves) if (move.id === doing) return move;
  return null;
}

/** How long it takes from the start of an attack to the start of its part. */
function before(move: Move, phase: Mind['phase']): number {
  if (phase === 'windup') return 0;
  return phase === 'active' ? move.windup : move.windup + move.active;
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
function blowAt({ own }: View, place: number): Move | undefined {
  for (const move of own.moves) if (move.place === place) return move;
  return undefined;
}

/**
 * For how long a stagger that it has seen will last. One that its own blow made on a body lasts as
 * long as the skill says; one that a guard made, its own or the enemy's, is a long one.
 */
function staggerOf(view: View, mind: Mind): number {
  const { lore, seenAt } = view;
  const onBody = mind.struckAt === seenAt && metBy(view, mind) === 'body';
  return (onBody ? blowAt(view, mind.used)?.stagger : undefined) ?? lore.longStagger;
}

export function foil(mind: Mind, times: number, tick: number): void {
  mind.foiled = Math.max(0, Math.min(MOST_FOILED, mind.foiled + times));
  mind.foiledAt = tick;
}

/** Takes in what the senses showed of the enemy: when what it does began, and how its own blows fared. */
export function takeIn(view: View, mind: Mind): void {
  const { known, foe, tick, seenAt, own } = view;
  if (!foe) return;
  if (mind.foe !== foe.id) {
    mind.foe = foe.id;
    mind.doing = 'none';
    mind.phase = 'none';
    mind.since = seenAt;
  }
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
  if (mind.struckAt === seenAt && mind.struckAt > 0 && known.seen) {
    const met = metBy(view, mind);
    if (met === 'body') mind.foiled = 0;
    // The guard that met it was a parry, if it staggers from it. That it learns at once for good. One
    // that broke did not let it through, but did not stop it either.
    else if (met === 'guard') foil(mind, own.action === 'stagger' ? MOST_FOILED : 1, tick);
  }
  // That a blow of its own has passed and met nobody it knows at once.
  if (!mind.swung && tick >= own.recoversAt) {
    mind.swung = true;
    if (own.action === 'attack' && !own.struck) foil(mind, 1, tick);
  }
  if (mind.foiled > 0 && tick - mind.foiledAt >= FORGETS_AFTER) foil(mind, -1, tick);

  if (known.action === mind.doing && known.phase === mind.phase) return;
  const sameAttack = known.action === mind.doing && known.phase !== 'windup';
  if (known.action === 'stagger') mind.staggerEnds = seenAt + staggerOf(view, mind);
  mind.doing = known.action;
  mind.phase = known.phase;
  const move = foesMove(view, mind);
  if (move) {
    // One seen from its first tick on is known to the tick when it will strike and end.
    if (!sameAttack) mind.since = seenAt - before(move, known.phase);
    return;
  }
  mind.since = seenAt;
  if (known.action === 'guard') mind.guardedAt = seenAt;
}

/** Forgets what it had chosen and planned. */
export function stopFighting(mind: Mind): void {
  mind.option = 'none';
  mind.why = '';
  mind.answer.kind = 'none';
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
 * tick `strikes`. The enemy may have come nearer all the time since.
 */
export function dangerOf({ own, seenAt }: View, move: Move, strikes: number): number {
  const since = Math.max(0, strikes - seenAt);
  return move.reach + move.leap + move.creep * since + own.radius + MARGIN;
}

/** The cosine of how far the enemy it sees is turned from it: 1 when it looks straight at it. */
export function bearingOf({ known: { facing }, towards }: View): number {
  // `towards` runs to the enemy, so one who faces the brain faces against it.
  return -(facing.x * towards.x + facing.z * towards.z);
}

/**
 * The blow that is coming at it, or `null`: an attack of the enemy that has not passed, that would
 * reach it where it stands and is not turned away from it.
 */
export function threatOf(view: View, mind: Mind): Move | null {
  const move = foesMove(view, mind);
  if (!move || !view.known.seen) return null;
  const strikes = mind.since + move.windup;
  if (view.tick >= strikes + move.active) return null;
  if (view.distance > dangerOf(view, move, strikes)) return null;
  return bearingOf(view) > cosDegrees(TURNED_AWAY) ? move : null;
}

/**
 * Whether a blow of the enemy that has not passed yet would reach it if it stood `distance` metres
 * away. One that has walked out of a blow has to stay out until it is over.
 */
export function wouldReach(view: View, mind: Mind, distance: number): boolean {
  const move = foesMove(view, mind);
  if (!move || view.tick >= mind.since + move.windup + move.active) return false;
  return distance < dangerOf(view, move, view.seenAt);
}
