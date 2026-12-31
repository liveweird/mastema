import { describe, expect, it } from 'vitest';

import { entry, LOOKS, SKILLS } from '../src/content';
import { createShown, type Shown, shownOf, strikeTime } from '../src/render/characters/clips';
import type { Gait } from '../src/render/characters/gait';
import type { Posed } from '../src/render/characters/stance';

const warrior = entry(LOOKS, 'warrior');

/** A character that stands free. */
const FREE: Posed = {
  kind: 'free',
  skill: null,
  elapsed: 0,
  left: 0,
  windup: 0,
  active: 0,
  recovery: 0,
  every: 0,
  fallen: 0,
  part: 1,
  own: true,
  sneaking: false,
  parrying: false,
  invulnerable: false,
  poisoned: false,
  alight: false,
  alongX: 0,
  alongZ: 0,
  tick: 100,
  jarred: null,
  torch: false,
  atDoor: false,
  drinking: false,
  wields: null,
  spent: 0,
};
const STANDS: Gait = { stride: null, time: 0, twist: 0 };
const WALKS: Gait = { stride: warrior.clips.walk, time: 0.3, twist: 10 };

const show = (doing: Partial<Posed>, gait = STANDS, look = warrior): Shown =>
  shownOf(look, { ...FREE, ...doing }, gait, createShown());

const ticks = (id: string) => {
  const skill = entry(SKILLS, id);
  const [windup = 0, active = 0, recovery = 0] = [skill.windup, skill.active, skill.recovery].map(
    (seconds) => Math.round(seconds * 60),
  );
  return { windup, active, recovery };
};

const strikes = Object.values(LOOKS).flatMap((look) =>
  look.strikes.map((strike) => ({ look, strike, id: strike.skill })),
);

describe.each(strikes)('the clip of $id', ({ look, strike, id }) => {
  const { windup, active, recovery } = ticks(id);
  const total = windup + active + recovery;
  const at = (elapsed: number, part = 1): number =>
    show({ kind: 'attack', skill: id, windup, active, recovery, elapsed, part }, STANDS, look).time;

  it('is at the contact on the first tick that can hit', () => {
    expect(at(windup)).toBeCloseTo(strike.contact, 9);
    expect(at(windup - 1)).toBeLessThan(strike.contact);
  });

  it('has struck through on the last tick that can hit', () => {
    expect(at(windup + active - 1)).toBeCloseTo(strike.through, 9);
  });

  it('never runs backwards within an action, and never jumps', () => {
    let before = at(0);
    expect(before).toBe(0);
    // A recovery with a clip of its own starts that one from where it says.
    const until = strike.recovery ? windup + active : total;
    for (let elapsed = 1; elapsed < until; elapsed++) {
      for (let frame = 1; frame <= 10; frame++) {
        const now = at(elapsed, frame / 10);
        expect(now).toBeGreaterThanOrEqual(before);
        expect(now - before).toBeLessThan(0.05);
        before = now;
      }
    }
    expect(before).toBeLessThanOrEqual(strike.end);
  });

  it('is drawn back three ticks before it strikes', () => {
    expect(at(windup - 3)).toBeCloseTo(strike.drawn, 9);
  });

  it('is the same whatever else there is to know, for commitment is not shown', () => {
    const doing = { kind: 'attack', skill: id, windup, active, recovery, elapsed: 4 } as const;
    const secret = { ...doing, own: false, parrying: true, invulnerable: true, left: 9 };

    expect(show(secret, STANDS, look)).toEqual(show(doing, STANDS, look));
  });
});

// The Hunter reloads his crossbow with the clip of a reload, over all of his long recovery.
it('shows another clip over the whole recovery, where the strike names one', () => {
  const look = entry(LOOKS, 'hunter');
  const strike = look.strikes.find(({ skill }) => skill === 'crippling-bolt');
  const reload = strike?.recovery;
  if (!strike || !reload) throw new Error('The bolt has no reload');
  const { windup, active, recovery } = ticks('crippling-bolt');
  const at = (elapsed: number): Shown =>
    show({ kind: 'attack', skill: strike.skill, windup, active, recovery, elapsed }, STANDS, look);
  const last = windup + active - 1;

  expect(at(last)).toMatchObject({ clip: strike.clip, time: strike.through });
  expect(at(last + 1).clip).toBe(reload.clip);
  expect(at(last + 1).time).toBeCloseTo(reload.from + (reload.to - reload.from) / recovery, 9);
  expect(at(windup + active + recovery - 1)).toMatchObject({ clip: reload.clip, time: reload.to });
  for (let elapsed = last + 2; elapsed < windup + active + recovery; elapsed++) {
    expect(at(elapsed).time).toBeGreaterThan(at(elapsed - 1).time);
  }
});

