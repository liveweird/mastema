// What a page that has failed does (`src/page/crash.ts`): which errors stop it, that nothing is
// written from then on, and what its report holds.
import { replay } from '@mastema/sim';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS } from '../src/content';
import { createDuel, type DuelOptions } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { readOptions } from '../src/options';
import { createCrash, errorStops, type Fallen, rejectionStops } from '../src/page/crash';
import { openingOf, takeUp } from '../src/page/resume';
import { attachSaving } from '../src/page/save';
import { readRunFile } from '../src/save/read';
import { findSavedRun } from '../src/save/saved';
import { giveUpSavedRun, markDiffers, removeSavedRun } from '../src/save/stored';
import { createPageSettings } from '../src/store/settings';
import { createStore, sealable } from '../src/store/store';
import { worldBoxesOf } from '../src/world/pieces';
import { createWorld, type World } from '../src/world/world';
import { fakeStorage } from './fake-storage';

const ORIGIN = 'http://localhost:5180';
const OURS = `${ORIGIN}/assets/boot-1a2b.js`;

describe('which errors stop the game', () => {
  const error = new Error('broken');

  it.each([
    ['a script of this origin', OURS],
    ['the page itself', `${ORIGIN}/`],
    ['a trap in its WebAssembly', 'wasm://wasm/e30a2672'],
  ])('one thrown in %s', (_, filename) => {
    expect(errorStops({ error, filename }, ORIGIN)).toBe(true);
  });

  it.each([
    ['an extension', 'chrome-extension://abcdef/content.js'],
    ['a script of another origin', 'https://example.com/a.js'],
    ['another port', 'http://localhost:8000/a.js'],
    ['no script that has a name', ''],
    ['a text given as a script', 'data:text/javascript,throw 1'],
  ])('not one thrown in %s', (_, filename) => {
    expect(errorStops({ error, filename }, ORIGIN)).toBe(false);
  });

  it('not a notice of the browser, which names the page and throws nothing', () => {
    // As Chrome says "ResizeObserver loop completed with undelivered notifications."
    expect(errorStops({ error: null, filename: `${ORIGIN}/` }, ORIGIN)).toBe(false);
  });

  const withStack = (...frames: string[]): Error => {
    const made = new Error('dropped');
    made.stack = ['Error: dropped', ...frames.map((frame) => `    at ${frame}`)].join('\n');
    return made;
  };

  it.each([
    ['a script of this origin', withStack(`load (${OURS}:1:2)`)],
    ['its WebAssembly', withStack('wasm://wasm/e30a2672:wasm-function[1]:0x1')],
  ])('a dropped promise of %s', (_, reason) => {
    expect(rejectionStops(reason, ORIGIN)).toBe(true);
  });

  it.each<[string, unknown]>([
    // As Chrome refuses a full screen: a TypeError with no script in its stack.
    ['the browser, which names no script', withStack()],
    ['the browser, as a DOMException', new DOMException('The device was lost', 'OperationError')],
    ['an extension', withStack('chrome-extension://abcdef/page.js:1:2')],
    // Its message may name the page: only a frame tells whose script it was.
    ['a message that names the page', new TypeError(`Failed to fetch ${OURS}`)],
    ['nothing', undefined],
    ['a value that is no error', 'no'],
  ])('not a dropped promise of %s', (_, reason) => {
    if (reason instanceof TypeError) reason.stack = `TypeError: ${reason.message}`;
    expect(rejectionStops(reason, ORIGIN)).toBe(false);
  });
});

/** A crash, what it has done in order, and what it showed. */
function crashing() {
  const done: string[] = [];
  const shown: Fallen[] = [];
  const crash = createCrash({
    seal: () => done.push('seal'),
    show: (fallen) => {
      done.push('show');
      shown.push(fallen);
    },
    version: 'v0.1.0',
    href: () => `${ORIGIN}/play/?dungeon=7&class=rogue&level=hard&token=secret#crashed`,
    userAgent: 'TestBrowser/1',
  });
  const window = new EventTarget();
  crash.listen(window, ORIGIN);
  const throws = (error: unknown, filename = OURS): void => {
    window.dispatchEvent(Object.assign(new Event('error'), { error, filename }));
  };
  const drops = (reason: unknown): void => {
    window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason }));
  };
  const game = {
    stop: () => done.push('stop'),
    tick: () => 90,
    run: () => ({ id: 'a-1', ticks: 90 }),
  };
  return { crash, window, done, shown, throws, drops, game };
}

