// A web over a thing (docs/design/combat.md#webs-over-things): the hand gets at the web in place of
// the thing, cuts it, or burns it with a lit torch, and a blow fells it.
import type { RoomTreasure, RoomWeb, Skill } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  type CharacterSpawn,
  type Command,
  createRecorder,
  createSim,
  describeCombat,
  handOf,
  hashSim,
  type IWorldQuery,
  type LightPlacement,
  replay,
  type Setup,
  type Sim,
  type SimEvent,
  step,
  treasureOf,
  webOf,
  workOf,
} from '../../src';
import { type Area, areaOf } from '../../src/combat/areas';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { thingsReached } from '../../src/webs';
import type { Box } from '../../src/world-query';
import { between, RUNS, seeds, source } from '../fixtures';
import { ARCHERY, SHOT } from '../projectiles/fixtures';
import { hashByBytes } from '../reference/hash-by-bytes';
import { block, slab } from '../walks';
import {
  aim,
  CLEAVE,
  dodge,
  GOBLIN,
  guard,
  move,
  ofKind,
  placed,
  type Placed,
  RULES,
  run,
  SMASH,
  STAB,
  use,
  WARRIOR,
  WARRIOR_SKILLS,
  WHIRL,
} from './fixtures';

/** The ticks of cutting, by `RULES`: those of a door. */
const CUT = 30;
/** And of burning. */
const BURN = 18;
/** The ticks of taking, by `RULES`. */
const TAKE = 36;

const FLOOR = slab(-10, 10, -10, 10, 0);
/** A metre ahead of a Warrior at the origin, who faces +x. */
const RELIQUARY: RoomTreasure = { position: { x: 1, y: 0, z: 0 }, worth: 250 };
/** An unlit torch on a wall there, higher than his eyes. */
const SCONCE: LightPlacement = { source: source(), position: { x: 1, y: 2.2, z: 0 }, lit: false };
/** One far off, who is in nobody's way. */
const FAR: Placed = { stats: GOBLIN, x: 8, z: 8, facing: 180 };

const OVER_TREASURE: RoomWeb = { over: 'treasure', thing: 0 };
const OVER_LIGHT: RoomWeb = { over: 'light', thing: 0 };

interface Options {
  /** Whether the first of them carries a torch: it then comes first among the lights. */
  readonly torch?: 'lit' | 'unlit';
  readonly lights?: readonly LightPlacement[];
  readonly treasures?: readonly RoomTreasure[];
  readonly webs?: readonly RoomWeb[];
  readonly boxes?: readonly Box[];
  readonly seed?: number;
}

function setup(
  characters: readonly Placed[],
  { torch, lights = [], treasures, webs, boxes = [FLOOR], seed = 1 }: Options = {},
): Setup {
  const held: LightPlacement[] = torch
    ? [
        {
          source: source(),
          position: { x: 0, y: 1.5, z: 0 },
          lit: torch === 'lit',
          carriedBy: 0,
        },
      ]
    : [];
  return {
    seed,
    boxes,
    lights: [...held, ...lights],
    rules: ARCHERY,
    characters: characters.map((each): CharacterSpawn => placed(each)),
    ...(treasures && { treasures }),
    ...(webs && { webs }),
  };
}

function scene(characters: readonly Placed[], options?: Options): Sim {
  const made = setup(characters, options);
  return createSim({ ...made, world: new FakeWorld(made.boxes) });
}

/** The reliquary under its web. */
const webbed = (characters: readonly Placed[], options: Options = {}): Sim =>
  scene(characters, { treasures: [RELIQUARY], webs: [OVER_TREASURE], ...options });

/** The unlit wall torch under its web: the light after the torch in his hand, where he has one. */
const sconce = (characters: readonly Placed[], options: Options = {}): Sim =>
  scene(characters, {
    lights: [SCONCE],
    webs: [{ over: 'light', thing: options.torch ? 1 : 0 }],
    ...options,
  });

