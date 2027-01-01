// What the page of a run does with what is saved (`src/page/resume.ts`), how its address follows its
// save and when a kept page loads anew (`src/page/save.ts`), and what the title offers for each state
// of the store (`src/page/offer.ts`).
import { beforeAll, describe, expect, it } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS } from '../src/content';
import { createDuel, type DuelOptions } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { readOptions } from '../src/options';
import { offerOf } from '../src/page/offer';
import { openingOf } from '../src/page/resume';
import { attachSaving } from '../src/page/save';
import { showsTitle } from '../src/page/start';
import { createRestart, withDungeon, withResume } from '../src/restart';
import { readRecord } from '../src/save/record';
import { findSavedRun, type SavedRun } from '../src/save/saved';
import { giveUpSavedRun } from '../src/save/stored';
import { createStore } from '../src/store/store';
import { worldBoxesOf } from '../src/world/pieces';
import { createWorld, type World } from '../src/world/world';
import { type FakeStorage, fakeStorage } from './fake-storage';

const rooms = { dungeon: dungeonOf(3).room, practice: entry(ROOMS, 'practice') };
let worlds: Readonly<Record<keyof typeof rooms, World>>;
beforeAll(async () => {
  worlds = {
    dungeon: await createWorld(worldBoxesOf(rooms.dungeon, PIECES, BURNABLES)),
    practice: await createWorld(worldBoxesOf(rooms.practice, PIECES, BURNABLES)),
  };
});

/** The player with 1 of health, so that the dummy of the practice room soon ends the run. */
const frail: DuelOptions['adapt'] = (setup) => ({
  ...setup,
  characters: setup.characters.map((spawn, id) =>
    id === 0 ? { ...spawn, character: { ...spawn.character, health: 1 } } : spawn,
  ),
});

const ORIGIN = 'http://localhost:5180/';

/** A page of this address with its game and its saving, as `halt-menu.ts` attaches it. */
function page(
  query: string,
  storage: FakeStorage = fakeStorage(),
  { room = 'dungeon', adapt }: { room?: keyof typeof rooms; adapt?: DuelOptions['adapt'] } = {},
) {
  const options = readOptions(query);
  const world = worlds[room];
  const duel = createDuel({ room: rooms[room], seed: options.seed, world, adapt });
  let ids = 0;
  const store = createStore(() => storage);
  const window = new EventTarget();
  const bar = { href: ORIGIN + query, reloads: 0 };
  const saved = findSavedRun(store);
  const { write } = attachSaving(duel, options, {
    store,
    notSaved: { hidden: true },
    window,
    document: Object.assign(new EventTarget(), { hidden: false }),
    newId: () => `a-${String(++ids)}`,
    now: () => new Date('2026-12-28T12:00:00.000Z'),
    taken: options.resume && saved?.kind === 'run' ? saved : undefined,
    address: {
      href: () => bar.href,
      replace: (href) => {
        bar.href = href;
      },
      reload: () => {
        bar.reloads += 1;
      },
    },
  });
  const restart = createRestart({
    duel,
    anyTime: true,
    newSeed: () => 9,
    showSeed: () => undefined,
    refused: () => undefined,
    elsewhere: () => {
      bar.href = withDungeon(bar.href, 4);
    },
  });
  const ticks = (count: number): void => {
    for (let i = 0; i < count; i++) duel.tick();
  };
  /** As a browser shows a page that it has kept, on Back or Forward. */
  const shownAgain = (persisted: boolean): void => {
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));
  };
  /** Runs the game until its run is over. */
  const toTheEnd = (): void => {
    while (!duel.ending && duel.sim.tick < 3000) duel.tick();
  };
  return { duel, storage, store, window, bar, write, restart, ticks, toTheEnd, shownAgain };
}

/** A page whose run ends before long: the store is that of a run, the room is not. */
const deadly = () => page(RUN, fakeStorage(), { room: 'practice', adapt: frail });

