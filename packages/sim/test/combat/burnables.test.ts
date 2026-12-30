// Things that burn (docs/design/light.md#things-that-burn): a hand with a lit torch sets one alight,
// it burns for as long as its kind says, and it stands there burnt.
import type { Burnable } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  type BurnablePlacement,
  burnableOf,
  type CharacterSpawn,
  type Command,
  createRecorder,
  createSim,
  handOf,
  hashSim,
  type LightPlacement,
  lightLevelAt,
  replay,
  type Setup,
  type Sim,
  type SimEvent,
  step,
  workOf,
} from '../../src';
import type { RunningSim, SimRules } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box } from '../../src/world-query';
import { effect } from '../effects/fixtures';
import { flickering, RUNS, source } from '../fixtures';
import { hashByBytes } from '../reference/hash-by-bytes';
import { slab } from '../walks';
import {
  aim,
  GOBLIN,
  health,
  move,
  ofKind,
  placed,
  type Placed,
  RULES,
  run,
  WARRIOR,
} from './fixtures';

/** The ticks of setting one alight, by the kind below. */
const KINDLE = 60;
/** And of its burning. */
const LASTS = 120;
/** The tick on which one is alight that was pressed for on the first. */
const CAUGHT = KINDLE + 1;
/** The tick on which it is burnt. */
const BURNT = CAUGHT + LASTS;
/** How high the thing is, and its flame over its foot. */
const HEIGHT = 1;
const FLAME = 1.6;

const BARREL: Burnable = {
  id: 'barrel',
  name: 'barrel',
  piece: 'keg',
  kindle: { seconds: 1, noise: 4 },
  lasts: 2,
  light: { source: 'barrel-fire', above: 0.6 },
};

const FIRE = source({
  id: 'barrel-fire',
  brightness: 0.8,
  reach: 8,
  putOut: null,
  kindle: null,
  burns: { radius: 0.9, effect: 'scorched' },
});

const SCORCHING: SimRules = {
  ...RULES,
  effects: { scorched: effect('scorched', { harm: { health: 5, every: 0.5 }, lasts: 0.5 }) },
};

const barrel = (x: number, z = 0, y = 0): BurnablePlacement => ({
  kind: BARREL,
  source: FIRE,
  position: { x, y, z },
  height: HEIGHT,
});

/** The solid thing that stands where a placement is. */
const boxOf = ({ position: { x, y, z } }: BurnablePlacement): Box => ({
  centre: { x, y: y + HEIGHT / 2, z },
  size: { x: 0.7, y: HEIGHT, z: 0.7 },
});

const FLOOR = slab(-20, 20, -20, 20, 0);
/** A metre ahead of a Warrior at the origin, who faces +x. */
const AHEAD = barrel(1);
/** One far off, who is in nobody's way. */
const FAR: Placed = { stats: GOBLIN, x: 15, z: 15, facing: 180 };

interface Options {
  /** The torches that the first characters carry, by their places. */
  readonly torches?: readonly ('lit' | 'unlit' | null)[];
  readonly lights?: readonly LightPlacement[];
  readonly burnables?: readonly BurnablePlacement[];
  readonly boxes?: readonly Box[];
  readonly rules?: SimRules;
}

function setup(
  characters: readonly Placed[],
  {
    torches = ['lit'],
    lights = [],
    burnables = [AHEAD],
    boxes = [FLOOR],
    rules = SCORCHING,
  }: Options = {},
): Setup {
  const held = torches.flatMap((torch, carriedBy): LightPlacement[] =>
    torch
      ? [{ source: source(), position: { x: 0, y: 1.5, z: 0 }, lit: torch === 'lit', carriedBy }]
      : [],
  );
  return {
    seed: 1,
    boxes: [...boxes, ...burnables.map(boxOf)],
    lights: [...held, ...lights],
    rules,
    characters: characters.map((each): CharacterSpawn => placed(each)),
    ...(burnables.length > 0 && { burnables }),
  };
}

function scene(characters: readonly Placed[], options?: Options): Sim {
  const made = setup(characters, options);
  return createSim({ ...made, world: new FakeWorld(made.boxes) });
}

