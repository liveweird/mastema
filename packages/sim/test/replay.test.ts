// A fight written down and run again.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  type Command,
  commandsOf,
  createRecorder,
  describeCombat,
  describeSenses,
  doorOf,
  hashSim,
  type Recording,
  RECORDING_FORMAT,
  replay,
  RULES_VERSION,
  type Setup,
  type Sim,
  simOf,
  step,
  TICKS_PER_SECOND,
} from '../src';
import { FakeWorld } from '../src/testing/fake-world';
import { GOBLIN, GOBLIN_SKILLS, placed, RULES } from './combat/fixtures';
import { type Anyone, givenTo, GOBLINS, LIT, personalityOf, script, seeds } from './brain/scenes';

const WARRIOR = 0;
const BOXES = [{ centre: { x: 1, y: 1, z: 2 }, size: { x: 1, y: 2, z: 1 } }];
const world = new FakeWorld(BOXES);

/** A Warrior 4 m from a goblin that thinks. */
const setupOf = (seed: number, control: 'player' | 'brain' = 'player'): Setup => ({
  seed,
  boxes: BOXES,
  lights: LIT,
  rules: RULES,
  characters: [
    { ...placed({ x: 4, facing: 180, control }), personality: personalityOf({ reaction: 0.28 }) },
    {
      ...placed({ stats: GOBLIN, skills: GOBLIN_SKILLS, control: 'brain' }),
      personality: GOBLINS,
    },
  ],
});

/** What a file holds once it has been written and read. */
const throughAFile = (recording: Recording): Recording =>
  JSON.parse(JSON.stringify(recording)) as Recording;

/** Runs a script, one step of it every 6 ticks, and writes it down. */
function recorded(seed: number, orders: readonly (readonly Anyone[])[]) {
  const setup = setupOf(seed);
  const sim = simOf(setup, world);
  const recorder = createRecorder('hall', setup);
  const hashes: number[] = [];
  for (let tick = 0; tick < orders.length * 6; tick += 1) {
    const given = tick % 6 === 0 ? givenTo(WARRIOR, orders[tick / 6] ?? []) : [];
    step(sim, given);
    recorder.note(sim, given);
    hashes.push(hashSim(sim));
  }
  return { sim, hashes, file: throughAFile(recorder.file(sim)) };
}

const walk: Anyone = { kind: 'move', x: -1, z: 0, pace: 'walk' };
const stand: Anyone = { kind: 'move', x: 0, z: 0, pace: 'walk' };