const RUN = '?dungeon=3&class=warrior';
const resumes = (href: string): boolean => new URL(href).searchParams.get('resume') === '1';

describe('the address of a run', () => {
  it('takes resume=1 once the store holds the run, so that a reload goes on with it', () => {
    const { bar, ticks } = page(RUN);

    ticks(119);
    expect(bar.href).toBe(ORIGIN + RUN);
    ticks(1);

    expect(bar.href).toBe(`${ORIGIN}${RUN}&resume=1`);
  });

  it('takes it as the page is left before the first write of the 2 s', () => {
    const { bar, window, ticks } = page(RUN);
    ticks(30);

    window.dispatchEvent(new Event('pagehide'));

    expect(resumes(bar.href)).toBe(true);
  });

  it('loses it as R begins anew, and takes it again with the new run', () => {
    const { bar, restart, ticks } = page(RUN);
    ticks(120);

    restart('same');
    expect(resumes(bar.href)).toBe(false);
    ticks(120);

    expect(resumes(bar.href)).toBe(true);
  });

  it('never carries it to the other dungeon that N opens', () => {
    const { bar, restart, ticks } = page(RUN);
    ticks(120);

    restart('new');

    expect(bar.href).toBe(`${ORIGIN}?dungeon=4&class=warrior`);
    expect(resumes(withDungeon(`${ORIGIN}${RUN}&resume=1`, 4))).toBe(false);
  });

  it('loses it as the run ends', () => {
    const { bar, duel, ticks, toTheEnd } = deadly();
    ticks(120);
    expect(resumes(bar.href)).toBe(true);

    toTheEnd();

    expect(duel.ending).not.toBeNull();
    expect(resumes(bar.href)).toBe(false);
  });

  it('gets no resume=1 for a run that the store never takes', () => {
    const full = fakeStorage();
    full.setItem = () => {
      throw new Error('full');
    };
    const { bar, ticks } = page(RUN, full);

    ticks(240);

    expect(bar.href).toBe(ORIGIN + RUN);
  });

  it('is read as an option, which only a run has', () => {
    expect(readOptions('?dungeon=3&resume=1').resume).toBe(true);
    for (const query of [RUN, '?resume=1', '?room=duel&resume=1', '?dungeon=3&resume=0']) {
      expect(readOptions(query).resume).toBe(false);
    }
    expect(readOptions('?dungeon=3&resume=1&paused=1').resume).toBe(false);
    expect(readOptions('?dungeon=3&resume=1&bench=1').resume).toBe(false);
    expect(showsTitle('?resume=1')).toBe(false);
  });

  it('keeps all else that it says', () => {
    const href = `${ORIGIN}?dungeon=3&width=160&class=rogue`;
    expect(withResume(href, true)).toBe(`${href}&resume=1`);
    expect(withResume(`${href}&resume=1`, false)).toBe(href);
  });
});

