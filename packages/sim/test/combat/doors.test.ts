// A hand that opens and shuts a door, and what keeps one from shutting (slice 15c of
// docs/milestones/m4-doors.md).
import type { RoomDoorway } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  awareness,
  type Box,
  type CharacterSpawn,
  type Command,
  createSim,
  describeCombat,
  doorOf,
  handleOf,
  handOf,
  type LightPlacement,
  type Sim,
  type SimEvent,
  step,
  workOf,
} from '../../src';
import { stagger } from '../../src/combat/actions';
import { beginFall } from '../../src/combat/fall';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { source } from '../fixtures';
import { rulesWith, SHOT } from '../projectiles/fixtures';
import { block, slab } from '../walks';
import {
  dodge,
  GOBLIN,
  guard,
  move,
  ofKind,
  placed,
  type Placed,
  play,
  RULES,
  run,
  WARRIOR,
} from './fixtures';

/** The ticks of a work at a door, by `RULES`. */
const WORK = 30;

/** A hall 12 by 8 m, cut in two along x = 0 by a wall with a gap from z = -1 to 1. */
const FLOOR = slab(-6.3, 6.3, -4.3, 4.3, 0);
const WALLS: Box[] = [
  FLOOR,
  block(-6.3, -6, -4.3, 4.3),
  block(6, 6.3, -4.3, 4.3),
  block(-6.3, 6.3, -4.3, -4),
  block(-6.3, 6.3, 4, 4.3),
  block(-0.15, 0.15, -4.05, -0.95),
  block(-0.15, 0.15, 0.95, 4.05),
];