const interact = (character: number): Command => ({ kind: 'interact', character });
const sneak = (character: number): Command => ({
  kind: 'move',
  character,
  x: 0,
  z: 0,
  pace: 'sneak',
});
const running = (sim: Sim): RunningSim => sim as RunningSim;
const isWhole = (sim: Sim, web = 0): boolean | undefined => webOf(sim, web)?.whole;
const where = (sim: Sim, id: number) => ({ ...(sim.characters[id]?.position ?? expect.fail()) });

type Told = readonly (SimEvent & { tick: number })[];
const bared = (events: Told) => ofKind(events, 'bared');

describe('the hand at a web over a thing', () => {
  const places = [0, 45, 90, 135, 180, 225, 270, 315].map((degrees) => {
    const way = (degrees * Math.PI) / 180;
    return { degrees, x: 1 + Math.cos(way), z: Math.sin(way) };
  });
  /** Where a cursor that rests on a thing lies: on the floor behind it, as the camera looks. */
  const CURSORS = [
    { x: 1, z: 0 },
    { x: 0.4, z: -0.6 },
    { x: -0.5, z: -1.5 },
  ];

  it.each(places)(
    'is offered before a treasure from $degrees degrees round it, whichever way he faces',
    ({ x, z }) => {
      for (const facing of [0, 90, 180, 270]) {
        const sim = webbed([{ x, z, facing }, FAR]);
        for (const at of CURSORS) {
          run(sim, 1, aim(0, at.x, at.z));

          expect(handOf(sim, 0)).toEqual({ work: 'strip', thing: 0 });
        }
      }
    },
  );

  it.each(places)(
    'is offered before a light from $degrees degrees round it, to one who faces it',
    ({ degrees, x, z }) => {
      const sim = sconce([{ x, z, facing: (degrees + 180) % 360 }, FAR]);
      for (const at of CURSORS) {
        run(sim, 1, aim(0, at.x, at.z));

        expect(handOf(sim, 0)).toEqual({ work: 'strip', thing: 0 });
      }
    },
  );

  it.each([
    ['a treasure', webbed],
    ['a light', sconce],
  ])('over %s is to burn it for one with a lit torch, and else to cut it', (_what, made) => {
    expect(handOf(made([{}, FAR]), 0)).toEqual({ work: 'strip', thing: 0 });
    expect(handOf(made([{}, FAR], { torch: 'unlit' }), 0)).toEqual({ work: 'strip', thing: 0 });
    expect(handOf(made([{}, FAR], { torch: 'lit' }), 0)).toEqual({ work: 'burnOff', thing: 0 });
  });

  it('is at the web of the thing, and not at the thing of that place', () => {
    const other: RoomTreasure = { position: { x: -5, y: 0, z: 0 }, worth: 1 };
    const sim = scene([{}, FAR], {
      treasures: [other, RELIQUARY],
      webs: [
        { over: 'treasure', thing: 0 },
        { over: 'treasure', thing: 1 },
      ],
    });

    expect(handOf(sim, 0)).toEqual({ work: 'strip', thing: 1 });
  });

  it('finds a light that needs facing none for one who turns his back', () => {
    expect(handOf(sconce([{ facing: 180 }, FAR]), 0).work).toBe('none');
  });

  it('does not get at it through a wall', () => {
    const wall = { centre: { x: 0.6, y: 1.5, z: 0 }, size: { x: 0.1, y: 3, z: 2 } };

    expect(handOf(webbed([{}, FAR], { boxes: [FLOOR, wall] }), 0).work).toBe('none');
  });

  it.each([
    ['a treasure', webbed],
    ['a light', sconce],
  ])('is nothing for the hand of a brain, over %s, and nor is the thing', (_what, made) => {
    for (const torch of [undefined, 'lit'] as const) {
      const sim = made([{ control: 'brain' }, FAR], torch ? { torch } : {});

      expect(handOf(sim, 0).work).toBe('none');
      const events = run(sim, CUT + 2, interact(0));
      expect(ofKind(events, 'refused')).toHaveLength(1);
      expect(isWhole(sim)).toBe(true);
    }
  });

  it('goes before a light that stays where it is, as the treasure under it does', () => {
    const behind: LightPlacement = { ...SCONCE, position: { x: 1.3, y: 2, z: 0 } };
    const sim = scene([{}, FAR], {
      treasures: [RELIQUARY],
      lights: [behind],
      webs: [OVER_TREASURE, OVER_LIGHT],
    });
    run(sim, 1, aim(0, 1.4, 0));

    expect(handOf(sim, 0)).toEqual({ work: 'strip', thing: 0 });
  });
});