it('strikes even when a blow has a windup and an active phase of one tick', () => {
  const strike = { drawn: 0.2, contact: 0.3, through: 0.4, end: 1 };
  const times = [0, 1, 2, 3, 4].map((elapsed) =>
    strikeTime(strike, { windup: 1, active: 1, recovery: 3, every: 0, elapsed, part: 1 }),
  );

  expect(times.every(Number.isFinite)).toBe(true);
  expect(times).toEqual([...times].sort((a, b) => a - b));
});

it('goes from the contact through once for each time that a channel works', () => {
  const strike = { drawn: 0.1, contact: 0.2, through: 1.2, end: 2 };
  const at = (elapsed: number, active = 96) =>
    strikeTime(strike, { windup: 30, active, recovery: 36, every: 24, elapsed, part: 1 });

  expect(at(30)).toBeCloseTo(0.2, 9);
  expect(at(42)).toBeCloseTo(0.7, 9);
  expect(at(54)).toBeCloseTo(0.2, 9);
  // Broken off, it goes on from where it was.
  expect(at(30 + 12, 13)).toBeCloseTo(0.7, 9);
  expect(at(30 + 13, 13)).toBeGreaterThan(0.7);
  expect(at(30 + 13, 13)).toBeLessThan(0.8);
});

describe('a guard', () => {
  const guard = { kind: 'guard', elapsed: 30 } as const;
  const { clips } = warrior;

  it('is raised and held', () => {
    expect(show({ ...guard, elapsed: 0, part: 0 }).time).toBeCloseTo(clips.guard.from, 9);
    expect(show(guard)).toMatchObject({ clip: clips.guard.clip, time: clips.guard.to });
  });

  it('shows the player his parry window, and never tells of an enemy’s', () => {
    expect(show({ ...guard, parrying: true }).clip).toBe(clips.parry.clip);
    const enemy = { ...guard, own: false };
    expect(show({ ...enemy, parrying: true })).toEqual(show(enemy));
  });

  it('is jarred by a blow, at the clip’s own speed, and settles again', () => {
    const { clip, from, to } = clips.jarred;

    expect(show({ ...guard, jarred: 5 })).toMatchObject({ clip, time: from + 6 / 60 });
    expect(show({ ...guard, jarred: 500 })).toMatchObject({ clip, time: to });
  });
});

