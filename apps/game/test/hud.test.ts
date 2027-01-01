import { arrowsIn, type Command, effectsOf, hasNoticed, type Setup } from '@mastema/sim';
import { FakeWorld, hurt, hurt as damage } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import {
  AMMUNITION,
  BURNABLES,
  CHARACTERS,
  ELIXIR,
  entry,
  FEEL,
  LIGHT_SOURCES,
  PIECES,
  POTION,
  ROOMS,
  SKILLS,
  WEAPON,
} from '../src/content';
import { CLASSES } from '../src/classes';
import { catchUp } from '../src/save/catch-up';
import { worldBoxesOf } from '../src/world/pieces';
import { createDuel, type Duel, type DuelListener, type DuelOptions, withClass } from '../src/duel';
import { chipText, harmOf } from '../src/hud/effects';
import { bindingsOf } from '../src/input/bindings';
import { keyPlace, KEYS } from '../src/input/keys';
import {
  createHudReader,
  ELIXIR_SLOT,
  FLASH_TICKS,
  keyOf,
  NOTICE_TICKS,
  promptFor,
  stateText,
  TORCH_SLOT,
  WEAPON_SLOT,
} from '../src/hud/state';
import { createTally, createTallyLine } from '../src/hud/tally';
import { createTreasureLine } from '../src/hud/treasure';
import { createPlayerView } from '../src/render/view';
import { END_DELAY } from '../src/restart';
import {
  strikeUntil,
  withBrute,
  withDrop,
  withElixir,
  withExit,
  withFinds,
  withFindsOf,
  withoutBrains,
  withPotions,
  withTreasure,
} from './rooms';
import { litArrow, shotNamed } from './lit';

const room = entry(ROOMS, 'practice');
const NUMBERS = entry(FEEL, 'standard').view;
const world = new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES));
const WARRIOR = 0;
const DUMMY = 1;

const use = (skill: string): Command => ({ kind: 'use', character: WARRIOR, skill });
/** At the dummy, so that the Bash finds its target. */
const atTheDummy: Command = { kind: 'aim', character: WARRIOR, x: -1, z: 0 };

function newHud(of = room, adapt?: DuelOptions['adapt']) {
  const duel = createDuel({ room: of, seed: 1, world, adapt });
  const read = createHudReader(duel, WARRIOR, createPlayerView(duel, WARRIOR, NUMBERS));
  // Nobody has noticed anybody before the first tick, so a target skill finds no target.
  duel.tick();
  return { duel, read };
}

function run(duel: Duel, ticks: number, ...commands: Command[]): void {
  duel.play(commands);
  for (let tick = 0; tick < ticks; tick++) duel.tick();
}

const slot = (view: ReturnType<ReturnType<typeof createHudReader>>, skill: string) => {
  const found = view.slots.find((each) => each.skill === skill);
  if (!found) throw new Error(`There is no slot for ${skill}`);
  return found;
};

describe('the tally of wins and deaths', () => {
  /** A tally that is told of ends, as a duel would tell it. */
  function counted() {
    const duel = createDuel({ room, seed: 1, world });
    let listener: DuelListener = {};
    const tally = createTally(
      {
        get sim() {
          return duel.sim;
        },
        listen: (to) => {
          listener = to;
        },
      },
      WARRIOR,
    );
    const end = (winner: 'adventurers' | 'greenskins' | null): void => {
      listener.ticked?.({ ...duel.sim, events: [{ kind: 'ended', winner }] }, []);
    };
    return { tally, end, listener: () => listener };
  }

  it('starts at nothing and counts each fight that ends', () => {
    const { tally, end } = counted();
    expect(tally).toEqual({ wins: 0, deaths: 0 });

    end('adventurers');
    end('greenskins');
    end('adventurers');
    // Both fell at once: he died.
    end(null);

    expect(tally).toEqual({ wins: 2, deaths: 2 });
  });

  it('is written out only when a count has changed, for it is asked on every frame', () => {
    const written: string[] = [];
    const line = createTallyLine((text) => {
      written.push(text);
    });
    const tally = { wins: 0, deaths: 0 };

    line(tally);
    line(tally);
    tally.wins = 1;
    line(tally);
    line(tally);
    tally.deaths = 2;
    line(tally);

    expect(written).toEqual(['Wins 0 · Deaths 0', 'Wins 1 · Deaths 0', 'Wins 1 · Deaths 2']);
  });

  it('keeps its count over a restart, and is part of what the HUD shows', () => {
    const { duel, read } = newHud();
    while (!duel.ending && duel.sim.tick < 2000) duel.tick();
    expect(read().tally).toEqual({ wins: 0, deaths: 1 });

    duel.restart();
    duel.tick();

    expect(read().tally).toEqual({ wins: 0, deaths: 1 });
  });
});

describe('a number that the panel changed', () => {
  it('shows in the skill row after the restart', () => {
    const warrior = entry(CHARACTERS, 'warrior');
    const { dodge } = warrior;
    const { duel, read } = newHud();
    Object.assign(dodge, { energy: 40 });
    try {
      expect(slot(read(), 'dodge').cost).toBe(25);
      duel.restart();
      expect(slot(read(), 'dodge').cost).toBe(40);
    } finally {
      Object.assign(dodge, { energy: 25 });
    }
  });
});

describe('the bars', () => {
  it('start full, and give the player’s health and energy', () => {
    const { read } = newHud();

    expect(read()).toMatchObject({
      health: 100,
      healthShare: 1,
      energy: 100,
      energyShare: 1,
    });
  });

  it('fall with what is taken', () => {
    const { duel, read } = newHud();

    run(duel, 45, use('cleave'));

    expect(read().energyShare).toBeLessThan(1);
    expect(read().energyShare).toBeCloseTo(read().energy / 100, 9);
  });

  it('give a bar to the enemy only once it is hurt, and none to the dead', () => {
    const { duel, read } = newHud();
    expect(read().foes).toMatchObject([{ id: DUMMY, shown: false, share: 1 }]);

    run(duel, 45, atTheDummy, use('cleave'));
    expect(read().foes).toEqual([
      {
        id: DUMMY,
        shown: true,
        share: expect.closeTo(2 / 3, 9) as number,
        strength: 1,
        harm: null,
      },
    ]);

    for (let i = 0; i < 4 && !duel.ending; i++) run(duel, 80, use('cleave'));
    expect(duel.sim.characters[DUMMY]?.dead).toBe(true);
    expect(read().foes[0]?.shown).toBe(false);
  });

  it('give the bar of an enemy as much as is drawn of it, and none to one he does not see', () => {
    const { duel, read } = newHud();
    run(duel, 60, atTheDummy, use('cleave'));
    expect(read().foes[0]).toMatchObject({ shown: true, strength: 1 });

    // He backs off, for within 2 m he sees all round, then turns his back on it.
    run(duel, 25, { kind: 'move', character: WARRIOR, x: 1, z: 0, pace: 'walk' });
    duel.play([{ kind: 'aim', character: WARRIOR, x: 600, z: 0 }]);
    const strengths: number[] = [];
    for (let tick = 0; tick < 30; tick++) {
      duel.tick();
      strengths.push(read().foes[0]?.strength ?? Number.NaN);
    }

    expect(duel.sim.tick).toBeLessThan(120);
    expect(strengths.some((strength) => strength > 0 && strength < 1)).toBe(true);
    expect(read().foes[0]).toMatchObject({ shown: false, strength: 0 });

    // Heard, it is still not seen: the dummy winds up at tick 120.
    run(duel, 125 - duel.sim.tick);
    expect(hasNoticed(duel.sim, WARRIOR, DUMMY)).toBe(true);
    expect(read().foes[0]?.shown).toBe(false);

    run(duel, 30, atTheDummy);
    expect(read().foes[0]).toMatchObject({ shown: true, strength: 1 });
  });

  it('do not tell of a wound that he did not see', () => {
    const { duel, read } = newHud();
    run(duel, 60, atTheDummy, use('cleave'));
    const { share } = read().foes[0] ?? { share: 0 };
    run(duel, 25, { kind: 'move', character: WARRIOR, x: 1, z: 0, pace: 'walk' });
    // Stopped a little after he turned away, while the bar still fades.
    duel.play([{ kind: 'aim', character: WARRIOR, x: 600, z: 0 }]);
    const fades = (): boolean => (read().foes[0]?.strength ?? 0) < 1;
    while (!fades() && duel.sim.tick < 119) duel.tick();
    const dummy = duel.sim.characters[DUMMY];
    if (!dummy) throw new Error('There is no dummy');
    (dummy.stats as { health: number }).health *= 2;

    duel.tick();

    expect(read().foes[0]).toMatchObject({ shown: true, share });
  });
});