describe('a recording', () => {
  it('replays to the same hash at every tick, whatever was pressed', async () => {
    await fc.assert(
      fc.property(seeds, script(40), (seed, orders) => {
        const { hashes, file } = recorded(seed, orders);
        const again: number[] = [];

        const { sim, differsAt } = replay(file, world, (at) => again.push(hashSim(at)));

        expect(differsAt).toBeNull();
        expect(again).toEqual(hashes);
        expect(sim.tick).toBe(240);
      }),
      { seed: 319, numRuns: 20 },
    );
  });

  it('holds the versions, the room, the setup, the commands by tick, and a hash each second and at the end', () => {
    const { file, hashes } = recorded(7, [[walk], [], [stand], ...Array<[]>(20).fill([])]);

    expect(file.format).toBe(RECORDING_FORMAT);
    expect(file.rulesVersion).toBe(RULES_VERSION);
    expect(file.room).toBe('hall');
    expect(file.setup).toEqual(throughAFile({ ...file, setup: setupOf(7) }).setup);
    expect(file.ticks).toBe(138);
    expect(file.commands).toEqual([
      { tick: 1, given: givenTo(WARRIOR, [walk]) },
      { tick: 13, given: givenTo(WARRIOR, [stand]) },
    ]);
    expect(file.checkpoints).toEqual(
      [60, 120, 138].map((tick) => ({ tick, hash: hashes[tick - 1] })),
    );
  });

  it('can be taken while the fight goes on, and does not change with it', () => {
    const setup = setupOf(1);
    const sim = simOf(setup, world);
    const recorder = createRecorder('hall', setup);
    const run = (ticks: number, given: Command[]) => {
      for (let tick = 0; tick < ticks; tick += 1) {
        step(sim, given);
        recorder.note(sim, given);
      }
    };
    run(60, givenTo(WARRIOR, [walk]));
    const early = recorder.file(sim);
    const kept = JSON.stringify(early);
    run(30, givenTo(WARRIOR, [stand]));

    expect(JSON.stringify(early)).toBe(kept);
    // The last tick is a checkpoint once, also on a whole second.
    expect(early.checkpoints.map(({ tick }) => tick)).toEqual([60]);
    expect(replay(early, world).differsAt).toBeNull();
    expect(recorder.file(sim).checkpoints.map(({ tick }) => tick)).toEqual([60, 90]);
  });

  it('has a checkpoint where it is told, for whoever knows which will be asked for', () => {
    const setup = setupOf(1);
    const sim = simOf(setup, world);
    const recorder = createRecorder('hall', setup);
    const run = (ticks: number, isChecked?: (tick: number) => boolean) => {
      for (let i = 0; i < ticks; i += 1) {
        step(sim, givenTo(WARRIOR, [walk]));
        recorder.note(sim, givenTo(WARRIOR, [walk]), isChecked?.(sim.tick));
      }
    };
    const ticksOf = () => recorder.file(sim).checkpoints.map(({ tick }) => tick);

    run(120, (tick) => tick === 70);
    // The last tick has one all the same, also on a whole second.
    expect(ticksOf()).toEqual([70, 120]);
    run(70);

    expect(ticksOf()).toEqual([70, 180, 190]);
    expect(replay(recorder.file(sim), world).differsAt).toBeNull();
  });

  it('copies the commands, for the game uses the same objects again', () => {
    const setup = setupOf(1);
    const sim = simOf(setup, world);
    const recorder = createRecorder('hall', setup);
    const reused = {
      kind: 'move' as const,
      character: WARRIOR,
      x: -1,
      z: 0,
      pace: 'walk' as const,
    };
    step(sim, [reused]);
    recorder.note(sim, [reused]);
    reused.x = 1;

    expect(recorder.file(sim).commands[0]?.given).toEqual(givenTo(WARRIOR, [walk]));
  });

  it('is of one whole run: a tick left out is refused', () => {
    const setup = setupOf(1);
    const sim = simOf(setup, world);
    const recorder = createRecorder('hall', setup);
    step(sim);
    step(sim);

    expect(() => {
      recorder.note(sim, []);
    }).toThrow('tick 1');
  });

  it('keeps the numbers of its own setup, whatever content says later', () => {
    const setup = structuredClone(setupOf(1));
    const recorder = createRecorder('hall', setup);
    const [warrior] = setup.characters;
    Object.assign(warrior?.character ?? {}, { health: 1 });

    expect(recorder.file(simOf(setupOf(1), world)).setup.characters[0]?.character.health).toBe(100);
  });
});

describe('a replay that goes wrong', () => {
  // 240 ticks, with a command on the first and on the 13th.
  const whole = () => recorded(1, [[walk], [], [stand], ...Array<[]>(37).fill([])]).file;

  it('is refused for another format before anything else in the file is read', () => {
    const file = { format: RECORDING_FORMAT + 1, rulesVersion: 0 } as Recording;

    expect(() => replay(file, world)).toThrow(/format 2.*format 1/);
    // As a file from before the format had a number.
    expect(() => replay({ rulesVersion: RULES_VERSION } as Recording, world)).toThrow(/format/);
  });

  it('is refused for other rules', () => {
    expect(() => replay({ ...whole(), rulesVersion: RULES_VERSION + 1 }, world)).toThrow(
      /version 60 of the rules.*version 59/,
    );
  });

  it.each([0, -1, 1.5, NaN, Infinity, '240', undefined, 3600 * TICKS_PER_SECOND + 1])(
    'is refused for a length of %s ticks',
    (ticks) => {
      expect(() => replay({ ...whole(), ticks: ticks as number }, world)).toThrow(/length/);
    },
  );

  it('is refused for commands out of order, twice on a tick, or outside the fight', () => {
    const file = whole();
    const at = (...ticks: number[]) => ({
      ...file,
      commands: ticks.map((tick) => ({ tick, given: givenTo(WARRIOR, [walk]) })),
    });

    for (const ticks of [[13, 1], [13, 13], [0], [241], [1.5], [NaN]]) {
      expect(() => replay(at(...ticks), world), ticks.join()).toThrow('has a command on tick');
    }
    expect(() => replay(at(1, 240), world)).not.toThrow();
  });

  it('is refused for checkpoints out of order, or that do not reach its end', () => {
    const file = whole();
    const at = (...ticks: number[]) => ({
      ...file,
      checkpoints: ticks.map((tick) => ({ tick, hash: 0 })),
    });

    for (const ticks of [
      [120, 60, 240],
      [240, 240],
      [0, 240],
      [60, 241],
    ]) {
      expect(() => replay(at(...ticks), world), ticks.join()).toThrow('has a checkpoint on tick');
    }
    for (const ticks of [[], [60, 120]]) {
      expect(() => replay(at(...ticks), world), ticks.join()).toThrow('no checkpoint on its last');
    }
    expect(() => replay(at(240), world)).not.toThrow();
  });

  it('throws when it has not used all of the file', () => {
    // Whoever listens steps the simulation too, so it skips every second tick.
    const meddles = (sim: Sim) => {
      step(sim);
    };

    expect(() => replay(whole(), world, meddles)).toThrow(/not used/);
  });

  it('names the first checkpoint that comes out otherwise', () => {
    const { file } = recorded(1, [[walk], ...Array<[]>(39).fill([])]);
    const off = (tick: number): Recording => ({
      ...file,
      checkpoints: file.checkpoints.map((point) =>
        point.tick >= tick ? { ...point, hash: point.hash ^ 1 } : point,
      ),
    });

    expect(replay(off(120), world).differsAt).toBe(120);
    expect(replay(off(240), world).differsAt).toBe(240);
  });

  it('notices a command that is missing', () => {
    const { file } = recorded(1, [[walk], ...Array<[]>(39).fill([])]);

    expect(replay({ ...file, commands: [] }, world).differsAt).toBe(60);
  });
});

