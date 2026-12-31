// The finds as they are drawn (scene/finds.ts): the piece of its item where each lies, gone once it
// is taken. And what only a room with finds brings to a run.
import type { Room } from '@mastema/contracts';
import { type Command, hashSim, liesAt } from '@mastema/sim';
import { FakeWorld, hurt } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { BURNABLES, DUNGEONS, entry, FEEL, ITEMS, PIECES, POTION, ROOMS } from '../src/content';
import { CLASSES } from '../src/classes';
import { createDuel, type DuelOptions, setupOf, withClass } from '../src/duel';
import { createHudReader, ELIXIR_SLOT } from '../src/hud/state';
import { createPlayerView } from '../src/render/view';
import { catchUp } from '../src/save/catch-up';
import { dungeonOf } from '../src/dungeon';
import { createRise } from '../src/scene/drawn-stone';
import { createFindView, findStandings, withoutDrops } from '../src/scene/finds';
import { boxesOf } from '../src/world/pieces';
import { headlessApp } from './headless';
import { withDrop, withFinds, withFindsOf, withFrailFoe } from './rooms';

const WARRIOR = 0;
const room = withFinds(entry(ROOMS, 'practice'), 1);
const interact: Command = { kind: 'interact', character: WARRIOR };

/** The view of the finds of a room, with an entity of nothing for each. */
function built(of: Room = room, player: number | null = WARRIOR, adapt?: DuelOptions['adapt']) {
  const duel = createDuel({
    room: of,
    seed: 1,
    world: new FakeWorld(boxesOf(of, PIECES, BURNABLES)),
    adapt,
  });
  const app = headlessApp();
  const places = findStandings(of.finds).map(() => {
    const place = new pc.Entity();
    app.root.addChild(place);
    return place;
  });
  /** What each was told to draw last. */
  const shares = places.map(() => 1);
  const view = createFindView(
    duel,
    player ?? undefined,
    of.finds,
    places.map((place, i) => ({ place, setOpacity: (share: number) => (shares[i] = share) })),
    createRise(of, duel),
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

  it('are a phial where each elixir lies, each of its own colour', () => {
    const elixirs = entry(ROOMS, 'practice').finds.filter(
      ({ item }) => entry(ITEMS, item).slot === 'elixir',
    );

    expect(findStandings(elixirs).map(({ piece }) => piece)).toEqual([
      'phial-swiftness',
      'phial-owls-eyes',
      'phial-stoneskin',
    ]);
  });

  it('leave an elixir at work in a saved run that is taken up again', async () => {
    const drink: Command = { kind: 'use', character: WARRIOR, skill: 'elixir-of-swiftness' };
    const of = withFindsOf(entry(ROOMS, 'practice'), ['elixir-of-swiftness']);
    const commands = [
      { tick: 1, given: [interact] },
      { tick: 60, given: [drink] },
    ];
    /** The same run played through, as it was before the page was left. */
    const played = built(of).duel;
    while (played.sim.tick < 200) {
      played.play(commands.find(({ tick }) => tick === played.sim.tick + 1)?.given ?? []);
      played.tick();
    }
    const { duel } = built(of);
    const seen = createPlayerView(duel, WARRIOR, entry(FEEL, 'standard').view);
    const read = createHudReader(duel, WARRIOR, seen);

    const wrong = await catchUp({
      duel,
      recording: { ticks: 200, commands, checkpoints: [] },
      now: () => 0,
      breathe: () => Promise.resolve(),
      progress: () => undefined,
    });

    expect(wrong).toBeNull();
    expect(hashSim(duel.sim)).toBe(hashSim(played.sim));
    expect(read().effects).toEqual([{ effect: 'swiftness', name: 'Swiftness', seconds: 29 }]);
    expect(read().slots.find(({ skill }) => skill === ELIXIR_SLOT)?.stock).toBe(0);
  });

  it('are an axe where one lies, drawn for the Warrior and not for one whom it does not fit', () => {
    const lying = withFindsOf(entry(ROOMS, 'practice'), ['axe', POTION]);
    expect(findStandings(lying.finds).map(({ piece }) => piece)).toEqual(['axe', 'flask']);

    const enabled = (of: Room, player: number | null = WARRIOR) =>
      built(of, player).places.map((place) => place.enabled);
    expect(enabled(lying)).toEqual([true, true]);
    for (const name of ['rogue', 'hunter'] as const) {
      expect(enabled(withClass(lying, CLASSES[name]))).toEqual([false, true]);
    }
    // With no player there is nobody to leave it out for.
    expect(enabled(withClass(lying, CLASSES.rogue), null)).toEqual([true, true]);
  });

  // It has a model and no box: nothing bumps into it, it casts no shadow and it hides nobody.
  it('are nothing to bump into', () => {
    const { room: dungeon } = dungeonOf(1);

    for (const { piece } of Object.values(ITEMS)) {
      expect(entry(PIECES, piece).boxes).toEqual([]);
      expect(entry(PIECES, piece).fades).toBe(false);
    }
    expect(boxesOf(dungeon, PIECES, BURNABLES)).toEqual(
      boxesOf({ ...dungeon, finds: [] }, PIECES, BURNABLES),
    );
  });
});