describe('a crash', () => {
  it('seals the store before it stops the game, and then shows the screen', () => {
    const { crash, done, throws, game } = crashing();
    crash.follow(game);

    throws(new Error('broken'));

    expect(done).toEqual(['seal', 'stop', 'show']);
    expect(crash.hasFailed()).toBe(true);
  });

  it('counts the first error, and no later one takes its place', () => {
    const { done, shown, throws, drops } = crashing();

    throws(new Error('the first'));
    throws(new Error('the second'));
    drops(new Error('the third'));

    expect(done).toEqual(['seal', 'show']);
    expect(shown.map(({ message }) => message)).toEqual(['the first']);
  });

  it('is not one of an extension', () => {
    const { crash, done, throws } = crashing();

    throws(new Error('not ours'), 'chrome-extension://abcdef/content.js');

    expect([crash.hasFailed(), done]).toEqual([false, []]);
  });

  it('stops a game that comes after it', () => {
    const { crash, done, game } = crashing();
    crash.failed(new Error('while it was loading'));

    crash.follow(game);

    expect(done).toEqual(['seal', 'show', 'stop']);
  });

  it('shows the screen though the game cannot be stopped', () => {
    const { crash, done, game } = crashing();
    crash.follow({
      ...game,
      stop: () => {
        throw new Error('it is broken too');
      },
    });

    crash.failed(new Error('broken'));

    expect(done).toEqual(['seal', 'show']);
  });

  it('says where it happened', () => {
    const { crash, shown, throws, game } = crashing();
    crash.playing({ playerClass: 'rogue', dungeon: 7, level: 'normal' });
    crash.follow(game);

    throws(new Error('broken'));

    expect(shown[0]?.where).toBe('Version v0.1.0 · Rogue · Dungeon 7 · Normal · tick 90');
  });

  it('says no more than the version on the title', () => {
    const { shown, throws } = crashing();

    throws(new Error('broken'));

    expect(shown[0]?.where).toBe('Version v0.1.0');
  });

  it('says what was thrown, though it is no error', () => {
    const { shown, throws } = crashing();

    throws('a string');

    expect(shown[0]?.message).toBe('a string');
  });
});

describe('the report', () => {
  const reportAfter = (error: unknown) => {
    const made = crashing();
    made.crash.playing({ playerClass: 'rogue', dungeon: 7, level: 'hard' });
    made.crash.follow(made.game);
    made.throws(error);
    const report = made.shown[0]?.report();
    if (!report) throw new Error('No screen was shown');
    return report;
  };

  it('holds the error and its stack, the version, the browser and the run', () => {
    const error = new Error('broken', { cause: new TypeError('deeper') });

    const report = reportAfter(error);

    expect(report).toMatchObject({
      version: 'v0.1.0',
      userAgent: 'TestBrowser/1',
      class: 'rogue',
      dungeon: 7,
      level: 'hard',
      tick: 90,
      error: { message: 'broken', cause: { message: 'deeper' } },
      run: { id: 'a-1', ticks: 90 },
    });
    expect(report.error.stack).toContain('crash.test.ts');
  });

  it('keeps of the address the options of the game alone', () => {
    const error = new Error(`Failed to fetch ${ORIGIN}/play/assets/boot.js`);
    error.stack = `Error: x\n    at f (${ORIGIN}/play/assets/index.js:1:2)\n    at chrome-extension://abcdef/a.js:3:4`;

    const report = reportAfter(error);

    expect(report.address).toBe('?dungeon=7&class=rogue&level=hard');
    expect(report.error.message).toBe('Failed to fetch ./assets/boot.js');
    expect(report.error.stack).toBe(
      'Error: x\n    at f (./assets/index.js:1:2)\n    at extension:/a.js:3:4',
    );
    expect(JSON.stringify(report)).not.toMatch(/localhost|secret|abcdef/);
  });

  it('is made of a run that cannot be written any more, without it', () => {
    const made = crashing();
    made.crash.follow({
      ...made.game,
      run: () => {
        throw new Error('The recording is broken');
      },
    });
    made.throws(new Error('broken'));

    expect(made.shown[0]?.report()).not.toHaveProperty('run');
  });
});