describe('the skill row', () => {
  it('has its skills in order, then the guard, the dodge, the potion, the elixir and the weapon', () => {
    const { read } = newHud();

    expect(read().slots.map(({ skill }) => skill)).toEqual([
      'cleave',
      'shield-bash',
      'overhead-smash',
      'whirlwind',
      'hold-ground',
      'bandage',
      'guard',
      'dodge',
      'healing-potion',
      'elixir',
      'weapon',
    ]);
  });

  // No weapon of content fits them, so a slot for one would say 0 for ever.
  it.each(['rogue', 'hunter'] as const)('has no slot of a weapon for the %s', (name) => {
    const { read } = newHud(withClass(room, CLASSES[name]));

    expect(read().slots.map(({ skill }) => skill)).toContain('elixir');
    expect(read().slots.map(({ skill }) => skill)).not.toContain(WEAPON_SLOT);
  });

  it('marks the guard while it is up', () => {
    const { duel, read } = newHud();

    run(duel, 5, { kind: 'guard', character: WARRIOR, up: true });

    expect(slot(read(), 'guard')).toMatchObject({ inUse: true, unusable: false, refusal: null });
    run(duel, 30, { kind: 'guard', character: WARRIOR, up: false });
    expect(slot(read(), 'guard').inUse).toBe(false);
  });

  it('gives of each slot the glass it has and the picture on it', () => {
    const { read } = newHud();

    expect(read().slots.map(({ glass, picture }) => [glass, picture])).toEqual([
      ['blue', 'icon/skill/cleave'],
      ['green', 'icon/skill/shield-bash'],
      ['blue', 'icon/skill/overhead-smash'],
      ['blue', 'icon/skill/whirlwind'],
      ['green', 'icon/skill/hold-ground'],
      ['violet', 'icon/skill/bandage'],
      ['green', 'icon/skill/guard'],
      ['green', 'icon/skill/dodge'],
      ['violet', 'icon/item/healing-potion'],
      ['violet', 'icon/item/elixir-none'],
      ['blue', 'icon/item/weapon-none'],
    ]);
  });

  it('gives the cost of the dodge, and of nothing else', () => {
    const { read } = newHud();

    expect(read().slots.map(({ cost }) => cost)).toEqual([
      ...Array.from({ length: 7 }, () => null),
      25,
      null,
      null,
      null,
    ]);
  });

  it('gives the dead no cost to the dodge, and no reason', () => {
    const { duel, read } = newHud();
    while (!duel.ending && duel.sim.tick < 2000) duel.tick();
    expect(duel.sim.characters[WARRIOR]?.dead).toBe(true);

    expect(slot(read(), 'dodge')).toMatchObject({ unusable: true, refusal: null, cost: null });
  });

  it('gives the cost of the dodge only while nothing is against it', () => {
    const { duel, read } = newHud();
    run(duel, 30, { kind: 'guard', character: WARRIOR, up: true });
    expect(slot(read(), 'dodge').cost).toBe(25);

    for (let i = 0; i < 4; i++) run(duel, 100, use('overhead-smash'));
    while (slot(read(), 'dodge').refusal === null) run(duel, 1, use('cleave'));

    expect(slot(read(), 'dodge').cost).toBeNull();
  });

  it('marks the dodge while he dodges', () => {
    const { duel, read } = newHud();

    run(duel, 3, { kind: 'dodge', character: WARRIOR });

    expect(slot(read(), 'dodge').inUse).toBe(true);
    run(duel, 40);
    expect(slot(read(), 'dodge').inUse).toBe(false);
  });

  it('says when there is no energy to dodge, and flashes when it is asked for', () => {
    const { duel, read } = newHud();
    // Four dodges one after another spend all there is.
    for (let i = 0; i < 4; i++) run(duel, 30, { kind: 'dodge', character: WARRIOR });

    expect(slot(read(), 'dodge')).toMatchObject({
      refusal: 'energy',
      unusable: true,
      refused: false,
    });
    run(duel, 1, { kind: 'dodge', character: WARRIOR });
    expect(slot(read(), 'dodge').refused).toBe(true);
    run(duel, FLASH_TICKS);
    expect(slot(read(), 'dodge').refused).toBe(false);
  });

  it('marks the skill in use', () => {
    const { duel, read } = newHud();

    run(duel, 5, use('cleave'));

    const inUse = () =>
      read()
        .slots.filter((each) => each.inUse)
        .map(({ skill }) => skill);
    expect(inUse()).toEqual(['cleave']);
    run(duel, 100);
    expect(inUse()).toEqual([]);
  });

  it('says why a skill would be refused: cooldown, energy or target', () => {
    const { duel, read } = newHud();
    expect(slot(read(), 'shield-bash')).toMatchObject({ refusal: null, cooldown: 0 });

    // Aimed far from the dummy: nothing to bash.
    run(duel, 2, { kind: 'aim', character: WARRIOR, x: 1, z: 4 });
    expect(slot(read(), 'shield-bash')).toMatchObject({ refusal: 'target', unusable: true });

    run(duel, 60, atTheDummy, use('shield-bash'));
    expect(slot(read(), 'shield-bash')).toMatchObject({ refusal: 'cooldown' });
    expect(slot(read(), 'shield-bash').cooldown).toBeGreaterThan(150);
    const { cooldown, left } = slot(read(), 'shield-bash');
    // Its Bash takes 4 s to come again.
    expect(left).toBeCloseTo(cooldown / (4 * 60), 9);
    expect(slot(read(), 'cleave').left).toBe(0);
  });

  it('refuses the Smash for want of energy, and flashes when it is asked for', () => {
    const { duel, read } = newHud();
    // One Smash after another, each as soon as he is free, outruns the refill.
    for (let i = 0; i < 4; i++) run(duel, 100, use('overhead-smash'));
    expect(slot(read(), 'overhead-smash')).toMatchObject({ refusal: 'energy', refused: false });

    run(duel, 1, use('overhead-smash'));

    expect(slot(read(), 'overhead-smash')).toMatchObject({ refusal: 'energy', refused: true });
  });

  it('flashes a refused skill for a moment', () => {
    const { duel, read } = newHud();
    run(duel, 60, atTheDummy, use('shield-bash'));
    expect(slot(read(), 'shield-bash').refused).toBe(false);

    run(duel, 1, use('shield-bash'));
    expect(slot(read(), 'shield-bash').refused).toBe(true);
    run(duel, FLASH_TICKS - 1);
    expect(slot(read(), 'shield-bash').refused).toBe(true);
    run(duel, 1);
    expect(slot(read(), 'shield-bash').refused).toBe(false);
  });

  it('forgets a refusal once a saved run has been run again', () => {
    const { duel, read } = newHud();
    run(duel, 60, atTheDummy, use('shield-bash'));
    run(duel, 1, use('shield-bash'));
    expect(slot(read(), 'shield-bash').refused).toBe(true);

    duel.takenUp();

    expect(slot(read(), 'shield-bash').refused).toBe(false);
  });

  it('forgets a refusal at a restart', () => {
    const { duel, read } = newHud();
    run(duel, 60, atTheDummy, use('shield-bash'));
    run(duel, 1, use('shield-bash'));

    duel.restart();

    expect(slot(read(), 'shield-bash')).toMatchObject({ refused: false, cooldown: 0 });
  });

  it('lets the dead use nothing, and gives no reason', () => {
    const { duel, read } = newHud();
    while (!duel.ending && duel.sim.tick < 2000) duel.tick();

    expect(read().slots.map(({ unusable, refusal }) => [unusable, refusal])).toEqual(
      Array.from({ length: 11 }, () => [true, null]),
    );
  });

  it('writes a short reason', () => {
    expect(stateText(null, 0)).toBe('');
    expect(stateText('cooldown', 144)).toBe('2.4 s');
    expect(stateText('cooldown', 1)).toBe('0.1 s');
    expect(stateText('energy', 0)).toBe('no energy');
    expect(stateText('supplies', 0)).toBe('none left');
    expect(stateText('unhurt', 0)).toBe('no wound');
    expect(stateText('target', 0)).toBe('no target');
    expect(stateText('held', 0)).toBe('held');
  });

  it('has words for what later rules refuse, and none for what it does not know', () => {
    expect(stateText('hands', 0)).toBe('no hand free');
    expect(stateText('nothing', 0)).toBe('nothing here');
    expect(stateText('unknown', 0)).toBe('');
    expect(stateText('something-new', 0)).toBe('');
    expect(stateText('constructor', 0)).toBe('');
  });

  it('names the key of each skill by its place, and of the defences by their names', () => {
    expect([0, 1, 2, 3, 4, 5].map((place) => keyOf(KEYS, place))).toEqual([
      'LMB',
      'Q',
      'E',
      '1',
      '2',
      'B',
    ]);
    expect(keyOf(KEYS, 'guard')).toBe('RMB');
    expect(keyOf(KEYS, 'potion')).toBe('3');
    expect(keyOf(KEYS, 'dodge')).toBe('Space');
    // A class with fewer than six still has its last, the bandage, on B.
    expect([0, 1, 2, 3, 4].map((place) => keyOf(KEYS, keyPlace(place, 5)))).toEqual([
      'LMB',
      'Q',
      'E',
      '1',
      'B',
    ]);
    // No key asks for a seventh.
    expect(keyOf(KEYS, 6)).toBe('');
    expect(keyOf(KEYS, 'orc-roar')).toBe('');
  });

  it('names a chosen key in the place of the default', () => {
    const chosen = {
      'skill-1': 'KeyV',
      dodge: 'Mouse1',
      sneak: 'ArrowDown',
      'restart-new': 'KeyK',
    };
    const bindings = bindingsOf(chosen);

    expect(keyOf(bindings, 0)).toBe('V');
    expect(keyOf(bindings, 'dodge')).toBe('MMB');
    expect(keyOf(bindings, 'sneak')).toBe('↓');
    expect(keyOf(bindings, 'restart-new')).toBe('K');
    expect(keyOf(bindings, 'restart-same')).toBe('R');
  });
});

