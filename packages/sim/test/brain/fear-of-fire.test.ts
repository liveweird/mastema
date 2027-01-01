// What a character's fear of fire adds to what its brain does about a fire: it keeps so far from one
// that it has seen, runs out of that distance, fears it and runs as it burns. Not harmless for all
// that: tests/fear-of-fire.test.ts holds that with the real content. docs/design/ai.md says the same
// in words.
import type { Character, RoomDoorway } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  arrowsOf,
  type BurnablePlacement,
  createSim,
  type Point,
  type Sim,
  type SimEvent,
  step,
} from '../../src';
import { give } from '../../src/effects';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box } from '../../src/world-query';
import { barrel, BODY_FIRE, boxOf, FLOOR, kindle, pyre, SCORCHING } from '../combat/fire';
import { GOBLIN, placed, STAB, WARRIOR } from '../combat/fixtures';
import { ARCHER, ARCHERY, SHOT } from '../projectiles/fixtures';
import {
  decisionOf,
  LIT,
  meeting,
  mindOf,
  only,
  personalityOf,
  type Setting,
  tell,
  viewOf,
} from './scenes';

/** The ticks of the reaction of a goblin here. */
const REACTION = 12;
/** How far from its flame the fire of a barrel reaches, in metres. */
const REACH = 0.9;
const FEARS = { keeps: 3, near: 5, fear: 0.25 };
const SHY: Character = { ...GOBLIN, health: 500, fearsFire: FEARS };
const BOLD: Character = { ...GOBLIN, health: 500 };

/** A wall along z at x = 0, with a gap from -0.8 to 0.8. */
const GAP: readonly Box[] = [
  { centre: { x: 0, y: 2, z: -10.8 }, size: { x: 0.5, y: 4, z: 20 } },
  { centre: { x: 0, y: 2, z: 10.8 }, size: { x: 0.5, y: 4, z: 20 } },
];
/** As content has it: an ally near takes nothing off its fear. */
const ALONE = { ...SCORCHING.groups, fear: { ...SCORCHING.groups.fear, ally: 0 } };
const FRIGHT = { ...SCORCHING, groups: ALONE };

const lasting = (x: number, z: number, seconds = 20): BurnablePlacement =>
  barrel(x, z, 0, { lasts: seconds });

interface Scene extends Setting {
  readonly things?: readonly BurnablePlacement[];
  readonly walls?: readonly Box[];
}

/** A goblin that fears fire and thinks, and a Warrior far off who does nothing. */
function scene({ things = [], walls = [], goblin, warrior, ...setting }: Scene = {}) {
  const boxes = [FLOOR, ...walls, ...things.map(boxOf)];
  const made = meeting({
    rules: SCORCHING,
    world: new FakeWorld(boxes),
    boxes,
    lights: LIT,
    goblin: { stats: SHY, ...goblin },
    warrior: { x: -18, z: 15, ...warrior },
    burnables: things,
    ...setting,
  });
  return { sim: made.sim as RunningSim, goblin: made.goblin, warrior: made.warrior };
}

const positionOf = (sim: Sim, id: number): Point => sim.characters[id]?.position ?? expect.fail();
const apart = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);
const HERE: Point = { x: 0, y: 0, z: 0 };

/** Steps so many ticks and gives what was told of one character, with the tick of each. */
function told(sim: Sim, id: number, ticks: number, before: () => void = () => undefined) {
  const events: (SimEvent & { tick: number })[] = [];
  for (let tick = 0; tick < ticks; tick += 1) {
    before();
    step(sim);
    for (const event of sim.events) {
      if ('character' in event && event.character === id) {
        events.push({ ...event, tick: sim.tick });
      }
    }
  }
  return events;
}

const ticksOf = (events: readonly (SimEvent & { tick: number })[], kind: SimEvent['kind']) =>
  events.filter((event) => event.kind === kind).map(({ tick }) => tick);

