// A web: a door that is whole at the start, is cut or burnt once and never closes again. A hand cuts
// it, or burns it with a lit torch, and any blow that harms fells it at once.
import type { RoomArea, RoomDoorway, Skill } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  type Box,
  type CharacterSpawn,
  type Command,
  createSim,
  describeCombat,
  doorOf,
  handOf,
  hashSim,
  lightLevelAt,
  type LightPlacement,
  type Sim,
  type SimEvent,
  step,
  workOf,
} from '../../src';
import { areaOf, overlaps } from '../../src/combat/areas';
import { flipDoor } from '../../src/doors';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { websReached } from '../../src/webs';
import { GOBLINS, ordersOf } from '../brain/scenes';
import { between, RUNS, seeds, source } from '../fixtures';
import { ARCHERY, SHOT } from '../projectiles/fixtures';
import { block, slab } from '../walks';
import {
  dodge,
  aim,
  CLEAVE,
  GOBLIN,
  GOBLIN_SKILLS,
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

/** The ticks of a work at a door, by `RULES`. */
const WORK = 30;
/** And of burning a web. */
const BURN = 18;

/** A hall 16 by 8 m, cut in two along x = 0 by a wall with a gap from z = -1 to 1. */
const WALLS: Box[] = [
  slab(-8.3, 8.3, -4.3, 4.3, 0),
  block(-8.3, -8, -4.3, 4.3),
  block(8, 8.3, -4.3, 4.3),
  block(-8.3, 8.3, -4.3, -4),
  block(-8.3, 8.3, 4, 4.3),
  block(-0.15, 0.15, -4.05, -0.95),
  block(-0.15, 0.15, 0.95, 4.05),
];

/** The two halves of the hall, to the ear. */
const AREAS: RoomArea[] = [
  { centre: { x: -4, y: 1.5, z: 0 }, size: { x: 8, y: 3, z: 8 } },
  { centre: { x: 4, y: 1.5, z: 0 }, size: { x: 8, y: 3, z: 8 } },
];

const doorway = (door: RoomDoorway['door'] = 'web'): RoomDoorway => ({
  centre: { x: 0, y: 1.5, z: 0 },
  size: { x: 0.3, y: 3, z: 2 },
  between: [0, 1],
  door,
});

/** How high its feet start. */
type Start = Placed & { readonly y?: number };

function at({ y = 0, ...rest }: Start): CharacterSpawn {
  const spawn = placed(rest);
  return { ...spawn, position: { ...spawn.position, y } };
}

/** A goblin with a brain. */
const BRAIN = (who: Start): CharacterSpawn => ({
  ...at({ stats: GOBLIN, skills: GOBLIN_SKILLS, ...who, control: 'brain' }),
  personality: GOBLINS,
});

/** A Warrior a metre before the doorway, facing it. */
const HERE: Start = { x: -1 };
/** Another on the far side. */
const THERE: Start = { x: 1, facing: 180 };

interface Options {
  readonly door?: RoomDoorway['door'];
  readonly doorways?: readonly RoomDoorway[];
  readonly lights?: LightPlacement[];
  readonly boxes?: readonly Box[];
  readonly rules?: typeof RULES;
  readonly seed?: number;
}

function sceneOf(spawns: readonly CharacterSpawn[], options: Options = {}): Sim {
  const { door = 'web', lights = [], boxes = WALLS, rules = RULES, seed = 1 } = options;
  const { doorways = [doorway(door)] } = options;
  return createSim({
    seed,
    world: new FakeWorld(boxes),
    boxes,
    lights,
    rules,
    characters: spawns,
    areas: AREAS,
    doorways,
  });
}

const scene = (characters: readonly Start[], options: Options = {}): Sim =>
  sceneOf(characters.map(at), options);

const interact = (character: number): Command => ({ kind: 'interact', character });
const running = (sim: Sim): RunningSim => sim as RunningSim;
const isShut = (sim: Sim): boolean | undefined => doorOf(sim, 0)?.shut;
const where = (sim: Sim, id: number) => ({ ...(sim.characters[id]?.position ?? expect.fail()) });
const fighterOf = (sim: Sim, id: number) => running(sim).combat[id] ?? expect.fail();
const flip = (sim: Sim): void => {
  flipDoor(running(sim).doors ?? expect.fail(), 0, sim.tick);
};

/** What was told of doors and webs. */
const ofDoors = (events: readonly (SimEvent & { tick: number })[]) =>
  events.filter(
    ({ kind }) => kind === 'opened' || kind === 'shut' || kind === 'cut' || kind === 'burned',
  );

const WEST = { x: -3, y: 1.5, z: 0 };
const EAST = { x: 3, y: 1.5, z: 0 };

/** A lamp on the far side. */
const LAMP: LightPlacement = { source: source({ reach: 100 }), position: { x: 4, y: 2, z: 0 } };

describe('a whole web', () => {
  it('stands as a shut door does, and says that it is a web', () => {
    const asMade = { shut: true, since: -1000, burned: false, thing: -1 };
    expect(doorOf(scene([HERE]), 0)).toEqual({ ...asMade, web: true });
    expect(doorOf(scene([HERE], { door: 'shut' }), 0)).toEqual({ ...asMade, web: false });
  });

  it('stops a body', () => {
    const sim = scene([HERE]);

    run(sim, 1, move(0, 1, 0));
    run(sim, 90);

    expect(where(sim, 0).x).toBeLessThan(-0.15);
  });

  it('stops a ray, a line of sight and light', () => {
    const sim = scene([HERE], { lights: [LAMP] });
    step(sim);

    expect(sim.world.lineOfSight(WEST, EAST)).toBe(false);
    expect(sim.world.ray(WEST, EAST)).toBeCloseTo(2.85 / 6, 9);
    expect(lightLevelAt(sim, { x: -2, y: 0, z: 0 })).toBe(0);
  });

  it('stops an arrow, which sticks in it and falls when it is cut', () => {
    const archer: Start = {
      x: -3,
      stats: {
        ...WARRIOR,
        supplies: { ammunition: [{ kind: 'arrow', count: 1, most: 1 }], bandages: 0 },
      },
      skills: [SHOT],
    };
    const sim = scene([{ x: -1, z: 0.7 }, archer], { rules: ARCHERY });
    const arrow = () => running(sim).arrows[0] ?? expect.fail();
    run(
      sim,
      1,
      { kind: 'aim', character: 1, x: 0, z: 0 },
      { kind: 'use', character: 1, skill: SHOT.id },
    );
    run(sim, 90);
    expect(arrow().state).toBe('stuck');
    expect(arrow().position.x).toBeCloseTo(-0.15, 1);
    expect(arrow().position.y).toBeGreaterThan(0.5);

    run(sim, WORK + 1, { kind: 'aim', character: 0, x: -0.16, z: 0 }, interact(0));

    expect(isShut(sim)).toBe(false);
    expect(arrow().state).toBe('lying');
    expect(arrow().position.y).toBeLessThan(0.1);
  });

  it('does not muffle a sound: it goes as through a gap', () => {
    const [web, gap, door] = (['web', 'none', 'shut'] as const).map((kind) =>
      scene([HERE], { door: kind }),
    );
    const from = { x: -3, y: 1, z: 3 };
    const to = { x: 3, y: 1, z: 3 };
    const way = (sim: Sim | undefined): number => sim?.world.sound?.(from, to) ?? expect.fail();

    expect(way(web)).toBe(way(gap));
    expect(way(door)).toBeCloseTo(way(gap) + RULES.senses.door.muffles, 9);
    // And cut, it is as much of a gap as before.
    flip(web ?? expect.fail());
    expect(way(web)).toBe(way(gap));
  });
});

describe('a hand at a web', () => {
  it('cuts it in the seconds of a door, and says so', () => {
    const sim = scene([HERE]);
    expect(handOf(sim, 0)).toEqual({ work: 'open', thing: 0 });

    const events = run(sim, WORK + 1, interact(0));

    expect(ofDoors(events)).toEqual([
      {
        kind: 'cut',
        character: 0,
        door: 0,
        noise: RULES.combat.door.noise,
        at: where(sim, 0),
        tick: WORK + 1,
      },
    ]);
    expect(doorOf(sim, 0)).toEqual({
      shut: false,
      since: WORK + 1,
      web: true,
      burned: false,
      thing: -1,
    });
    expect(describeCombat(sim, 0).action).toBe('free');
  });

  // Only a fall lets two overlap. Neither comes before the other then, so both are done at it.
  it('cuts it once for two at the very same spot', () => {
    const sim = scene([
      { ...HERE, z: -0.5 },
      { ...HERE, z: 0.5 },
    ]);
    run(sim, WORK, interact(0), interact(1));
    const [one, other] = running(sim).characters;
    if (!one || !other) expect.fail();
    Object.assign(other.position, one.position);

    expect(ofDoors(run(sim, 2))).toEqual([expect.objectContaining({ kind: 'cut', door: 0 })]);
    expect(doorOf(sim, 0)?.shut).toBe(false);
  });

  it('is at it for all of that time', () => {
    const sim = scene([HERE]);

    run(sim, WORK, interact(0));

    expect([workOf(sim, 0), isShut(sim)]).toEqual(['open', true]);
  });

  it('takes the longer and quieter way of one who sneaks', () => {
    const sim = scene([HERE]);
    const { seconds, noise } = RULES.combat.door.quiet;
    const sneak: Command = { kind: 'move', character: 0, x: 0, z: 0, pace: 'sneak' };

    const events = run(sim, seconds * 60 + 1, sneak, interact(0));

    expect(ofKind(events, 'cut').map((event) => [event.tick, event.noise])).toEqual([
      [seconds * 60 + 1, noise],
    ]);
  });

  it('needs no stamina and no arrow, and an unlit torch in the hand does not hinder it', () => {
    const torch: LightPlacement = {
      source: source(),
      position: { x: 0, y: 0, z: 0 },
      lit: false,
      carriedBy: 0,
    };
    const sim = scene([{ ...HERE, skills: [SHOT] }], {
      lights: [torch],
      rules: ARCHERY,
    });
    fighterOf(sim, 0).energy = 0;
    expect(running(sim).arrows).toHaveLength(0);

    const events = run(sim, WORK + 1, interact(0));

    expect(ofKind(events, 'cut')).toHaveLength(1);
    expect(running(sim).lights[0]?.carriedBy).toBe(0);
  });

  it.each(['player', 'brain'] as const)('of a %s finds no work at a cut one', (control) => {
    const sim = scene([{ ...HERE, control }]);
    expect(handOf(sim, 0)).toEqual({ work: 'open', thing: 0 });

    flip(sim);
    step(sim);

    expect(handOf(sim, 0)).toEqual({ work: 'none', thing: -1 });
    const events = run(sim, WORK + 1, interact(0));
    expect(ofDoors(events)).toEqual([]);
    expect(isShut(sim)).toBe(false);
  });
});

/** A torch in the hand of the character `carriedBy`. */
const torch = (carriedBy = 0, lit = true): LightPlacement => ({
  source: source(),
  position: { x: 0, y: 0, z: 0 },
  lit,
  carriedBy,
});

const { seconds: BURNS, noise: HEARD } = RULES.combat.web?.burn ?? expect.fail();

describe('a lit torch at a web', () => {
  it('burns it, quicker and quieter than a hand cuts it, and says so', () => {
    const sim = scene([HERE], { lights: [torch()] });
    expect(handOf(sim, 0)).toEqual({ work: 'burn', thing: 0 });
    expect(BURNS * 60).toBe(BURN);

    const events = run(sim, BURN + 1, interact(0));

    expect(ofDoors(events)).toEqual([
      { kind: 'burned', character: 0, door: 0, noise: HEARD, at: where(sim, 0), tick: BURN + 1 },
    ]);
    expect(doorOf(sim, 0)).toEqual({
      shut: false,
      since: BURN + 1,
      web: true,
      burned: true,
      thing: -1,
    });
  });

  it('burns it at any pace', () => {
    const sim = scene([HERE], { lights: [torch()] });
    const creep: Command = { kind: 'move', character: 0, x: 0, z: 0, pace: 'sneak' };

    const events = run(sim, BURN + 1, creep, interact(0));

    expect(ofKind(events, 'burned').map(({ tick, noise }) => [tick, noise])).toEqual([
      [BURN + 1, HEARD],
    ]);
  });

  it('is heard while it lasts', () => {
    const sim = scene([HERE], { lights: [torch()] });

    run(sim, 5, interact(0));

    expect([workOf(sim, 0), sim.characters[0]?.noise]).toEqual(['burn', HEARD]);
  });

  it('leaves a shut door as it is, to be opened', () => {
    const sim = scene([HERE], { door: 'shut', lights: [torch()] });

    expect(handOf(sim, 0).work).toBe('open');
  });

  it('that is unlit cuts it', () => {
    const sim = scene([HERE], { lights: [torch(0, false)] });

    expect(handOf(sim, 0).work).toBe('open');
  });

  it.each([
    ['let go', (): Command[] => [{ kind: 'drop', character: 0 }]],
    [
      'put out',
      (sim: Sim): Command[] => {
        const [held] = running(sim).lights;
        if (held) held.lit = false;
        return [];
      },
    ],
  ])('burns nothing where it is %s before the work is done', (what, lose) => {
    const sim = scene([HERE], { lights: [torch()] });
    run(sim, 5, interact(0));

    run(sim, 1, ...lose(sim));
    // A torch that is let go frees the hand at once, not only when the work would have been done.
    if (what === 'let go') expect(workOf(sim, 0)).toBe('none');
    const events = run(sim, BURN + 5);

    expect(ofDoors(events)).toEqual([]);
    expect(isShut(sim)).toBe(true);
  });

  it('lets what the web held come down, as a hand that cuts does', () => {
    const on: Start = { stats: GOBLIN, x: 0, y: 3, facing: 180 };
    const fallen = (sim: Sim) => {
      const events = run(sim, 200, interact(0));
      const since = ofDoors(events)[0]?.tick ?? expect.fail();
      return events.flatMap((event) =>
        event.kind === 'fell' || event.kind === 'landed' ? [[event.kind, event.tick - since]] : [],
      );
    };
    const burnt = scene([HERE, on], { lights: [torch()] });
    const cut = scene([HERE, on]);

    const byFire = fallen(burnt);

    expect(byFire.map(([kind]) => kind)).toEqual(['fell', 'landed']);
    expect(byFire).toEqual(fallen(cut));
    expect(where(burnt, 1).y).toBe(0);
  });

  it.each([
    ['first', 0, 1],
    ['last', 1, 0],
  ])('burns for the nearer of two, listed %s', (_listed, nearer, farther) => {
    const starts: Start[] = [];
    starts[nearer] = HERE;
    starts[farther] = { x: 1.4, facing: 180 };
    const sim = scene(starts, { lights: [torch(farther, false), torch(nearer)] });

    const events = run(sim, WORK + 1, interact(0), interact(1));

    expect(
      ofDoors(events).map((event) => [event.kind, 'character' in event && event.character]),
    ).toEqual([['burned', nearer]]);
  });
});

describe('a brain with a torch and a web on its way', () => {
  it('burns it on its leg, and goes on', () => {
    const player: Start = { stats: WARRIOR, x: 3, facing: 180 };
    // No shield, for which it would let its torch fall to fight.
    const goblin = BRAIN({ x: -4, z: 0.6, stats: { ...GOBLIN, shield: false } });
    const sim = sceneOf([goblin, at(player)], { lights: [torch()] });
    const seen: (SimEvent & { tick: number })[] = [];
    let asked = 0;

    for (let tick = 0; tick < 300; tick += 1) {
      step(sim, noise(sim, 1));
      asked += ordersOf(sim).filter(({ kind }) => kind === 'interact').length;
      for (const event of sim.events) seen.push({ ...event, tick: sim.tick });
    }

    expect(asked).toBe(1);
    expect(
      ofDoors(seen).map((event) => [event.kind, 'character' in event && event.character]),
    ).toEqual([['burned', 0]]);
    expect(where(sim, 0).x).toBeGreaterThan(0.5);
  });
});

describe('a cut web', () => {
  it('cannot be closed again', () => {
    const sim = scene([HERE]);
    flip(sim);

    expect(() => {
      flip(sim);
    }).toThrow('web');
    expect(isShut(sim)).toBe(false);
  });

  it('stays cut under random commands', async () => {
    const who = fc.constantFrom(0, 1);
    const side = fc.constantFrom(-1, 0, 1);
    const command: fc.Arbitrary<Command> = fc.oneof(
      { weight: 5, arbitrary: who.map(interact) },
      who.map((character): Command => ({ kind: 'aim', character, x: 0, z: 0 })),
      fc.tuple(who, side, side).map(([character, x, z]) => move(character, x, z)),
      who.map(dodge),
      fc.tuple(who, fc.boolean()).map(([character, up]) => guard(character, up)),
      fc
        .tuple(who, fc.constantFrom(...WARRIOR_SKILLS))
        .map(([character, { id }]): Command => ({ kind: 'use', character, skill: id })),
    );
    let cut = 0;

    await fc.assert(
      fc.property(fc.array(command, { minLength: 30, maxLength: 60 }), seeds, (commands, seed) => {
        // One of the two has a lit torch, so that webs are burnt too.
        const sim = scene([HERE, THERE], { seed, lights: seed % 2 === 0 ? [torch(1)] : [] });
        let flips = 0;
        for (const given of commands) {
          for (const event of run(sim, 12, given)) {
            if (event.kind === 'opened' || event.kind === 'shut') expect(event).toBeNull();
            if (event.kind === 'cut' || event.kind === 'burned') flips += 1;
          }
          if (isShut(sim) !== (flips === 0)) expect(isShut(sim)).toBe(flips === 0);
        }
        expect(flips).toBeLessThanOrEqual(1);
        cut += flips;
      }),
      RUNS,
    );

    // Proof that webs were there to cut.
    expect(cut).toBeGreaterThan(20);
  });
});

/** A Warrior on the far side who runs up and down, so that he is heard. */
function noise(sim: Sim, id: number): Command[] {
  if (sim.tick >= 90) return [move(id, 0, 0)];
  const z = Math.floor((sim.tick + 10) / 20) % 2 === 0 ? 1 : -1;
  const from = sim.characters[id]?.position ?? expect.fail();
  return [
    { kind: 'aim', character: id, x: from.x, z: from.z + 5 * z },
    { kind: 'move', character: id, x: 0, z, pace: 'run' },
  ];
}

describe('a brain and a web on its way', () => {
  it('goes to it, cuts it, and goes on', () => {
    const player: Start = { stats: WARRIOR, x: 3, facing: 180 };
    const sim = sceneOf([BRAIN({ x: -4, z: 0.6 }), at(player)]);
    const seen: (SimEvent & { tick: number })[] = [];
    let asked = 0;

    for (let tick = 0; tick < 300; tick += 1) {
      step(sim, noise(sim, 1));
      asked += ordersOf(sim).filter(({ kind }) => kind === 'interact').length;
      for (const event of sim.events) seen.push({ ...event, tick: sim.tick });
    }

    expect(asked).toBe(1);
    expect(
      ofDoors(seen).map((event) => [event.kind, 'character' in event && event.character]),
    ).toEqual([['cut', 0]]);
    expect(where(sim, 0).x).toBeGreaterThan(0.5);
  });
});

describe('a fight with a web', () => {
  it('runs the same twice', () => {
    const [one, two] = [scene([HERE]), scene([HERE])];

    run(one, WORK + 1, interact(0));
    run(two, WORK + 1, interact(0));

    expect(hashSim(one)).toBe(hashSim(two));
  });
});

/** A striker a metre before the web with these skills, facing it unless told otherwise. */
const striker = (skills: readonly Skill[], more: Start = {}): Start => ({
  ...HERE,
  skills,
  ...more,
});

/** Long enough for any blow here to have worked, and to be over. */
const BLOW = 200;

/** Uses a skill of the character 0 once, and gives what was told of the webs. */
function swing(sim: Sim, skill: Skill, ...more: Command[]): (SimEvent & { tick: number })[] {
  return ofDoors(run(sim, BLOW, ...more, use(0, skill)));
}

/** A doorway of a web whose box starts at this height. */
const raised = (bottom: number): RoomDoorway => ({
  ...doorway(),
  centre: { x: 0, y: bottom + 1.5, z: 0 },
});

describe('a blow at a web', () => {
  it('fells it at once, on the tick on which it would hit, as loud as the swing', () => {
    const sim = scene([striker([CLEAVE])]);
    const duel = scene([striker([CLEAVE]), { stats: GOBLIN, x: 0.3, facing: 180 }], {
      door: 'none',
    });
    const [hit] = ofKind(run(duel, BLOW, use(0, CLEAVE)), 'hit');

    const events = swing(sim, CLEAVE);

    expect(events).toEqual([
      {
        kind: 'cut',
        character: 0,
        door: 0,
        noise: RULES.senses.noise.fighting,
        at: where(sim, 0),
        tick: hit?.tick,
      },
    ]);
    expect(doorOf(sim, 0)).toEqual({
      shut: false,
      since: hit?.tick,
      web: true,
      burned: false,
      thing: -1,
    });
    // And the way is free.
    run(sim, 90, move(0, 1, 0));
    expect(where(sim, 0).x).toBeGreaterThan(0.5);
  });

  it.each([
    ['of the Warrior’s smash, aimed at it', SMASH, 0, 0],
    ['of a whirlwind, behind its back', WHIRL, 180, 0],
    ['of a goblin’s stab', STAB, 0, 0],
  ])('falls to one %s', (_name, skill, facing, x) => {
    const sim = scene([striker([skill], { facing })]);

    expect(swing(sim, skill, aim(0, x, 0))).toHaveLength(1);
    expect(isShut(sim)).toBe(false);
  });

  it('is silent with a quiet skill', () => {
    const sim = scene([striker([{ ...CLEAVE, quiet: true }])]);

    expect(ofKind(swing(sim, CLEAVE), 'cut').map(({ noise }) => noise)).toEqual([0]);
  });

  it.each([
    ['turned away from it', CLEAVE, { facing: 180 }, undefined],
    ['turned along it', STAB, { facing: 90 }, undefined],
    ['too far from it', CLEAVE, { x: -3 }, undefined],
    ['with a smash aimed behind him', SMASH, { facing: 180 }, { x: -3, z: 0 }],
  ])('stays whole for one %s', (_name, skill, start, at_) => {
    const sim = scene([striker([skill], start)]);

    expect(swing(sim, skill, ...(at_ ? [aim(0, at_.x, at_.z)] : []))).toEqual([]);
    expect(isShut(sim)).toBe(true);
  });

  // Where its sweep crosses the web, and not only where the web is nearest to the striker.
  it.each([
    [
      'of a cleave from beside one end at the other',
      CLEAVE,
      { x: -0.65, z: -0.9 },
      { x: 0, z: 0.9 },
    ],
    ['of a stab from beside one end at the other', STAB, { x: -0.65, z: -0.9 }, { x: 0, z: 0.9 }],
    ['of a cleave swung along it', CLEAVE, { x: -1, z: 0 }, { x: -1, z: 3 }],
    ['of a stab from as far as its edge reaches', STAB, { x: -1.66, z: 0 }, { x: -0.66, z: 1 }],
  ])('falls to a slanting sweep %s', (_name, skill, start, towards) => {
    const sim = scene([striker([skill], start)]);
    run(sim, 60, aim(0, towards.x, towards.z));

    expect(swing(sim, skill)).toHaveLength(1);
  });

  it('stays whole for a slanting blow whose edge ends short of it', () => {
    const sim = scene([striker([STAB], { x: -1.8 })]);
    run(sim, 60, aim(0, -0.8, 1));

    expect(swing(sim, STAB)).toEqual([]);
  });

  it('falls to the middle of a sweep where a post hides its edge', () => {
    const thrust: Skill = { ...CLEAVE, id: 'thrust', aim: { kind: 'cone', reach: 2.2, arc: 60 } };
    // Turned 40 degrees: its near edge, at 10, is behind the post and its far edge misses the web.
    const sim = scene([striker([thrust], { facing: 40 })], {
      boxes: [...WALLS, block(-0.5, -0.42, 0.05, 0.2)],
    });

    expect(swing(sim, thrust)).toHaveLength(1);
  });

  it('stays whole behind a wall, at a slant too', () => {
    const screen = [...WALLS, block(-0.55, -0.45, -1.2, 1.2)];
    const sim = scene([striker([CLEAVE], { facing: 60 })], { boxes: screen });

    expect(swing(sim, CLEAVE)).toEqual([]);
  });

  it('stays whole behind a wall', () => {
    const screen = [...WALLS, block(-0.55, -0.45, -1.2, 1.2)];
    const sim = scene([striker([CLEAVE])], { boxes: screen });

    expect(swing(sim, CLEAVE)).toEqual([]);
    expect(isShut(sim)).toBe(true);
  });

  it('reaches it no further up or down than a blow does', () => {
    const { blowHeight } = RULES.combat;
    const felled = (start: Start, options: Options): number =>
      swing(scene([striker([CLEAVE], start)], options), CLEAVE).length;
    const above = (bottom: number) => felled({}, { doorways: [raised(bottom)] });

    expect([above(blowHeight - 0.1), above(blowHeight + 0.1)]).toEqual([1, 0]);

    // One at the lip of a ledge beside it, over its top, which is 3 m up.
    const ledge = (y: number) => [...WALLS, slab(-2, -0.55, -1, 1, y)];
    const onLedge = (y: number) => felled({ x: -0.75, y }, { boxes: ledge(y) });
    expect([onLedge(3 + blowHeight - 0.1), onLedge(3 + blowHeight + 0.1)]).toEqual([1, 0]);
  });

  it('does not go through the floor of a storey above', () => {
    // As in a dungeon: the doorway ends at 2.65 m, under a floor whose top is at 3.
    const low: RoomDoorway = {
      ...doorway(),
      centre: { x: 0, y: 1.175, z: 0 },
      size: { x: 0.3, y: 2.95, z: 2 },
    };
    const floor = [...WALLS, slab(-2, 2, -1, 1, 3)];
    const sim = scene([striker([CLEAVE], { y: 3 })], { doorways: [low], boxes: floor });

    expect(swing(sim, CLEAVE)).toEqual([]);
  });

  it('stays whole for a skill that harms nobody', () => {
    const spit: Skill = {
      ...CLEAVE,
      id: 'spit',
      damage: 0,
      guardCost: 0,
      harm: 'none',
      gives: [{ effect: 'poison', on: 'hit' }],
    };
    const sim = scene([striker([spit])], { rules: ARCHERY });

    expect(swing(sim, spit)).toEqual([]);
    expect(isShut(sim)).toBe(true);
  });

  it('stays whole for a dodge into it and a torch thrown at it', () => {
    const torch: LightPlacement = {
      source: source(),
      position: { x: 0, y: 0, z: 0 },
      carriedBy: 0,
    };
    const sim = scene([HERE], { lights: [torch] });

    run(sim, 1, aim(0, 0, 0), { kind: 'throw', character: 0 });
    run(sim, 90);
    expect(running(sim).lights[0]?.carriedBy).toBeNull();
    run(sim, 1, move(0, 1, 0), dodge(0));
    run(sim, 90);

    expect(isShut(sim)).toBe(true);
  });

  it('stays whole for a shot, and drops its arrow when a blow fells it', () => {
    const archer: Start = {
      x: -3,
      stats: {
        ...WARRIOR,
        supplies: { ammunition: [{ kind: 'arrow', count: 1, most: 1 }], bandages: 0 },
      },
      skills: [SHOT],
    };
    const sim = scene([striker([CLEAVE], { z: 0.7 }), archer], { rules: ARCHERY });
    const arrow = () => running(sim).arrows[0] ?? expect.fail();
    expect(ofDoors(run(sim, 90, aim(1, 0, 0), use(1, SHOT)))).toEqual([]);
    expect([arrow().state, isShut(sim)]).toEqual(['stuck', true]);

    swing(sim, CLEAVE);

    expect(arrow().state).toBe('lying');
    expect(arrow().position.y).toBeLessThan(0.1);
  });

  it('leaves a shut door as it is', () => {
    const sim = scene([striker([CLEAVE])], { door: 'shut' });

    expect(swing(sim, CLEAVE)).toEqual([]);
    expect(isShut(sim)).toBe(true);
  });

  it('finds nothing to do at a cut one', () => {
    const sim = scene([striker([CLEAVE])]);
    swing(sim, CLEAVE);

    expect(swing(sim, CLEAVE)).toEqual([]);
    expect(isShut(sim)).toBe(false);
  });

  it('hits nobody behind it on the tick that it falls, and from the next one as through a gap', () => {
    const behind = (): Sim =>
      scene([striker([CLEAVE], { x: -0.8 }), { stats: GOBLIN, x: 0.7, facing: 180 }]);
    const events = run(behind(), BLOW, use(0, CLEAVE));
    const [cut] = ofKind(events, 'cut');

    // A blow that is still at work on the next tick finds him.
    expect(ofKind(events, 'hit').map(({ tick }) => tick)).toEqual([(cut?.tick ?? 0) + 1]);

    // One that works on a single tick does not.
    const jab: Skill = { ...CLEAVE, id: 'jab', active: 1 / 60 };
    const sim = scene([striker([jab], { x: -0.8 }), { stats: GOBLIN, x: 0.7, facing: 180 }]);
    const first = run(sim, BLOW, use(0, jab));
    expect([ofKind(first, 'cut').length, ofKind(first, 'hit').length]).toEqual([1, 0]);
    expect(ofKind(run(sim, BLOW, use(0, jab)), 'hit')).toHaveLength(1);
  });

  it('lets one who stands on top of it fall, as a door that a hand opens does', () => {
    const on: Start = { stats: GOBLIN, x: 0, y: 3, facing: 180 };
    const fallen = (events: readonly (SimEvent & { tick: number })[]) => {
      const [opening] = ofDoors(events);
      const since = opening?.tick ?? expect.fail();
      return events.flatMap((event) =>
        event.kind === 'fell' || event.kind === 'landed' ? [[event.kind, event.tick - since]] : [],
      );
    };
    const felled = scene([striker([CLEAVE]), on]);
    const opened = scene([HERE, on], { door: 'shut' });

    const byBlow = fallen(run(felled, BLOW, use(0, CLEAVE)));
    const byHand = fallen(run(opened, BLOW, interact(0)));

    expect(byHand.map(([kind]) => kind)).toEqual(['fell', 'landed']);
    expect(byBlow).toEqual(byHand);
    expect(where(felled, 1).y).toBe(0);
  });

  it('lets a torch that lies on top of it come down', () => {
    const torch: LightPlacement = {
      source: source(),
      position: { x: 0, y: 0, z: 0 },
      carriedBy: 1,
    };
    const ledge = [...WALLS, slab(2, 6, -1, 1, 6)];
    const sim = scene([striker([CLEAVE]), { x: 3, y: 6, facing: 180 }], {
      lights: [torch],
      boxes: ledge,
    });
    run(sim, 90, aim(1, 0, 0), { kind: 'throw', character: 1 });
    expect(running(sim).lights[0]?.position.y).toBeCloseTo(3.3, 9);

    swing(sim, CLEAVE);

    expect(running(sim).lights[0]?.position.y).toBeCloseTo(0.3, 9);
  });

  it('that fells two on one tick tells of the lower place first', () => {
    const before = (x: number): RoomDoorway => ({ ...doorway(), centre: { x, y: 1.5, z: 0 } });
    const sim = scene([{ skills: [WHIRL] }], {
      doorways: [before(1), before(-1)],
      boxes: [WALLS[0] ?? expect.fail()],
    });

    expect(ofKind(swing(sim, WHIRL), 'cut').map(({ door }) => door)).toEqual([0, 1]);
  });
});

describe('the places of a web that a blow reaches', () => {
  const sim = scene([HERE]);
  const [striking = expect.fail()] = running(sim).characters;
  /** Every millimetre of the width of the face on the west side, which is 1 cm off the box. */
  const FACE = Array.from({ length: 2001 }, (_, at) => -1 + at / 1000);

  it('are found wherever an area takes in any of its face, and nowhere else', async () => {
    let felled = 0;
    await fc.assert(
      fc.property(
        fc.record({
          x: between(-2.8, -0.6),
          z: between(-2.5, 2.5),
          degrees: between(0, 360),
          reach: between(0.3, 2.6),
          arc: between(5, 360),
        }),
        ({ x, z, degrees, reach, arc }) => {
          const way = (degrees * Math.PI) / 180;
          const position = { x, y: 0, z };
          const area = areaOf(
            {
              position,
              facing: { x: Math.cos(way), z: Math.sin(way) },
              intent: { aiming: false, aim: { x: 0, z: 0 } },
            },
            { ...CLEAVE, aim: { kind: 'cone', reach, arc } },
          );
          const out: number[] = [];
          websReached(running(sim), RULES, { ...striking, position }, area, out);
          const taken = (slack: number) => FACE.some((at) => overlaps(area, -0.16, at, slack));

          if (taken(0)) expect(out).toEqual([0]);
          if (out.length > 0) expect(taken(0.001)).toBe(true);
          felled += out.length;
        },
      ),
      { ...RUNS, numRuns: 2000 },
    );

    expect(felled).toBeGreaterThan(200);
  });
});

describe('two who strike a web on one tick', () => {
  const CAST: readonly Start[] = [striker([CLEAVE]), { ...THERE, skills: [CLEAVE] }];

  /** Plays the two listed this way, and gives what is left of the run, by who is who. */
  function told(listed: readonly number[]) {
    const sim = scene(listed.map((who) => CAST[who] ?? expect.fail()));
    const events = run(sim, BLOW, use(0, CLEAVE), use(1, CLEAVE));
    const { shut, since, known } = running(sim).doors ?? expect.fail();
    return {
      // Those of one tick come in the order of the list, so they are compared in another.
      events: events
        .map((event) =>
          JSON.stringify(
            'character' in event ? { ...event, character: listed[event.character] } : event,
          ),
        )
        .sort(),
      doors: [shut, since],
      each: [0, 1].map((who) => {
        const id = listed.indexOf(who);
        return [where(sim, id), describeCombat(sim, id).action, known[id]];
      }),
    };
  }

  it('fell it once, and who is listed first decides nothing', () => {
    const one = told([0, 1]);

    const cuts = one.events.filter((event) => event.includes('"kind":"cut"'));
    expect(cuts).toEqual([expect.stringContaining('"character":0,')]);
    expect(told([1, 0])).toEqual(one);
  });
});
