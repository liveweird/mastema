// What the player is shown of having been noticed: a threat mark over an enemy, by the stage of its
// awareness of him, and a start of its figure as that stage rises. Both only for one that the limited
// view draws as he is (docs/design/senses.md). The stage is read and never written. No engine here,
// so that tests run it in Node.
import { type Action, actionOf, awareness, type Sim, type Stage } from '@mastema/sim';

import type { Duel } from '../../duel';
import { clamp, settle, smooth } from '../characters/stance';
import type { LimitedView } from './limited-view';

/** `doubt` of one who is suspicious of him or has lost him, `hunt` of one who is after him. */
export type ThreatSign = 'doubt' | 'hunt';

/** One who searches does not know where he is, and one who gave up is done with him. */
export function signOf(stage: Stage): ThreatSign | null {
  switch (stage) {
    case 'suspicious':
    case 'searching':
      return 'doubt';
    case 'alerted':
      return 'hunt';
    case 'unaware':
    case 'gaveUp':
      return null;
  }
}

/** How long a mark takes to appear and to be gone, in ticks: the second so that none flickers. */
const MARK = { in: 6, out: 36 } as const;
/** How strength is counted, in whole steps, so that a fade ends on its tick. */
const WHOLE = MARK.in * MARK.out;

/** How long the start of each sign lasts, in ticks, and how strong it is, from 0 to 1. */
const START = { doubt: { ticks: 18, force: 0.5 }, hunt: { ticks: 24, force: 1 } } as const;
/** The share of a start in which it goes up: the rest it takes to come down. */
const UP = 0.25;

/** What is true of one enemy after a tick. */
export interface News {
  stage: Stage;
  /** Whether it is drawn as it is, and not as he saw it last. */
  live: boolean;
  dead: boolean;
  /** Whether it is at anything, as an attack or a stagger. */
  busy: boolean;
  /** Whether a blow reached it on this tick. */
  struck: boolean;
}

export interface ThreatMark {
  sign: ThreatSign;
  /** How strongly it shows, from 0 to 1. */
  strength: number;
}

export interface Threats {
  /** Takes what is true of an enemy after a tick. Call it once a tick for each. */
  readonly note: (id: number, news: Readonly<News>) => void;
  /** The same for a fight that was taken up in its middle: nobody saw anything change. */
  readonly snap: (id: number, news: Readonly<News>) => void;
  readonly clear: () => void;
  /** Writes into `out` the mark over it, `part` of the way through the last tick. False for none. */
  readonly mark: (id: number, part: number, out: ThreatMark) => boolean;
  /** How far its figure starts, from 0 for not at all to 1. */
  readonly start: (id: number, part: number) => number;
}

interface Kept {
  /** The stage and whether it was drawn, after the last tick. */
  stage: Stage;
  live: boolean;
  sign: ThreatSign | null;
  /** In steps of `WHOLE`, after the last tick and after the one before it. */
  now: number;
  before: number;
  /** Which start runs, and since how many ticks; 0 for none. */
  starts: ThreatSign;
  age: number;
}

const blank = (): Kept => ({
  stage: 'unaware',
  live: false,
  sign: null,
  now: 0,
  before: 0,
  starts: 'doubt',
  age: 0,
});

/** Forgets one, in place: a tick allocates nothing, and after his death every tick forgets. */
function forget(kept: Kept): void {
  kept.stage = 'unaware';
  kept.live = false;
  kept.sign = null;
  kept.now = 0;
  kept.before = 0;
  kept.age = 0;
}

/** Shows what the stage says, at once and in full. */
function show(kept: Kept, { stage, dead }: Readonly<News>): void {
  kept.sign = dead ? null : signOf(stage);
  kept.now = kept.sign ? WHOLE : 0;
  kept.before = kept.now;
  kept.age = 0;
}

/** Moves the mark of one that he has watched since before this tick. */
function follow(kept: Kept, stage: Stage): void {
  const sign = signOf(stage);
  kept.before = kept.now;
  if (sign) {
    kept.sign = sign;
    kept.now = Math.min(WHOLE, kept.now + MARK.out);
  } else {
    kept.now = Math.max(0, kept.now - MARK.in);
    if (kept.now === 0) kept.sign = null;
  }
}