describe('a brain that keeps 3 m from a fire', () => {
  it.each([
    { name: 'one that fears it stops 3 m from the flame', stats: SHY, keeps: FEARS.keeps },
    { name: 'one that does not comes to the flames', stats: BOLD, keeps: REACH },
  ])('$name as it comes to look', ({ stats, keeps }) => {
    const { sim, goblin } = scene({
      things: [lasting(0, 0, 10)],
      goblin: { x: 8, facing: 180, stats },
    });
    kindle(sim);
    let nearest = Infinity;
    while (sim.burnables?.stage[0] !== 'burnt') {
      step(sim);
      nearest = Math.min(nearest, apart(positionOf(sim, goblin), HERE));
    }

    expect(nearest).toBeGreaterThan(keeps);
    expect(nearest).toBeLessThanOrEqual(keeps + 0.5);
  });

  it('goes round it that far to a place beyond', () => {
    const { sim, goblin } = scene({
      things: [lasting(0, 0)],
      goblin: { x: 6, facing: 180 },
    });
    kindle(sim, 0, goblin);
    let nearest = Infinity;
    let arrived = false;
    for (let tick = 0; tick < 600; tick += 1) {
      tell(sim, 'searching', { x: -6, y: 0, z: 0 });
      step(sim);
      nearest = Math.min(nearest, apart(positionOf(sim, goblin), HERE));
      arrived ||= apart(positionOf(sim, goblin), { x: -6, y: 0, z: 0 }) <= 0.2;
    }

    expect(nearest).toBeGreaterThan(FEARS.keeps);
    expect(arrived).toBe(true);
  });
});

describe('a brain that is inside the distance that it keeps', () => {
  /** Runs while the things burn, and gives the tick from which it was farther than 2.7 from all. */
  function runsOut(things: readonly BurnablePlacement[], from: Point) {
    const { sim, goblin, warrior } = scene({
      things,
      goblin: { x: from.x, z: from.z, facing: 180 },
    });
    for (const thing of things.keys()) kindle(sim, thing, warrior);
    const lit = sim.tick;
    let out = 0;
    let back = 0;
    while (sim.burnables?.stage[0] !== 'burnt') {
      step(sim);
      const near = Math.min(
        ...things.map(({ position }) => apart(positionOf(sim, goblin), position)),
      );
      if (near > 2.7) out ||= sim.tick - lit;
      else if (out > 0) back += 1;
    }
    return { out, back };
  }

  it('is out within its reaction and 40 ticks, and stays out while it burns', () => {
    const { out, back } = runsOut([lasting(0, 0, 10)], { x: 1.5, y: 0, z: 0 });

    expect(out).toBeGreaterThan(0);
    expect(out).toBeLessThanOrEqual(REACTION + 40);
    expect(back).toBe(0);
  });

  it('gets out from about the two things of a pile', () => {
    const pile = [lasting(0, 0, 10), lasting(0, 1.6, 10)];

    const { out, back } = runsOut(pile, { x: 1.4, y: 0, z: 0.8 });

    expect(out).toBeGreaterThan(0);
    expect(out).toBeLessThanOrEqual(REACTION + 60);
    expect(back).toBe(0);
  });

  it('gets out of the flames of one of two things without going into those of the other', () => {
    // Their flames overlap: straight out of those of the first leads into those of the second.
    const things = [lasting(0, 0, 10), lasting(1.75, 0, 10)];
    const { sim, goblin } = scene({ things, goblin: { x: 0.8, z: 0.05, facing: 90 } });
    for (const thing of things.keys()) kindle(sim, thing, goblin);
    let nearest = Infinity;
    for (let tick = 0; tick < 300; tick += 1) {
      step(sim);
      nearest = Math.min(nearest, apart(positionOf(sim, goblin), { x: 1.75, y: 0, z: 0 }));
    }

    expect(nearest).toBeGreaterThan(REACH);
    expect(apart(positionOf(sim, goblin), HERE)).toBeGreaterThan(2.7);
  });

  /** Walls behind and beside a goblin at the origin, as near as leaves it no way out. */
  const ALCOVE: readonly Box[] = [
    { centre: { x: -0.75, y: 2, z: 0 }, size: { x: 0.5, y: 4, z: 2.4 } },
    { centre: { x: 0.2, y: 2, z: -0.95 }, size: { x: 2.4, y: 4, z: 0.5 } },
    { centre: { x: 0.2, y: 2, z: 0.95 }, size: { x: 2.4, y: 4, z: 0.5 } },
  ];

  it('fights where it stands where it is hemmed in', () => {
    const { sim, goblin, warrior } = scene({
      things: [lasting(2.4, 0, 10)],
      walls: ALCOVE,
      warrior: { x: 0.9, z: 0, facing: 180, stats: { ...WARRIOR, health: 10_000 } },
      personality: personalityOf({ keepDistance: 1, lapses: 0 }),
    });
    kindle(sim, 0, warrior);
    let attacked = false;
    while (sim.burnables?.stage[0] !== 'burnt') {
      step(sim);
      attacked ||= sim.combat[goblin]?.action === 'attack';
      expect(apart(positionOf(sim, goblin), HERE)).toBeLessThan(0.4);
    }

    expect(attacked).toBe(true);
  });

  it('does not run from a fire a storey below, though it sees it', () => {
    // A gallery that ends short of the fire.
    const gallery: Box = { centre: { x: 3.65, y: 3.9, z: 0 }, size: { x: 4.7, y: 0.2, z: 8 } };
    const { sim, goblin } = scene({
      things: [lasting(0, 0, 10)],
      walls: [gallery],
      goblin: { x: 1.6, y: 4, facing: 180 },
    });
    kindle(sim, 0, goblin);
    for (let tick = 0; tick < 120; tick += 1) step(sim);

    expect(apart(positionOf(sim, goblin), { x: 1.6, y: 4, z: 0 })).toBeLessThan(0.1);
  });

  /** Where the goblin would step aside round the fire, a wall that leaves it no room for that. */
  const BESIDE_FIRE: Box = { centre: { x: 0, y: 2, z: -3.2 }, size: { x: 6, y: 4, z: 0.4 } };

  it.each([
    { name: 'in the open', walls: [] },
    { name: 'with a wall beside the fire', walls: [BESIDE_FIRE] },
  ])('comes up to the edge and strikes one who stands within it, $name', ({ walls }) => {
    const { sim, goblin, warrior } = scene({
      things: [lasting(0, 0, 10)],
      walls,
      goblin: { x: 7, facing: 180 },
      warrior: { x: 1.5, z: 0, facing: 0, stats: { ...WARRIOR, health: 10_000 } },
      personality: personalityOf({ weights: only('approach', 'attack'), keepDistance: 1 }),
      skills: [STAB],
    });
    kindle(sim, 0, warrior);
    let from = 0;
    let nearest = Infinity;
    while (sim.burnables?.stage[0] !== 'burnt') {
      step(sim);
      const off = apart(positionOf(sim, goblin), HERE);
      nearest = Math.min(nearest, off);
      if (sim.combat[goblin]?.action === 'attack') from ||= off;
    }

    expect(nearest).toBeGreaterThan(FEARS.keeps);
    expect(from).toBeGreaterThan(0);
    expect(from).toBeLessThanOrEqual(FEARS.keeps + 0.5);
    expect(sim.combat[warrior]?.health).toBeLessThan(10_000);
  });
});