/** All that a fight is, but for who gives the Warrior his commands and what that one keeps. */
const fightOf = (sim: Sim) => ({
  characters: sim.characters.map(({ position, facing, intent, noise, dead }) => ({
    position,
    facing,
    intent,
    noise,
    dead,
  })),
  combat: sim.characters.map(({ id }) => describeCombat(sim, id)),
  senses: sim.characters.map(({ id }) => describeSenses(sim, id)),
});

describe('the commands of a brain', () => {
  it('drive the same fight when a player gives them', () => {
    for (const seed of [1, 2, 3]) {
      const bot = simOf(setupOf(seed, 'brain'), world);
      const player = simOf(setupOf(seed), world);
      const kinds = new Set<string>();
      for (let tick = 0; tick < 600; tick += 1) {
        step(bot);
        const given = commandsOf(bot, WARRIOR);
        for (const { kind } of given) kinds.add(kind);
        step(player, given);
        expect(fightOf(player)).toEqual(fightOf(bot));
      }
      expect(kinds.size).toBeGreaterThanOrEqual(3);
    }
  });

  it('are those of the one that is asked for, as copies', () => {
    const sim = simOf(setupOf(1, 'brain'), world);
    const seen: Command[] = [];
    for (let tick = 0; tick < 120; tick += 1) {
      step(sim);
      seen.push(...commandsOf(sim, WARRIOR));
    }

    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every(({ character }) => character === WARRIOR)).toBe(true);
  });
});

describe('a fight with doors', () => {
  /** A wall with a shut door between the Warrior and the goblin that thinks. */
  const doored = (seed: number): Setup => ({
    ...setupOf(seed),
    areas: [
      { centre: { x: 6, y: 1.5, z: 0 }, size: { x: 8, y: 3, z: 8 } },
      { centre: { x: -2, y: 1.5, z: 0 }, size: { x: 8, y: 3, z: 8 } },
    ],
    doorways: [
      {
        centre: { x: 2, y: 1.5, z: 0 },
        size: { x: 0.3, y: 3, z: 2 },
        between: [0, 1],
        door: 'shut',
      },
    ],
  });
  const west = givenTo(WARRIOR, [walk]);

  it('replays to the same hashes from its recording', () => {
    const setup = doored(7);
    const sim = simOf(setup, world);
    const recorder = createRecorder('hall', setup);
    const hashes: number[] = [];
    for (let tick = 0; tick < 200; tick += 1) {
      step(sim, west);
      recorder.note(sim, west);
      hashes.push(hashSim(sim));
    }
    const file = throughAFile(recorder.file(sim));
    const again: number[] = [];

    const { sim: replayed, differsAt } = replay(file, world, (at) => again.push(hashSim(at)));

    expect(differsAt).toBeNull();
    expect(again).toEqual(hashes);
    // The door held him: without it he would be past x = 2.
    expect(replayed.characters[WARRIOR]?.position.x).toBeCloseTo(2.15 + 0.4 + 0.01, 9);
    expect(doorOf(replayed, 0)?.shut).toBe(true);
  });

  it('leaves a recording without doorways as it was, which still reads', () => {
    const { file } = recorded(7, [[walk], ...Array<[]>(19).fill([])]);

    expect(file.format).toBe(1);
    expect(Object.keys(file.setup)).toEqual(['seed', 'boxes', 'lights', 'rules', 'characters']);
    const { sim, differsAt } = replay(file, world);
    expect(differsAt).toBeNull();
    expect(sim.world).toBe(world);
  });
});