const doorway = (door: RoomDoorway['door'] = 'shut'): RoomDoorway => ({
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

/** A Warrior a metre before the doorway, facing it. */
const HERE: Start = { x: -1 };
/** Another on the far side. */
const THERE: Start = { x: 1, facing: 180 };

interface Options {
  readonly door?: RoomDoorway['door'];
  readonly lights?: LightPlacement[];
  readonly boxes?: readonly Box[];
  readonly rules?: typeof RULES;
  /** Left out, the one doorway of the hall. */
  readonly doorways?: readonly RoomDoorway[];
}

function scene(characters: readonly Start[], options: Options = {}): Sim {
  const { door = 'shut', lights = [], boxes = WALLS, rules = RULES } = options;
  const { doorways = [doorway(door)] } = options;
  return createSim({
    seed: 1,
    world: new FakeWorld(boxes),
    boxes,
    lights,
    rules,
    characters: characters.map(at),
    doorways,
  });
}

const interact = (character: number): Command => ({ kind: 'interact', character });
const stand = (character: number): Command => move(character, 0, 0);
const isShut = (sim: Sim): boolean | undefined => doorOf(sim, 0)?.shut;
const where = (sim: Sim, id: number) => ({ ...(sim.characters[id]?.position ?? expect.fail()) });
const running = (sim: Sim): RunningSim => sim as RunningSim;
const action = (sim: Sim, id = 0): string => describeCombat(sim, id).action;

/**
 * Lets one who was put in the air fall to the floor, as a move over an edge would. A body that
 * stands does not fall by itself.
 */
function drop(sim: Sim, id: number): void {
  const character = running(sim).characters[id] ?? expect.fail();
  beginFall(running(sim), character, RULES, 0);
}

/** What was told of the door and of refusals, each with its tick. */
const told = (events: readonly (SimEvent & { tick: number })[]) =>
  events.flatMap((event): (string | number)[][] => {
    if (event.kind === 'opened' || event.kind === 'shut') {
      return [[event.tick, event.kind, event.character]];
    }
    return event.kind === 'refused' ? [[event.tick, event.reason, event.character]] : [];
  });

/** A torch that nobody carries, at this place. */
const lying = (x: number, z: number): LightPlacement => ({
  source: source(),
  position: { x, y: 0.3, z },
});

const carried = (carriedBy: number): LightPlacement => ({
  source: source(),
  position: { x: 0, y: 0, z: 0 },
  carriedBy,
});

/** The hall with a floor 6 m up beyond the doorway, over the tops of the walls. */
const LEDGE: Box[] = [...WALLS, slab(2, 6, -1, 1, 6)];
const UP_THERE: Start = { x: 3, y: 6, facing: 180 };
const throwAt = (character: number, x: number, z: number): Command[] => [
  { kind: 'aim', character, x, z },
  { kind: 'throw', character },
];

/** An arrow of the run, put where a test wants it. */
function arrowAt(sim: Sim, state: 'lying' | 'stuck', x: number, y: number, z: number): void {
  const arrow = running(sim).arrows[0] ?? expect.fail();
  arrow.state = state;
  arrow.owner = -1;
  Object.assign(arrow.position, { x, y, z });
}

/** A Warrior with an arrow, for a test that wants one lying about. */
const QUIVERED: Start = {
  stats: {
    ...WARRIOR,
    supplies: { ammunition: [{ kind: 'arrow', count: 1, most: 1 }], bandages: 0 },
  },
  skills: [SHOT],
};
const ARCHERY = rulesWith();

describe('a hand', () => {
  it('opens a shut door and shuts an open one, after the seconds of the rules', () => {
    const sim = scene([HERE]);
    expect(handOf(sim, 0)).toEqual({ work: 'open', thing: 0 });

    const opening = run(sim, WORK + 1, interact(0));

    expect(told(opening)).toEqual([[WORK + 1, 'opened', 0]]);
    expect(ofKind(opening, 'opened')).toEqual([
      { kind: 'opened', character: 0, door: 0, noise: 6, at: where(sim, 0), tick: WORK + 1 },
    ]);
    expect(doorOf(sim, 0)).toEqual({
      shut: false,
      since: WORK + 1,
      web: false,
      burned: false,
      thing: -1,
    });
    expect(action(sim)).toBe('free');

    step(sim);
    expect(handOf(sim, 0)).toEqual({ work: 'shut', thing: 0 });
    expect(told(run(sim, WORK + 1, interact(0)))).toEqual([[2 * WORK + 3, 'shut', 0]]);
    expect(isShut(sim)).toBe(true);
  });

  it('says what it is at while it works, for the picture', () => {
    const sim = scene([HERE]);
    expect(workOf(sim, 0)).toBe('none');

    run(sim, 1, interact(0));
    expect(workOf(sim, 0)).toBe('open');
    run(sim, WORK - 1);
    expect(workOf(sim, 0)).toBe('open');
    run(sim, 1);
    expect(workOf(sim, 0)).toBe('none');

    run(sim, 2, interact(0));
    expect(workOf(sim, 0)).toBe('shut');
  });

  it('opens a door before anyone moves on that tick', () => {
    const sim = scene([HERE, { stats: GOBLIN, x: 1, facing: 180 }]);
    const push = move(1, -1, 0);

    run(sim, WORK, interact(0), push);
    const against = where(sim, 1).x;
    expect(against).toBeCloseTo(0.15 + GOBLIN.radius + 0.01, 9);

    expect(ofKind(run(sim, 1), 'opened')).toHaveLength(1);
    expect(where(sim, 1).x).toBeLessThan(against - 0.01);
  });

  it('is heard as far as the rules say while the work lasts', () => {
    const rules = {
      ...RULES,
      combat: { ...RULES.combat, door: { ...RULES.combat.door, noise: 9 } },
    };
    const sim = scene([HERE], { rules });
    const heard: number[] = [];

    run(sim, 1, interact(0));
    for (let tick = 1; tick <= WORK + 1; tick += 1) {
      heard.push(sim.characters[0]?.noise ?? -1);
      step(sim);
    }

    expect(heard.slice(0, WORK)).toEqual(Array<number>(WORK).fill(9));
    // On the tick on which it is done the noise is gone, as with every work of the hand.
    expect(heard.at(-1)).toBe(0);
  });

  it.each<[string, (sim: Sim) => void]>([
    [
      'walking off',
      (sim) => {
        step(sim, [move(0, -1, 0)]);
      },
    ],
    [
      'a raised guard',
      (sim) => {
        step(sim, [guard(0)]);
      },
    ],
    [
      'a dodge',
      (sim) => {
        step(sim, [move(0, -1, 0), dodge(0)]);
      },
    ],
    [
      'a stagger',
      (sim) => {
        const character = running(sim).characters[0] ?? expect.fail();
        stagger(running(sim), character, RULES, 20, null);
      },
    ],
  ])('leaves the door as it was after %s', (_what, breaksOff) => {
    for (const door of ['shut', 'open'] as const) {
      const sim = scene([HERE], { door });
      run(sim, 10, interact(0));
      expect(action(sim)).toBe('interact');

      breaksOff(sim);
      expect(told(run(sim, 2 * WORK, stand(0), guard(0, false)))).toEqual([]);

      expect(doorOf(sim, 0)).toEqual({
        shut: door === 'shut',
        since: -1000,
        web: false,
        burned: false,
        thing: -1,
      });
    }
  });

  it('begins no work at a door in the air', () => {
    const sim = scene([{ x: -1, y: 3 }]);
    drop(sim, 0);

    run(sim, 1, interact(0));

    expect(action(sim)).toBe('fall');
    expect(workOf(sim, 0)).toBe('none');
  });

  it('finds nothing at a doorway without a door', () => {
    const sim = scene([HERE], { door: 'none' });

    expect(handOf(sim, 0).work).toBe('none');
    expect(told(run(sim, 1, interact(0)))).toEqual([[1, 'nothing', 0]]);
  });

  it('begins nothing at a door on the tick on which it changed', () => {
    const sim = scene([HERE, THERE]);
    run(sim, WORK, interact(0));

    const events = run(sim, 1, interact(1));

    // Who pressed to open it does not shut it instead, and is not told that there is nothing here.
    expect(told(events)).toEqual([[WORK + 1, 'opened', 0]]);
    expect(action(sim, 1)).toBe('free');
    expect(handOf(sim, 1).work).toBe('none');
    step(sim);
    expect(handOf(sim, 1).work).toBe('shut');
    expect(told(run(sim, WORK + 1, interact(1)))).toEqual([[2 * WORK + 3, 'shut', 1]]);
  });

  it('spends without a word a press that comes due as the door changes', () => {
    const sim = scene([HERE, THERE, { x: -4, z: 2 }]);

    const events = play(sim, 3 * WORK, {
      1: [interact(0)],
      // Again while he works: it waits until his hand is free, on the tick on which the door opens.
      [WORK - 5]: [interact(0)],
      // One far from the door on that tick still hears that there is nothing.
      [WORK + 1]: [interact(2)],
    });

    expect(told(events)).toEqual([
      [WORK + 1, 'opened', 0],
      [WORK + 1, 'nothing', 2],
    ]);
    expect(action(sim)).toBe('free');
    expect(isShut(sim)).toBe(false);
  });

  it('leaves a door open that a second hand set out to open too', () => {
    const sim = scene([HERE, THERE]);

    const events = play(sim, 3 * WORK, { 1: [interact(0)], 11: [interact(1)] });

    expect(told(events)).toEqual([[WORK + 1, 'opened', 0]]);
    expect(isShut(sim)).toBe(false);
  });

  it('opens nothing whose handle is no longer near when it is done', () => {
    const sim = scene([HERE]);
    run(sim, 10, interact(0));

    // No move takes a body along while its hand is at work, so the test puts it elsewhere.
    Object.assign((running(sim).characters[0] ?? expect.fail()).position, { x: -3 });

    expect(told(run(sim, WORK))).toEqual([]);
    expect(isShut(sim)).toBe(true);
  });

  it('opens nothing whose handle is out of sight when it is done', () => {
    // A second door between him and the handle of the first, which another shuts meanwhile.
    const second: RoomDoorway = {
      centre: { x: -0.6, y: 1.5, z: 0 },
      size: { x: 0.1, y: 3, z: 2 },
      between: [0, 1],
      door: 'open',
    };
    const sim = scene([{ x: -1.2 }, { x: -1.2, z: 0.9, facing: 300 }], {
      doorways: [doorway(), second],
    });

    const events = play(sim, 3 * WORK, {
      1: [{ kind: 'aim', character: 1, x: -0.66, z: 0 }, interact(1)],
      5: [{ kind: 'aim', character: 0, x: -0.16, z: 0 }, interact(0)],
    });

    expect(told(events)).toEqual([[WORK + 1, 'shut', 1]]);
    expect(isShut(sim)).toBe(true);
  });

  it('finds a door whose box is not by where he stands, only within his reach', () => {
    // Two doorways far apart, so that the grid of the doors has many cells.
    const at = (x: number): RoomDoorway => ({ ...doorway(), centre: { x, y: 1.5, z: 0 } });
    const sim = scene([{ x: 1.6 }], { doorways: [at(2.6), at(-5)] });

    expect(handOf(sim, 0)).toEqual({ work: 'open', thing: 0 });
  });

  it('of a character that a brain commands finds no work at an open door', () => {
    const goblin: Start = { stats: GOBLIN, x: -1, control: 'brain' };
    const sim = scene([goblin], { door: 'open' });

    expect(handOf(sim, 0).work).toBe('none');
    expect(told(run(sim, 1, interact(0)))).toEqual([[1, 'nothing', 0]]);
    expect(handOf(scene([goblin]), 0).work).toBe('open');
  });

  it('takes what is nearest to its aim, door or arrow or light', () => {
    const lights: LightPlacement[] = [{ source: source(), position: { x: -0.4, y: 1.5, z: -0.7 } }];
    const sim = scene([{ ...QUIVERED, x: -1 }], { lights, rules: ARCHERY });
    arrowAt(sim, 'lying', -0.4, 0.02, 0.7);
    const aimed = (x: number, z: number) => {
      step(sim, [{ kind: 'aim', character: 0, x, z }]);
      return handOf(sim, 0).work;
    };

    expect(aimed(-0.2, 0)).toBe('open');
    expect(aimed(-0.4, 0.7)).toBe('arrow');
    expect(aimed(-0.4, -0.7)).toBe('quench');
  });

  it('lets one who stands on a door fall as it opens, though it does not move', () => {
    const sim = scene([HERE, { x: 0, y: 3 }]);
    run(sim, WORK);
    expect(where(sim, 1).y).toBe(3);

    const events = run(sim, WORK + 1, interact(0));

    expect(ofKind(events, 'fell')).toEqual([
      expect.objectContaining({ character: 1, tick: 2 * WORK + 1 }),
    ]);
    run(sim, 60);
    expect(where(sim, 1)).toEqual({ x: 0, y: 0, z: 0 });
    expect(describeCombat(sim, 1).health).toBeLessThan(WARRIOR.health);
  });

  it('leaves one who hangs on a rim elsewhere where he is as it opens', () => {
    const boxes: Box[] = [
      slab(-6.3, 4.5, -4.3, 4.3, 0),
      slab(4.5, 6.3, -4.3, 4.3, -3),
      ...WALLS.slice(1),
    ];
    // Its middle is over the drop, and its body still reaches the floor.
    const sim = scene([HERE, { x: 4.7, z: 2 }], { boxes });

    const events = run(sim, 2 * WORK, interact(0));

    expect(ofKind(events, 'opened')).toHaveLength(1);
    expect(ofKind(events, 'fell')).toEqual([]);
    expect(where(sim, 1)).toEqual({ x: 4.7, y: 0, z: 2 });
  });

  it('lets the dead on a door fall with it too', () => {
    const sim = scene([HERE, { x: 0, y: 3 }]);
    (running(sim).combat[1] ?? expect.fail()).health = 0;

    run(sim, WORK + 60, interact(0));

    expect(sim.characters[1]?.dead).toBe(true);
    expect(where(sim, 1).y).toBe(0);
  });

  it('lets one who was falling onto a door fall on, when it opens under him', () => {
    const sim = scene([HERE, { x: 0, y: 9 }]);
    run(sim, 1, interact(0));
    const faller = running(sim).characters[1] ?? expect.fail();
    beginFall(running(sim), faller, RULES, 3);

    const events = run(sim, 90);

    expect(ofKind(events, 'opened')).toHaveLength(1);
    expect(ofKind(events, 'fell')).toEqual([]);
    expect(ofKind(events, 'landed')).toEqual([expect.objectContaining({ character: 1 })]);
    expect(where(sim, 1).y).toBe(0);
    // It fell 9 m: the harm is counted from where it began.
    expect(describeCombat(sim, 1).health).toBe(0);
  });
});

describe('two doors that open on one tick', () => {
  it('both open, although the one takes the floor from the hand at the other', () => {
    const tall: RoomDoorway = {
      centre: { x: 0.9, y: 3, z: 0 },
      size: { x: 0.3, y: 6, z: 2 },
      between: [0, 1],
      door: 'shut',
    };
    const sim = createSim({
      seed: 1,
      world: new FakeWorld([FLOOR]),
      lights: [],
      rules: RULES,
      characters: [at(HERE), at({ x: 0, y: 3 })],
      doorways: [doorway(), tall],
    });
    step(sim, [{ kind: 'aim', character: 1, x: 0.74, z: 0 }]);
    expect(handOf(sim, 1)).toEqual({ work: 'open', thing: 1 });

    const events = run(sim, WORK + 1, interact(0), interact(1));

    expect(ofKind(events, 'opened').map(({ door }) => door)).toEqual([0, 1]);
    expect(ofKind(events, 'fell').map(({ character }) => character)).toEqual([1]);
  });
});

describe('the handle of a door', () => {
  const handle = { x: 0, y: 0, z: 0 };

  it('is on the side of the worker, 1 cm off the door, at the height of its eyes', () => {
    handleOf(doorway(), { x: -2, y: 0, z: 0.7 }, 1.6, handle);
    expect(handle).toEqual({ x: -0.16, y: 1.6, z: 0 });
    handleOf(doorway(), { x: 0.3, y: 0, z: -3 }, 1.2, handle);
    expect(handle).toEqual({ x: 0.16, y: 1.2, z: 0 });
  });

  it('lies on the thin side of a door that runs along x', () => {
    const along = { centre: { x: 3, y: 1.5, z: 2 }, size: { x: 2, y: 3, z: 0.3 } };

    handleOf(along, { x: -5, y: 0, z: 0 }, 1.6, handle);

    expect(handle).toEqual({ x: 3, y: 1.6, z: 2 - 0.16 });
  });

  it('is held within the height of the door', () => {
    handleOf(doorway(), { x: -1, y: 3, z: 0 }, 1.6, handle);
    expect(handle.y).toBe(3);
    handleOf(doorway(), { x: -1, y: -4, z: 0 }, 1.6, handle);
    expect(handle.y).toBe(0);
  });
});

describe('what is in the way of a door that shuts', () => {
  /** A press that is blocked at once: the door stays open and the hand begins nothing. */
  const blocked = (sim: Sim): void => {
    expect(told(run(sim, 1, interact(0)))).toEqual([[sim.tick, 'blocked', 0]]);
    expect(action(sim)).toBe('free');
    expect(isShut(sim)).toBe(false);
  };

  const shuts = (sim: Sim): void => {
    expect(told(run(sim, WORK + 1, interact(0)))).toEqual([[sim.tick, 'shut', 0]]);
    expect(isShut(sim)).toBe(true);
  };

  it('is one who stands in it, asked when the hand begins', () => {
    blocked(scene([HERE, { stats: GOBLIN, x: 0, z: 0.5 }], { door: 'open' }));
  });

  it('is one who steps in meanwhile, asked again when the hand is done', () => {
    const sim = scene([HERE, { stats: GOBLIN, x: 1, facing: 180 }], { door: 'open' });

    const events = run(sim, WORK + 1, interact(0), move(1, -1, 0));

    expect(told(events)).toEqual([[WORK + 1, 'blocked', 0]]);
    expect(ofKind(events, 'refused')).toEqual([
      expect.objectContaining({ skill: 'interact', at: where(sim, 0) }),
    ]);
    expect(isShut(sim)).toBe(false);
    expect(action(sim)).toBe('free');
  });

  it('is not one who only touches the side of its frame', () => {
    shuts(scene([HERE, { stats: GOBLIN, x: 0.15 + GOBLIN.radius + 0.01 }], { door: 'open' }));
  });

  it('is one who hangs on a rim in it', () => {
    // The floor ends at x = 0.3, and a body with its middle past that hangs on the rim.
    const rim: Box[] = [
      slab(-6.3, 0.3, -4.3, 4.3, 0),
      slab(0.3, 6.3, -4.3, 4.3, -3),
      ...WALLS.slice(1),
    ];
    const sim = scene([HERE, { x: 0.5 }], { door: 'open', boxes: rim });
    step(sim);
    expect(where(sim, 1)).toEqual({ x: 0.5, y: 0, z: 0 });

    blocked(sim);
  });

  it('is each of two who overlap in it after a fall, and then the one that is left', () => {
    const sim = scene([HERE, { x: 0, z: 0.2 }, { x: 0, y: 6, z: 0 }], { door: 'open' });
    drop(sim, 2);
    run(sim, 90);
    expect([where(sim, 1).y, where(sim, 2).y]).toEqual([0, 0]);

    blocked(sim);
    // One of the two goes, and the other still holds it.
    run(sim, 40, move(1, 1, 0));
    run(sim, 1, stand(1));
    expect(where(sim, 1).x).toBeGreaterThan(0.6);
    blocked(sim);
  });

  it('is one who falls into it, by where it will land and not only by where it is', () => {
    const sim = scene([HERE, { x: 0, y: 6 }], { door: 'open' });

    // It begins to fall after the hand has begun.
    const begun = run(sim, 1, interact(0));
    drop(sim, 1);
    const events = [...begun, ...run(sim, WORK)];

    expect(where(sim, 1).y).toBeGreaterThan(3);
    expect(told(events)).toEqual([[WORK + 1, 'blocked', 0]]);
    // While it falls a press is blocked at once, and once it has landed too.
    blocked(sim);
    run(sim, 60);
    expect(where(sim, 1)).toEqual({ x: 0, y: 0, z: 0 });
    blocked(sim);
  });

  it('is not one who will land beside it', () => {
    const sim = scene([HERE, { x: 1, y: 6 }], { door: 'open' });
    drop(sim, 1);

    shuts(sim);
  });

  it('is one who falls past it, with all the way that he has still to go down', () => {
    // A door a floor up, over a floor to which the faller comes down.
    const high: RoomDoorway = {
      ...doorway('open'),
      centre: { x: 0, y: 4.5, z: 0 },
    };
    const sim = scene(
      [
        { x: -1, y: 3 },
        { x: 0, y: 9 },
      ],
      {
        boxes: [FLOOR, slab(-6.3, -0.6, -4.3, 4.3, 3)],
        doorways: [high],
      },
    );
    drop(sim, 1);

    blocked(sim);
  });

  it('is a torch that only falls through it, having flown over it', () => {
    const sim = scene([HERE, UP_THERE], { door: 'open', lights: [carried(1)], boxes: LEDGE });
    run(sim, 1, ...throwAt(1, 0, 0));
    const { thrown } = running(sim).lights[0] ?? expect.fail();
    expect(thrown?.stop.y).toBeGreaterThan(3);
    expect(thrown?.to.y).toBeLessThan(3);

    blocked(sim);
  });

  it('is a torch that lies in it', () => {
    blocked(scene([HERE], { door: 'open', lights: [lying(0, 0.5)] }));
    shuts(scene([HERE], { door: 'open', lights: [lying(0.2, 0.5)] }));
  });

  it('is a torch that flies through it', () => {
    const sim = scene(
      [
        { x: -1, z: 0.6 },
        { x: 2, facing: 180 },
      ],
      {
        door: 'open',
        lights: [carried(1)],
      },
    );
    run(sim, 1, interact(0), { kind: 'aim', character: 1, x: -3, z: 0 });
    run(sim, 9);

    const events = run(sim, WORK - 9, { kind: 'throw', character: 1 });

    expect(running(sim).lights[0]?.thrown).not.toBeNull();
    expect(told(events)).toEqual([[WORK + 1, 'blocked', 0]]);
  });

  it('is the torch of one who died in the air over it, for it comes down there', () => {
    const sim = scene([HERE, { x: 0, y: 6 }], { door: 'open', lights: [carried(1)] });
    drop(sim, 1);
    step(sim);
    (running(sim).combat[1] ?? expect.fail()).health = 0;
    step(sim);
    expect(sim.characters[1]?.dead).toBe(true);

    blocked(sim);
  });

  it('leaves an arrow that sticks in its frame where it is, as it shuts', () => {
    const sim = scene([{ ...QUIVERED, x: -1 }], { door: 'open', rules: ARCHERY });
    arrowAt(sim, 'stuck', -0.16, 1.5, 0.98);
    step(sim, [{ kind: 'aim', character: 0, x: -0.16, z: 0 }]);

    shuts(sim);

    expect(running(sim).arrows[0]?.state).toBe('stuck');
    expect(running(sim).arrows[0]?.position).toEqual({ x: -0.16, y: 1.5, z: 0.98 });
  });

  it('is not the dead, nor an arrow on the floor', () => {
    const sim = scene(
      [
        { ...QUIVERED, x: -1 },
        { stats: GOBLIN, x: 0, z: 0.5 },
      ],
      {
        door: 'open',
        rules: ARCHERY,
      },
    );
    arrowAt(sim, 'lying', 0, 0.02, -0.5);
    (running(sim).combat[1] ?? expect.fail()).health = 0;
    step(sim);
    expect(sim.characters[1]?.dead).toBe(true);
    // The hand is to take the door and not the arrow.
    step(sim, [{ kind: 'aim', character: 0, x: -0.3, z: 0 }]);

    shuts(sim);
  });
});

describe('one who dodges off a ledge into an open doorway', () => {
  it('keeps the door from shutting while he falls and once he stands there', () => {
    const ledge = [...WALLS, block(-3, -0.15, -0.95, 0, 4)];
    const sim = scene(
      [
        { x: 1, facing: 180 },
        { x: -0.8, y: 4, z: -0.5 },
      ],
      {
        door: 'open',
        boxes: ledge,
      },
    );
    run(sim, 1, move(1, 1, 0), dodge(1));
    run(sim, 10, move(1, 0, 0));
    expect(action(sim, 1)).toBe('fall');

    expect(told(run(sim, 1, interact(0)))).toEqual([[sim.tick, 'blocked', 0]]);
    run(sim, 90);
    expect(where(sim, 1).y).toBe(0);
    expect(told(run(sim, 1, interact(0)))).toEqual([[sim.tick, 'blocked', 0]]);
  });
});

describe('a torch that is thrown at a shut door', () => {
  it('lands where the throw said, although the door opens meanwhile', () => {
    const sim = scene([HERE, { x: 3, facing: 180 }], { lights: [carried(1)] });
    run(sim, 4, interact(0), { kind: 'aim', character: 1, x: -3, z: 0 });
    step(sim, [{ kind: 'throw', character: 1 }]);
    const to = { ...(running(sim).lights[0]?.thrown?.to ?? expect.fail()) };
    expect(to.x).toBeGreaterThan(0.15);

    const events = run(sim, 60);

    expect(ofKind(events, 'opened')).toHaveLength(1);
    expect(running(sim).lights[0]?.thrown).toBeNull();
    expect(running(sim).lights[0]?.position).toEqual(to);
  });
});

describe('a torch on the top of a door', () => {
  const torchIn = (sim: Sim) => running(sim).lights[0] ?? expect.fail();
  /** One who opens, one up on the ledge who throws, and more if a test wants them. */
  const above = (more: readonly Start[] = [], options: Options = {}): Sim =>
    scene([HERE, UP_THERE, ...more], { lights: [carried(1)], boxes: LEDGE, ...options });

  /** Where the torch of `above` comes down when it is thrown at (0, 0). */
  const liesAt = (sim: Sim, y: number): void => {
    const { position, thrown } = torchIn(sim);
    expect(thrown).toBeNull();
    expect(position.x).toBeCloseTo(0, 9);
    expect(position.y).toBeCloseTo(y, 9);
    expect(position.z).toBeCloseTo(0, 9);
  };

  it('comes down on what is under it as the door opens, and lands', () => {
    const sim = above();
    run(sim, 60, ...throwAt(1, 0, 0));
    liesAt(sim, 3.3);
    const landed = torchIn(sim).landedAt;

    run(sim, WORK + 1, interact(0));

    liesAt(sim, 0.3);
    expect(torchIn(sim).landedAt).toBe(sim.tick);
    expect(torchIn(sim).landedAt).toBeGreaterThan(landed);
  });

  it('is heard where it comes to lie', () => {
    // A goblin beyond the doorway that looks away from it, and from the one who threw.
    const sim = above([{ stats: GOBLIN, x: -4, z: 2, facing: 180 }]);
    run(sim, 90, ...throwAt(1, 0, 0));

    run(sim, WORK + 1, interact(0));

    const { heard, seen, sense, place } = awareness(sim, 2, 1);
    expect([heard, seen, sense]).toEqual([true, false, 'hearing']);
    expect(place.y).toBeCloseTo(0.3, 9);
  });

  it('comes down at the end of its way when the door opened while it was in the air', () => {
    const sim = above();
    run(sim, 9, interact(0));
    run(sim, 30, ...throwAt(1, 0, 0));
    expect(isShut(sim)).toBe(false);
    expect(torchIn(sim).thrown?.to.y).toBeCloseTo(3.3, 9);

    run(sim, 30);

    liesAt(sim, 0.3);
    expect(torchIn(sim).landedAt).toBeGreaterThan(WORK + 1);
  });

  it('lands on top when the door has shut again before it gets there', () => {
    const rules = {
      ...RULES,
      combat: { ...RULES.combat, door: { ...RULES.combat.door, seconds: 0.1 } },
    };
    const sim = above([], { rules });

    const events = play(sim, 90, { 1: throwAt(1, 0, 0), 2: [interact(0)], 10: [interact(0)] });

    expect(told(events).map(([, what]) => what)).toEqual(['opened', 'shut']);
    liesAt(sim, 3.3);
  });

  it('leaves every light where it is that something still holds, or that nobody let go', () => {
    const wall: LightPlacement[] = [
      carried(1),
      { source: source(), position: { x: 0, y: 3.5, z: 0 } },
      { source: source(), position: { x: -4, y: 2, z: 3 } },
    ];
    const sim = above([], { lights: wall });
    // It comes to lie on the floor, short of the doorway.
    run(sim, 60, ...throwAt(1, 1, -2));
    const before = running(sim).lights.map(({ position, landedAt }) => ({ ...position, landedAt }));

    run(sim, WORK + 1, interact(0));

    expect(isShut(sim)).toBe(false);
    expect(
      running(sim).lights.map(({ position, landedAt }) => ({ ...position, landedAt })),
    ).toEqual(before);
  });
});

describe('a fight with a door that a hand works', () => {
  it('runs the same twice', () => {
    const script = { 1: [interact(0)], [WORK + 3]: [interact(0)] };
    const [one, two] = [scene([HERE]), scene([HERE])];

    expect(told(play(one, 90, script))).toEqual(told(play(two, 90, script)));
    expect(isShut(one)).toBe(true);
  });
});