describe('the fear of a fire', () => {
  /** Two goblins of one company and a Warrior, each held where he is put. */
  function company({
    far,
    apartBy = 2,
    alight = true,
    lights = LIT,
    stats = SHY,
    scorched,
  }: {
    far: number;
    apartBy?: number;
    alight?: boolean;
    lights?: Setting['lights'];
    stats?: Character;
    /** Where the first of the goblins stands first, for long enough to feel a fire there. */
    scorched?: { readonly x: number; readonly z: number };
  }) {
    const things = [lasting(0, 0, 20)];
    const boxes = [FLOOR, ...things.map(boxOf)];
    const goblin = (z: number) => ({
      ...placed({ stats, control: 'brain', x: far, z, facing: 180 }),
      personality: personalityOf({ weights: only('circle') }),
    });
    const sim = createSim({
      seed: 1,
      world: new FakeWorld(boxes),
      boxes,
      burnables: things,
      lights,
      rules: FRIGHT,
      characters: [placed({ x: -18, z: 15 }), goblin(0), goblin(apartBy)],
    }) as RunningSim;
    if (alight) kindle(sim);
    for (let tick = 0; tick < (scorched ? 10 : 0); tick += 1) {
      Object.assign(positionOf(sim, 1), scorched);
      step(sim);
    }
    for (let tick = 0; tick < 60; tick += 1) {
      Object.assign(positionOf(sim, 1), { x: far, z: 0 });
      Object.assign(positionOf(sim, 2), { x: far, z: apartBy });
      step(sim);
    }
    return decisionOf(sim, 1).fear;
  }

  it('is 0.25 more within 5 m of a fire that it has seen', () => {
    expect(company({ far: 4.9, alight: false })).toBe(0);
    expect(company({ far: 4.9 })).toBe(0.25);
    expect(company({ far: 5.1 })).toBe(0);
  });

  it('is none of a pyre', () => {
    const lights = [...LIT, pyre(0, -1)];

    expect(company({ far: 4, alight: false, lights })).toBe(0);
  });

  it('is none of one that it has only felt', () => {
    const lights = [...LIT, pyre(0, -4)];

    // What the scorching took is all that it fears.
    expect(company({ far: 2, alight: false, lights, scorched: { x: 0, z: -4 } })).toBeLessThan(0.1);
  });

  it('is none for one that does not fear fire', () => {
    expect(company({ far: 4, stats: BOLD })).toBe(0);
  });

  /** A goblin beside a fire with its foe before it, and with an ally far off or none at all. */
  function flights(allyAt: number | null) {
    const things = [lasting(0, 0, 20)];
    const boxes = [FLOOR, ...things.map(boxOf)];
    const goblin = (x: number, z: number) => ({
      ...placed({ stats: SHY, control: 'brain', x, z, facing: 0 }),
      personality: personalityOf({ weights: only('flee', 'circle') }),
    });
    const sim = createSim({
      seed: 1,
      world: new FakeWorld(boxes),
      boxes,
      burnables: things,
      lights: LIT,
      rules: FRIGHT,
      characters: [
        placed({ x: 9, facing: 180 }),
        goblin(4, 0),
        ...(allyAt === null ? [] : [goblin(allyAt, 15)]),
      ],
    }) as RunningSim;
    kindle(sim);
    const fled = ticksOf(told(sim, 1, 240), 'fled').length;
    return { fled, fear: decisionOf(sim, 1).fear };
  }

  it('sends one that is alone of its company into flight, once', () => {
    expect(flights(-18).fled).toBe(1);
  });

  it('is none for one that came alone, who does not flee by it', () => {
    expect(flights(null)).toEqual({ fled: 0, fear: 0 });
  });
});

