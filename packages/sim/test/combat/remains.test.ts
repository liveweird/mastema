// What a barrel or a crate leaves (docs/design/light.md#things-that-burn): solid while it stands, and
// from the tick after it is burnt nothing to a body, an arrow, a blow, an eye or a light.
import { describe, expect, it } from 'vitest';

import {
  burnableOf,
  type Command,
  createSim,
  hashSim,
  lightLevelAt,
  seesPlace,
  type Setup,
  type Sim,
  step,
} from '../../src';
import { ignite, putOut, spill } from '../../src/burnables';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { source } from '../fixtures';
import { ARCHER, ARROW, SHOT } from '../projectiles/fixtures';
import { ARCHERY_BY_FIRE } from '../projectiles/lit';
import { flasks, oilSetup } from './oil';
import { barrel, boxOf, FAR, type Options, setup, SNUFF, stageOf, type Told } from './fire';
import { aim, CLEAVE, GOBLIN, move, ofKind, type Placed, run, use, WARRIOR } from './fixtures';

/** The setup of `fire.ts` with its things as ones that leave remains: no box list holds them. */
function made(characters: readonly Placed[], options: Options = {}): Setup {
  const { burnables = [barrel(1.4)], ...rest } = options;
  const setupOfIt = setup(characters, { torches: [null], ...rest, burnables, solid: false });
  return {
    ...setupOfIt,
    burnables: burnables.map((thing) =>
      thing.loose ? thing : { ...thing, solid: [boxOf(thing)] },
    ),
  };
}

function scene(characters: readonly Placed[] = [{}, FAR], options: Options = {}): Sim {
  const given = made(characters, options);
  return createSim({ ...given, world: new FakeWorld(given.boxes) });
}

const running = (sim: Sim): RunningSim => sim as RunningSim;

/** Sets a thing alight with one tick of fuel left, so that the next step burns it out. */
function lastTick(sim: Sim, thing = 0): void {
  ignite(running(sim), thing, -1);
  Object.assign(running(sim).burnables?.fuel ?? [], { [thing]: 1 });
}

/** A world question of the run: whether a body's way from the origin to 3 m ahead is free. */
const walks = (sim: Sim): boolean =>
  !running(sim).world.sweep(
    { radius: 0.35, height: 1.8 },
    { x: 0, y: 0, z: 0 },
    { x: 3, y: 0, z: 0 },
    { fraction: 0, normalX: 0, normalZ: 0 },
  );
const sees = (sim: Sim): boolean =>
  running(sim).world.lineOfSight({ x: 0, y: 0.6, z: 0 }, { x: 3, y: 0.6, z: 0 });
const shines = (sim: Sim): boolean =>
  running(sim).lightWorld.lineOfSight({ x: 0, y: 0.6, z: 0 }, { x: 3, y: 0.6, z: 0 });
const topAt = (sim: Sim, x = 1.4): number => running(sim).world.ground(0, { x, y: 5, z: 0 });
const fellApart = (events: Told) => ofKind(events, 'fellApart');