describe('cutting a web over a thing', () => {
  it('takes as long as a door and is heard as far, and then the thing is there', () => {
    const sim = webbed([{}, FAR]);

    const events = run(sim, CUT + 1, interact(0));

    expect(bared(events)).toEqual([
      {
        kind: 'bared',
        web: 0,
        burned: false,
        character: 0,
        noise: RULES.combat.door.noise,
        at: where(sim, 0),
        tick: CUT + 1,
      },
    ]);
    expect(webOf(sim, 0)).toEqual({ whole: false, burned: false, since: CUT + 1 });
    expect(treasureOf(sim, 0)).toBe(-1);
    run(sim, 1);
    expect(handOf(sim, 0)).toEqual({ work: 'treasure', thing: 0 });
    run(sim, TAKE + 1, interact(0));
    expect(treasureOf(sim, 0)).toBe(0);
  });

  it('leaves a light there to be kindled', () => {
    const sim = sconce([{}, FAR], { torch: 'lit' });

    run(sim, BURN + 1, interact(0));
    expect(isWhole(sim)).toBe(false);
    run(sim, 1);
    expect(handOf(sim, 0)).toEqual({ work: 'kindle', thing: 1 });
    run(sim, 100, interact(0));
    expect(sim.lights[1]?.lit).toBe(true);
  });

  // The press is on the tick on which the web goes, as at a door.
  it('spends a second press on the tick on which the web goes, and leaves the treasure', () => {
    const sim = webbed([{}, FAR]);
    run(sim, CUT, interact(0));

    const events = run(sim, TAKE + 1, interact(0));

    expect(bared(events)).toHaveLength(1);
    expect(ofKind(events, 'refused')).toEqual([]);
    expect(treasureOf(sim, 0)).toBe(-1);
  });

  it('spends such a press at a light as well', () => {
    const sim = sconce([{}, FAR], { torch: 'lit' });
    run(sim, BURN, interact(0));

    const events = run(sim, 100, interact(0));

    expect(ofKind(events, 'refused')).toEqual([]);
    expect(sim.lights[1]?.lit).toBe(false);
  });

  // As in a vault and an ossuary: a wall torch hangs close behind the reliquary.
  it.each([
    ['a wall torch', { lights: [{ ...SCONCE, position: { x: 1.3, y: 2, z: 0 } }] }, []],
    [
      'a wall torch under a web of its own',
      { lights: [{ ...SCONCE, position: { x: 1.3, y: 2, z: 0 } }] },
      [{ over: 'light', thing: 1 }],
    ],
    ['a brazier close by', { lights: [{ ...SCONCE, position: { x: 0.9, y: 1.2, z: 0.4 } }] }, []],
  ] satisfies [string, Options, RoomWeb[]][])(
    'begins nothing with that press at what is beside the treasure: %s',
    (_what, beside, webs) => {
      const sim = webbed([{}, FAR], { torch: 'lit', ...beside, webs: [OVER_TREASURE, ...webs] });
      run(sim, BURN, interact(0));

      const events = run(sim, 1, interact(0));

      expect(bared(events)).toHaveLength(1);
      expect(handOf(sim, 0)).toEqual({ work: 'none', thing: -1 });
      expect(ofKind(run(sim, 100), 'refused')).toEqual([]);
      expect(workOf(sim, 0)).toBe('none');
      expect(sim.lights[1]?.lit).toBe(false);
      expect(isWhole(sim, 1)).toBe(webs.length > 0 ? true : undefined);
    },
  );

  it('spends it too for one who has turned his back on the treasure', () => {
    const sim = webbed([{ facing: 180 }, FAR]);
    run(sim, CUT, interact(0));

    const events = run(sim, TAKE + 1, interact(0));

    expect(bared(events)).toHaveLength(1);
    expect(ofKind(events, 'refused')).toEqual([]);
    expect(treasureOf(sim, 0)).toBe(-1);
  });

  it('takes the longer and quieter way of one who sneaks', () => {
    const sim = webbed([{}, FAR]);
    const { seconds, noise } = RULES.combat.door.quiet;

    const events = run(sim, seconds * 60 + 1, sneak(0), interact(0));

    expect(bared(events).map((event) => [event.tick, event.noise])).toEqual([
      [seconds * 60 + 1, noise],
    ]);
  });

  it('is heard while it lasts', () => {
    const sim = webbed([{}, FAR]);

    run(sim, 10, interact(0));

    expect([workOf(sim, 0), sim.characters[0]?.noise]).toEqual(['strip', 6]);
  });

  it.each([
    ['a step', move(0, -1, 0)],
    ['the guard', guard(0)],
    ['a dodge', dodge(0)],
  ])('is broken off by %s', (_what, command) => {
    const sim = webbed([{}, FAR]);
    run(sim, 10, interact(0));

    expect(bared(run(sim, CUT, command))).toEqual([]);
    expect(isWhole(sim)).toBe(true);
  });
});