describe('a brain that burns', () => {
  const OUT: Point = { x: 2.5, y: 0, z: 0 };

  /** A goblin that has stood in a pyre until it burns, and has then been put outside it. */
  function alight(stats: Character) {
    const { sim, goblin } = scene({
      lights: [...LIT, pyre(0)],
      goblin: { x: 0, facing: 0, stats },
    });
    for (let tick = 0; tick < 40; tick += 1) {
      Object.assign(positionOf(sim, goblin), { x: 0, z: 0 });
      step(sim);
    }
    Object.assign(positionOf(sim, goblin), OUT);
    return { sim, goblin };
  }

  it('rolls, and one that fears fire takes flight on that tick', () => {
    const { sim, goblin } = alight(SHY);

    const events = told(sim, goblin, 120);

    const [rolled] = ticksOf(events, 'dodged');
    expect(rolled).toBeDefined();
    expect(ticksOf(events, 'fled')).toEqual([rolled]);
  });

  it('rolls and stays where it does not fear fire', () => {
    const { sim, goblin } = alight(BOLD);

    const events = told(sim, goblin, 120);

    expect(ticksOf(events, 'dodged')).toHaveLength(1);
    expect(ticksOf(events, 'fled')).toEqual([]);
  });

  /** Too dear a dodge for the energy that it has. */
  const SPENT: Character = { ...SHY, dodge: { ...SHY.dodge, energy: 500 } };

  it('runs from the flame once it has had its reaction, where it cannot roll', () => {
    const { sim, goblin } = alight(SPENT);
    const out = sim.tick;

    const events = told(sim, goblin, 120);

    expect(ticksOf(events, 'dodged')).toEqual([]);
    const [fled, ...more] = ticksOf(events, 'fled');
    expect(more).toEqual([]);
    expect(fled).toBeGreaterThanOrEqual(out + REACTION);
    expect(fled).toBeLessThanOrEqual(out + REACTION + 3);
    expect(apart(positionOf(sim, goblin), HERE)).toBeGreaterThan(5);
  });

  it('takes flight once in the time of one, though it gets nowhere and burns on', () => {
    const rooted = { ...SPENT, speed: { sneak: 0, walk: 0, run: 0 } };
    const { sim, goblin } = alight(rooted);

    const events = told(sim, goblin, 220);

    expect(ticksOf(events, 'fled')).toHaveLength(1);
    expect(ticksOf(events, 'rallied')).toHaveLength(1);
  });
});

