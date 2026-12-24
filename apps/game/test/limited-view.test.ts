import type { Sense } from '@mastema/sim';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { entry, FEEL } from '../src/content';
import {
  createLimitedView,
  type FloorMark,
  type ViewTimes,
  viewTimes,
} from '../src/render/view/limited-view';

const TIMES: ViewTimes = { fadeIn: 9, fadeOut: 18, lastSeen: 180, ringEvery: 24, ringLasts: 30 };

/** What the senses may give of the other on a tick. */
type Glimpse = 'seen' | 'heard' | 'both' | 'nothing';
interface Step {
  readonly what: Glimpse;
  /** How many ticks it lasts. */
  readonly ticks: number;
  /** How far the other goes along x in a tick, in metres. */
  readonly speed: number;
  readonly dead?: boolean;
}

const at = (what: Glimpse, ticks: number, speed = 0): Step => ({ what, ticks, speed });
const newMark = (): FloorMark => ({ x: 0, y: 0, z: 0, age: 0, strength: 0 });
const newPose = () => ({ x: 0, y: 0, z: 0, facingX: 0, facingZ: 0 });

/** One tick as the view shows it, beside what the senses gave. */
interface Moment {
  readonly tick: number;
  readonly step: Step;
  /** Where the other really was. */
  readonly x: number;
  /** Where it was last noticed. */
  readonly noticedAt: number;
  readonly share: number;
  readonly live: boolean;
  /** Where the body is drawn when it is not drawn as it is now. */
  readonly bodyAt: number;
  readonly rings: readonly FloorMark[];
  readonly remembered: FloorMark | null;
}

const createKnown = () => ({
  seen: false,
  heard: false,
  sense: 'none' as Sense,
  tick: 0,
  place: { x: 0, y: 0, z: 0 },
  facing: { x: 0, z: 0 },
});

/** Keeps a record as the senses do, and hands it to a view on every tick. */
function follow(steps: readonly Step[], times = TIMES) {
  const view = createLimitedView(times, 2);
  const known = createKnown();
  let tick = 0;
  let x = 0;
  const moments: Moment[] = [];
  for (const step of steps) {
    for (let i = 0; i < step.ticks; i++) {
      tick += 1;
      x += step.speed;
      const living = step.dead !== true;
      known.seen = living && (step.what === 'seen' || step.what === 'both');
      known.heard = living && (step.what === 'heard' || step.what === 'both');
      if (known.seen || known.heard) {
        known.place.x = x;
        known.tick = tick;
        known.sense = known.seen ? 'sight' : 'hearing';
      }
      known.facing.x = known.seen ? 1 : 0;
      view.notice(1, tick, known, !living);
      const rings = Array.from({ length: view.ringSlots }, (_, slot) => {
        const ring = newMark();
        return view.ring(1, slot, 1, ring) ? ring : null;
      }).filter((ring) => ring !== null);
      const remembered = newMark();
      moments.push({
        tick,
        step,
        x,
        noticedAt: known.place.x,
        share: view.share(1, 1),
        live: view.live(1),
        bodyAt: view.lastSight(1, newPose()).x,
        rings,
        remembered: view.remembered(1, 1, remembered) ? remembered : null,
      });
    }
  }
  const last = moments.at(-1);
  if (!last) throw new Error('Nothing happened');
  return { view, moments, last };
}

const steps = fc.array(
  fc.record({
    what: fc.constantFrom<Glimpse>('seen', 'heard', 'both', 'nothing'),
    ticks: fc.integer({ min: 1, max: 60 }),
    speed: fc.integer({ min: -10, max: 10 }).map((n) => n / 100),
  }),
  { minLength: 1, maxLength: 12 },
);
const RUNS = { seed: 407, numRuns: 200 };

const sees = ({ step }: Moment): boolean => step.what === 'seen' || step.what === 'both';

describe('the times of the view', () => {
  it('are those of content, in ticks', () => {
    expect(viewTimes(entry(FEEL, 'standard').view)).toEqual(TIMES);
  });

  it('let a fade last a tick at least, for it cannot take less', () => {
    const { view } = entry(FEEL, 'standard');

    expect(viewTimes({ ...view, fadeIn: 0, fadeOut: 0 })).toMatchObject({ fadeIn: 1, fadeOut: 1 });
  });
});