/** Every blow of this skill gives the effect, for as long as the test runs. */
function giving<T>(skill: string, effect: string, run: () => T): T {
  const content = entry(SKILLS, skill);
  const { gives } = content;
  Object.assign(content, { gives: [{ effect, on: 'hit' }] });
  try {
    return run();
  } finally {
    Object.assign(content, { gives });
  }
}

const bandage = use('bandage');
const holdGround = use('hold-ground');

describe('the sign that he sneaks', () => {
  const holds = (pace: 'sneak' | 'walk'): Command => ({
    kind: 'move',
    character: WARRIOR,
    x: 0,
    z: 0,
    pace,
  });

  it('shows while he holds that pace, standing still too, and not after a restart', () => {
    const { duel, read } = newHud();
    expect(read().sneaking).toBe(false);

    duel.play([holds('sneak')]);
    duel.tick();
    expect(read().sneaking).toBe(true);

    duel.play([holds('walk')]);
    duel.tick();
    expect(read().sneaking).toBe(false);

    duel.play([holds('sneak')]);
    duel.tick();
    duel.restart();
    expect(read().sneaking).toBe(false);
  });

  /** The Warrior in the catacomb, who begins with a torch in his hand, lit unless said otherwise. */
  function withTorch(lit = true) {
    const catacomb = withoutBrains(entry(ROOMS, 'catacomb'));
    const duel = createDuel({
      room: catacomb,
      seed: 1,
      world: new FakeWorld(worldBoxesOf(catacomb, PIECES, BURNABLES)),
      adapt: (setup) => ({
        ...setup,
        lights: setup.lights.map((light) =>
          light.carriedBy === WARRIOR ? { ...light, lit } : light,
        ),
      }),
    });
    const read = createHudReader(duel, WARRIOR, createPlayerView(duel, WARRIOR, NUMBERS));
    const step = (command: Command, ticks = 1): void => {
      run(duel, ticks, command);
    };
    return { duel, read, step };
  }
  const sign = ({ sneaking, torchShows }: ReturnType<ReturnType<typeof createHudReader>>) => [
    sneaking,
    torchShows,
  ];

  it('says that the lit torch in his hand gives him away, until it has left it', () => {
    const { read, step } = withTorch();
    step(holds('walk'));
    // Walking with it says nothing: the sign is of one who sneaks.
    expect(sign(read())).toEqual([false, false]);

    step(holds('sneak'));
    expect(sign(read())).toEqual([true, true]);

    step({ kind: 'drop', character: WARRIOR }, 60);
    expect(sign(read())).toEqual([true, false]);

    step({ kind: 'interact', character: WARRIOR }, 90);
    expect(sign(read())).toEqual([true, true]);

    step(holds('walk'));
    expect(sign(read())).toEqual([false, false]);
  });

  it('says only that he sneaks while the torch in his hand does not burn', () => {
    const { read, step } = withTorch(false);

    step(holds('sneak'));

    expect(sign(read())).toEqual([true, false]);
  });

  it('names the key that lets the torch fall', () => {
    expect(keyOf(KEYS, 'drop')).toBe('H');
  });
});

describe('the slot of the torch', () => {
  const catacomb = withoutBrains(entry(ROOMS, 'catacomb'));
  const swap: Command = { kind: 'swap', character: WARRIOR };
  const drop: Command = { kind: 'drop', character: WARRIOR };
  const interact: Command = { kind: 'interact', character: WARRIOR };

  /** The Warrior in the catacomb, who begins with a lit torch in his hand. */
  function inCatacomb() {
    const world = new FakeWorld(worldBoxesOf(catacomb, PIECES, BURNABLES));
    const duel = createDuel({ room: catacomb, seed: 1, world });
    const view = createPlayerView(duel, WARRIOR, NUMBERS);
    const read = createHudReader(duel, WARRIOR, view, true);
    duel.tick();
    const torch = () => {
      const { torch: shows, inUse, unusable, refused } = slot(read(), TORCH_SLOT);
      return { shows, inUse, unusable, refused };
    };
    return { duel, read, torch, hand: () => ({ ...read().hand }) };
  }

  it('stands last in the row, for one who begins with a torch, on the swap key', () => {
    const { read } = inCatacomb();

    expect(read().slots.at(-1)).toMatchObject({ skill: TORCH_SLOT, picture: 'icon/item/torch' });
    expect(keyOf(KEYS, 'swap')).toBe('G');
    // In a room in which he carries none it would say that he has none for ever.
    expect(
      newHud()
        .read()
        .slots.map(({ skill }) => skill),
    ).not.toContain(TORCH_SLOT);
  });

  it('is in use while the torch is in his hand, and ready while it is put away', () => {
    const { duel, torch } = inCatacomb();
    expect(torch()).toEqual({ shows: 'lit', inUse: true, unusable: false, refused: false });

    run(duel, 40, swap);
    expect(torch()).toEqual({ shows: 'away', inUse: false, unusable: false, refused: false });

    run(duel, 40, swap);
    expect(torch()).toEqual({ shows: 'dark', inUse: true, unusable: false, refused: false });
  });

  it('is dark while the torch lies elsewhere, and cracks as the swap is asked for', () => {
    const { duel, torch, hand } = inCatacomb();
    run(duel, 1, drop);
    expect(torch()).toEqual({ shows: 'gone', inUse: false, unusable: true, refused: false });

    run(duel, 1, swap);

    expect(torch().refused).toBe(true);
    expect(hand()).toEqual({ ask: false, text: 'No torch with you' });
  });

  it('offers the flint for the torch that he takes again', () => {
    const { duel, hand } = inCatacomb();
    run(duel, 40, swap);
    expect(hand()).toEqual({ ask: false, text: null });

    run(duel, 40, swap);

    expect(hand()).toEqual({ ask: true, text: 'Light your dark torch with your flint' });
    run(duel, 190, interact);
    expect(slot(newRead(duel), TORCH_SLOT).torch).toBe('lit');
  });

  /** What a reader made now says. */
  const newRead = (duel: Duel) =>
    createHudReader(duel, WARRIOR, createPlayerView(duel, WARRIOR, NUMBERS))();

  it('says on the bar which way he swaps', () => {
    const { duel, read } = inCatacomb();

    run(duel, 16, swap);
    expect(read().channel.name).toBe('Putting the torch away');
    expect(read().channel.share).toBeCloseTo(0.5, 1);
    run(duel, 30);
    expect(read().channel.name).toBeNull();

    run(duel, 16, swap);
    expect(read().channel.name).toBe('Taking the torch');
  });

  it('says nothing of the torch of the dead', () => {
    const { duel, read } = inCatacomb();
    hurt(duel.sim, WARRIOR, 1000);
    run(duel, 1);

    expect(slot(read(), TORCH_SLOT)).toMatchObject({ torch: null, unusable: true, inUse: false });
  });
});

describe('the chips of the effects on the player', () => {
  it('give a chip for each effect and none after it ends', () => {
    const { duel, read } = newHud();
    expect(read().effects).toEqual([]);

    run(duel, 15, holdGround);
    expect(read().effects).toEqual([{ effect: 'hold-ground', name: 'Hold ground', seconds: 4 }]);

    run(duel, 120);
    expect(read().effects).toMatchObject([{ effect: 'hold-ground', seconds: 2 }]);
    run(duel, 130);
    expect(read().effects).toEqual([]);
  });

  it('say of a wound that it lasts until treated, and lose it to the bandage', () => {
    const { duel, read } = newHud(withBrute(room));
    strikeUntil(duel, 1, 'brute-slam', 'head-wound');
    expect(read().effects).toEqual([{ effect: 'head-wound', name: 'Head wound', seconds: null }]);

    run(duel, 90);
    run(duel, 200, bandage);

    expect(read().effects).toEqual([]);
  });

  it('are of the player alone', () => {
    const { duel, read } = newHud(withBrute(room));

    strikeUntil(duel, 0, 'overhead-smash', 'head-wound');

    expect(read().effects).toEqual([]);
  });

  it('write the time in seconds, or that it takes a treatment', () => {
    expect(chipText(4)).toBe('4 s');
    expect(chipText(20)).toBe('20 s');
    expect(chipText(null)).toBe('until treated');
  });

  it('show a lit arrow with its seconds', () => {
    const { duel, to } = litArrow('fire-arrow-lit');
    const read = createHudReader(duel, WARRIOR, createPlayerView(duel, WARRIOR, NUMBERS));

    to(shotNamed('fire-arrow-lit').tick);

    expect(read().effects).toEqual([{ effect: 'lit-arrow', name: 'Lit arrow', seconds: 9 }]);
  });

  it('go with a restart', () => {
    const { duel, read } = newHud();
    run(duel, 15, holdGround);

    duel.restart();

    expect(read().effects).toEqual([]);
  });
});