describe('a brain that fears fire, which an arrow has set alight', () => {
  /** Lets it look about, sets it burning as an arrow would, and gives what it then did in 4 s. */
  function shot(sim: RunningSim, goblin: number, before: () => void = () => undefined) {
    told(sim, goblin, 60, before);
    const body = sim.characters[goblin];
    if (!body || !sim.rules) expect.fail();
    const from = { ...body.position };
    const facing = { ...body.facing };
    give(sim, sim.rules, body, 'burning', 0);
    return { from, facing, events: told(sim, goblin, 240, before) };
  }

  it('rolls, and flees on that tick the way that it rolled: away from where it faced', () => {
    const { sim, goblin } = scene({ goblin: { x: 0, facing: 0 } });

    const { from, facing, events } = shot(sim, goblin);

    const [rolled] = ticksOf(events, 'dodged');
    expect(rolled).toBeDefined();
    expect(ticksOf(events, 'fled')).toEqual([rolled]);
    const { x, z } = positionOf(sim, goblin);
    expect((x - from.x) * facing.x + (z - from.z) * facing.z).toBeLessThan(-5);
  });

  it('rolls and flees from the foe that it knows', () => {
    const foe = { x: 0, y: 0, z: 6 };
    const { sim, goblin, warrior } = scene({
      goblin: { x: 0, facing: 0 },
      warrior: { x: foe.x, z: foe.z },
    });

    const { from, events } = shot(sim, goblin, () => {
      tell(sim, 'alerted', foe, goblin, warrior);
    });

    expect(ticksOf(events, 'fled')).toEqual(ticksOf(events, 'dodged'));
    expect(apart(positionOf(sim, goblin), foe) - apart(from, foe)).toBeGreaterThan(5);
  });
});

/** An orc as these tests have one: broad, and no fear of fire in him. */
const ORC: Character = { ...BOLD, radius: 0.55 };

describe.each([
  { who: 'an orc', stats: ORC },
  { who: 'a goblin', stats: SHY },
])('a fire behind the wall of a corridor, for $who', ({ stats }) => {
  /** Along z, 1.6 m wide between walls 0.2 m thick. */
  const CORRIDOR: readonly Box[] = [-0.9, 0.9].map((x) => ({
    centre: { x, y: 2, z: 0 },
    size: { x: 0.2, y: 4, z: 18 },
  }));

  it.each([1.45, 2])('bars nothing: it walks straight past one %d m from its line', (x) => {
    const { sim, goblin, warrior } = scene({
      things: [lasting(x, 0, 30)],
      walls: CORRIDOR,
      goblin: { x: 0, z: 6, facing: 270, stats },
    });
    kindle(sim, 0, goblin);
    let aside = 0;
    for (let tick = 0; tick < 600; tick += 1) {
      tell(sim, 'searching', { x: 0, y: 0, z: -6 }, goblin, warrior);
      step(sim);
      aside = Math.max(aside, Math.abs(positionOf(sim, goblin).x));
    }

    expect(aside).toBeLessThan(0.05);
    expect(positionOf(sim, goblin).z).toBeLessThan(-4);
  });

  it('bars nothing either while another burns on its own side, farther off than a pile reaches', () => {
    const { sim, goblin, warrior } = scene({
      things: [lasting(1.45, 0, 30), lasting(0, 6.4, 30)],
      walls: CORRIDOR,
      goblin: { x: 0, z: 3.3, facing: 270, stats },
    });
    kindle(sim, 0, goblin);
    kindle(sim, 1, goblin);
    for (let tick = 0; tick < 600; tick += 1) {
      tell(sim, 'searching', { x: 0, y: 0, z: -6 }, goblin, warrior);
      step(sim);
    }

    expect(positionOf(sim, goblin).z).toBeLessThan(-4);
  });
});

describe('a brain that keeps off a fire, with its foe where its way out leads', () => {
  it('is hemmed in by him and fights', () => {
    // A passage 1.6 m wide, closed beyond a crate that burns in it.
    const passage: readonly Box[] = [
      { centre: { x: -0.95, y: 2, z: 3 }, size: { x: 0.3, y: 4, z: 6 } },
      { centre: { x: 0.95, y: 2, z: 3 }, size: { x: 0.3, y: 4, z: 6 } },
      { centre: { x: 0, y: 2, z: 5.15 }, size: { x: 2.2, y: 4, z: 0.3 } },
    ];
    const { sim, goblin, warrior } = scene({
      things: [lasting(0, 4, 30)],
      walls: passage,
      goblin: { x: 0, z: 1.8, facing: 270, stats: SHY },
      warrior: { x: 0, z: 1.05, facing: 90, stats: { ...WARRIOR, health: 10_000 } },
      personality: personalityOf({ weights: only('approach', 'attack'), keepDistance: 1 }),
      skills: [STAB],
    });
    kindle(sim, 0, warrior);
    let struck = false;
    for (let tick = 0; tick < 240; tick += 1) {
      step(sim);
      struck ||= sim.combat[goblin]?.action === 'attack';
    }

    expect(struck).toBe(true);
  });
});