describe('burning a web over a thing', () => {
  it.each([
    ['walks', []],
    ['sneaks', [sneak(0)]],
  ] as const)('is quicker and quieter, also for one who %s', (_pace, before) => {
    const sim = webbed([{}, FAR], { torch: 'lit' });
    const { seconds, noise } = RULES.combat.web?.burn ?? expect.fail();
    expect(seconds * 60).toBe(BURN);

    const events = run(sim, BURN + 1, ...before, interact(0));

    expect(bared(events)).toEqual([
      {
        kind: 'bared',
        web: 0,
        burned: true,
        character: 0,
        noise,
        at: where(sim, 0),
        tick: BURN + 1,
      },
    ]);
    expect(webOf(sim, 0)).toEqual({ whole: false, burned: true, since: BURN + 1 });
  });

  it.each([
    ['let go', (): Command[] => [{ kind: 'drop', character: 0 }]],
    [
      'put out',
      (sim: Sim): Command[] => {
        const [torch] = running(sim).lights;
        if (torch) torch.lit = false;
        return [];
      },
    ],
  ])('does nothing where the torch is %s before it is done', (what, lose) => {
    const sim = webbed([{}, FAR], { torch: 'lit' });
    run(sim, 5, interact(0));
    expect(workOf(sim, 0)).toBe('burnOff');

    run(sim, 1, ...lose(sim));
    // A torch that is let go frees the hand at once, not only when the work would have been done.
    if (what === 'let go') expect(workOf(sim, 0)).toBe('none');
    const events = run(sim, BURN + 5);

    expect(bared(events)).toEqual([]);
    expect(isWhole(sim)).toBe(true);
  });
});

describe('two hands at one web over a thing', () => {
  const NEAR: Placed = { x: 0.5 };
  const FARTHER: Placed = { x: 1, z: 1.2, facing: 270 };

  it.each([
    ['first', [NEAR, FARTHER], 0],
    ['last', [FARTHER, NEAR], 1],
  ] as const)('the nearer cuts it, listed %s', (_listed, characters, nearer) => {
    const sim = webbed([...characters, FAR]);

    const events = run(sim, CUT + 1, interact(0), interact(1));

    expect(bared(events).map(({ character }) => character)).toEqual([nearer]);
  });

  it.each([true, false])(
    'one who began later finds it gone (listed first: %s), and takes nothing',
    (first) => {
      const sim = webbed([...(first ? [NEAR, FARTHER] : [FARTHER, NEAR]), FAR]);
      const [early, late] = first ? [1, 0] : [0, 1];
      const events: (SimEvent & { tick: number })[] = [];
      events.push(...run(sim, 5, interact(early)));
      events.push(...run(sim, CUT + 10, interact(late)));

      expect(bared(events).map(({ tick, character }) => [tick, character])).toEqual([
        [CUT + 1, early],
      ]);
      expect(treasureOf(sim, 0)).toBe(-1);
    },
  );
});

