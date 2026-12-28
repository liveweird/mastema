// The finds as they are drawn (scene/finds.ts): the piece of its item where each lies, gone once it
// is taken. And what only a room with finds brings to a run.
import type { Room } from '@mastema/contracts';
import type { Command } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { DUNGEONS, entry, FEEL, ITEMS, PIECES, POTION, ROOMS } from '../src/content';
import { createDuel, setupOf } from '../src/duel';
import { createHudReader } from '../src/hud/state';
import { createPlayerView } from '../src/render/view';
import { catchUp } from '../src/save/catch-up';
import { dungeonOf } from '../src/dungeon';
import { createFindView, findStandings } from '../src/scene/finds';
import { boxesOf } from '../src/world/pieces';
import { headlessApp } from './headless';
import { withFinds } from './rooms';

const WARRIOR = 0;
const room = withFinds(entry(ROOMS, 'practice'), 1);
const interact: Command = { kind: 'interact', character: WARRIOR };

/** The view of the finds of a room, with an entity of nothing for each. */
function built(of: Room = room) {
  const duel = createDuel({ room: of, seed: 1, world: new FakeWorld(boxesOf(of, PIECES)) });
  const app = headlessApp();
  const places = findStandings(of.finds).map(() => {
    const place = new pc.Entity();
    app.root.addChild(place);
    return place;
  });
  const view = createFindView(
    duel,
    places.map((place) => ({ place })),
  );
  view.follow();
  return { duel, places, view };
}

describe('the finds as they are drawn', () => {
  it('are a flask where each potion lies', () => {
    expect(findStandings(room.finds)).toEqual(
      room.finds.map(({ position }) => ({ piece: 'flask', position, turn: 0 })),
    );
  });

  it('are gone once taken, and there again after a restart', () => {
    const { duel, places, view } = built();
    const drawn = () => places.map((place) => place.enabled);
    expect([drawn(), view.shown()]).toEqual([
      [true, true],
      [true, true],
    ]);

    duel.play([interact]);
    for (let tick = 0; tick < 40; tick++) duel.tick();
    view.follow();

    expect([drawn(), view.shown()]).toEqual([
      [false, true],
      [false, true],
    ]);

    duel.restart();
    view.follow();

    expect(drawn()).toEqual([true, true]);
  });

  it('are gone in a saved run that is taken up after one was picked up, and he carries it', async () => {
    const { duel, places, view } = built();
    const seen = createPlayerView(duel, WARRIOR, entry(FEEL, 'standard').view);
    const read = createHudReader(duel, WARRIOR, seen);

    const wrong = await catchUp({
      duel,
      recording: { ticks: 40, commands: [{ tick: 1, given: [interact] }], checkpoints: [] },
      now: () => 0,
      breathe: () => Promise.resolve(),
      progress: () => undefined,
    });
    view.follow();

    expect(wrong).toBeNull();
    expect(places.map((place) => place.enabled)).toEqual([false, true]);
    expect(read().slots.find(({ skill }) => skill === POTION)?.stock).toBe(1);
  });

  // It has a model and no box: nothing bumps into it, it casts no shadow and it hides nobody.
  it('are nothing to bump into', () => {
    const { room: dungeon } = dungeonOf(1);

    for (const { piece } of Object.values(ITEMS)) {
      expect(entry(PIECES, piece).boxes).toEqual([]);
      expect(entry(PIECES, piece).fades).toBe(false);
    }
    expect(boxesOf(dungeon, PIECES)).toEqual(boxesOf({ ...dungeon, finds: [] }, PIECES));
  });
});

describe('what lies in the rooms and dungeons of the game', () => {
  it('is an item there is, by the rooms and by the kinds of dungeon', () => {
    const named = [
      ...Object.values(ROOMS).flatMap(({ finds }) => finds.map(({ item }) => item)),
      ...Object.values(DUNGEONS).map(({ finds }) => finds.item),
    ];

    expect(named).toContain(POTION);
    expect(named.filter((item) => !Object.hasOwn(ITEMS, item))).toEqual([]);
  });

  // So that no other setup, fingerprint or kept file knows of items.
  it('brings the rules of the items to a run with finds, and to no other', () => {
    const bare = { ...room, finds: [] };

    expect(setupOf(room, 1).rules.items).toEqual(ITEMS);
    expect(setupOf(room, 1).finds).toEqual(room.finds);
    expect(setupOf(bare, 1).rules).not.toHaveProperty('items');
    expect(setupOf(bare, 1)).not.toHaveProperty('finds');
  });
});