const interact = (character: number): Command => ({ kind: 'interact', character });
const stageOf = (sim: Sim, place = 0) => burnableOf(sim, place)?.stage;
/** The dark lights that the run has for what burns: all after the given ones. */
const spares = (sim: Sim, given: number) => sim.lights.slice(given);
type Told = readonly (SimEvent & { tick: number })[];
const ignited = (events: Told) => ofKind(events, 'ignited');
const scorched = (events: Told) =>
  ofKind(events, 'afflicted').filter((event) => event.effect === 'scorched');

/**
 * As many warriors in a row as there are barrels before them, each with a lit torch and his own, 4 m
 * apart so that no fire reaches another.
 */
function row(count: number, order: (at: number[]) => number[] = (at) => at): Sim {
  const at = order(Array.from({ length: count }, (_, place) => place * 4));
  return scene([...at.map((z): Placed => ({ z })), FAR], {
    torches: at.map(() => 'lit' as const),
    burnables: Array.from({ length: count }, (_, place) => barrel(1.4, place * 4)),
  });
}

describe('a run with things that burn', () => {
  it('has them whole, and a dark light for each after its own lights, up to three', () => {
    for (const count of [1, 2, 3, 5]) {
      const sim = row(count);

      expect(spares(sim, count)).toHaveLength(Math.min(count, 3));
      for (const light of spares(sim, count)) {
        expect(light).toMatchObject({ lit: false, brightness: 0, carriedBy: null });
        expect(light.source.id).toBe('barrel-fire');
      }
      for (let place = 0; place < count; place += 1) {
        expect(burnableOf(sim, place)).toMatchObject({ stage: 'whole', fuel: 0, light: -1 });
      }
      expect(burnableOf(sim, count)).toBeNull();
    }
  });

  it('leaves the flicker of its own lights as it was', () => {
    const lights = [{ source: flickering, position: { x: 3, y: 2, z: 3 } }];
    const plain = scene([{}, FAR], { lights, burnables: [] });
    const barrels = scene([{}, FAR], { lights });
    run(plain, 90);
    run(barrels, 90);

    expect(barrels.lights[1]?.brightness).toBe(plain.lights[1]?.brightness);
  });

  it('cannot be made without the rules of them, nor with a light that does not burn', () => {
    const combat = { ...SCORCHING.combat };
    delete (combat as { fire?: unknown }).fire;
    const rules: SimRules = { ...SCORCHING, combat };
    expect(() => scene([{}], { rules })).toThrow('rules');
    const cold = { ...AHEAD, source: source() };
    expect(() => scene([{}], { burnables: [cold] })).toThrow('burn');
  });

  it('is, without any, what it was before', () => {
    const without = scene([{}, FAR], { burnables: [] });
    const made = setup([{}, FAR], { burnables: [] });
    const empty = createSim({ ...made, burnables: [], world: new FakeWorld(made.boxes) });
    run(without, 30);
    run(empty, 30);

    expect(burnableOf(empty, 0)).toBeNull();
    expect(empty.lights).toHaveLength(1);
    expect(hashSim(empty)).toBe(hashSim(without));
  });
});