describe('the bandages', () => {
  it('are counted on their slot, and on no other of the skills', () => {
    const { duel, read } = newHud(withBrute(room));
    expect(read().slots.flatMap(({ skill, stock }) => (stock === null ? [] : [skill]))).toEqual([
      'bandage',
      POTION,
      'elixir',
      'weapon',
    ]);
    expect(slot(read(), 'bandage').stock).toBe(3);

    strikeUntil(duel, 1, 'brute-slam', 'head-wound');
    run(duel, 90);
    run(duel, 200, bandage);
    expect(slot(read(), 'bandage').stock).toBe(2);

    duel.restart();
    expect(slot(read(), 'bandage').stock).toBe(3);
  });

  it('are refused to one without a wound, in words', () => {
    const { duel, read } = newHud();
    run(duel, 1, bandage);

    const { refusal, refused } = slot(read(), 'bandage');

    expect(refused).toBe(true);
    expect(stateText(refusal, 0)).toBe('no wound');
  });
});

describe('the potions', () => {
  const drink = use(POTION);
  const words = ({ refusal, skill }: ReturnType<typeof slot>): string =>
    stateText(refusal, 0, skill);
  /** A Warrior with two, whom the brute has struck: his health is short. */
  function hurt() {
    const { duel, read } = newHud(withBrute(room), withPotions(2));
    strikeUntil(duel, 1, 'brute-slam', 'head-wound');
    run(duel, 90);
    return { duel, read };
  }

  it('are two on Easy from the start, one fewer for a draught, and two again after R', () => {
    const duel = createDuel({ room, seed: 1, world, level: 'easy' });
    const read = createHudReader(duel, WARRIOR, createPlayerView(duel, WARRIOR, NUMBERS));
    expect(slot(read(), POTION)).toMatchObject({ stock: 2, refusal: 'unhurt' });

    damage(duel.sim, WARRIOR, 60);
    run(duel, 90, drink);
    expect(slot(read(), POTION).stock).toBe(1);

    duel.restart();
    expect(slot(read(), POTION).stock).toBe(2);
  });

  it('show from the start, with none, and say so when one is asked for', () => {
    const { duel, read } = newHud();

    expect(slot(read(), POTION)).toMatchObject({ stock: 0, refusal: 'supplies', unusable: true });
    expect(words(slot(read(), POTION))).toBe('none left');
    run(duel, 1, drink);
    expect(slot(read(), POTION).refused).toBe(true);
  });

  it('are refused in full health in words of their own', () => {
    const { read } = newHud(room, withPotions(2));

    expect(slot(read(), POTION)).toMatchObject({ stock: 2, refusal: 'unhurt' });
    expect(words(slot(read(), POTION))).toBe('not hurt');
    expect(stateText('unhurt', 0, 'bandage')).toBe('no wound');
  });

  it('fill a bar while one is drunk, and are counted again after it', () => {
    const { duel, read } = hurt();
    expect(slot(read(), POTION)).toMatchObject({ stock: 2, refusal: null, unusable: false });

    run(duel, 31, drink);

    expect(read().channel.name).toBe('Drinking');
    expect(read().channel.share).toBeCloseTo(0.5, 1);
    expect(read().hand.text).toBeNull();
    expect(slot(read(), POTION)).toMatchObject({ stock: 2, inUse: true });

    run(duel, 31);

    expect(read().channel.name).toBeNull();
    expect(slot(read(), POTION)).toMatchObject({ stock: 1, inUse: false });
    duel.restart();
    expect(slot(read(), POTION).stock).toBe(2);
  });
});

describe('the elixirs', () => {
  const SWIFT = 'elixir-of-swiftness';
  const STONE = 'elixir-of-stoneskin';
  const drink = use(SWIFT);
  const elixir = (view: Parameters<typeof slot>[0]) => slot(view, ELIXIR_SLOT);

  /** A Warrior who carries this, with no brain at work, and more of them lying where he stands. */
  const carrying = (item: string, lying: string[] = []) => {
    const alone = withoutBrains(room);
    const start = alone.spawns[0]?.position ?? { x: 0, y: 0, z: 0 };
    const finds = lying.map((each) => ({ item: each, position: { ...start }, heldBy: null }));
    return newHud({ ...alone, finds }, withElixir(item));
  };

  it('have one slot, which says so while he has none', () => {
    const { duel, read } = newHud();

    expect(elixir(read())).toMatchObject({
      name: 'Elixir',
      stock: 0,
      refusal: 'supplies',
      unusable: true,
    });
    expect(slot(read(), POTION).name).toBeNull();

    // As the key does: with none, it asks for the first elixir there is.
    run(duel, 1, use(ELIXIR));

    expect(elixir(read()).refused).toBe(true);
  });

  it('name on it what he carries', () => {
    const { read } = carrying(STONE);

    expect(elixir(read())).toMatchObject({
      name: 'Elixir of stoneskin',
      stock: 1,
      refusal: null,
      unusable: false,
      inUse: false,
      picture: 'icon/item/elixir-of-stoneskin',
      glass: 'violet',
    });
  });

  it('fill a bar while one is drunk, and show what it gives among the effects', () => {
    const { duel, read } = carrying(SWIFT);

    run(duel, 31, drink);

    expect(read().channel.name).toBe('Drinking');
    expect(elixir(read())).toMatchObject({ stock: 1, inUse: true });
    expect(slot(read(), POTION).inUse).toBe(false);
    expect(read().effects).toEqual([]);

    run(duel, 31);

    expect(read().channel.name).toBeNull();
    expect(elixir(read())).toMatchObject({ name: 'Elixir', stock: 0, inUse: false });
    expect(read().effects).toEqual([{ effect: 'swiftness', name: 'Swiftness', seconds: 30 }]);
    duel.restart();
    duel.tick();
    expect(elixir(read())).toMatchObject({ name: 'Elixir of swiftness', stock: 1 });
  });

  it('are named by the line of the hand, one by one', () => {
    const { read } = newHud(withFindsOf(room, [STONE]));

    expect(read().hand).toEqual({ ask: true, text: 'Pick up the elixir of stoneskin' });
    expect(promptFor('find', 'elixir-of-owls-eyes')).toBe("Pick up the elixir of owl's eyes");
  });

  it('say that he can carry no more, at a second one', () => {
    const { duel, read } = carrying(SWIFT, [STONE]);
    expect(read().hand.text).toBeNull();

    run(duel, 1, { kind: 'interact', character: WARRIOR });

    expect(read().hand).toEqual({ ask: false, text: 'You have no room for it' });
  });
});