/** Uses a skill of the character 0 once, and gives what was told of the webs. */
const swing = (sim: Sim, skill: Skill, ...more: Command[]) =>
  bared(run(sim, 200, ...more, use(0, skill)));

/** A striker before the thing with these skills, facing it unless told otherwise. */
const striker = (skills: readonly Skill[], more: Placed = {}): Placed => ({ skills, ...more });

describe('a blow at a web over a thing', () => {
  it.each([
    ['a treasure', webbed],
    ['a light', sconce],
  ])('over %s fells it at once, as loud as the swing', (_what, made) => {
    const sim = made([striker([CLEAVE]), FAR]);

    const events = swing(sim, CLEAVE);

    expect(events).toEqual([
      expect.objectContaining({
        kind: 'bared',
        web: 0,
        burned: false,
        character: 0,
        noise: RULES.senses.noise.fighting,
      }),
    ]);
    expect(webOf(sim, 0)).toEqual({ whole: false, burned: false, since: events[0]?.tick });
  });

  it.each([
    ['the Warrior’s smash, aimed at it', SMASH, 0],
    ['a whirlwind, behind its back', WHIRL, 180],
    ['a goblin’s stab', STAB, 0],
  ])('falls to %s', (_name, skill, facing) => {
    const sim = webbed([striker([skill], { facing }), FAR]);

    expect(swing(sim, skill, aim(0, 1, 0))).toHaveLength(1);
  });

  it('is silent with a quiet skill', () => {
    const sim = webbed([striker([{ ...CLEAVE, quiet: true }]), FAR]);

    expect(swing(sim, CLEAVE).map(({ noise }) => noise)).toEqual([0]);
  });

  // As a brazier: what holds the light up hides its flame from one who is low.
  it('over a light falls though what holds it up hides the light', () => {
    const bowl = { centre: { x: 1, y: 0.915, z: 0 }, size: { x: 0.8, y: 0.37, z: 0.8 } };
    const goblin: Placed = { stats: GOBLIN, x: -0.2, skills: [STAB] };
    const sim = scene([goblin, FAR], {
      boxes: [FLOOR, bowl],
      lights: [{ ...SCONCE, position: { x: 1, y: 1.3, z: 0 } }],
      webs: [OVER_LIGHT],
    });
    const eyes = { x: -0.2, y: GOBLIN.height / 2, z: 0 };
    expect(sim.world.lineOfSight(eyes, { x: 1, y: 1.3, z: 0 })).toBe(false);

    expect(swing(sim, STAB)).toHaveLength(1);
  });

  // Its bowl ends 1.1 m up and its flame burns over that: the height of a blow goes by the floor.
  it.each([
    ['a little below the floor it stands on', -0.2, 1],
    ['well above it', 2, 0],
  ])('over a light on a holder is reached from %s by the floor under it', (_where, y, felled) => {
    const bowl = { centre: { x: 1, y: 0.915, z: 0 }, size: { x: 0.8, y: 0.37, z: 0.8 } };
    const under = slab(-10, 0.45, -10, 10, y);
    const sim = scene([striker([CLEAVE], { y }), FAR], {
      boxes: [under, slab(0.45, 10, -10, 10, 0), bowl],
      lights: [{ ...SCONCE, position: { x: 1, y: 1.3, z: 0 } }],
      webs: [OVER_LIGHT],
    });

    expect(swing(sim, CLEAVE)).toHaveLength(felled);
  });

  it('stays whole for one too far off, or turned away', () => {
    expect(swing(webbed([striker([CLEAVE], { x: -2 }), FAR]), CLEAVE)).toEqual([]);
    expect(swing(webbed([striker([CLEAVE], { facing: 180 }), FAR]), CLEAVE)).toEqual([]);
  });

  it('stays whole for a shot, which flies through where it hangs', () => {
    const archer: Placed = {
      x: -4,
      stats: {
        ...WARRIOR,
        supplies: { ammunition: [{ kind: 'arrow', count: 1, most: 1 }], bandages: 0 },
      },
      skills: [SHOT],
    };
    const low: LightPlacement = { ...SCONCE, position: { x: 1, y: 1.4, z: 0 } };
    const sim = scene([archer, FAR], {
      lights: [low],
      treasures: [RELIQUARY],
      webs: [OVER_LIGHT, OVER_TREASURE],
    });

    expect(swing(sim, SHOT, aim(0, 1, 0))).toEqual([]);
    expect([isWhole(sim, 0), isWhole(sim, 1)]).toEqual([true, true]);
  });

  it('that fells two on one tick tells of the lower place first', () => {
    const before = (x: number): RoomTreasure => ({ position: { x, y: 0, z: 0 }, worth: 1 });
    const sim = scene([{ skills: [WHIRL] }, FAR], {
      treasures: [before(1), before(-1)],
      webs: [
        { over: 'treasure', thing: 1 },
        { over: 'treasure', thing: 0 },
      ],
    });

    expect(swing(sim, WHIRL).map(({ web }) => web)).toEqual([0, 1]);
  });

  it('from two strikers fells it once, and who is listed first decides nothing', () => {
    const cast: readonly Placed[] = [striker([CLEAVE]), striker([CLEAVE], { x: 2.3, facing: 180 })];
    const told = (listed: readonly number[]) => {
      const sim = webbed([...listed.map((who) => cast[who] ?? expect.fail()), FAR]);
      return swing(sim, CLEAVE, use(1, CLEAVE)).map(({ character, ...event }) => ({
        ...event,
        who: listed[character],
      }));
    };

    expect(told([0, 1]).map(({ who }) => who)).toEqual([0]);
    const butWhere = (listed: readonly number[]) =>
      told(listed).map((event) => ({ ...event, at: null }));
    expect(butWhere([1, 0])).toEqual(butWhere([0, 1]));
  });
});