describe('the numbers of the view while the game runs', () => {
  it('take hold at once, and a body keeps as much of itself as it had', () => {
    const numbers = structuredClone(entry(FEEL, 'standard').view);
    const times = viewTimes(numbers);
    const view = createLimitedView(times, 2);
    const known = createKnown();
    let tick = 0;
    /** One more tick of seeing it, or not, and how much is drawn after it. */
    const see = (seen: boolean): number => {
      tick += 1;
      known.seen = seen;
      if (seen) {
        known.tick = tick;
        known.sense = 'sight';
      }
      view.notice(1, tick, known, false);
      return view.share(1, 1);
    };
    for (let i = 0; i < 3; i++) see(true);
    expect(view.share(1, 1)).toBeCloseTo(3 / 9, 9);

    numbers.fadeIn = 0.3;

    // 18 ticks to all of it now.
    expect(see(true)).toBeCloseTo(3 / 9 + 1 / 18, 9);

    numbers.lastSeen = 0.5;
    numbers.ring.lasts = 1;
    expect(times).toMatchObject({ fadeIn: 18, lastSeen: 30, ringLasts: 60 });
  });
});

describe('how much of a body is drawn', () => {
  it('is nothing until it is seen, and all of it once it has come in', () => {
    const { moments } = follow([at('nothing', 5), at('heard', 5), at('seen', 12)]);

    expect(moments.slice(0, 10).map(({ share }) => share)).toEqual(Array(10).fill(0));
    expect(moments[10]?.share).toBeCloseTo(1 / 9, 9);
    expect(moments[17]?.share).toBeLessThan(1);
    expect(moments[18]?.share).toBe(1);
  });

  it('is nothing 18 ticks after it was seen last', () => {
    const { moments } = follow([at('seen', 9), at('nothing', 18)]);

    expect(moments[25]?.share).toBeGreaterThan(0);
    expect(moments[26]?.share).toBe(0);
  });

  it('grows smoothly between two ticks', () => {
    const { view } = follow([at('seen', 3)]);

    expect(view.share(1, 0)).toBeCloseTo(2 / 9, 9);
    expect(view.share(1, 0.5)).toBeCloseTo(2.5 / 9, 9);
    expect(view.share(1, 1)).toBeCloseTo(3 / 9, 9);
  });

  it('is nothing of one who is not seen, once the fade is over', async () => {
    await fc.assert(
      fc.property(steps, (given) => {
        let unseen = 0;
        for (const moment of follow(given).moments) {
          unseen = sees(moment) ? 0 : unseen + 1;
          const right = unseen < TIMES.fadeOut || moment.share === 0;
          if (!right || (unseen === 0 && moment.share === 0)) {
            expect({ unseen, share: moment.share }).toBe('drawn while seen, gone after the fade');
          }
        }
      }),
      RUNS,
    );
  });

  it('changes no faster than the two fades allow', async () => {
    await fc.assert(
      fc.property(steps, (given) => {
        let before = 0;
        for (const { share } of follow(given).moments) {
          const by = share - before;
          const slow = by <= 1 / TIMES.fadeIn + 1e-9 && -by <= 1 / TIMES.fadeOut + 1e-9;
          if (!slow) expect(by).toBe('no more than the fades allow');
          before = share;
        }
      }),
      RUNS,
    );
  });

  it('is all of the dead, seen or not, and they stay', () => {
    const fell: Step = { what: 'nothing', ticks: 400, speed: 0, dead: true };
    for (const before of [at('seen', 20), at('heard', 20), at('nothing', 20)]) {
      const { moments, last } = follow([before, fell]);

      expect(last.share).toBe(1);
      expect(last.live).toBe(true);
      expect(moments[20 + TIMES.fadeIn - 1]?.share).toBe(1);
      expect(last.rings).toEqual([]);
      expect(last.remembered).toBeNull();
    }
  });
});

describe('where a body is drawn', () => {
  it('is where it was last seen, however far it has gone', async () => {
    await fc.assert(
      fc.property(steps, (given) => {
        let sight: number | null = null;
        for (const moment of follow(given).moments) {
          if (sees(moment)) sight = moment.x;
          if (moment.live !== sees(moment)) expect(moment.live).toBe(sees(moment));
          if (sight !== null && moment.bodyAt !== sight) expect(moment.bodyAt).toBe(sight);
        }
      }),
      RUNS,
    );
  });

  // Heard on, its place is known. The body must not walk there while it fades.
  it('does not follow one who is still heard', () => {
    const { last } = follow([at('both', 20, 0.05), at('heard', 10, 0.05)]);

    expect(last.noticedAt).toBeCloseTo(1.5, 9);
    expect(last.bodyAt).toBeCloseTo(1, 9);
  });

  it('keeps the way it faced', () => {
    const { view } = follow([at('seen', 3), at('nothing', 3)]);

    expect(view.lastSight(1, newPose())).toMatchObject({ facingX: 1, facingZ: 0 });
  });
});