describe('the hand at a thing that burns', () => {
  const places = [0, 45, 90, 135, 180, 225, 270, 315].map((degrees) => {
    const way = (degrees * Math.PI) / 180;
    return { degrees, x: 1 + Math.cos(way), z: Math.sin(way) };
  });

  it.each(places)('is at it from $degrees degrees round it, whichever way he faces', ({ x, z }) => {
    for (const facing of [0, 90, 180, 270]) {
      expect(handOf(scene([{ x, z, facing }, FAR]), 0)).toEqual({ work: 'ignite', thing: 0 });
    }
  });

  it('has nothing to do there without a lit torch', () => {
    for (const torches of [[], ['unlit']] as const) {
      const sim = scene([{}, FAR], { torches });

      expect(handOf(sim, 0)).toEqual({ work: 'none', thing: -1 });
      expect(ofKind(run(sim, CAUGHT, interact(0)), 'refused')).toHaveLength(1);
      expect(stageOf(sim)).toBe('whole');
    }
  });

  it('is nothing for the hand of a brain', () => {
    expect(handOf(scene([{ control: 'brain' }, FAR]), 0).work).toBe('none');
  });

  it('does not get at it from too far, or through a wall', () => {
    expect(handOf(scene([{ x: -0.6 }, FAR]), 0).work).toBe('none');
    const wall = { centre: { x: 0.5, y: 1.5, z: 0 }, size: { x: 0.1, y: 3, z: 2 } };
    expect(handOf(scene([{}, FAR], { boxes: [FLOOR, wall] }), 0).work).toBe('none');
  });

  it('is at the one that is nearer to where it aims', () => {
    const sim = scene([{}, FAR], { burnables: [barrel(1, -0.8), barrel(1, 0.8)] });
    run(sim, 1, aim(0, 1.5, 1));
    expect(handOf(sim, 0)).toEqual({ work: 'ignite', thing: 1 });
    run(sim, 1, aim(0, 1.5, -1));
    expect(handOf(sim, 0)).toEqual({ work: 'ignite', thing: 0 });
  });

  it('goes before a light that stays where it is', () => {
    const behind = { source: source(), position: { x: 1.3, y: 2, z: 0 } };
    const sim = scene([{}, FAR], { lights: [behind] });
    run(sim, 1, aim(0, 1.4, 0));

    expect(handOf(sim, 0)).toEqual({ work: 'ignite', thing: 0 });
  });

  it('takes as long as its kind says, is heard so far, and then it is alight', () => {
    const sim = scene([{}, FAR]);

    const before = run(sim, KINDLE, interact(0));
    expect(workOf(sim, 0)).toBe('ignite');
    expect(sim.characters[0]?.noise).toBe(4);
    expect(ignited(before)).toEqual([]);
    expect(stageOf(sim)).toBe('whole');
    const events = run(sim, 1);

    expect(ignited(events)).toEqual([
      {
        kind: 'ignited',
        character: 0,
        thing: 0,
        noise: 4,
        at: { ...sim.characters[0]?.position },
        tick: CAUGHT,
      },
    ]);
    expect(burnableOf(sim, 0)).toMatchObject({
      kind: 'barrel',
      flame: { x: 1, y: FLAME, z: 0 },
      stage: 'burning',
      since: CAUGHT,
      fuel: LASTS,
      light: 1,
    });
  });

  it('leaves it off as he walks away, or lets go of the torch', () => {
    for (const breaking of [move(0, -1, 0), { kind: 'drop', character: 0 } as const]) {
      const sim = scene([{}, FAR]);
      run(sim, 10, interact(0));

      run(sim, KINDLE, breaking);

      expect(workOf(sim, 0)).toBe('none');
      expect(stageOf(sim)).toBe('whole');
    }
  });

  it('spends a second press on the tick on which it catches', () => {
    const sim = scene([{}, FAR]);
    run(sim, KINDLE, interact(0));

    const events = run(sim, 100, interact(0));

    expect(ignited(events)).toHaveLength(1);
    expect(ofKind(events, 'refused')).toEqual([]);
  });

  it('gives it to the nearer of two who are done with it at once, whoever is listed first', () => {
    const near: Placed = { x: 0 };
    const far: Placed = { x: 2.2, facing: 180 };
    for (const order of [
      [near, far],
      [far, near],
    ]) {
      const sim = scene([...order, FAR], { torches: ['lit', 'lit'] });

      const events = run(sim, CAUGHT, interact(0), interact(1));

      expect(ignited(events).map(({ character }) => character)).toEqual([order.indexOf(near)]);
    }
  });
});