const { room } = dungeonOf(3);
const practice = entry(ROOMS, 'practice');
let world: World;
let practiceWorld: World;
beforeAll(async () => {
  world = await createWorld(worldBoxesOf(room, PIECES, BURNABLES));
  practiceWorld = await createWorld(worldBoxesOf(practice, PIECES, BURNABLES));
});

/** The world, of which each question throws while it is broken. */
function breakable(whole: World): { world: World; breaks: (broken: boolean) => void } {
  let broken = false;
  const world = new Proxy(whole, {
    get: (target, key) => {
      if (broken) throw new Error('The physics broke');
      const value: unknown = Reflect.get(target, key);
      return typeof value === 'function' ? (value.bind(target) as unknown) : value;
    },
  });
  return {
    world,
    breaks: (next) => {
      broken = next;
    },
  };
}

const ADDRESS = '?dungeon=3&resume=1';

/** A page that plays a run, with all that the game keeps in the browser. */
function page(held = fakeStorage(), on: Partial<DuelOptions> = {}) {
  const options = readOptions(ADDRESS);
  const duel = createDuel({ room, seed: options.seed, level: options.level, world, ...on });
  const store = sealable(createStore(() => held));
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { hidden: false });
  const saving = attachSaving(duel, options, {
    store,
    notSaved: { hidden: true },
    window,
    document,
    newId: () => 'a-1',
    now: () => new Date('2026-12-28T12:00:00.000Z'),
    address: { href: () => ORIGIN, replace: () => undefined, reload: () => undefined },
  });
  const ticks = (count: number): void => {
    for (let i = 0; i < count; i++) duel.tick();
  };
  const leave = (): void => {
    window.dispatchEvent(new Event('pagehide'));
    document.hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
  };
  return { duel, held, store, saving, ticks, leave };
}