/** A start begins where one is seen to notice him more than it did, and is at nothing. */
function startle(kept: Kept, { stage, busy, struck }: Readonly<News>): void {
  const sign = signOf(stage);
  const rose = stage !== kept.stage && (stage === 'suspicious' || stage === 'alerted');
  if (busy) kept.age = 0;
  else if (rose && sign && !struck) {
    kept.starts = sign;
    kept.age = 1;
  } else if (kept.age > 0) {
    kept.age = kept.age + 1 < START[kept.starts].ticks ? kept.age + 1 : 0;
  }
}

export function createThreats(characters: number): Threats {
  const all = Array.from({ length: characters }, blank);
  const of = (id: number): Kept => {
    const kept = all[id];
    if (!kept) throw new Error(`There is no character ${String(id)}`);
    return kept;
  };
  return {
    note: (id, news) => {
      const kept = of(id);
      if (news.dead || (news.live && !kept.live)) show(kept, news);
      else if (news.live) {
        follow(kept, news.stage);
        startle(kept, news);
      } else {
        // What he sees no more stays as it was, and goes with its body.
        kept.before = kept.now;
        kept.age = 0;
      }
      kept.stage = news.stage;
      kept.live = news.live;
    },
    snap: (id, news) => {
      const kept = of(id);
      if (news.live) show(kept, news);
      else forget(kept);
      kept.stage = news.stage;
      kept.live = news.live;
    },
    clear: () => {
      all.forEach(forget);
    },
    mark: (id, part, out) => {
      const { sign, before, now } = of(id);
      const strength = (before + (now - before) * part) / WHOLE;
      if (!sign || strength <= 0) return false;
      out.sign = sign;
      out.strength = strength;
      return true;
    },
    start: (id, part) => {
      const { age, starts } = of(id);
      if (age === 0) return 0;
      const { ticks, force } = START[starts];
      const at = (age - 1 + part) / ticks;
      return force * (at < UP ? settle(at / UP) : 1 - smooth(clamp((at - UP) / (1 - UP))));
    },
  };
}

/**
 * Follows the enemies of the player through a fight. The view has to hear of a tick first. Nothing is
 * left of it once he is dead or gone.
 */
export function followThreats(
  duel: Duel,
  view: Pick<LimitedView, 'live' | 'share'>,
  player: number | undefined,
): Pick<Threats, 'mark' | 'start'> {
  const threats = createThreats(duel.sim.characters.length);
  const news: News = { stage: 'unaware', live: false, dead: false, busy: false, struck: false };
  const action: Action = { kind: 'free', phase: null, skill: null };

  const isStruck = ({ events }: Sim, id: number): boolean => {
    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      if (event?.kind === 'hit' && event.character === id) return true;
    }
    return false;
  };

  /** Tells `take` of each enemy of the player as it is now. */
  const each = (sim: Sim, take: Threats['note']): void => {
    if (player === undefined) return;
    const own = sim.characters[player];
    // He is told nothing once there is nobody left to tell.
    if (!own || own.dead || duel.ending?.escaped) {
      threats.clear();
      return;
    }
    for (let id = 0; id < sim.characters.length; id++) {
      const other = sim.characters[id];
      if (!other || other.stats.side === own.stats.side) continue;
      news.stage = awareness(sim, id, player).stage;
      news.live = view.live(id);
      news.dead = other.dead;
      news.busy = actionOf(sim, id, action).kind !== 'free';
      news.struck = isStruck(sim, id);
      take(id, news);
    }
  };

  duel.listen({
    // It only draws: a saved run that is run again leaves nothing of what happened on the way.
    drawsOnly: true,
    ticked: (sim) => {
      each(sim, threats.note);
    },
    takenUp: (sim) => {
      each(sim, threats.snap);
    },
    restarted: () => {
      threats.clear();
    },
  });

  return {
    mark: (id, part, out) => {
      if (!threats.mark(id, part, out)) return false;
      out.strength *= view.share(id, part);
      return out.strength > 0;
    },
    start: threats.start,
  };
}