describe('a thing that burns', () => {
  it('lights the place from its flame, and a torch can be lit at it', () => {
    const sim = scene([{}, { z: -1.2, x: 1, facing: 90 }, FAR], { torches: ['lit', 'unlit'] });
    const beside = () => lightLevelAt(sim, { x: 1, y: 1, z: 3 });
    const dark = scene([{}, FAR], { torches: [] });
    run(sim, CAUGHT, interact(0));

    expect(sim.lights[2]).toMatchObject({ lit: true, position: { x: 1, y: FLAME, z: 0 } });
    expect(sim.lights[2]?.brightness).toBeGreaterThan(0);
    expect(beside()).toBeGreaterThan(lightLevelAt(dark, { x: 1, y: 1, z: 3 }) + 0.3);
    run(sim, 1, aim(1, 1, 0));
    expect(handOf(sim, 1)).toEqual({ work: 'relight', thing: 2 });
    // Nobody puts it out.
    expect(handOf(sim, 0).work).toBe('none');
  });

  it('burns until the tick that its fuel says, and then stands there burnt and dark', () => {
    const sim = scene([{}, FAR]);
    run(sim, CAUGHT, interact(0));

    run(sim, LASTS - 1);
    expect(burnableOf(sim, 0)).toMatchObject({ stage: 'burning', fuel: 1, light: 1 });
    expect(sim.lights[1]?.lit).toBe(true);
    run(sim, 1);

    expect(sim.tick).toBe(BURNT);
    expect(burnableOf(sim, 0)).toMatchObject({ stage: 'burnt', since: BURNT, fuel: 0, light: -1 });
    expect(sim.lights[1]).toMatchObject({ lit: false, brightness: 0 });
  });

  it('burns as long whatever happens around it', async () => {
    const commands = fc.array(
      fc.constantFrom<Command>(
        move(0, -1, 0),
        move(0, 1, 0),
        move(0, 0, 1),
        move(0, 0, 0),
        interact(0),
        { kind: 'drop', character: 0 },
      ),
      { maxLength: 8 },
    );
    await fc.assert(
      fc.property(commands, (script) => {
        const sim = scene([{}, FAR]);
        run(sim, CAUGHT, interact(0));
        for (const given of script) run(sim, 10, given);
        run(sim, BURNT - 1 - sim.tick);
        expect(stageOf(sim)).toBe('burning');
        run(sim, 1);
        expect(stageOf(sim)).toBe('burnt');
      }),
      { ...RUNS, numRuns: 30 },
    );
  });

  it('burns once', () => {
    const sim = scene([{}, FAR]);
    run(sim, CAUGHT, interact(0));
    run(sim, 1);
    expect(handOf(sim, 0).work).toBe('none');
    run(sim, BURNT);

    expect(handOf(sim, 0).work).toBe('none');
    const events = run(sim, CAUGHT, interact(0));
    expect(ignited(events)).toEqual([]);
    expect(burnableOf(sim, 0)).toMatchObject({ stage: 'burnt', since: BURNT, fuel: 0, light: -1 });
  });

  it('gives each of two its own light, and each burns for its own time', () => {
    const sim = row(2);
    run(sim, 10, interact(0));
    run(sim, KINDLE + 1, interact(1));

    expect(burnableOf(sim, 0)?.light).toBe(2);
    expect(burnableOf(sim, 1)?.light).toBe(3);
    expect(sim.lights[2]?.position).toEqual({ x: 1.4, y: FLAME, z: 0 });
    expect(sim.lights[3]?.position).toEqual({ x: 1.4, y: FLAME, z: 4 });
    run(sim, BURNT - sim.tick);
    expect([stageOf(sim, 0), stageOf(sim, 1)]).toEqual(['burnt', 'burning']);
    expect([sim.lights[2]?.lit, sim.lights[3]?.lit]).toEqual([false, true]);
  });

  it('burns without a light when none of the three is free, and never gets one', () => {
    const sim = row(4);
    run(sim, CAUGHT, interact(0), interact(1), interact(2), interact(3));

    expect([0, 1, 2, 3].map((place) => burnableOf(sim, place)?.light)).toEqual([4, 5, 6, -1]);
    expect(burnableOf(sim, 3)?.stage).toBe('burning');
    run(sim, LASTS);
    expect(burnableOf(sim, 3)?.stage).toBe('burnt');
    expect(spares(sim, 4).some(({ lit }) => lit)).toBe(false);
  });

  it('takes a light that another has given back', () => {
    const sim = row(4);
    run(sim, CAUGHT, interact(0), interact(1), interact(2));
    // The fourth catches on the very tick on which the three are burnt.
    run(sim, LASTS - KINDLE - 1);
    run(sim, KINDLE + 1, interact(3));

    expect(sim.tick).toBe(BURNT);
    expect(burnableOf(sim, 3)).toMatchObject({ stage: 'burning', light: 4 });
  });

  it('gives the lights by the places of the things, whoever set them alight and in what order', () => {
    const forth = row(3);
    const back = row(3, (at) => at.toReversed());
    for (const sim of [forth, back]) {
      run(sim, CAUGHT, interact(0), interact(1), interact(2));
    }

    for (const sim of [forth, back]) {
      expect([0, 1, 2].map((place) => burnableOf(sim, place)?.light)).toEqual([3, 4, 5]);
    }
  });

  it('draws no chance', () => {
    const lit = scene([{}, FAR]);
    const left = scene([{}, FAR]);
    run(lit, BURNT, interact(0));
    run(left, BURNT);

    expect((lit as RunningSim).chance.state()).toBe((left as RunningSim).chance.state());
  });
});