describe('a kept page that is shown again, on Back or Forward', () => {
  it('loads anew where another page has saved since', () => {
    const { storage, bar, write, ticks, shownAgain } = page(RUN);
    ticks(30);
    write();

    shownAgain(true);
    expect(bar.reloads).toBe(0);
    storage.items.set('mastema.run', '{}');
    shownAgain(false);
    expect(bar.reloads).toBe(0);
    shownAgain(true);

    expect(bar.reloads).toBe(1);
  });

  it('stays as it is where its run has ended here', () => {
    const { bar, ticks, toTheEnd, shownAgain } = deadly();
    ticks(120);
    toTheEnd();

    shownAgain(true);

    expect(bar.reloads).toBe(0);
  });

  it('loads anew where another run has been saved since its own ended, which R would give up', () => {
    const { storage, bar, ticks, toTheEnd, shownAgain } = deadly();
    ticks(120);
    toTheEnd();
    storage.items.set('mastema.run', '{}');

    shownAgain(true);

    expect(bar.reloads).toBe(1);
  });

  it.each([1, 300])('loads anew where N gave its run up, after %i ticks', (played) => {
    const { bar, restart, ticks, shownAgain } = page(RUN);
    ticks(played);
    restart('new');

    shownAgain(true);

    expect(bar.reloads).toBe(1);
  });

  it('loads anew at its first tick where another page has saved since', () => {
    const { storage, bar, shownAgain } = page(RUN);

    shownAgain(true);
    expect(bar.reloads).toBe(0);
    storage.items.set('mastema.run', '{}');
    shownAgain(true);

    expect(bar.reloads).toBe(1);
  });

  it('stays as it is where the store takes no more, so that the run goes on', () => {
    const storage = fakeStorage();
    const { bar, ticks, shownAgain } = page(RUN, storage);
    ticks(120);
    storage.setItem = () => {
      throw new Error('full');
    };
    ticks(120);

    shownAgain(true);

    expect(bar.reloads).toBe(0);
  });
});

/** A storage with a run of 130 ticks of dungeon 3, played as the Warrior. */
function withARun(): FakeStorage {
  const storage = fakeStorage();
  const { duel, write, ticks } = page(RUN, storage);
  // A command, so that the run has a chunk of them.
  duel.play([{ kind: 'aim', character: 0, x: 1, z: 2 }]);
  ticks(130);
  write();
  return storage;
}

/** What the page of this address does, and what it asks, which is answered with `givesUp`. */
async function opening(query: string, storage: FakeStorage, givesUp = false) {
  const asked: string[] = [];
  const opened = await openingOf(
    readOptions(query),
    createStore(() => storage),
    (line) => {
      asked.push(line);
      return Promise.resolve(givesUp);
    },
  );
  return { opened, asked };
}

const OTHERS = ['?dungeon=4&class=warrior', '?dungeon=3&class=rogue'];
const LINE = 'Warrior · Dungeon 3 · 2 s played';

describe('the page of a run', () => {
  // A reload in the first 2 s, or right after R, may come by the address without `resume=1`.
  it.each([`${RUN}&resume=1`, RUN, '?dungeon=3'])(
    'takes up the saved run of its dungeon and class, asking nothing: %s',
    async (query) => {
      const { opened, asked } = await opening(query, withARun());

      expect(opened).toMatchObject({ kind: 'run', file: { id: 'a-1', ticks: 130 } });
      expect(asked).toEqual([]);
    },
  );

  it.each([RUN, `${RUN}&resume=1`])('begins anew where nothing is saved: %s', async (query) => {
    expect(await opening(query, fakeStorage())).toEqual({ opened: null, asked: [] });
  });

  it.each(OTHERS)('asks before it takes the place of another run: %s', async (query) => {
    const storage = withARun();
    const before = [...storage.items];

    expect(await opening(query, storage)).toEqual({ opened: 'title', asked: [LINE] });
    expect([...storage.items]).toEqual(before);
  });

  it.each(OTHERS)('gives that run up and begins where told to: %s', async (query) => {
    const storage = withARun();

    expect(await opening(query, storage, true)).toEqual({ opened: null, asked: [LINE] });
    expect([...storage.items.keys()]).toEqual(['mastema.record']);
    expect(readRecord(createStore(() => storage))).toMatchObject([
      { id: 'a-1', outcome: 'givenUp' },
    ]);
  });

  it('asks before it takes the place of a refused run of its own dungeon', async () => {
    const storage = withARun();
    storage.items.delete('mastema.run.0');

    expect(await opening(RUN, storage)).toEqual({ opened: 'title', asked: [LINE] });
  });

  it.each([...OTHERS.map((query) => `${query}&resume=1`)])(
    'leads to the title, which says what is in the way, with resume=1: %s',
    async (query) => {
      const storage = withARun();
      const before = [...storage.items];

      expect(await opening(query, storage, true)).toEqual({ opened: 'title', asked: [] });
      expect([...storage.items]).toEqual(before);
    },
  );

  it('leads to the title where the save is refused and the address has resume=1', async () => {
    const storage = withARun();
    storage.items.delete('mastema.run.0');

    expect(await opening(`${RUN}&resume=1`, storage)).toEqual({ opened: 'title', asked: [] });
  });

  it.each([
    '?room=practice',
    '?dungeon=4&paused=1',
    '?dungeon=4&bench=1',
    '?shot=dungeon-nave',
    '?fight=two-skirmishers',
  ])('asks nothing of a game that is not saved: %s', async (query) => {
    const storage = withARun();
    const before = [...storage.items];

    expect(await opening(query, storage)).toEqual({ opened: null, asked: [] });
    expect([...storage.items]).toEqual(before);
  });

  it('asks nothing after N, which has given the run up', async () => {
    const storage = fakeStorage();
    const { bar, restart, ticks } = page(RUN, storage);
    ticks(130);
    restart('new');

    expect(await opening(new URL(bar.href).search, storage)).toEqual({ opened: null, asked: [] });
  });

  // The title's start and "Begin its dungeon again" do so before they leave (saved-run.ts).
  it('asks nothing after the title has given the run up', async () => {
    const storage = withARun();

    giveUpSavedRun(createStore(() => storage));

    expect(await opening(OTHERS[0] ?? '', storage)).toEqual({ opened: null, asked: [] });
  });
});