describe('the weapon', () => {
  const weapon = (view: Parameters<typeof slot>[0]) => slot(view, WEAPON_SLOT);
  const interact: Command = { kind: 'interact', character: WARRIOR };
  const change = use('axe');
  const own = ['cleave', 'shield-bash', 'overhead-smash', 'whirlwind', 'hold-ground', 'bandage'];
  const armed = ['chop', 'shield-bash', 'sunder', 'hamstring', 'hold-ground', 'bandage'];
  /** The first six slots, which are the skills: what each asks for and what it is called. */
  const skillSlots = (view: Parameters<typeof slot>[0]) =>
    view.slots.slice(0, 6).map(({ skill, name }) => [skill, name ?? entry(SKILLS, skill).name]);
  const named = (ids: readonly string[]) => ids.map((id) => [id, entry(SKILLS, id).name]);
  /** A Warrior with the axe at his feet, and no brain at work. */
  const lying = () => withFindsOf(room, ['axe']);

  it('has a slot that says Weapon and 0 while he carries none, and flashes as he asks', () => {
    const { duel, read } = newHud();

    expect(weapon(read())).toMatchObject({
      name: 'Weapon',
      stock: 0,
      refusal: 'supplies',
      inUse: false,
    });

    // As the key does: with none, it asks for the first weapon there is.
    run(duel, 1, use(WEAPON));

    expect(weapon(read()).refused).toBe(true);
  });

  it('names the axe that he carries, and is lit while it is in his hand', () => {
    const { duel, read } = newHud(lying());
    run(duel, 40, interact);
    expect(weapon(read())).toMatchObject({ name: 'Axe', stock: 1, refusal: null, inUse: false });

    run(duel, 10, change);

    expect(read().channel.name).toBe('Changing weapon');
    expect(weapon(read()).inUse).toBe(false);
    expect(skillSlots(read())).toEqual(named(own));

    run(duel, 50);

    expect(read().channel.name).toBeNull();
    expect(weapon(read())).toMatchObject({ name: 'Axe', stock: 1, inUse: true });
    expect(weapon(read()).picture).toBe('icon/item/axe');
    expect(read().slots[0]).toMatchObject({ glass: 'blue', picture: 'icon/skill/chop' });
  });

  it('has no light behind the glass once he who holds it is dead', () => {
    const { duel, read } = newHud(lying());
    run(duel, 40, interact);
    run(duel, 60, change);
    expect(weapon(read()).inUse).toBe(true);

    hurt(duel.sim, WARRIOR, 1000);
    run(duel, 1);

    expect(duel.sim.characters[WARRIOR]?.dead).toBe(true);
    expect(read().slots.filter(({ inUse }) => inUse)).toEqual([]);
  });

  it('gives the slots the skills that are in his hand, and his own again', () => {
    const { duel, read } = newHud(lying());
    run(duel, 40, interact);

    run(duel, 60, change);

    expect(skillSlots(read())).toEqual(named(armed));
    // The bandage is counted on its slot as before, and no other skill spends anything.
    expect(
      read()
        .slots.slice(0, 6)
        .map(({ stock }) => stock),
    ).toEqual([null, null, null, null, null, 3]);

    run(duel, 60, change);

    expect(skillSlots(read())).toEqual(named(own));
    expect(weapon(read()).inUse).toBe(false);
  });

  it('gives the slots his own skills after a restart', () => {
    const { duel, read } = newHud(lying());
    run(duel, 40, interact);
    run(duel, 60, change);

    duel.restart();

    expect(skillSlots(read())).toEqual(named(own));
    expect(weapon(read())).toMatchObject({ name: 'Weapon', stock: 0, inUse: false });
  });

  it('gives the slots the axe in a saved run that is taken up with it in hand', async () => {
    const duel = createDuel({ room: lying(), seed: 1, world });
    const read = createHudReader(duel, WARRIOR, createPlayerView(duel, WARRIOR, NUMBERS));

    const wrong = await catchUp({
      duel,
      recording: {
        ticks: 110,
        commands: [
          { tick: 1, given: [interact] },
          { tick: 50, given: [change] },
        ],
        checkpoints: [],
      },
      now: () => 0,
      breathe: () => Promise.resolve(),
      progress: () => undefined,
    });

    expect(wrong).toBeNull();
    expect(skillSlots(read())).toEqual(named(armed));
    expect(weapon(read())).toMatchObject({ name: 'Axe', stock: 1, inUse: true });
  });
});

describe('the arrows', () => {
  // No class of the player shoots yet: the goblin archer stands in the Warrior's place.
  const asArcher = withoutBrains({
    ...room,
    spawns: room.spawns.map((spawn) =>
      spawn.control === 'player' ? { ...spawn, character: 'goblin-archer' } : spawn,
    ),
  });
  const SHOT = entry(SKILLS, 'goblin-shot');
  /** A second shot with a kind of its own, which content does not have yet. */
  const BOLT_SHOT = { ...SHOT, id: 'test-bolt', ammunition: 'bolt' };

  /** The player with these arrows and bolts, and with both shots. */
  const carrying =
    (arrows: number, bolts: number) =>
    ({ characters, rules, ...setup }: Setup): Setup => {
      const bolt = { ...entry(AMMUNITION, 'arrow'), id: 'bolt' };
      const ammunition = [
        { kind: 'arrow', count: arrows, most: 12 },
        { kind: 'bolt', count: bolts, most: 12 },
      ];
      return {
        ...setup,
        rules: { ...rules, ammunition: { ...rules.ammunition, bolt } },
        characters: characters.map((spawn, id) =>
          id === WARRIOR
            ? {
                ...spawn,
                character: { ...spawn.character, supplies: { bandages: 0, ammunition } },
                skills: [SHOT, BOLT_SHOT],
              }
            : spawn,
        ),
      };
    };

  function archer(adapt?: (setup: Setup) => Setup) {
    const duel = createDuel({ room: asArcher, seed: 1, world, adapt });
    const read = createHudReader(duel, WARRIOR, createPlayerView(duel, WARRIOR, NUMBERS));
    duel.tick();
    return { duel, read };
  }
  /** Away from the dummy, so that the arrow flies to a wall. */
  const away: Command = { kind: 'aim', character: WARRIOR, x: 20, z: 0 };
  const stocks = (view: ReturnType<ReturnType<typeof createHudReader>>) =>
    view.slots.map(({ skill, stock }) => [skill, stock]);

  /** Lays the arrow that flies, or the first that is at rest, at the feet of the player. */
  function toHisFeet(duel: Duel): void {
    const arrow = arrowsIn(duel.sim).find(({ state }) => state !== 'quiver');
    const at = duel.sim.characters[WARRIOR]?.position;
    if (!arrow || !at) throw new Error('No arrow has left the bow');
    Object.assign(arrow, { state: 'lying', owner: -1 });
    Object.assign(arrow.position, { x: at.x, y: at.y + 0.02, z: at.z });
  }

  it('are counted on the slot of each shot, each kind apart, and on no other', () => {
    const { duel, read } = archer(carrying(2, 5));
    expect(stocks(read())).toEqual([
      ['goblin-shot', 2],
      ['test-bolt', 5],
      ['guard', null],
      ['dodge', null],
      [POTION, 0],
      ['elixir', 0],
    ]);

    run(duel, 100, away, use('test-bolt'));

    expect(slot(read(), 'test-bolt').stock).toBe(4);
    expect(slot(read(), 'goblin-shot').stock).toBe(2);
    duel.restart();
    expect(slot(read(), 'test-bolt').stock).toBe(5);
  });

  it('are signed on the slot of each shot by their kind, and on no other', () => {
    const { read } = newHud(withClass(room, CLASSES.hunter));

    expect(
      read()
        .slots.slice(0, 6)
        .map(({ skill, ammunition }) => [skill, ammunition]),
    ).toEqual([
      ['quick-shot', 'arrow'],
      ['aimed-shot', 'arrow'],
      ['crippling-bolt', 'bolt'],
      ['kick', null],
      ['knife', null],
      ['bandage', null],
    ]);
  });

  it('of the archer of content are as many as it has', () => {
    const { read } = archer();

    expect(slot(read(), 'goblin-shot').stock).toBe(12);
    // His arrows, the potion and the elixir.
    expect(read().slots.filter(({ stock }) => stock !== null)).toHaveLength(3);
  });

  it('are said to be none left, and counted again as one is picked up', () => {
    const { duel, read } = archer(carrying(1, 0));

    run(duel, 100, away, use('goblin-shot'));
    // Past the cooldown of the shot, which is told first.
    run(duel, 100);

    const spent = slot(read(), 'goblin-shot');
    expect(spent.stock).toBe(0);
    expect(spent.unusable).toBe(true);
    expect(stateText(spent.refusal, spent.cooldown)).toBe('none left');

    toHisFeet(duel);
    run(duel, 1);
    expect(read().hand).toEqual({ ask: true, text: 'Pick up the arrow' });
    run(duel, 60, { kind: 'interact', character: WARRIOR });

    expect(slot(read(), 'goblin-shot').stock).toBe(1);
  });

  it('are named by their ammunition in content, in the line of the hand', () => {
    const arrow = entry(AMMUNITION, 'arrow');
    const { name } = arrow;
    Object.assign(arrow, { name: 'Black Arrow' });
    try {
      const { duel, read } = archer();
      run(duel, 100, away, use('goblin-shot'));
      toHisFeet(duel);
      run(duel, 1);

      expect(read().hand.text).toBe('Pick up the black arrow');
    } finally {
      Object.assign(arrow, { name });
    }
  });
});

describe('the bar of a channel', () => {
  it('runs only while the skill works, and names it', () => {
    const { duel, read } = newHud();
    expect(read().channel.name).toBeNull();

    run(duel, 5, use('whirlwind'));
    // Its windup of 0.5 s is no part of it.
    expect(read().channel.name).toBeNull();

    run(duel, 27);
    expect(read().channel.name).toBe('Whirlwind');
    const early = read().channel.share;
    run(duel, 60);
    expect(early).toBeGreaterThanOrEqual(0);
    expect(read().channel.share).toBeGreaterThan(early + 0.5);
    expect(read().channel.share).toBeLessThanOrEqual(1);

    run(duel, 40);
    expect(read().channel.name).toBeNull();
  });

  it('goes when the channel is broken off', () => {
    const { duel, read } = newHud();
    run(duel, 40, use('whirlwind'));

    run(duel, 1, { kind: 'move', character: WARRIOR, x: 1, z: 0, pace: 'walk' });

    expect(read().channel.name).toBeNull();
  });
});