describe('the rest of what a character does', () => {
  const { clips } = warrior;

  it.each([
    ['ahead', 0.1, 1],
    ['back', 0.1, -1],
    ['left', 1, 0.1],
    ['right', -1, 0.1],
  ] as const)('dodges %s with the clip for it, and holds its end', (way, alongX, alongZ) => {
    const dodge = { kind: 'dodge', active: 18, recovery: 9, alongX, alongZ } as const;
    const { clip, from, to } = clips.dodge[way];

    expect(show({ ...dodge, elapsed: 0, part: 0 })).toMatchObject({ clip, time: from });
    expect(show({ ...dodge, elapsed: 17 })).toMatchObject({ clip, time: to });
    expect(show({ ...dodge, elapsed: 25 })).toMatchObject({ clip, time: to });
  });

  it('flinches from a short stagger and reels from a long one, over all of it', () => {
    const { flinch, reel } = clips;

    expect(show({ kind: 'stagger', elapsed: 15, left: 0 })).toMatchObject({ clip: flinch.clip });
    expect(show({ kind: 'stagger', elapsed: 30, left: 42 })).toMatchObject({ clip: reel.clip });
    expect(show({ kind: 'stagger', elapsed: 71, left: 1 }).time).toBeCloseTo(reel.to, 1);
  });

  it('steps back from an attack it drops, over the whole feint', () => {
    const { clip, from, to } = clips.feint;
    const first = show({ kind: 'feint', elapsed: 0, left: 10 });

    expect(first).toMatchObject({ clip });
    expect(first.time).toBeGreaterThan(from);
    expect(show({ kind: 'feint', elapsed: 9, left: 1 }).time).toBeCloseTo(to, 9);
  });

  it('falls at the clip’s own speed and stays down', () => {
    expect(show({ kind: 'dead', fallen: 0 }).time).toBeCloseTo(clips.death.from, 1);
    expect(show({ kind: 'dead', fallen: 30 }).time).toBeCloseTo(clips.death.from + 0.5, 9);
    expect(show({ kind: 'dead', fallen: 999 }).time).toBe(clips.death.to);
  });

  it('breathes by the tick alone, so that the same tick is the same picture', () => {
    const now = show({ tick: 90 });

    expect(now.clip).toBe(clips.idle.clip);
    expect(show({ tick: 90, elapsed: 7, left: 3 })).toEqual(now);
    expect(show({ tick: 91 }).time).toBeGreaterThan(now.time);
    expect(show({ tick: 0, part: 0 }).time).toBe(0);
  });

  it('walks when it moves, below the waist alone while the arms are busy', () => {
    expect(show({}, WALKS)).toMatchObject({ clip: clips.walk.clip, time: 0.3, legsWalk: false });
    expect(show({ kind: 'guard', elapsed: 9 }, WALKS).legsWalk).toBe(true);
    const smash = { kind: 'attack', skill: 'cleave', ...ticks('cleave') } as const;
    expect(show({ ...smash, elapsed: 5 }, WALKS).legsWalk).toBe(true);
    // A leap is no walk.
    expect(show({ ...smash, elapsed: smash.windup }, WALKS).legsWalk).toBe(false);
  });

  it('says so when a look has no clip for a skill', () => {
    expect(() => show({ kind: 'attack', skill: 'juggle' })).toThrow('juggle');
  });

  it('continues a moving stab through contact but lets the skirmisher leap for a lunge', () => {
    const goblin = entry(LOOKS, 'goblin-skirmisher');
    const gait = { ...WALKS, stride: goblin.clips.walk };
    for (const skill of ['goblin-stab', 'goblin-lunge']) {
      const attack = { kind: 'attack', skill, ...ticks(skill) } as const;
      const moving = show({ ...attack, elapsed: attack.windup }, gait, goblin);
      expect(moving.legsWalk).toBe(skill === 'goblin-stab');
    }
  });
});

describe('a hand at work', () => {
  const work = { kind: 'interact', elapsed: 16, left: 14 } as const;

  it('shows the clip Interact at a door, and the clip PickUp at a thing to pick up', () => {
    expect(show({ ...work, atDoor: true }).clip).toBe('Interact');
    expect(show(work).clip).toBe('PickUp');
  });

  it('shows the clip Use_Item over the whole of a draught, of each class', () => {
    for (const name of ['warrior', 'rogue', 'hunter']) {
      const look = entry(LOOKS, name);
      const drink = (elapsed: number) =>
        show({ kind: 'interact', drinking: true, elapsed, left: 60 - elapsed }, STANDS, look);

      expect(drink(0).clip).toBe('Use_Item');
      expect(drink(30).time).toBeCloseTo(0.8, 9);
      expect(drink(30).legsWalk).toBe(false);
    }
  });

  it('gives one who never drinks the clip of picking up', () => {
    const look = entry(LOOKS, 'orc-warrior');

    expect(look.clips.drink).toBeNull();
    expect(show({ ...work, drinking: true }, STANDS, look).clip).toBe('PickUp');
  });

  it.each(Object.values(LOOKS))('goes through its clip in the time of the work, of $id', (look) => {
    const at = (elapsed: number): number =>
      show({ kind: 'interact', atDoor: true, elapsed, left: 30 - elapsed }, STANDS, look).time;
    const { from, to } = look.clips.interact;

    expect(at(0)).toBeCloseTo(from, 9);
    expect(at(15)).toBeCloseTo((from + to) / 2, 9);
    expect(at(29)).toBeGreaterThan(at(15));
    expect(at(30)).toBeLessThanOrEqual(to);
  });
});