describe('a brain between two fires, whose way straight out of them is shut', () => {
  it('takes no step aside that brings it nearer to one', () => {
    const things = [lasting(2.5, 0, 30), lasting(0, 2.5, 30)];
    // A post where the way away from both would lead.
    const post: Box = { centre: { x: -0.75, y: 2, z: -0.75 }, size: { x: 0.3, y: 4, z: 0.3 } };
    const { sim, goblin } = scene({
      things,
      walls: [post],
      goblin: { x: 0, facing: 180, stats: SHY },
    });
    kindle(sim, 0, goblin);
    kindle(sim, 1, goblin);
    const offOf = (x: number, z: number): number => apart(positionOf(sim, goblin), { x, y: 0, z });
    let nearest = 2.5;
    for (let tick = 0; tick < 240; tick += 1) {
      step(sim);
      nearest = Math.min(nearest, offOf(2.5, 0), offOf(0, 2.5));
    }

    expect(nearest).toBeGreaterThan(2.45);
  });
});

describe('a brain that takes flight from its burning', () => {
  it('flees with the fear that it has now, not with one of an older tick', () => {
    const { sim, goblin } = scene({ goblin: { x: 0, facing: 0 } });
    told(sim, goblin, 60);
    const body = sim.characters[goblin];
    if (!body || !sim.rules) expect.fail();
    give(sim, sim.rules, body, 'burning', 0);

    const events = told(sim, goblin, 40, () => {
      viewOf(sim, goblin).fear = 0.9;
    });

    expect(ticksOf(events, 'fled')).toHaveLength(1);
    // It came alone, so it knows no fear.
    expect(mindOf(sim, goblin).fledWith).toBe(0);
  });
});

describe('a flight that fear began, with no foe to run from', () => {
  it('goes by no flame that was felt longer ago than its memory of it', () => {
    const { sim, goblin } = scene({ goblin: { x: 0, facing: 0 }, lights: [...LIT, pyre(0)] });
    for (let tick = 0; tick < 40; tick += 1) {
      Object.assign(positionOf(sim, goblin), { x: 0, z: 0 });
      step(sim);
    }
    // Long after: nothing burns any more, and its memory of the flame is out.
    Object.assign(positionOf(sim, goblin), { x: 6, z: 0 });
    told(sim, goblin, (sim.flames?.burnsFor ?? expect.fail()) + 600);
    Object.assign(positionOf(sim, goblin), { x: 6, z: 0 });
    const from = { ...positionOf(sim, goblin) };
    const mind = mindOf(sim, goblin);
    mind.flees = true;
    mind.fleesUntil = sim.tick + 120;
    mind.fledWith = 0.9;

    told(sim, goblin, 60);

    expect(apart(positionOf(sim, goblin), from)).toBeLessThan(0.5);
  });
});

describe('a barrel that burns by a shut door', () => {
  const DOOR: RoomDoorway = {
    centre: { x: 0, y: 1.5, z: 0 },
    size: { x: 0.3, y: 3, z: 2 },
    between: [0, 1],
    door: 'shut',
  };
  const WALL_OF_IT: readonly Box[] = [-5.5, 5.5].map((z) => ({
    centre: { x: 0, y: 2, z },
    size: { x: 0.3, y: 4, z: 9 },
  }));

  /** 2 m from the handle, on the goblin's side. */
  const AT: Point = { x: 0.8, y: 0, z: 2.6 };

  function before() {
    const made = scene({
      things: [lasting(AT.x, AT.z, 12)],
      walls: [...WALL_OF_IT],
      doorways: [DOOR],
      goblin: { x: 7, z: 0.5, facing: 180, stats: SHY },
    });
    kindle(made.sim, 0, made.goblin);
    return made;
  }
  const through = { x: -3, y: 0, z: 0 };

  it('keeps one that fears it from the handle: it stands at the rim', () => {
    const { sim, goblin, warrior } = before();
    let nearest = Infinity;
    let turns = 0;
    let way = 0;
    let last = positionOf(sim, goblin).x;
    for (let tick = 0; tick < 600; tick += 1) {
      tell(sim, 'searching', through, goblin, warrior);
      step(sim);
      const { x } = positionOf(sim, goblin);
      nearest = Math.min(nearest, apart(positionOf(sim, goblin), AT));
      if (Math.abs(x - last) > 0.004) {
        if ((x - last) * way < 0) turns += 1;
        way = x - last;
      }
      last = x;
    }

    expect(nearest).toBeGreaterThan(FEARS.keeps - 0.1);
    expect(turns).toBeLessThan(3);
    expect(sim.doors?.shut[0]).toBeTruthy();
  });
});