describe('the colour of an enemy’s bar', () => {
  it('is that of sand, fire, venom, poison and bleeding, in that order, and of nothing else', () => {
    const of = (...all: string[]) => harmOf(all.map((effect) => ({ effect })));

    expect(of()).toBeNull();
    expect(of('head-wound', 'hold-ground')).toBeNull();
    expect(of('bleeding', 'leg-wound')).toBe('bleeding');
    expect(of('bleeding', 'poison')).toBe('poison');
    expect(of('poison', 'venom')).toBe('venom');
    expect(of('venom', 'burning', 'scorched')).toBe('burning');
    // It lasts the shortest, and says the most of what one can do about it.
    expect(of('burning', 'blinded')).toBe('blinded');
  });

  it('takes its colour only from what was last seen', () => {
    giving('cleave', 'bleeding', () => {
      // Or the dummy would lunge after him and kill him, and the dead are shown everything.
      const { duel, read } = newHud(withoutBrains(room));
      expect(read().foes[0]?.harm).toBeNull();
      run(duel, 60, atTheDummy, use('cleave'));
      expect(read().foes[0]?.harm).toBe('bleeding');

      // He backs off, turns his back on it and waits until the bleeding has passed.
      run(duel, 25, { kind: 'move', character: WARRIOR, x: 1, z: 0, pace: 'walk' });
      run(duel, 1300, { kind: 'aim', character: WARRIOR, x: 600, z: 0 });
      expect(effectsOf(duel.sim, DUMMY)).toEqual([]);
      expect(read().foes[0]?.harm).toBe('bleeding');

      run(duel, 60, atTheDummy);
      expect(read().foes[0]?.harm).toBeNull();
    });
  });
});

describe('the end screen', () => {
  const fightOn = (duel: Duel): void => {
    while (!duel.ending && duel.sim.tick < 2000) duel.tick();
  };

  it('waits a moment, so that the fall can be seen, and then tells who won', () => {
    const { duel, read } = newHud();
    fightOn(duel);

    expect(read().outcome).toBeNull();
    run(duel, END_DELAY - 1);
    expect(read().outcome).toBeNull();
    run(duel, 1);
    expect(read().outcome).toBe('defeat');
    expect(read().seed).toBe(1);
  });

  it('tells of a victory', () => {
    const { duel, read } = newHud();
    for (let i = 0; i < 6 && !duel.ending; i++) run(duel, 60, atTheDummy, use('cleave'));
    run(duel, END_DELAY);

    expect(read().outcome).toBe('victory');
  });

  it('goes with the restart', () => {
    const { duel, read } = newHud();
    fightOn(duel);
    run(duel, END_DELAY);

    duel.restart(5);

    expect(read()).toMatchObject({ outcome: null, seed: 5, health: 100 });
  });
});

describe('leaving a dungeon', () => {
  const interact: Command = { kind: 'interact', character: WARRIOR };
  const out = withExit(room);
  const guard = (up: boolean): Command => ({ kind: 'guard', character: WARRIOR, up });

  it('is offered, and shown as far as he is', () => {
    const { duel, read } = newHud(out);
    expect(read().hand).toEqual({ ask: true, text: 'Leave the dungeon' });
    expect(read().channel.name).toBeNull();

    run(duel, 61, interact);

    expect(read().channel.name).toBe('Leaving');
    expect(read().channel.share).toBeCloseTo(0.5, 1);
  });

  it('ends with the end screen at once, which says that he is out', () => {
    const { duel, read } = newHud(out);

    run(duel, 121, interact);

    expect(read().outcome).toBe('escape');
    expect(read().hand).toEqual({ ask: false, text: null });
    expect(read().channel.name).toBeNull();
  });

  it('shows no skill as usable once he is out', () => {
    const { duel, read } = newHud(out);
    expect(slot(read(), 'cleave').unusable).toBe(false);

    run(duel, 121, interact);

    const { slots } = read();
    expect(slots.map(({ unusable, refusal }) => [unusable, refusal])).toEqual(
      slots.map(() => [true, null]),
    );
  });

  it('counts as a win', () => {
    const duel = createDuel({ room: out, seed: 1, world });
    const tally = createTally(duel, WARRIOR);

    run(duel, 200, interact);

    expect(tally).toEqual({ wins: 1, deaths: 0 });
  });

  it('broken off by his own doing is told so', () => {
    const { duel, read } = newHud(out);
    run(duel, 30, interact);

    run(duel, 1, guard(true));

    expect(read().hand).toEqual({ ask: false, text: 'You broke off' });
    expect(read().channel.name).toBeNull();
    run(duel, NOTICE_TICKS + 1);
    expect(read().hand.text).toBe('Leave the dungeon');
  });

  it('is told no more once a saved run has been run again', () => {
    const { duel, read } = newHud(out);
    run(duel, 30, interact);
    run(duel, 1, guard(true));

    duel.takenUp();

    expect(read().hand.text).toBe('Leave the dungeon');
  });

  it('broken off by a blow is told so', () => {
    const { duel, read } = newHud(withExit(withBrute(room)));
    run(duel, 1, interact, { kind: 'use', character: DUMMY, skill: 'brute-backhand' });

    let told: string | null = null;
    for (let tick = 0; tick < 100 && told === null; tick++) {
      duel.tick();
      told = read().hand.text;
    }

    expect(told).toBe('A blow stopped you');
    expect(read().health).toBeLessThan(100);
  });

  it('broken off by a blow that staggers nothing is told so too', () => {
    const { duel, read } = newHud(withExit(withBrute(room)));
    run(duel, 1, use('hold-ground'));
    run(duel, 30);
    run(duel, 1, interact, { kind: 'use', character: DUMMY, skill: 'brute-backhand' });
    expect(read().channel.name).toBe('Leaving');

    let told: string | null = null;
    for (let tick = 0; tick < 100 && told === null; tick++) {
      duel.tick();
      told = read().hand.text;
    }

    expect(told).toBe('A blow stopped you');
    expect(read().health).toBeLessThan(100);
  });

  it('broken off says nothing after a restart', () => {
    const { duel, read } = newHud(out);
    run(duel, 30, interact);

    duel.restart(1);
    duel.tick();

    expect(read().hand.text).toBe('Leave the dungeon');
  });
});

describe('striking a light', () => {
  const interact: Command = { kind: 'interact', character: WARRIOR };
  const walk: Command = { kind: 'move', character: WARRIOR, x: 0, z: 1, pace: 'walk' };
  /**
   * The Warrior before a dark brazier, with the brute beyond it, who has a torch that burns where
   * `torch` says so.
   */
  function atABrazier(torch = false) {
    const brute = withBrute(room);
    const at = brute.spawns[DUMMY]?.position ?? { x: 0, y: 0, z: 0 };
    const held = { source: 'torch', position: { ...at, y: 1.5 }, lit: true, towards: null };
    const brazier = { source: 'brazier', position: { x: 0, y: 1.2, z: 0 }, lit: false };
    const hud = newHud({
      ...brute,
      lights: [
        ...brute.lights,
        { ...brazier, mount: 'stand' as const, towards: null, carriedBy: null },
        ...(torch ? [{ ...held, mount: 'hand' as const, carriedBy: DUMMY }] : []),
      ],
    });
    expect(hud.read().hand).toEqual({ ask: true, text: 'Light the brazier with your flint' });
    return hud;
  }
  /** The first that the line of the hand says after this, up to a second and a half. */
  function told({ duel, read }: ReturnType<typeof atABrazier>): string | null {
    for (let tick = 0; tick < 100; tick++) {
      duel.tick();
      const { text, ask } = read().hand;
      if (!ask && text !== null) return text;
    }
    return null;
  }

  it('broken off by his own doing is told so', () => {
    const { duel, read } = atABrazier();
    run(duel, 30, interact);

    run(duel, 1, walk);

    expect(read().hand).toEqual({ ask: false, text: 'You broke off' });
    expect(read().channel.name).toBeNull();
  });

  it('broken off by a blow is told so', () => {
    const hud = atABrazier();
    run(hud.duel, 1, interact, { kind: 'use', character: DUMMY, skill: 'brute-backhand' });

    expect(told(hud)).toBe('A blow stopped you');
    expect(hud.read().health).toBeLessThan(100);
  });

  it('broken off by a blow that staggers nothing is told so too', () => {
    const hud = atABrazier();
    run(hud.duel, 1, use('hold-ground'));
    run(hud.duel, 30);
    run(hud.duel, 1, interact, { kind: 'use', character: DUMMY, skill: 'brute-backhand' });
    expect(hud.read().channel.name).toBe('Striking a light');

    expect(told(hud)).toBe('A blow stopped you');
    expect(hud.read().health).toBeLessThan(100);
  });

  it('says nothing once the light has caught', () => {
    const { duel, read } = atABrazier();

    run(duel, 181, interact);

    expect(read().hand).toEqual({ ask: true, text: 'Put out the brazier' });
  });

  it('says nothing when another lights it first', () => {
    const { duel, read } = atABrazier(true);
    run(duel, 1, interact);
    run(duel, 1, { kind: 'interact', character: DUMMY });

    const said: (string | null)[] = [];
    for (let tick = 0; tick < 100; tick++) {
      duel.tick();
      said.push(read().hand.text);
    }

    expect(read().channel.name).toBeNull();
    expect(said.at(-1)).toBe('Put out the brazier');
    expect(said).not.toContain('You broke off');
  });
});