describe('the flames of a thing that burns', () => {
  it('scorch whoever stands in them, the one who lit it too, and nobody further off', () => {
    const sim = scene([{}, { stats: GOBLIN, x: 1.8 }, { stats: GOBLIN, x: 1, z: 1.2 }, FAR], {
      burnables: [barrel(0.8)],
    });

    const events = run(sim, CAUGHT, interact(0));

    expect(scorched(events).map(({ character, tick }) => [character, tick])).toEqual([[0, CAUGHT]]);
    const near = scene([{}, { stats: GOBLIN, x: 1.6 }, FAR], { burnables: [barrel(0.8)] });
    expect(scorched(run(near, CAUGHT, interact(0))).map(({ character }) => character)).toEqual([
      0, 1,
    ]);
    run(near, 60);
    expect(health(near, 1)).toBeLessThan(GOBLIN.health);
  });

  it('scorch no more once it is burnt', () => {
    const sim = scene([{}, FAR], { burnables: [barrel(0.8)] });
    run(sim, BURNT + 40, interact(0));
    const left = health(sim);

    run(sim, 120);

    expect(left).toBeLessThan(WARRIOR.health);
    expect(health(sim)).toBe(left);
  });

  it('scorch without a light as with one', () => {
    // The warrior of the fourth, which gets no light, stands close enough to be scorched.
    const fourth = scene([{}, { z: 4 }, { z: 8 }, { x: 0.6, z: 12 }, FAR], {
      torches: ['lit', 'lit', 'lit', 'lit'],
      burnables: [0, 4, 8, 12].map((z) => barrel(1.4, z)),
    });
    const events = run(fourth, CAUGHT, ...[0, 1, 2, 3].map(interact));

    expect(burnableOf(fourth, 3)?.light).toBe(-1);
    expect(scorched(events).map(({ character }) => character)).toContain(3);
  });

  it('do not reach through the floor of a storey above, nor down to one below', () => {
    const upper = { centre: { x: 1, y: 2.85, z: 0 }, size: { x: 6, y: 0.3, z: 6 } };
    const sim = scene([{}, { stats: GOBLIN, x: 1, y: 3 }, FAR], {
      boxes: [FLOOR, upper],
    });
    const events = run(sim, CAUGHT + 30, interact(0));
    expect(scorched(events).map(({ character }) => character)).not.toContain(1);

    const above = scene([{ y: 3 }, { stats: GOBLIN, x: 1.6 }, FAR], {
      boxes: [FLOOR, upper],
      burnables: [barrel(1, 0, 3)],
    });
    expect(
      scorched(run(above, CAUGHT + 30, interact(0))).map(({ character }) => character),
    ).toEqual([]);
  });
});