/** How far a place on the floor is from an area, by the judge's own geometry. */
function farFrom({ kind, x, z, dirX, dirZ, radius, arc }: Area, px: number, pz: number): number {
  const far = Math.hypot(px - x, pz - z);
  if (kind === 'circle') return Math.max(0, far - radius);
  const middle = Math.atan2(dirZ, dirX);
  const off = Math.atan2(pz - z, px - x) - middle;
  const turned = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
  const half = (arc * Math.PI) / 360;
  if (far === 0 || turned <= half) return Math.max(0, far - radius);
  // Outside the angle: the nearest is on one of the two straight edges.
  return Math.min(
    ...[middle - half, middle + half].map((edge) => {
      const ex = Math.cos(edge);
      const ez = Math.sin(edge);
      const on = Math.min(radius, Math.max(0, (px - x) * ex + (pz - z) * ez));
      return Math.hypot(px - x - on * ex, pz - z - on * ez);
    }),
  );
}

describe('which blows reach a web over a thing', () => {
  const RADIUS = RULES.combat.web?.radius ?? 0;
  const { blowHeight } = RULES.combat;

  /** The rule written a second time: the height of its floor, the circle about it, and the lines. */
  function judge(
    world: IWorldQuery,
    area: Area,
    position: { x: number; y: number; z: number },
    thing: { x: number; y: number; z: number },
    floor: number,
  ): boolean | null {
    const far = farFrom(area, thing.x, thing.z);
    // On the very edge the two may round apart.
    if (Math.abs(far - RADIUS) < 1e-6) return null;
    const away = Math.hypot(position.x - thing.x, position.z - thing.z);
    const share = away > RADIUS ? RADIUS / away : 1;
    const side = {
      x: thing.x + (position.x - thing.x) * share,
      y: thing.y,
      z: thing.z + (position.z - thing.z) * share,
    };
    const middle = { ...position, y: position.y + WARRIOR.height / 2 };
    return (
      far < RADIUS &&
      Math.abs(floor - position.y) <= blowHeight &&
      world.lineOfSight(middle, side) &&
      world.lineOfSight(side, thing)
    );
  }

  /** A light on a holder, as a brazier: its bowl is solid, and it stands on the floor. */
  const HELD = {
    light: { ...SCONCE, position: { x: 1, y: 1.3, z: 0 } },
    bowl: { centre: { x: 1, y: 0.915, z: 0 }, size: { x: 0.8, y: 0.37, z: 0.8 } },
  };

  it.each(['treasure', 'light'] as const)(
    'over a %s are those that the rule says',
    async (over) => {
      const screen = block(0.1, 0.2, -0.6, 0.6);
      let felled = 0;
      let kept = 0;

      await fc.assert(
        fc.property(
          fc.record({
            x: between(-2.5, 3),
            y: between(-2, 2),
            z: between(-2.5, 2.5),
            degrees: between(0, 360),
            reach: between(0.2, 2.6),
            arc: between(5, 360),
            round: fc.boolean(),
            screened: fc.boolean(),
          }),
          ({ x, y, z, degrees, reach, arc, round, screened }) => {
            const boxes = screened ? [FLOOR, screen] : [FLOOR];
            const sim =
              over === 'treasure'
                ? webbed([FAR], { boxes })
                : scene([FAR], {
                    boxes: [...boxes, HELD.bowl],
                    lights: [HELD.light],
                    webs: [OVER_LIGHT],
                  });
            const way = (degrees * Math.PI) / 180;
            const position = { x, y, z };
            const skill: Skill = {
              ...CLEAVE,
              aim: round
                ? { kind: 'circle', radius: reach, range: 1 }
                : { kind: 'cone', reach, arc },
            };
            const area = areaOf(
              {
                position,
                facing: { x: Math.cos(way), z: Math.sin(way) },
                intent: { aiming: false, aim: { x: 0, z: 0 } },
              },
              skill,
            );
            const [who = expect.fail()] = running(sim).characters;
            const out: number[] = [];
            thingsReached(running(sim), ARCHERY, { ...who, stats: WARRIOR, position }, area, out);
            const thing = over === 'treasure' ? { x: 1, y: 0.01, z: 0 } : HELD.light.position;
            const said = judge(sim.world, area, position, thing, 0);

            if (said === null) return;
            if (out.length > 0 !== said) expect(out).toEqual(said ? [0] : []);
            if (said) felled += 1;
            else kept += 1;
          },
        ),
        { ...RUNS, numRuns: 1500 },
      );

      // Proof that both were there to see.
      expect(felled).toBeGreaterThan(50);
      expect(kept).toBeGreaterThan(200);
    },
  );
});