describe('the line of the free hand', () => {
  const catacomb = withoutBrains(entry(ROOMS, 'catacomb'));
  const interact: Command = { kind: 'interact', character: WARRIOR };
  const drop: Command = { kind: 'drop', character: WARRIOR };
  const toss: Command = { kind: 'throw', character: WARRIOR };
  const guard: Command = { kind: 'guard', character: WARRIOR, up: true };

  /**
   * The Warrior in the catacomb, with his torch, at a place of it. With `full` he carries two potions
   * and a third lies where he stands.
   */
  function inCatacomb(at = { x: 8, y: 0, z: 0 }, running = true, lit = true, full = false) {
    const room = {
      ...catacomb,
      lights: catacomb.lights.map((light) =>
        light.carriedBy === null ? light : { ...light, lit },
      ),
      spawns: catacomb.spawns.map((spawn, i) => (i === 0 ? { ...spawn, position: at } : spawn)),
      finds: full ? [{ item: POTION, position: at, heldBy: null }] : catacomb.finds,
    };
    const world = new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES));
    const duel = createDuel({ room, seed: 1, world, adapt: full ? withPotions(2) : undefined });
    const view = createPlayerView(duel, WARRIOR, NUMBERS);
    const read = createHudReader(duel, WARRIOR, view, running);
    duel.tick();
    return { duel, read, hand: () => ({ ...read().hand }) };
  }

  it('says nothing while there is nothing for the key to do', () => {
    const { hand } = inCatacomb();

    expect(hand()).toEqual({ ask: false, text: null });
  });

  it('names what the key would do, while the Warrior could do it', () => {
    const { duel, hand } = inCatacomb();
    run(duel, 1, drop);
    expect(hand()).toEqual({ ask: true, text: 'Pick up the torch' });

    run(duel, 5, use('cleave'));
    expect(hand()).toEqual({ ask: false, text: null });
    run(duel, 100);
    expect(hand().text).toBe('Pick up the torch');

    // With his guard up he still may.
    run(duel, 30, guard);
    expect(hand().text).toBe('Pick up the torch');
  });

  it('shows nothing while the game is paused', () => {
    const { duel, hand } = inCatacomb(undefined, false);
    run(duel, 1, drop);
    expect(hand()).toEqual({ ask: false, text: null });

    run(duel, 60, interact);
    run(duel, 1, interact);
    expect(hand()).toEqual({ ask: false, text: null });
  });

  it('offers his flint for a dark torch in his hand, and shows how far he is with it', () => {
    const { duel, read, hand } = inCatacomb(undefined, true, false);
    expect(hand()).toEqual({ ask: true, text: 'Light your dark torch with your flint' });

    run(duel, 91, interact);

    expect(read().channel.name).toBe('Striking a light');
    expect(read().channel.share).toBeCloseTo(0.5, 1);
    run(duel, 120);
    expect(read().channel.name).toBeNull();
    expect(duel.sim.lights.some((light) => light.carriedBy === WARRIOR && light.lit)).toBe(true);
  });

  it.each([
    ['his dark torch', { x: 8, y: 0, z: 0 }, 'Light your dark torch with your flint'],
    ['a dark brazier', { x: -7.4, y: 0, z: 3.9 }, 'Light the brazier with your flint'],
  ])('offers no flint at %s beside a find that he has no room for', (_, at, offered) => {
    const aim: Command = { kind: 'aim', character: WARRIOR, x: at.x, z: at.z + 1 };
    const free = inCatacomb(at, true, false);
    run(free.duel, 60, aim);
    expect(free.hand()).toEqual({ ask: true, text: offered });

    const { duel, hand } = inCatacomb(at, true, false, true);
    run(duel, 60, aim);
    expect(hand()).toEqual({ ask: false, text: null });
    run(duel, 1, interact);

    expect(hand()).toEqual({ ask: false, text: 'You have no room for it' });
  });

  it('names a brazier that he can put out', () => {
    const { duel, hand } = inCatacomb({ x: 4.2, y: 0, z: 4 });
    run(duel, 60, { kind: 'aim', character: WARRIOR, x: 4.2, z: 5 });

    expect(hand()).toEqual({ ask: true, text: 'Put out the brazier' });
  });

  it('has a name for every light that a hand can put out or light', () => {
    for (const { id, putOut, kindle } of Object.values(LIGHT_SOURCES)) {
      if (putOut) expect(promptFor('quench', id)).toBe(`Put out the ${id}`);
      if (kindle) expect(promptFor('kindle', id)).toBe(`Light the ${id}`);
    }
    for (const { id, name } of Object.values(AMMUNITION)) {
      expect(promptFor('arrow', id)).toBe(`Pick up the ${name.toLowerCase()}`);
    }
    expect(promptFor('torch', 'torch')).toBe('Pick up the torch');
    expect(promptFor('relight', 'brazier')).toBe('Light your torch');
    expect(promptFor('relightAt', undefined)).toBe('Light your torch');
    expect(promptFor('lightArrow', 'brazier')).toBe('Light an arrow');
    expect(promptFor('lightArrowAt', undefined)).toBe('Light an arrow');
    expect(promptFor('flint', 'brazier')).toBe('Light the brazier with your flint');
    expect(promptFor('flint', 'torch')).toBe('Light the torch with your flint');
    expect(promptFor('flint', 'something-new')).toBe('Light the fire with your flint');
    expect(promptFor('flintTorch', 'torch')).toBe('Light your dark torch with your flint');
    expect(promptFor('quench', 'something-new')).toBe('Put out the fire');
    expect(promptFor('none', undefined)).toBeNull();
    // For a door, what the simulation gives as `thing` is a place among the doorways, not a light.
    expect(promptFor('open', 'torch')).toBe('Open the door');
    expect(promptFor('shut', undefined)).toBe('Shut the door');
    expect(promptFor('open', 'web')).toBe('Cut through the web');
    // Over a thing as across a way.
    expect(promptFor('strip', undefined)).toBe('Cut through the web');
    expect(promptFor('burn', undefined)).toBe('Burn the web');
    expect(promptFor('burnOff', undefined)).toBe('Burn the web');
    expect(promptFor('ignite', 'barrel')).toBe('Set the barrel alight');
  });

  /** The Warrior before the door of `doors`, which stands as given, and the goblin where told. */
  function atTheDoor(door: 'open' | 'shut' | 'web', goblin?: { x: number; y: number; z: number }) {
    const doors = withoutBrains(entry(ROOMS, 'doors'));
    const room = {
      ...doors,
      doorways: doors.doorways.map((doorway, i) => (i === 0 ? { ...doorway, door } : doorway)),
      spawns: doors.spawns.map((spawn, i) =>
        i === DUMMY && goblin ? { ...spawn, position: goblin } : spawn,
      ),
    };
    const duel = createDuel({
      room,
      seed: 1,
      world: new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES)),
    });
    const read = createHudReader(duel, WARRIOR, createPlayerView(duel, WARRIOR, NUMBERS));
    duel.tick();
    return { duel, read, hand: () => ({ ...read().hand }) };
  }

  it('offers to burn a web with his torch, and nothing once it is gone', () => {
    const { duel, hand } = atTheDoor('web');
    expect(hand()).toEqual({ ask: true, text: 'Burn the web' });

    run(duel, 1, interact);
    run(duel, 19);

    expect(hand()).toEqual({ ask: false, text: null });
  });

  it('offers to cut through a web once the torch is out of his hand', () => {
    const { duel, hand } = atTheDoor('web');

    run(duel, 1, { kind: 'aim', character: WARRIOR, x: 0.1, z: -3 }, drop);

    expect(hand()).toEqual({ ask: true, text: 'Cut through the web' });
  });

  it('offers to set a shut door alight while the guard key is held', () => {
    const { duel, hand, read } = atTheDoor('shut');

    // His torch fills the hand of the shield, so the guard is refused him: at a door that the key
    // is meant for, and he is not told of it.
    run(duel, 1, { kind: 'guard', character: WARRIOR, up: true });
    expect(hand()).toEqual({ ask: true, text: 'Set the door alight' });
    expect(slot(read(), 'guard').refused).toBe(false);

    run(duel, 1, { kind: 'guard', character: WARRIOR, up: false });
    expect(hand()).toEqual({ ask: true, text: 'Open the door' });
  });

  it('flashes the refused guard, where the key sets nothing alight', () => {
    const { duel, read } = atTheDoor('open');

    run(duel, 1, { kind: 'guard', character: WARRIOR, up: true });

    expect(slot(read(), 'guard').refused).toBe(true);
  });

  it('offers to open a shut door, and then to shut it', () => {
    const { duel, hand } = atTheDoor('shut');
    expect(hand()).toEqual({ ask: true, text: 'Open the door' });

    run(duel, 1, interact);
    expect(hand()).toEqual({ ask: false, text: null });
    run(duel, 31);

    expect(hand()).toEqual({ ask: true, text: 'Shut the door' });
  });

  it('says that something is in the way, when a press to shut a door is blocked', () => {
    const { duel, hand } = atTheDoor('open', { x: 0.1, y: 0, z: -3 });
    expect(hand()).toEqual({ ask: true, text: 'Shut the door' });

    run(duel, 1, interact);

    expect(hand()).toEqual({ ask: false, text: 'Something is in the way' });
    run(duel, NOTICE_TICKS);
    expect(hand().text).toBe('Shut the door');
  });

  it.each([
    ['interact', interact, 'Nothing here'],
    ['drop', drop, 'No torch in hand'],
    ['throw', toss, 'No torch in hand'],
  ])('says for a moment why %s gets nothing', (_name, command, words) => {
    const { duel, hand } = inCatacomb();
    // With the torch far behind him, the hand is empty and there is nothing at it.
    if (command !== interact) {
      run(duel, 1, drop);
      run(duel, 120, { kind: 'move', character: WARRIOR, x: -1, z: 0, pace: 'run' });
      run(duel, 30, { kind: 'move', character: WARRIOR, x: 0, z: 0, pace: 'walk' });
    }

    run(duel, 1, command);

    expect(hand()).toEqual({ ask: false, text: words });
    run(duel, NOTICE_TICKS - 1);
    expect(hand().text).toBe(words);
    run(duel, 1);
    expect(hand().text).toBeNull();
  });

  it('forgets why at a restart, and says nothing once the fight is over', () => {
    const { duel, hand } = inCatacomb();
    run(duel, 1, interact);
    duel.restart();
    expect(hand().text).toBeNull();

    const { duel: fought, read } = newHud();
    while (!fought.ending && fought.sim.tick < 2000) fought.tick();
    expect(read().hand).toEqual({ ask: false, text: null });
  });

  it('gives the guard no hand while the torch is in it, and flashes when it is raised', () => {
    const { duel, read } = inCatacomb();
    expect(slot(read(), 'guard')).toMatchObject({ refusal: 'hands', unusable: true });
    expect(slot(read(), 'shield-bash')).toMatchObject({ refusal: 'hands', unusable: true });

    run(duel, 1, guard);
    expect(slot(read(), 'guard')).toMatchObject({ refused: true, inUse: false });
    expect(stateText(slot(read(), 'guard').refusal, 0)).toBe('no hand free');

    run(duel, FLASH_TICKS, drop, { kind: 'guard', character: WARRIOR, up: false });
    expect(slot(read(), 'guard')).toMatchObject({ refusal: null, unusable: false });
  });
});

