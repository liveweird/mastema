// Which games are saved, and what of the page has the run written at once (`src/page/save.ts`).
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { BURNABLES, PIECES } from '../src/content';
import { createDuel } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { readOptions } from '../src/options';
import { attachSaving, savedDungeon } from '../src/page/save';
import { readRunFile } from '../src/save/read';
import { readSavedRun } from '../src/save/stored';
import { createStore } from '../src/store/store';
import { worldBoxesOf } from '../src/world/pieces';
import { createWorld, type World } from '../src/world/world';
import { fakeStorage } from './fake-storage';

const { room } = dungeonOf(3);
let world: World;
beforeAll(async () => {
  world = await createWorld(worldBoxesOf(room, PIECES, BURNABLES));
});

/** A page with a game of this address, and what saving listens to on it. */
function page(query: string) {
  const options = readOptions(query);
  const duel = createDuel({ room, seed: options.seed, level: options.level, world });
  const storage = fakeStorage();
  const store = createStore(() => storage);
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { hidden: false });
  const notSaved = { hidden: true };
  const { write } = attachSaving(duel, options, {
    store,
    notSaved,
    window,
    document,
    newId: () => 'a-1',
    now: () => new Date('2026-12-28T12:00:00.000Z'),
    // What becomes of the address is in resume.test.ts.
    address: {
      href: () => `http://localhost:5180/${query}`,
      replace: () => undefined,
      reload: () => undefined,
    },
  });
  const ticks = (count: number): void => {
    for (let i = 0; i < count; i++) duel.tick();
  };
  const saved = (): number | null => {
    const read = readRunFile(readSavedRun(store));
    return read.ok ? read.file.ticks : null;
  };
  return { duel, storage, store, window, document, notSaved, write, ticks, saved };
}

describe('which games are saved', () => {
  it.each(['?dungeon=3', '?dungeon=3&class=rogue&seed=4', '?dungeon=0&hud=1'])(
    'a run: %s',
    (query) => {
      expect(savedDungeon(readOptions(query))).toBe(readOptions(query).dungeon);
    },
  );

  it.each([
    '?room=practice&class=rogue',
    '?room=duel',
    '?fight=two-skirmishers',
    '?dungeon=3&paused=1',
    '?dungeon=3&bench=1',
    '?shot=dungeon-nave',
    '?shot=dungeon-nave&bench=1',
  ])('no other: %s', (query) => {
    expect(savedDungeon(readOptions(query))).toBeNull();
    const { storage, window, write, ticks } = page(query);

    ticks(300);
    window.dispatchEvent(new Event('pagehide'));
    write();

    expect([...storage.items]).toEqual([]);
  });
});

describe('a run on the page', () => {
  it('says its level, on which it was made', () => {
    const { store, write, ticks } = page('?dungeon=3&level=hard');
    ticks(30);

    write();

    // Without the level it would read as Normal, and its fingerprint would be that of another run.
    expect(readRunFile(readSavedRun(store))).toMatchObject({ ok: true, file: { level: 'hard' } });
  });

  it('is written as the page is left', () => {
    const { window, ticks, saved } = page('?dungeon=3');
    ticks(30);

    window.dispatchEvent(new Event('pagehide'));

    expect(saved()).toBe(30);
  });

  it('is written as the tab is hidden, and not as it comes back', () => {
    const { document, ticks, saved } = page('?dungeon=3');
    ticks(30);

    document.dispatchEvent(new Event('visibilitychange'));
    expect(saved()).toBeNull();
    document.hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));

    expect(saved()).toBe(30);
  });

  it('is written where the page asks for it, as at a halt', () => {
    const { write, ticks, saved } = page('?dungeon=3');
    ticks(30);

    write();

    expect(saved()).toBe(30);
  });

  it('that is not saved is said so, until the next one begins', () => {
    const { duel, storage, notSaved, write, ticks } = page('?dungeon=3');
    ticks(30);
    write();
    storage.items.set('mastema.run', '{}');
    ticks(30);

    write();
    expect(notSaved.hidden).toBe(false);
    duel.restart();

    expect(notSaved.hidden).toBe(true);
  });
});

describe('a write that fails', () => {
  it('is told to the console and stops nothing, so that the menu of the halt opens', () => {
    const { duel, window, write, ticks } = page('?dungeon=3');
    ticks(30);
    Object.assign(duel, {
      lastCheckpoint: () => {
        throw new Error('broken');
      },
    });
    const told = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(write).not.toThrow();
    window.dispatchEvent(new Event('pagehide'));

    expect(told).toHaveBeenCalledWith(new Error('broken'));
    told.mockRestore();
  });
});