describe('after an error nothing is written', () => {
  /** A run that is saved, and then has not been written for a while, as the page fails. */
  const failed = () => {
    const made = page();
    made.store.write('settings', '{"loudness":40}');
    made.ticks(150);
    made.saving.write();
    made.ticks(100);
    const before = [...made.held.items];
    made.store.seal();
    return { ...made, before };
  };

  it('not even by trying, of a run that a tick has left broken', () => {
    const { duel, saving, leave } = failed();
    const asked = vi.spyOn(duel, 'lastCheckpoint').mockImplementation(() => {
      throw new Error('There is no checkpoint');
    });
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    saving.stop();
    saving.write();
    leave();

    expect(asked).not.toHaveBeenCalled();
    expect(logged).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it.each<[string, (made: ReturnType<typeof failed>) => void]>([
    [
      'as the page is left, hidden or shown again',
      ({ leave }) => {
        leave();
      },
    ],
    [
      'at a halt',
      ({ saving }) => {
        saving.write();
      },
    ],
    [
      'on the ticks of a run that goes on',
      ({ ticks }) => {
        ticks(500);
      },
    ],
    [
      'as the run is begun again',
      ({ duel }) => {
        duel.restart();
      },
    ],
    [
      'as it is given up for another page',
      ({ duel }) => {
        duel.abandon();
      },
    ],
    [
      'as a saved run is given up',
      ({ store }) => {
        giveUpSavedRun(store);
      },
    ],
    [
      'as it is forgotten',
      ({ store }) => {
        removeSavedRun(store);
      },
    ],
    [
      'as it is marked as one that differs',
      ({ store }) => {
        markDiffers(store, store.read('run') ?? '', 3);
      },
    ],
    [
      'as a setting is changed',
      ({ store }) => {
        createPageSettings(store).change({ shake: 0 });
      },
    ],
  ])('%s', (_, act) => {
    const made = failed();

    act(made);
    made.leave();

    expect([...made.held.items]).toEqual(made.before);
  });

  it('as a run ends, whose save stays as it was', () => {
    // The player with 1 of health, whom the dummy of the practice room soon kills.
    const { duel, held, store, ticks } = page(fakeStorage(), {
      room: practice,
      world: practiceWorld,
      adapt: (setup) => ({
        ...setup,
        characters: setup.characters.map((spawn, id) =>
          id === 0 ? { ...spawn, character: { ...spawn.character, health: 1 } } : spawn,
        ),
      }),
    });
    ticks(120);
    const before = [...held.items];
    store.seal();

    while (!duel.ending && duel.sim.tick < 3000) duel.tick();

    expect(duel.ending).not.toBeNull();
    expect(before).not.toEqual([]);
    expect([...held.items]).toEqual(before);
  });

  it('by a run that is run again, whatever comes of it', async () => {
    const first = page();
    first.ticks(150);
    first.saving.write();
    const before = [...first.held.items];
    const second = page(first.held);
    second.store.seal();
    const ask = vi.fn(() => Promise.resolve(true));
    const taken = await openingOf(readOptions(ADDRESS), second.store, ask);
    if (taken === null || taken === 'title') throw new Error('No run is taken up');

    await takeUp(second.duel, taken, { store: second.store, progress: () => undefined });
    second.leave();

    expect([...second.held.items]).toEqual(before);
    expect(findSavedRun(second.store)?.kind).toBe('run');
  });

  it('gives the run up to the report as it is, ticks that were never written too', () => {
    const { saving, ticks, store } = page();
    ticks(150);
    store.seal();
    ticks(50);

    expect(saving.file()).toMatchObject({ id: 'a-1', dungeon: 3, ticks: 200 });
  });

  it.each([130, 119, 120])(
    'gives a run whose tick threw up to the report with that tick, after %i good ones',
    (good) => {
      const failing = breakable(world);
      const { duel, saving, ticks } = page(fakeStorage(), { world: failing.world });
      ticks(good);
      duel.play([{ kind: 'drop', character: 0 }]);
      failing.breaks(true);
      expect(() => {
        duel.tick();
      }).toThrow('The physics broke');

      const read = readRunFile(saving.file());

      failing.breaks(false);
      if (!read.ok) throw new Error(`The run of the report is refused: ${read.refusal.reason}`);
      expect(read.recording.ticks).toBe(good + 1);
      expect(read.recording.commands.at(-1)?.tick).toBe(good + 1);
      // Run again it comes to the same tick, and what broke there breaks again.
      const again = (): unknown =>
        replay(duel.recording(), failing.world, ({ tick }) => {
          failing.breaks(tick === good);
        });
      expect(again).toThrow('The physics broke');
      const checked = duel.recording().checkpoints.map(({ tick }) => tick);
      expect(checked).toEqual(good < 120 ? [60, good + 1] : [60, 120, good + 1]);
    },
  );

  it('keeps no checkpoint of the broken tick where a saved run threw as it was run again', () => {
    const failing = breakable(world);
    const { duel } = page(fakeStorage(), { world: failing.world });
    // As the catch-up does it: a full second of which the save has no checkpoint.
    for (let i = 0; i < 120; i++) duel.tick([], false);
    failing.breaks(true);
    expect(() => {
      duel.tick([], false);
    }).toThrow('The physics broke');

    expect(duel.recording().checkpoints.map(({ tick }) => tick)).toEqual([121]);
  });

  it('stops a saved run that is still being run again, and marks nothing', async () => {
    const first = page();
    first.ticks(600);
    first.saving.write();
    const second = page(first.held);
    const ask = vi.fn(() => Promise.resolve(true));
    const taken = await openingOf(readOptions(ADDRESS), second.store, ask);
    if (taken === null || taken === 'title') throw new Error('No run is taken up');
    let clock = 0;

    const took = await takeUp(second.duel, taken, {
      store: second.store,
      progress: () => undefined,
      // Each look at the clock ends a part, and the page fails in the first pause.
      now: () => (clock += 100),
      breathe: () => Promise.resolve(),
      stopped: () => true,
    });

    expect(took).toBe(false);
    expect(second.duel.sim.tick).toBeLessThan(600);
    expect(findSavedRun(second.store)?.kind).toBe('run');
  });
});