it('fills the same objects again on every frame', () => {
  const { duel, read } = newHud();
  const first = read();
  const { slots, foes } = first;
  run(duel, 10, use('cleave'));

  expect(read()).toBe(first);
  expect(read().slots).toBe(slots);
  expect(read().foes).toBe(foes);
});

describe('a potion that lies before him', () => {
  const interact: Command = { kind: 'interact', character: WARRIOR };
  /** The ticks that taking takes. */
  const TAKE = 37;

  it('is offered by its name, and counted once he has it', () => {
    const { duel, read } = newHud(withFinds(room, 1));
    expect(read().hand).toEqual({ ask: true, text: 'Pick up the healing potion' });
    expect(slot(read(), POTION).stock).toBe(0);

    run(duel, TAKE, interact);

    expect(read().hand).toEqual({ ask: false, text: null });
    expect(slot(read(), POTION)).toMatchObject({ stock: 1, refusal: 'unhurt' });
  });
});

describe('a potion that a foe holds', () => {
  it('is offered by its name only once he has fallen', () => {
    const before = withDrop(room);
    const [him, dummy] = before.spawns;
    if (!him || !dummy) throw new Error('The practice room has two');
    // A second one, far off, so that the fight goes on after the first has fallen.
    const close = {
      ...before,
      spawns: [
        { ...him, position: { x: 0.2, y: 0, z: 0 } },
        dummy,
        { ...dummy, position: { x: 3, y: 0, z: 3 } },
      ],
    };
    const { duel, read } = newHud(close);
    expect(read().hand).toEqual({ ask: false, text: null });

    hurt(duel.sim, DUMMY, 1000);
    run(duel, 1);

    expect(read().hand).toEqual({ ask: true, text: 'Pick up the healing potion' });
  });
});

describe('the treasure', () => {
  const interact: Command = { kind: 'interact', character: WARRIOR };
  const escape = withExit(withTreasure(room, 2));
  /** The ticks that taking takes, and those that leaving does. */
  const TAKE = 37;
  const LEAVE = 121;

  it('is offered, and not counted while he plays', () => {
    const { duel, read } = newHud(withTreasure(room, 2));
    expect(read().hand).toEqual({ ask: true, text: 'Take the treasure' });
    expect(read().treasure).toBeNull();

    run(duel, TAKE, interact);

    expect(read().hand).toEqual({ ask: false, text: null });
    expect(read().treasure).toBeNull();
  });

  it('is counted by the end screen after an escape', () => {
    const { duel, read } = newHud(escape);
    run(duel, TAKE, interact);

    run(duel, LEAVE, interact);

    expect(read()).toMatchObject({ outcome: 'escape', treasure: 'Treasure 1 of 3' });
  });

  it('is counted by the end screen after a death', () => {
    const { duel, read } = newHud(withTreasure(withBrute(room), 1));
    run(duel, TAKE, interact);
    const slam: Command = { kind: 'use', character: DUMMY, skill: 'brute-slam' };

    for (let tick = 0; tick < 2000 && read().outcome === null; tick++) run(duel, 1, slam);

    expect(read()).toMatchObject({ outcome: 'defeat', treasure: 'Treasure 1 of 2' });
  });

  // With the way out at his feet too, the treasure is the nearer of the two, and is taken first.
  it('is all there again after a restart', () => {
    const { duel, read } = newHud(escape);
    run(duel, TAKE, interact);
    run(duel, LEAVE, interact);
    expect(read().treasure).toBe('Treasure 1 of 3');

    duel.restart(1);
    duel.tick();

    expect(read()).toMatchObject({ treasure: null, hand: { text: 'Take the treasure' } });
  });

  it('says at hand what it is worth', () => {
    const { read } = newHud(withTreasure(room, 2, 250));

    expect(read().hand).toEqual({ ask: true, text: 'Take the treasure, worth 250' });
  });

  /** One worth 250 and one worth 100 at his feet, and one out of reach. */
  const feet = escape.spawns[0]?.position ?? { x: 0, y: 0, z: 0 };
  const rich = {
    ...escape,
    treasures: [
      { position: { ...feet }, worth: 250 },
      { position: { ...feet }, worth: 100 },
      { position: { x: 90, y: 0, z: 0 }, worth: 250 },
    ],
  };

  it('adds up the worth of what he took, and names no sum while he plays', () => {
    const { duel, read } = newHud(rich);
    run(duel, TAKE, interact);
    expect(read()).toMatchObject({
      treasure: null,
      hand: { text: 'Take the treasure, worth 100' },
    });
    run(duel, TAKE, interact);
    expect(read().treasure).toBeNull();

    run(duel, LEAVE, interact);

    expect(read()).toMatchObject({ outcome: 'escape', treasure: 'Treasure 2 of 3, worth 350' });
  });

  it('writes the line anew where the counts are the same and the worth is not', () => {
    const line = createTreasureLine();
    const sims = [250, 100].map((worth) => {
      const { duel } = newHud(withTreasure(room, 2, worth));
      run(duel, TAKE, interact);
      return duel.sim;
    });

    expect(sims.map((sim) => line(sim))).toEqual([
      'Treasure 1 of 3, worth 250',
      'Treasure 1 of 3, worth 100',
    ]);
  });

  it('is counted when none of it was taken', () => {
    const none = { ...escape, treasures: [{ position: { x: 90, y: 0, z: 0 }, worth: 250 }] };
    const { duel, read } = newHud(none);

    run(duel, LEAVE, interact);

    expect(read().treasure).toBe('Treasure 0 of 1');
  });

  it('says nothing in a place without any', () => {
    const { duel, read } = newHud(withExit(room));

    run(duel, LEAVE, interact);

    expect(read()).toMatchObject({ outcome: 'escape', treasure: null });
  });
});