const savedIn = (storage: FakeStorage): SavedRun | null => findSavedRun(createStore(() => storage));

describe('what the title offers', () => {
  it('is nothing where nothing is saved', () => {
    expect(offerOf(savedIn(fakeStorage()))).toBeNull();
  });

  it('is to continue a saved run, which says what it is', () => {
    expect(offerOf(savedIn(withARun()))).toEqual({
      line: 'Warrior · Dungeon 3 · 2 s played',
      reason: null,
      resume: '?dungeon=3&class=warrior&resume=1',
      again: null,
    });
  });

  it('counts minutes', () => {
    const saved = savedIn(withARun());
    if (saved?.kind !== 'run') throw new Error('There is no run');
    const long = { ...saved, file: { ...saved.file, ticks: 60 * 60 * 12 + 60 * 5 + 30 } };

    expect(offerOf(long)?.line).toBe('Warrior · Dungeon 3 · 12 min 5 s played');
  });

  it('is to begin its dungeon again, or to forget it, where it is refused', () => {
    const storage = withARun();
    storage.items.delete('mastema.run.0');

    expect(offerOf(savedIn(storage))).toEqual({
      line: 'Warrior · Dungeon 3 · 2 s played',
      reason: 'Its save cannot be read.',
      resume: null,
      again: '?dungeon=3&class=warrior',
    });
  });

  it('is only to forget it where neither dungeon nor class can be read', () => {
    const storage = fakeStorage({ 'mastema.run': '{' });

    expect(offerOf(savedIn(storage))).toEqual({
      line: 'A saved run',
      reason: 'Its save cannot be read.',
      resume: null,
      again: null,
    });
  });

  it.each([
    ['format', 'Another version of the game'],
    ['rules', 'rules of the game have changed'],
    ['generator', 'Dungeons are made differently'],
    ['content', 'content has changed'],
  ] as const)('says why in plain words: %s', (reason, words) => {
    const refused = { kind: 'refused', refusal: { reason }, facts: null, ticks: null } as const;
    expect(offerOf(refused)?.reason).toContain(words);
  });

  it('says where a run came out otherwise', () => {
    const refused = {
      kind: 'refused',
      refusal: { reason: 'checkpoint', differsAt: 60 * 250 },
      facts: null,
      ticks: null,
    } as const;
    expect(offerOf(refused)?.reason).toContain('4 min 10 s');
  });
});