describe('a web over a thing', () => {
  it('only ever goes from whole to gone, under random commands', async () => {
    const who = fc.constantFrom(0, 1);
    const side = fc.constantFrom(-1, 0, 1);
    const command: fc.Arbitrary<Command> = fc.oneof(
      { weight: 6, arbitrary: who.map(interact) },
      who.map((character): Command => ({ kind: 'aim', character, x: 1, z: 0 })),
      fc.tuple(who, side, side).map(([character, x, z]) => move(character, x, z)),
      who.map(dodge),
      who.map((character): Command => ({ kind: 'drop', character })),
      fc
        .tuple(who, fc.constantFrom(...WARRIOR_SKILLS))
        .map(([character, { id }]): Command => ({ kind: 'use', character, skill: id })),
    );
    const gone = { cut: 0, burned: 0 };

    await fc.assert(
      fc.property(fc.array(command, { minLength: 10, maxLength: 40 }), seeds, (given, seed) => {
        const sim = scene([{}, { x: 1, z: 1, facing: 270 }], {
          torch: 'lit',
          treasures: [RELIQUARY],
          lights: [{ ...SCONCE, position: { x: 0.6, y: 2, z: 1 } }],
          webs: [OVER_TREASURE, { over: 'light', thing: 1 }],
          seed,
        });
        const before = [true, true];
        for (const one of given) {
          for (const event of run(sim, 12, one)) {
            if (event.kind !== 'bared') continue;
            expect(before[event.web]).toBe(true);
            before[event.web] = false;
            gone[event.burned ? 'burned' : 'cut'] += 1;
          }
          for (const web of [0, 1]) {
            if (isWhole(sim, web) !== before[web]) expect(isWhole(sim, web)).toBe(before[web]);
          }
        }
      }),
      RUNS,
    );

    expect(gone.cut).toBeGreaterThan(10);
    expect(gone.burned).toBeGreaterThan(10);
  });
});