describe('a bow that fears fire', () => {
  it('keeps its distance before a gap that it bars and looses over it', () => {
    const things = [lasting(0, -0.5, 10)];
    const boxes = [FLOOR, ...GAP, ...things.map(boxOf)];
    const sim = createSim({
      seed: 1,
      world: new FakeWorld(boxes),
      boxes,
      burnables: things,
      lights: LIT,
      rules: {
        ...ARCHERY,
        combat: SCORCHING.combat,
        effects: { ...ARCHERY.effects, ...SCORCHING.effects },
        bodyFire: BODY_FIRE,
      },
      characters: [
        placed({ stats: { ...WARRIOR, health: 10_000 }, x: -6, facing: 0 }),
        {
          ...placed({
            stats: { ...ARCHER, fearsFire: FEARS },
            skills: [SHOT, STAB],
            control: 'brain',
            x: 4.5,
            facing: 180,
          }),
          personality: personalityOf({
            weights: only('approach', 'attack'),
            keepDistance: 1,
            lapses: 0,
          }),
        },
      ],
    }) as RunningSim;
    kindle(sim, 0, 1);
    const arrows = arrowsOf(sim, 1);
    while (sim.burnables?.stage[0] !== 'burnt') {
      step(sim);
      expect(apart(positionOf(sim, 1), things[0]?.position ?? HERE)).toBeGreaterThan(FEARS.keeps);
    }

    expect(arrowsOf(sim, 1)).toBeLessThan(arrows);
  });

  it('is handed the things of the room with the distance that it keeps', () => {
    const { sim, goblin } = scene({ things: [lasting(5, 0)] });
    step(sim);

    expect(viewOf(sim, goblin).kindling).toMatchObject([{ keeps: FEARS.keeps }]);
  });
});

// A circle of 3 m reaches past walls, corners and the other things of a pile.
describe('a brain that keeps 3 m among walls and other things', () => {
  /** A goblin that walks to a place, and how near it came to a flame and how much it still moves. */
  function walks({
    things,
    walls = [],
    from,
    to,
  }: {
    things: readonly BurnablePlacement[];
    walls?: readonly Box[];
    from: Point;
    to: Point;
  }) {
    const { sim, goblin } = scene({ things, walls, goblin: { x: from.x, z: from.z, facing: 180 } });
    for (const thing of things.keys()) kindle(sim, thing, goblin);
    let nearest = Infinity;
    let arrived = false;
    // Over the last 5 s.
    let travelled = 0;
    let at = { ...positionOf(sim, goblin) };
    for (let tick = 0; tick < 900; tick += 1) {
      tell(sim, 'searching', to);
      step(sim);
      const now = { ...positionOf(sim, goblin) };
      if (tick >= 600) travelled += apart(now, at);
      at = now;
      nearest = Math.min(nearest, ...things.map(({ position }) => apart(now, position)));
      arrived ||= apart(now, to) <= 0.2;
    }
    return { nearest, arrived, travelled };
  }

  const EAST: Point = { x: 6, y: 0, z: 0.3 };
  const WEST: Point = { x: -6, y: 0, z: 0.3 };

  /** Along the walk, 2 m to one side of the barrel: no room to pass it there. */
  const ASIDE: Box = { centre: { x: 0, y: 2, z: -2.2 }, size: { x: 8, y: 4, z: 0.4 } };

  it('goes the one way round a fire beside a wall', () => {
    const things = [lasting(0, 0)];

    const { nearest, arrived } = walks({ things, walls: [ASIDE], from: EAST, to: WEST });

    expect(nearest).toBeGreaterThan(FEARS.keeps);
    expect(arrived).toBe(true);
  });

  it('stands still where the corner of its one way lies within its distance', () => {
    // A wall across the floor that ends at z = 2, and a fire 1.5 m past that end.
    const across: Box = { centre: { x: 0, y: 2, z: -9 }, size: { x: 0.4, y: 4, z: 22 } };
    const things = [lasting(0, 3.5)];

    const { nearest, travelled } = walks({ things, walls: [across], from: EAST, to: WEST });

    expect(nearest).toBeGreaterThan(FEARS.keeps);
    expect(travelled).toBeLessThan(0.5);
  });

  it('goes round a pile by its outside', () => {
    const pile = [lasting(0, 0), lasting(0, 2.5)];
    const from = { x: 7, y: 0, z: 1 };

    const { nearest, arrived } = walks({ things: pile, from, to: { x: -7, y: 0, z: 1 } });

    expect(nearest).toBeGreaterThan(FEARS.keeps);
    expect(arrived).toBe(true);
  });

  /** Along z at x = 0, and a barrel behind it. */
  const BETWEEN: Box = { centre: { x: 0, y: 2, z: 0 }, size: { x: 0.4, y: 4, z: 16 } };

  it('walks past a fire behind a wall', () => {
    const things = [lasting(-0.8, 0)];

    const { arrived } = walks({
      things,
      walls: [BETWEEN],
      from: { x: 1.2, y: 0, z: 6 },
      to: { x: 1.2, y: 0, z: -6 },
    });

    expect(arrived).toBe(true);
  });

  it('does not run from a fire behind a wall', () => {
    const { sim, goblin } = scene({
      things: [lasting(-0.8, 0)],
      walls: [BETWEEN],
      goblin: { x: 1.2, facing: 180 },
    });
    kindle(sim, 0, goblin);
    for (let tick = 0; tick < 120; tick += 1) step(sim);

    expect(apart(positionOf(sim, goblin), { x: 1.2, y: 0, z: 0 })).toBeLessThan(0.1);
  });
});