describe('the rings of one who is heard', () => {
  it('open at once and every 24 ticks, at the place he was heard at, and last 30', () => {
    const { moments } = follow([at('heard', 60, 0.1)]);
    const opened = moments.filter(({ rings }) => rings.some(({ age }) => age === 0));

    expect(opened.map(({ tick }) => tick)).toEqual([1, 25, 49]);
    for (const { x, rings } of opened) expect(rings.find(({ age }) => age === 0)?.x).toBe(x);
    expect(moments.map(({ rings }) => rings.length)).toEqual(
      moments.map(({ tick }) => {
        return [1, 25, 49].filter((born) => tick >= born && tick < born + 30).length;
      }),
    );
  });

  it('do not open faster for one who is heard now and then', () => {
    const now = [at('heard', 1), at('nothing', 1)];
    const { moments } = follow(Array.from({ length: 30 }, () => now).flat());

    const opened = moments.filter(({ rings }) => rings.some(({ age }) => age === 0));
    expect(opened.map(({ tick }) => tick)).toEqual([1, 25, 49]);
  });

  it('open only for one who is heard and not seen', async () => {
    const met = { opened: 0 };
    await fc.assert(
      fc.property(steps, (given) => {
        for (const { step, x, rings } of follow(given).moments) {
          for (const ring of rings.filter(({ age }) => age === 0)) {
            met.opened += 1;
            if (step.what !== 'heard' || ring.x !== x) {
              expect({ what: step.what, x: ring.x }).toEqual({ what: 'heard', x });
            }
          }
        }
      }),
      RUNS,
    );
    expect(met.opened).toBeGreaterThan(200);
  });

  it('give way to the body as it comes in', () => {
    const { moments } = follow([at('heard', 5), at('seen', 12)]);

    expect(moments[4]?.rings[0]?.strength).toBe(1);
    expect(moments[9]?.rings[0]?.strength).toBeCloseTo(4 / 9, 9);
    expect(moments[16]?.rings).toEqual([]);
  });
});

describe('the mark of one who was seen', () => {
  it('lies where he was last noticed and is gone 3 s later', () => {
    const { moments } = follow([at('seen', 20, 0.1), at('nothing', 200, 0.1)]);
    const marked = moments.filter(({ remembered }) => remembered !== null);

    expect(marked.map(({ tick }) => tick)).toEqual(Array.from({ length: 179 }, (_, i) => 21 + i));
    for (const { remembered } of marked) expect(remembered?.x).toBeCloseTo(2, 9);
    expect(marked[0]?.remembered?.strength).toBeCloseTo(1 / 18, 9);
    expect(marked[17]?.remembered?.strength).toBe(1);
  });

  it('comes once he falls silent, where he was heard last', () => {
    const { moments, last } = follow([
      at('seen', 20, 0.1),
      at('heard', 50, 0.1),
      at('nothing', 30, 0.1),
    ]);

    expect(moments[60]?.remembered).toBeNull();
    expect(last.remembered?.x).toBeCloseTo(7, 9);
  });

  it('is not left by one who was only heard, nor again by one it was lost of', () => {
    expect(follow([at('heard', 40), at('nothing', 10)]).last.remembered).toBeNull();
    expect(
      follow([at('seen', 20), at('nothing', 200), at('heard', 40), at('nothing', 10)]).last
        .remembered,
    ).toBeNull();
  });

  it('lies at the place remembered and nowhere else, for its time and no longer', async () => {
    const met = { marked: 0 };
    await fc.assert(
      fc.property(steps, (given) => {
        let contact = 0;
        for (const { tick, step, noticedAt, remembered } of follow(given).moments) {
          if (step.what !== 'nothing') contact = tick;
          if (!remembered) continue;
          met.marked += 1;
          const right = step.what === 'nothing' && remembered.x === noticedAt;
          if (!right || tick - contact >= TIMES.lastSeen) {
            expect({ step, x: remembered.x, since: tick - contact }).toEqual({ x: noticedAt });
          }
        }
      }),
      RUNS,
    );
    expect(met.marked).toBeGreaterThan(1000);
  });
});

describe('the view as a whole', () => {
  it('is empty again once it is cleared', () => {
    const { view } = follow([at('seen', 20), at('heard', 10)]);

    view.clear();

    expect(view.share(1, 1)).toBe(0);
    expect(view.live(1)).toBe(false);
    for (let slot = 0; slot < view.ringSlots; slot++) {
      expect(view.ring(1, slot, 1, newMark())).toBe(false);
    }
    expect(view.remembered(1, 1, newMark())).toBe(false);
  });

  it('has room for every ring that content can ask for', () => {
    for (const [every, lasts] of [
      [24, 30],
      [24, 48],
      [6, 60],
      [60, 6],
    ] as const) {
      const times = { ...TIMES, ringEvery: every, ringLasts: lasts };
      const { moments } = follow([at('heard', 200)], times);
      const due = (tick: number): number => {
        let count = 0;
        for (let born = 1; born <= tick; born += every) if (tick - born < lasts) count += 1;
        return count;
      };
      expect(moments.map(({ rings }) => rings.length)).toEqual(moments.map((m) => due(m.tick)));
    }
  });
});