/** The Warrior within reach of the one who holds a potion, and facing him. */
const held = (): Room => {
  const practice = withDrop(entry(ROOMS, 'practice'));
  return {
    ...practice,
    spawns: practice.spawns.map((spawn) =>
      spawn.control === 'player' && spawn.character === 'warrior'
        ? { ...spawn, position: { x: 0.2, y: 0, z: 0 } }
        : spawn,
    ),
  };
};

/** The holder stands at x = −1. A blow that fells the frail one, and the time until the Warrior is free again. */
const fellingIt: readonly Command[] = [
  { kind: 'aim', character: WARRIOR, x: -1, z: 0 },
  { kind: 'use', character: WARRIOR, skill: 'overhead-smash' },
];
const FELLED = 110;
/** He walks off, away from the body and with his back to it. */
const away: readonly Command[] = [
  { kind: 'move', character: WARRIOR, x: 1, z: 0, pace: 'walk' },
  { kind: 'aim', character: WARRIOR, x: 100, z: 0 },
];
const lookBack: readonly Command[] = [
  { kind: 'move', character: WARRIOR, x: 0, z: 0, pace: 'walk' },
  { kind: 'aim', character: WARRIOR, x: -1, z: 0 },
];

describe('a find that somebody holds, as it is drawn', () => {
  /** The view of the run with the holder, a way to tick it, and whether the flask is drawn. */
  function dropped(player: number | null = WARRIOR) {
    const { duel, places, view } = built(held(), player, withFrailFoe);
    const tell = (ticks: number, ...commands: Command[]): boolean | undefined => {
      if (commands.length > 0) duel.play(commands);
      for (let tick = 0; tick < ticks; tick++) duel.tick();
      view.follow();
      return view.shown()[0];
    };
    return { duel, places, tell };
  }

  it('is not drawn while its holder lives, seen or not, and with no player either', () => {
    expect(dropped().tell(30)).toBe(false);
    expect(dropped(null).tell(30)).toBe(false);
  });

  it('is drawn where it lies by the fallen body, once the player sees the place', () => {
    const { duel, places, tell } = dropped();
    expect(tell(FELLED, ...fellingIt)).toBe(true);
    expect(duel.sim.characters[1]?.dead).toBe(true);

    const lies = { x: 0, y: 0, z: 0 };
    expect(liesAt(duel.sim, 0, lies)).toBe(true);
    // Not at the body, so that it is not the holder that the picture follows.
    expect(lies.x).not.toBeCloseTo(duel.sim.characters[1]?.position.x ?? 0, 1);
    const at = places[0]?.getLocalPosition();
    expect(at?.x).toBeCloseTo(lies.x, 5);
    expect(at?.y).toBeCloseTo(lies.y, 5);
    expect(at?.z).toBeCloseTo(lies.z, 5);
  });

  it('is drawn on the roof of a reliquary that it came to lie in', () => {
    const first = dropped();
    first.tell(FELLED, ...fellingIt);
    const lies = { x: 0, y: 0, z: 0 };
    liesAt(first.duel.sim, 0, lies);
    const over: Room = { ...held(), treasures: [{ position: { ...lies }, worth: 0 }] };
    const { duel, places, view } = built(over, WARRIOR, withFrailFoe);

    duel.play(fellingIt);
    for (let tick = 0; tick < FELLED; tick++) duel.tick();
    view.follow();

    const at = places[0]?.getLocalPosition();
    expect(at?.x).toBeCloseTo(lies.x, 5);
    expect(at?.y).toBeCloseTo(lies.y + 0.68, 5);
    expect(at?.z).toBeCloseTo(lies.z, 5);
  });

  it('is not drawn while the player does not see it, and is for one who has no player', () => {
    const { tell } = dropped();
    const all = dropped(null);
    tell(FELLED, ...fellingIt);
    all.tell(FELLED, ...fellingIt);

    expect(tell(60, ...away)).toBe(false);
    expect(all.tell(60, ...away)).toBe(true);
    tell(1, ...lookBack);
    expect(tell(30)).toBe(true);
  });

  it('is drawn wherever it lies once the player is dead', () => {
    const { duel, tell } = dropped();
    tell(FELLED, ...fellingIt);
    expect(tell(60, ...away)).toBe(false);

    hurt(duel.sim, WARRIOR, 1000);

    expect(tell(1)).toBe(true);
  });

  // For the cut (render/loose.ts).
  it('is loose, and nowhere while its holder lives', () => {
    const { duel, view } = built(held(), WARRIOR, withFrailFoe);
    const [one, ...others] = view.loose;
    const under = { x: 0, y: 0, z: 0 };
    expect(others).toEqual([]);
    expect(one?.where(duel.sim, under)).toBe('gone');

    duel.play(fellingIt);
    for (let tick = 0; tick < FELLED; tick++) duel.tick();

    expect(one?.where(duel.sim, under)).toBe('lies');
    const lies = { x: 0, y: 0, z: 0 };
    liesAt(duel.sim, 0, lies);
    expect(under).toEqual(lies);
    // What nobody holds is a thing of the room.
    expect(built().view.loose).toEqual([]);
  });

  it('is gone once taken, and hidden again after a restart', () => {
    const { duel, tell } = dropped();
    tell(FELLED, ...fellingIt);

    expect(tell(40, interact)).toBe(false);
    expect(duel.sim.characters[1]?.dead).toBe(true);

    duel.restart();

    expect(tell(1)).toBe(false);
  });

  it('lies on the floor in a saved run that is taken up after its holder fell', async () => {
    const commands = [{ tick: 1, given: fellingIt }];
    const played = built(held(), WARRIOR, withFrailFoe);
    while (played.duel.sim.tick < 200) {
      played.duel.play(played.duel.sim.tick === 0 ? fellingIt : []);
      played.duel.tick();
    }
    played.view.follow();
    const { duel, places, view } = built(held(), WARRIOR, withFrailFoe);

    const wrong = await catchUp({
      duel,
      recording: { ticks: 200, commands, checkpoints: [] },
      now: () => 0,
      breathe: () => Promise.resolve(),
      progress: () => undefined,
    });
    view.follow();

    expect(wrong).toBeNull();
    expect(hashSim(duel.sim)).toBe(hashSim(played.duel.sim));
    expect([view.shown(), played.view.shown()]).toEqual([[true], [true]]);
    expect(places[0]?.getLocalPosition()).toEqual(played.places[0]?.getLocalPosition());
  });

  it('is no thing of the room, for the cut or the fade', () => {
    const lying = { item: POTION, position: { x: 0, y: 0, z: 0 }, heldBy: null };
    const pieces = ['wall', 'reliquary', 'flask', 'dropped flask', 'phial'];

    expect(withoutDrops(pieces, [lying, { ...lying, heldBy: 1 }, lying])).toEqual([
      'wall',
      'reliquary',
      'flask',
      'phial',
    ]);
    expect(withoutDrops(pieces, [])).toEqual(pieces);
  });
});

describe('what lies in the rooms and dungeons of the game', () => {
  it('is an item there is, by the rooms and by the kinds of dungeon', () => {
    const named = [
      ...Object.values(ROOMS).flatMap(({ finds }) => finds.map(({ item }) => item)),
      ...Object.values(DUNGEONS).flatMap(({ finds, drops }) =>
        [...finds, ...drops].flatMap(({ items }) => items),
      ),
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
    expect(setupOf(bare, 1).rules).not.toHaveProperty('skills');
    expect(setupOf(bare, 1)).not.toHaveProperty('finds');
  });
});