const KEPT = [
  { keeps: 0, stats: BOLD },
  { keeps: 3, stats: SHY },
];
const HUNTS = personalityOf({ weights: only('approach'), keepDistance: 1, lapses: 0 });

describe.each(KEPT)(
  'a brain that keeps $keeps m, whose foe stands at a fire',
  ({ keeps, stats }) => {
    it.each([
      { how: 'near enough for the two to overlap at 3 m', far: 4.5 },
      { how: 'far off', far: 7.5 },
    ])('walks round another that is in its way and is $how', ({ far }) => {
      const things = [lasting(0, 0, 30), lasting(far, 0, 30)];
      const foe = { x: far, y: 0, z: 0.85 };
      const { sim, goblin, warrior } = scene({
        things,
        goblin: { stats, x: -5, z: 0.2, facing: 0 },
        warrior: { x: foe.x, z: foe.z, stats: { ...WARRIOR, health: 10_000 } },
        personality: HUNTS,
      });
      kindle(sim, 0, goblin);
      kindle(sim, 1, goblin);
      for (let tick = 0; tick < 600; tick += 1) {
        tell(sim, 'alerted', foe, goblin, warrior);
        step(sim);
      }

      const rim = Math.max(REACH, keeps) + 0.5;
      expect(apart(positionOf(sim, goblin), { x: far, y: 0, z: 0 })).toBeLessThan(rim);
    });
  },
);

describe.each([
  { keeps: 0, stats: BOLD, top: 4 },
  { keeps: 3, stats: SHY, top: 9 },
])('a brain that keeps $keeps m, at a door with a fire at its near jamb', ({ stats, top }) => {
  it('goes through by the open side, though the corner of its way lies in the fire', () => {
    const walls: Box[] = [
      { centre: { x: 0, y: 2, z: -5.5 }, size: { x: 0.3, y: 4, z: 13 } },
      { centre: { x: 0, y: 2, z: top + 3 }, size: { x: 0.3, y: 4, z: 6 } },
    ];
    const { sim, goblin, warrior } = scene({
      things: [lasting(0, 1.35, 30)],
      walls,
      goblin: { stats, x: 3, z: -3, facing: 180 },
    });
    kindle(sim, 0, goblin);
    let through = false;
    for (let tick = 0; tick < 900; tick += 1) {
      tell(sim, 'searching', { x: -3, y: 0, z: -3 }, goblin, warrior);
      step(sim);
      through ||= positionOf(sim, goblin).x < -1;
    }

    expect(through).toBe(true);
  });
});

describe('a brain that has taken a side at a wall', () => {
  it('has taken none at a fire: where that side is shut it goes round by the other', () => {
    // The wall ends short of the fire, on the side of +z.
    const wall: Box = { centre: { x: 2.25, y: 2, z: 0.9 }, size: { x: 3.5, y: 4, z: 0.3 } };
    const { sim, goblin, warrior } = scene({
      things: [lasting(0, 0, 30)],
      walls: [wall],
      goblin: { stats: BOLD, x: 1.8, facing: 180 },
    });
    kindle(sim, 0, goblin);
    for (let tick = 0; tick < 600; tick += 1) {
      tell(sim, 'searching', { x: -3, y: 0, z: 0 }, goblin, warrior);
      // As after a wall that it has gone round on the side of +z.
      const brain = sim.brains[goblin];
      if (brain?.mind) brain.mind.veer = -1;
      step(sim);
    }

    expect(positionOf(sim, goblin).x).toBeLessThan(-1);
  });
});