describe('what others know of a thing that burns', () => {
  it('is that of any light that they did not expect, and nothing new to its own side', () => {
    // A goblin that looks at the barrel from 6 m, and a friend of the Warrior who does.
    const sim = scene([{}, { stats: GOBLIN, x: 7, facing: 180 }, { x: -5 }, FAR]);
    run(sim, CAUGHT + 5, interact(0));
    const noted = (observer: number) => (sim as RunningSim).senses[observer]?.lights[1];

    expect(noted(1)?.tick).toBeGreaterThanOrEqual(CAUGHT);
    expect(noted(2)).toMatchObject({ tick: 0, expected: true });
    run(sim, LASTS);
    expect(noted(1)?.expected).toBe(false);
  });

  it('is news again when its light goes to another thing on the tick on which it is burnt', () => {
    // The goblin sees four barrels, of which the last catches as the first gives its light back.
    const at = [0, 2, 4, 6];
    const sim = scene(
      [...at.map((z): Placed => ({ z })), { stats: GOBLIN, x: 9, z: 3, facing: 180 }],
      {
        torches: at.map(() => 'lit' as const),
        burnables: at.map((z) => barrel(1.4, z)),
      },
    );
    run(sim, CAUGHT, interact(0), interact(1), interact(2));
    run(sim, LASTS - KINDLE - 1);
    const noted = () => ({ ...(sim as RunningSim).senses[4]?.lights[4] });
    const before = noted();
    expect(before.z).toBe(0);

    run(sim, KINDLE + 1, interact(3));

    expect(burnableOf(sim, 3)?.light).toBe(4);
    run(sim, 30);
    expect(noted().z).toBe(6);
    expect(noted().tick).toBeGreaterThan(before.tick ?? 0);
  });
});

describe('the run of a fire', () => {
  it('is in its hash, whole, burning and burnt', () => {
    const sim = scene([{}, FAR]);
    const without = scene([{}, FAR], { burnables: [] });
    step(sim);
    step(without);
    expect(hashSim(sim)).toBe(hashByBytes(sim));
    expect(hashSim(sim)).not.toBe(hashSim(without));

    for (const ticks of [CAUGHT, LASTS]) {
      run(sim, ticks, interact(0));
      expect(hashSim(sim)).toBe(hashByBytes(sim));
    }
  });

  it('differs by each of what it keeps', () => {
    const sim = scene([{}, FAR]) as RunningSim;
    run(sim, CAUGHT + 5, interact(0));
    const { burnables } = sim;
    if (!burnables) throw new Error('There is nothing that burns');
    const { stage, since, fuel, light, by } = burnables;
    const whole = hashSim(sim);

    stage[0] = 'burnt';
    expect(hashSim(sim)).not.toBe(whole);
    stage[0] = 'burning';
    for (const numbers of [since, fuel, light, by]) {
      const was = numbers[0] ?? expect.fail();
      numbers[0] = was + 1;
      expect(hashSim(sim)).not.toBe(whole);
      numbers[0] = was;
    }
    expect(hashSim(sim)).toBe(whole);
  });

  it('comes out the same when a recording is replayed, and taken up in the middle of it', () => {
    const made = setup([{}, FAR]);
    const sim = createSim({ ...made, world: new FakeWorld(made.boxes) });
    const recorder = createRecorder('test', made);
    const tick = (given: Command[] = []) => {
      step(sim, given);
      recorder.note(sim, given);
    };
    tick([interact(0)]);
    while (sim.tick < CAUGHT + 50) tick();
    const halfway = recorder.file(sim);
    while (sim.tick < BURNT + 10) tick();
    const file = recorder.file(sim);

    expect(file.setup.burnables).toEqual([AHEAD]);
    const again = replay(file, new FakeWorld(made.boxes));
    expect(again.differsAt).toBeNull();
    expect(stageOf(again.sim)).toBe('burnt');
    const resumed = replay(halfway, new FakeWorld(made.boxes));
    expect(resumed.differsAt).toBeNull();
    expect(burnableOf(resumed.sim, 0)).toMatchObject({ stage: 'burning', fuel: LASTS - 50 });
    while (resumed.sim.tick < sim.tick) step(resumed.sim);
    expect(hashSim(resumed.sim)).toBe(hashSim(sim));
  });
});