describe('a run with webs over things', () => {
  it('without one hashes as before there were any', () => {
    const without = scene([{}, FAR], { treasures: [RELIQUARY] });
    const empty = scene([{}, FAR], { treasures: [RELIQUARY], webs: [] });
    run(without, 30);
    run(empty, 30);

    expect(hashSim(empty)).toBe(hashSim(without));
    expect(webOf(empty, 0)).toBeNull();
  });

  it('hashes what has become of each, as the measure does', () => {
    const sim = webbed([{}, FAR], { torch: 'lit' });
    const whole = hashSim(sim);
    expect(whole).toBe(hashByBytes(sim));
    expect(whole).not.toBe(hashSim(scene([{}, FAR], { torch: 'lit', treasures: [RELIQUARY] })));

    run(sim, BURN + 1, interact(0));

    expect(hashSim(sim)).toBe(hashByBytes(sim));
  });

  it('comes out the same when a recording that cuts one is replayed', () => {
    const made = setup([{}, FAR], { treasures: [RELIQUARY], webs: [OVER_TREASURE] });
    const sim = createSim({ ...made, world: new FakeWorld(made.boxes) });
    const recorder = createRecorder('test', made);
    for (let tick = 0; tick < 90; tick += 1) {
      const given = tick === 0 ? [interact(0)] : [];
      step(sim, given);
      recorder.note(sim, given);
    }
    expect(isWhole(sim)).toBe(false);
    const file = recorder.file(sim);

    const again = replay(file, new FakeWorld(made.boxes));

    expect(again.differsAt).toBeNull();
    expect(isWhole(again.sim)).toBe(false);
    expect(file.setup.webs).toEqual([OVER_TREASURE]);
  });

  it.each([
    ['over a treasure that there is not', { webs: [{ over: 'treasure', thing: 1 }] }],
    ['over a light that there is not', { webs: [{ over: 'light', thing: 1 }] }],
    ['two over one thing', { webs: [OVER_TREASURE, OVER_TREASURE] }],
    ['over a lit light', { webs: [OVER_LIGHT], lights: [{ ...SCONCE, lit: true }] }],
    ['over a carried light', { webs: [OVER_LIGHT], lights: [{ ...SCONCE, carriedBy: 0 }] }],
    [
      'over a light that cannot be kindled',
      { webs: [OVER_LIGHT], lights: [{ ...SCONCE, source: source({ kindle: null }) }] },
    ],
  ] as const)('throws for a web %s', (_what, options) => {
    expect(() =>
      scene([{}, FAR], { treasures: [RELIQUARY], lights: [SCONCE], ...options }),
    ).toThrow('web');
  });

  it('throws without the rules of one, over a thing as across a way', () => {
    const combat = { ...RULES.combat };
    delete combat.web;
    const rules = { ...RULES, combat };
    const made = setup([{}, FAR], { treasures: [RELIQUARY], webs: [OVER_TREASURE] });
    const world = new FakeWorld(made.boxes);

    expect(() => createSim({ ...made, rules, world })).toThrow('web');
    expect(() =>
      createSim({
        ...setup([{}, FAR]),
        rules,
        world,
        areas: [
          { centre: { x: -4, y: 1.5, z: 0 }, size: { x: 8, y: 3, z: 8 } },
          { centre: { x: 4, y: 1.5, z: 0 }, size: { x: 8, y: 3, z: 8 } },
        ],
        doorways: [
          {
            centre: { x: 0, y: 1.5, z: 0 },
            size: { x: 0.3, y: 3, z: 2 },
            between: [0, 1],
            door: 'web',
          },
        ],
      }),
    ).toThrow('web');
  });
});

describe('what is left of a blow and a hand', () => {
  it('shows in what the combat keeps: no new key of a hand', () => {
    const sim = webbed([{}, FAR]);

    run(sim, 5, interact(0));

    expect(Object.keys(describeCombat(sim, 0).hand)).toEqual(['work', 'thing', 'noise']);
  });
});