describe('a thing that leaves remains', () => {
  it('is solid whole and burning, to a body, an eye and a light', () => {
    const sim = scene();

    expect([walks(sim), sees(sim), shines(sim)]).toEqual([false, false, false]);

    ignite(running(sim), 0, -1);
    run(sim, 10);

    expect(stageOf(sim)).toBe('burning');
    expect([walks(sim), sees(sim), shines(sim)]).toEqual([false, false, false]);
  });

  it('is gone from the tick on which it is burnt, and tells it once', () => {
    const sim = scene();
    lastTick(sim);

    const events = run(sim, 1);

    expect(stageOf(sim)).toBe('burnt');
    expect(fellApart(events)).toEqual([
      { kind: 'fellApart', thing: 0, at: { x: 1.4, y: 0, z: 0 }, tick: 1 },
    ]);
    expect([walks(sim), sees(sim), shines(sim), topAt(sim)]).toEqual([true, true, true, 0]);
    expect(fellApart(run(sim, 60))).toEqual([]);
  });

  it('is still in the way of what moves on the tick on which it burns out', () => {
    // At it, and walking into it.
    const sim = scene([{ x: 0.6 }, FAR]);
    lastTick(sim);
    const him = () => sim.characters[0]?.position.x ?? 0;

    run(sim, 1, move(0, 1, 0));

    expect(him()).toBeLessThan(0.7);

    run(sim, 30, move(0, 1, 0));

    expect(him()).toBeGreaterThan(1.4);
  });

  it('lets a walker through after its fuel ends', () => {
    const sim = scene([{}, FAR]);
    ignite(running(sim), 0, -1);

    run(sim, 130, move(0, 1, 0));

    expect(stageOf(sim)).toBe('burnt');
    run(sim, 60, move(0, 1, 0));
    expect(sim.characters[0]?.position.x).toBeGreaterThan(2);
    expect(sim.characters[0]?.position.y).toBe(0);
  });

  it('is gone as a blow scatters it', () => {
    const sim = scene([{}, FAR]);
    ignite(running(sim), 0, -1);
    run(sim, 1);

    const events = run(sim, 40, use(0, CLEAVE));

    expect(ofKind(events, 'scattered')).toHaveLength(1);
    expect(fellApart(events)).toHaveLength(1);
    expect(walks(sim)).toBe(true);
  });

  it('is gone as it is put out on its last tick, and stands with fuel left', () => {
    const put = (fuel: number): Sim => {
      const sim = scene();
      ignite(running(sim), 0, -1);
      run(sim, 2);
      Object.assign(running(sim).burnables?.fuel ?? [], { [0]: fuel });
      putOut(running(sim), 0);
      run(sim, 1);
      return sim;
    };

    const last = put(1);
    expect(stageOf(last)).toBe('burnt');
    expect(walks(last)).toBe(true);

    const more = put(20);
    expect(stageOf(more)).toBe('whole');
    expect(walks(more)).toBe(false);
  });

  it('is gone as the Snuff of the Rogue takes its last tick', () => {
    const rogue: Placed = { stats: WARRIOR, skills: [SNUFF] };
    const snuffed = (fuel: number) => {
      const sim = scene([rogue, FAR]);
      ignite(running(sim), 0, -1);
      run(sim, 1);
      Object.assign(running(sim).burnables?.fuel ?? [], { [0]: fuel });
      const events = run(sim, 60, use(0, SNUFF), aim(0, 1.4, 0));
      return { sim, events, fuel: burnableOf(sim, 0)?.fuel ?? 0 };
    };
    // What is left of plenty tells how many ticks the skill lets it burn.
    const burnt = 1000 - snuffed(1000).fuel;

    const last = snuffed(burnt);

    expect(stageOf(last.sim)).toBe('burnt');
    expect(fellApart(last.events)).toHaveLength(1);
    expect(walks(last.sim)).toBe(true);
    const more = snuffed(burnt + 1);
    expect(stageOf(more.sim)).toBe('whole');
    expect(walks(more.sim)).toBe(false);
  });

  it('lights the floor behind it on that tick', () => {
    const lights = [{ source: source(), position: { x: 0, y: 0.5, z: 0 } }];
    const sim = scene([{}, FAR], { lights });
    const behind = { x: 2.4, y: 0.05, z: 0 };
    const level = () => lightLevelAt(sim, behind, running(sim).lightWorld);
    const before = level();
    lastTick(sim);

    run(sim, 1);

    expect(level()).toBeGreaterThan(before);
  });

  it('lets a guard see the player across where it stood', () => {
    const goblin: Placed = { stats: GOBLIN, x: 3, facing: 180 };
    const sim = scene([{}, goblin], {
      lights: [{ source: source(), position: { x: 0, y: 2, z: 2 } }],
    });
    const eyes = () => seesPlace(sim, 1, { x: 0, y: 0.6, z: 0 });
    expect(eyes()).toBe(false);
    lastTick(sim);

    run(sim, 1);

    expect(eyes()).toBe(true);
  });

  it('drops the arrow that was stuck in it to its foot', () => {
    const archer: Placed = { stats: ARCHER, skills: [SHOT] };
    // Every arrow survives, so that the one that meets it stays stuck.
    const arrow = { ...ARROW, survives: { body: 1, stone: 1 } };
    const rules = { ...ARCHERY_BY_FIRE, ammunition: { arrow } };
    // Tall, for a shot at nothing flies level and over a barrel.
    const sim = scene([archer, FAR], { rules, burnables: [{ ...barrel(1.4), height: 2.5 }] });
    run(sim, 100, use(0, SHOT));
    const stuck = running(sim).arrows.find(({ state }) => state === 'stuck');
    expect(stuck?.position.y).toBeGreaterThan(0.5);
    lastTick(sim);

    run(sim, 1);

    expect(stuck?.state).toBe('lying');
    expect(stuck?.position.y).toBeLessThan(0.05);
  });

  it('lets down a torch on its top, which is heard as a landing', () => {
    const lights = [{ source: source(), position: { x: 1.4, y: 1.3, z: 0 } }];
    const sim = scene([{}, FAR], { lights });
    const torch = running(sim).lights[0] ?? expect.fail();
    torch.lastCarrier = 0;
    lastTick(sim);

    run(sim, 1);

    expect(torch.position.y).toBeCloseTo(0.3);
    expect(torch.landedAt).toBe(sim.tick);
  });

  it('lays a pool on its top onto the floor', () => {
    const given = oilSetup([{ carries: flasks(1) }, FAR], {
      burnables: [barrel(1.4)],
      solid: false,
    });
    const sim = createSim({
      ...given,
      ...(given.burnables && {
        burnables: given.burnables.map((each) =>
          each.loose ? each : { ...each, solid: [boxOf(each)] },
        ),
      }),
      world: new FakeWorld(given.boxes),
    });
    spill(running(sim), 1, { x: 1.4, y: 1, z: 0 });
    const pool = running(sim).burnables?.places[1]?.position;
    lastTick(sim);

    run(sim, 1);

    expect(pool?.y).toBe(0);
  });

  it('lets one who stands on it fall', () => {
    const sim = scene([{ x: 1.4, y: 1 }, FAR]);
    run(sim, 5);
    expect(sim.characters[0]?.position.y).toBe(1);
    lastTick(sim);

    const events = run(sim, 60);

    expect(ofKind(events, 'fell')).toHaveLength(1);
    expect(sim.characters[0]?.position.y).toBe(0);
  });

  it('tells them in the order of where they stand, whichever is listed first', () => {
    const both = (order: readonly number[]) => {
      const sim = scene([{}, FAR], { burnables: order.map((z) => barrel(1.4, z)) });
      lastTick(sim, 0);
      lastTick(sim, 1);
      return fellApart(run(sim, 1)).map(({ at }) => at.z);
    };

    expect(both([0, 3])).toEqual(both([3, 0]));
    expect(both([0, 3])).toHaveLength(2);
  });

  it('changes nothing of a run in which nothing burns out', () => {
    const commands: Command[] = [move(0, 1, 0)];
    const walked = (sim: Sim): number => {
      for (let tick = 0; tick < 120; tick += 1) step(sim, tick === 0 ? commands : []);
      return hashSim(sim);
    };
    const inBoxes = (): Sim => {
      const given = setup([{}, FAR], { torches: [null], burnables: [barrel(1.4)] });
      return createSim({ ...given, world: new FakeWorld(given.boxes) });
    };

    expect(walked(scene())).toBe(walked(inBoxes()));
  });

  it('has no more left of it than a kind without remains leaves', () => {
    const given = setup([{}, FAR], { torches: [null], burnables: [barrel(1.4)] });
    const sim = createSim({ ...given, world: new FakeWorld(given.boxes) });
    lastTick(sim);

    const events = run(sim, 1);

    expect(burnableOf(sim, 0)?.stage).toBe('burnt');
    expect(fellApart(events)).toEqual([]);
    expect(walks(sim)).toBe(false);
  });
});
