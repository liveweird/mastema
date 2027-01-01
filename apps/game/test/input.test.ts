import { carriedOf, type Command, hashSim, type Sim, step, wieldedOf } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, CHARACTERS, ELIXIR, entry, ITEMS, PIECES, ROOMS, WEAPON } from '../src/content';
import { boxesOf } from '../src/world/pieces';
import { createDuel, createFight } from '../src/duel';
import { bindingsOf } from '../src/input/bindings';
import { carriedFor, skillAt } from '../src/input/carried';
import { ignoreHeldKeys } from '../src/input/held';
import { byKey, KEYS } from '../src/input/keys';
import { catchUp } from '../src/save/catch-up';
import {
  type Bindings,
  createInput,
  type Input,
  listen,
  listenForHalt,
  listenForPanel,
} from '../src/input/input';
import { SCREEN_RIGHT, SCREEN_UP } from '../src/render/camera';
import { withFindsOf } from './rooms';

const room = entry(ROOMS, 'duel');
const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));
const newSim = (): Sim => createFight(room, 1, world);
const { skills } = entry(CHARACTERS, 'warrior');
/** The skills of a list by their places, as the run would give them. */
const byPlaces =
  (own: readonly (string | undefined)[] = skills) =>
  (place: number): string | undefined =>
    own[place];

/** A pretend aim: the spot itself, offset by where the camera stands, which the test moves. */
const camera = { x: 7, z: 0 };

function newInput(
  bindings: Bindings = KEYS,
  restart?: (kind: 'same' | 'new') => void,
  own: readonly (string | undefined)[] = skills,
  halted?: () => boolean,
) {
  return createInput({
    character: 0,
    bindings,
    skillAt: byPlaces(own),
    restart,
    halted,
    aimAt: (spot, out) => {
      out.x = camera.x + spot.u;
      out.z = camera.z + spot.v;
      return true;
    },
  });
}

/** A copy of what the input gives for the next tick: what it gives is only good until then. */
const given = (input: Input, sim: Sim): Command[] =>
  input.commands(sim).map((command) => ({ ...command }));

const move = (x: number, z: number, pace: 'sneak' | 'walk' | 'run' = 'walk') => ({
  kind: 'move',
  character: 0,
  x: expect.closeTo(x, 9) as number,
  z: expect.closeTo(z, 9) as number,
  pace,
});

const UP = [SCREEN_UP.x, SCREEN_UP.z] as const;

describe('the bindings', () => {
  it('walk with WASD, run with Shift and sneak with C', () => {
    expect(Object.keys(KEYS).sort()).toEqual([
      'Backquote',
      'Digit1',
      'Digit2',
      'Digit3',
      'Digit4',
      'Digit5',
      'Escape',
      'IntlBackslash',
      'KeyA',
      'KeyB',
      'KeyC',
      'KeyD',
      'KeyE',
      'KeyF',
      'KeyG',
      'KeyH',
      'KeyM',
      'KeyN',
      'KeyP',
      'KeyQ',
      'KeyR',
      'KeyS',
      'KeyT',
      'KeyU',
      'KeyW',
      'KeyX',
      'Mouse0',
      'Mouse2',
      'ShiftLeft',
      'ShiftRight',
      'Space',
    ]);
  });

  it('use the skills, raise the guard, dodge and fight again', () => {
    expect(KEYS.Space).toEqual({ act: 'dodge' });
    expect(KEYS.Mouse0).toEqual({ act: 'use', place: 0 });
    expect(KEYS.KeyQ).toEqual({ act: 'use', place: 1 });
    expect(KEYS.KeyE).toEqual({ act: 'use', place: 2 });
    expect(KEYS.Digit1).toEqual({ act: 'use', place: 3 });
    expect(KEYS.Digit2).toEqual({ act: 'use', place: 4 });
    expect(KEYS.KeyB).toEqual({ act: 'use', place: 5 });
    expect(KEYS.Digit3).toEqual({ act: 'potion' });
    expect(KEYS.Digit4).toEqual({ act: 'elixir' });
    expect(KEYS.KeyF).toEqual({ act: 'interact' });
    expect(KEYS.KeyG).toEqual({ act: 'swap' });
    expect(KEYS.KeyH).toEqual({ act: 'drop' });
    expect(KEYS.KeyT).toEqual({ act: 'throw' });
    expect(KEYS.Mouse2).toEqual({ act: 'guard' });
    expect(KEYS.KeyR).toEqual({ act: 'restart', seed: 'same' });
    expect(KEYS.KeyN).toEqual({ act: 'restart', seed: 'new' });
    expect(KEYS.Backquote).toEqual({ act: 'panel' });
    expect(KEYS.Escape).toEqual({ act: 'halt' });
    expect(KEYS.KeyP).toEqual({ act: 'halt' });
    expect(KEYS.KeyM).toEqual({ act: 'mute' });
  });
});

describe('the keys of the skills', () => {
  const use = (skill: string) => ({ kind: 'use', character: 0, skill });
  const CODES = ['Mouse0', 'KeyQ', 'KeyE', 'Digit1', 'Digit2', 'KeyB'];

  /** What a press and release of each of the six gives, in their order. */
  function pressAll(input: Input): Command[] {
    for (const code of CODES) {
      expect(input.press(code)).toBe(true);
      input.release(code);
    }
    return given(input, newSim());
  }

  it('ask the Warrior for his six, each by the key that he knows', () => {
    expect(pressAll(newInput())).toEqual(
      ['cleave', 'shield-bash', 'overhead-smash', 'whirlwind', 'hold-ground', 'bandage'].map(use),
    );
  });

  it('ask for whatever skill stands at their place', () => {
    const input = newInput(KEYS, undefined, ['goblin-shot', 'bandage']);

    expect(pressAll(input)).toEqual([use('goblin-shot'), use('bandage')]);
  });

  it('ask the Rogue for his six: Snuff on 2 and his bandage on B', () => {
    const own = byKey(entry(CHARACTERS, 'rogue').skills);
    expect(pressAll(newInput(KEYS, undefined, own))).toEqual(
      ['stab', 'backstab', 'poisoned-blade', 'throw-sand', 'snuff', 'bandage'].map(use),
    );
  });

  it('ask the Hunter for his six: Kick on 1, Knife on 2 and his bandage on B', () => {
    const own = byKey(entry(CHARACTERS, 'hunter').skills);
    expect(pressAll(newInput(KEYS, undefined, own))).toEqual(
      ['quick-shot', 'aimed-shot', 'crippling-bolt', 'kick', 'knife', 'bandage'].map(use),
    );
  });

  it('leave the Warrior’s six where they are', () => {
    expect(byKey(skills)).toEqual(skills);
  });

  it('send nothing for a place without a skill, and call nothing off', () => {
    const input = createInput({
      character: 0,
      bindings: KEYS,
      skillAt: byPlaces(['cleave']),
      aimAt: () => false,
      isPlaced: () => true,
    });
    input.press('Mouse0');
    input.press('KeyQ');
    input.release('KeyQ');

    expect(input.placing()).toBe('cleave');
    expect(given(input, newSim())).toEqual([]);
  });
});

describe('the key of the potion', () => {
  const drink = { kind: 'use', character: 0, skill: 'healing-potion' };

  it('asks for one, once for each press', () => {
    const input = newInput();
    const sim = newSim();

    expect(input.press('Digit3')).toBe(true);

    expect(given(input, sim)).toEqual([drink]);
    expect(given(input, sim)).toEqual([]);
  });

  it('is the key that the player has chosen', () => {
    const input = newInput(bindingsOf({ potion: 'KeyV' }));

    expect(input.press('Digit3')).toBe(false);
    input.press('KeyV');

    expect(given(input, newSim())).toEqual([drink]);
  });

  it('calls off a skill that is being placed', () => {
    const input = createInput({
      character: 0,
      bindings: KEYS,
      skillAt: byPlaces(),
      aimAt: () => false,
      isPlaced: () => true,
    });
    input.press('Mouse0');

    input.press('Digit3');
    input.release('Mouse0');

    expect(input.placing()).toBeNull();
    expect(given(input, newSim())).toEqual([drink]);
  });
});

describe('the key of the elixir', () => {
  const drink = (skill: string) => ({ kind: 'use', character: 0, skill });
  const carrying = (elixir: () => string | null, bindings: Bindings = KEYS) =>
    createInput({ character: 0, bindings, skillAt: byPlaces(), elixir, aimAt: () => false });

  it('asks for the elixir that he carries at each press', () => {
    let carried = 'elixir-of-stoneskin';
    const input = carrying(() => carried);
    const sim = newSim();

    expect(input.press('Digit4')).toBe(true);
    expect(given(input, sim)).toEqual([drink('elixir-of-stoneskin')]);
    expect(given(input, sim)).toEqual([]);
    input.release('Digit4');
    carried = 'elixir-of-swiftness';
    input.press('Digit4');

    expect(given(input, sim)).toEqual([drink('elixir-of-swiftness')]);
  });

  it('asks for one of content while he carries none, to be told so', () => {
    const input = carrying(() => null);

    input.press('Digit4');

    expect(given(input, newSim())).toEqual([drink(ELIXIR)]);
    expect(entry(ITEMS, ELIXIR).slot).toBe('elixir');
  });

  // The press is held back until his hand is free, and by then he has it.
  it.each(Object.values(ITEMS).filter(({ slot }) => slot === 'elixir'))(
    'drinks $name although it is pressed before he has it in his hand',
    ({ id }) => {
      const [him] = room.spawns.filter(({ control }) => control === 'player');
      if (!him) throw new Error('Nobody is there to drink');
      const finds = [{ item: id, position: { ...him.position }, heldBy: null }];
      const sim = createFight({ ...room, spawns: [him], finds }, 1, world);
      const input = carrying(() => carriedFor(sim, 0, 'elixir'));
      step(sim, [{ kind: 'interact', character: 0 }]);
      for (let tick = 0; tick < 29; tick += 1) step(sim, []);
      expect(carriedOf(sim, 0, id)).toBe(0);

      input.press('Digit4');
      step(sim, given(input, sim));
      const drunk: string[] = [];
      for (let tick = 0; tick < 90; tick += 1) {
        step(sim, []);
        for (const event of sim.events) if (event.kind === 'drank') drunk.push(event.item);
      }

      expect(drunk).toEqual([id]);
    },
  );

  it('is the key that the player has chosen', () => {
    const input = carrying(() => null, bindingsOf({ elixir: 'KeyV' }));

    expect(input.press('Digit4')).toBe(false);
    input.press('KeyV');

    expect(given(input, newSim())).toEqual([drink(ELIXIR)]);
  });
});

/** The practice room with nobody at work and the axe at his feet, and a way to take and change. */
function withTheAxe() {
  const practice = entry(ROOMS, 'practice');
  const of = withFindsOf(practice, ['axe']);
  const sim = createFight(of, 1, new FakeWorld(boxesOf(of, PIECES, BURNABLES)));
  const run = (ticks: number, ...commands: Command[]): void => {
    step(sim, commands);
    for (let tick = 1; tick < ticks; tick += 1) step(sim, []);
  };
  const take = (): void => {
    run(40, { kind: 'interact', character: 0 });
  };
  const change = (): void => {
    run(60, { kind: 'use', character: 0, skill: 'axe' });
  };
  return { sim, run, take, change };
}

describe('the key of the weapon', () => {
  const use = (skill: string) => ({ kind: 'use', character: 0, skill });
  const carrying = (weapon: () => string | null, bindings: Bindings = KEYS) =>
    createInput({ character: 0, bindings, skillAt: byPlaces(), weapon, aimAt: () => false });

  it('asks for the weapon that he carries at each press', () => {
    let carried: string | null = null;
    const input = carrying(() => carried);
    const sim = newSim();

    // With none, it asks for one of content, to be told so.
    expect(input.press('KeyX')).toBe(true);
    expect(given(input, sim)).toEqual([use(WEAPON)]);
    expect(entry(ITEMS, WEAPON).slot).toBe('weapon');
    input.release('KeyX');
    carried = 'axe';
    input.press('KeyX');

    expect(given(input, sim)).toEqual([use('axe')]);
    expect(given(input, sim)).toEqual([]);
  });

  it('is the key that the player has chosen', () => {
    const input = carrying(() => 'axe', bindingsOf({ weapon: 'KeyV' }));

    expect(input.press('KeyX')).toBe(false);
    input.press('KeyV');

    expect(given(input, newSim())).toEqual([use('axe')]);
  });

  it('changes to it although it is pressed before he has it in his hand', () => {
    const { sim, run } = withTheAxe();
    const input = carrying(() => carriedFor(sim, 0, 'weapon'));
    run(30, { kind: 'interact', character: 0 });
    expect(carriedOf(sim, 0, 'axe')).toBe(0);

    input.press('KeyX');
    step(sim, given(input, sim));
    run(90);

    expect(wieldedOf(sim, 0)).toBe('axe');
  });
});

describe('the keys of the skills of one who changes his weapon', () => {
  const use = (skill: string) => ({ kind: 'use', character: 0, skill });
  const reading = (sim: Sim, isPlaced: (skill: string) => boolean = () => false) =>
    createInput({
      character: 0,
      bindings: KEYS,
      skillAt: (place) => skillAt(sim, 0, place),
      aimAt: () => false,
      isPlaced,
    });
  const pressed = (input: Input, sim: Sim, code: string): Command[] => {
    input.press(code);
    input.release(code);
    return given(input, sim);
  };

  it('ask for what is at their places now', () => {
    const { sim, take, change } = withTheAxe();
    const input = reading(sim);
    take();
    expect(pressed(input, sim, 'Mouse0')).toEqual([use('cleave')]);

    change();

    expect(pressed(input, sim, 'Mouse0')).toEqual([use('chop')]);
    expect(pressed(input, sim, 'KeyE')).toEqual([use('sunder')]);
    expect(pressed(input, sim, 'Digit1')).toEqual([use('hamstring')]);
    expect(pressed(input, sim, 'KeyQ')).toEqual([use('shield-bash')]);
    // The bandage stays on the last key.
    expect(pressed(input, sim, 'KeyB')).toEqual([use('bandage')]);

    change();

    expect(pressed(input, sim, 'Mouse0')).toEqual([use('cleave')]);
  });

  it('ask for his own again after a restart, and for his weapon s in a saved run taken up', async () => {
    const lying = withFindsOf(entry(ROOMS, 'practice'), ['axe']);
    const duel = createDuel({
      room: lying,
      seed: 1,
      world: new FakeWorld(boxesOf(lying, PIECES, BURNABLES)),
    });
    const input = createInput({
      character: 0,
      bindings: KEYS,
      // As at the boot: the run that is played now, whichever that is.
      skillAt: (place) => skillAt(duel.sim, 0, place),
      aimAt: () => false,
    });

    const wrong = await catchUp({
      duel,
      recording: {
        ticks: 110,
        commands: [
          { tick: 1, given: [{ kind: 'interact', character: 0 }] },
          { tick: 50, given: [{ kind: 'use', character: 0, skill: 'axe' }] },
        ],
        checkpoints: [],
      },
      now: () => 0,
      breathe: () => Promise.resolve(),
      progress: () => undefined,
    });

    expect(wrong).toBeNull();
    expect(pressed(input, duel.sim, 'Mouse0')).toEqual([use('chop')]);

    duel.restart();

    expect(pressed(input, duel.sim, 'Mouse0')).toEqual([use('cleave')]);
  });

  it('place what is in his hand, although the key went down before the change', () => {
    const { sim, take, change } = withTheAxe();
    const input = reading(sim, () => true);
    take();
    input.press('Mouse0');
    expect(input.placing()).toBe('cleave');

    change();

    expect(input.placing()).toBe('chop');
    input.release('Mouse0');
    expect(given(input, sim)).toEqual([use('chop')]);
    expect(input.placing()).toBeNull();
  });
});

describe('a skill that the player places', () => {
  const placed = () =>
    createInput({
      character: 0,
      bindings: KEYS,
      skillAt: byPlaces(),
      aimAt: () => false,
      isPlaced: (skill) => skill === 'cleave' || skill === 'overhead-smash',
    });
  const use = (skill: string) => ({ kind: 'use', character: 0, skill });

  it('is asked for once its key is let go, and is told of until then', () => {
    const input = placed();
    const sim = newSim();

    input.press('Mouse0');
    expect(input.placing()).toBe('cleave');
    expect(given(input, sim)).toEqual([]);
    input.release('Mouse0');

    expect(input.placing()).toBeNull();
    expect(given(input, sim)).toEqual([use('cleave')]);
    expect(given(input, sim)).toEqual([]);
  });

  it('is asked for by a tap between two ticks, and any other skill at its press', () => {
    const input = placed();
    input.press('Mouse0');
    input.release('Mouse0');
    input.press('KeyQ');

    expect(given(input, newSim())).toEqual([use('cleave'), use('shield-bash')]);
    expect(input.placing()).toBeNull();
  });

  it.each(['Mouse2', 'Space', 'KeyF', 'KeyQ'])('is called off by %s', (code) => {
    const input = placed();
    const sim = newSim();
    input.press('Mouse0');
    input.press(code);
    given(input, sim);

    input.release('Mouse0');

    expect(input.placing()).toBeNull();
    expect(given(input, sim)).toEqual([]);
  });

  it('gives way to another that is placed', () => {
    const input = placed();
    input.press('Mouse0');
    input.press('KeyE');
    input.release('Mouse0');
    expect(input.placing()).toBe('overhead-smash');
    input.release('KeyE');

    expect(given(input, newSim())).toEqual([use('overhead-smash')]);
  });

  it.each(['releaseAll', 'reset'] as const)('is forgotten by %s', (forget) => {
    const input = placed();
    input.press('Mouse0');
    input[forget]();
    input.release('Mouse0');

    expect(given(input, newSim())).toEqual([]);
  });
});

describe('the commands of a tick', () => {
  it('are none while nothing is touched', () => {
    const input = newInput();

    expect(given(input, newSim())).toEqual([]);
  });

  it.each([
    ['KeyW', SCREEN_UP.x, SCREEN_UP.z],
    ['KeyS', -SCREEN_UP.x, -SCREEN_UP.z],
    ['KeyD', SCREEN_RIGHT.x, SCREEN_RIGHT.z],
    ['KeyA', -SCREEN_RIGHT.x, -SCREEN_RIGHT.z],
  ])('move by the screen for %s', (code, x, z) => {
    const input = newInput();

    input.press(code);

    expect(given(input, newSim())).toEqual([move(x, z)]);
  });

  it('move between two directions for two keys, and stand for two that oppose', () => {
    const input = newInput();
    input.press('KeyW');
    input.press('KeyD');

    expect(given(input, newSim())).toEqual([
      move(SCREEN_UP.x + SCREEN_RIGHT.x, SCREEN_UP.z + SCREEN_RIGHT.z),
    ]);

    input.press('KeyS');
    input.press('KeyA');

    expect(given(input, newSim())).toEqual([move(0, 0)]);
  });

  it('are given only when they change', () => {
    const input = newInput();
    const sim = newSim();
    input.press('KeyW');

    expect(given(input, sim)).toEqual([move(...UP)]);
    expect(given(input, sim)).toEqual([]);

    input.release('KeyW');

    expect(given(input, sim)).toEqual([move(0, 0)]);
    expect(given(input, sim)).toEqual([]);
  });

  it('run while Shift is held, either one', () => {
    const input = newInput();
    const sim = newSim();
    input.press('KeyW');
    input.press('ShiftLeft');
    input.press('ShiftRight');

    expect(given(input, sim)).toEqual([move(...UP, 'run')]);

    input.release('ShiftLeft');

    expect(given(input, sim)).toEqual([]);

    input.release('ShiftRight');

    expect(given(input, sim)).toEqual([move(...UP)]);
  });

  it('sneak from one press of C to the next, whether Shift is held or not', () => {
    const input = newInput();
    const sim = newSim();
    input.press('KeyW');
    input.press('KeyC');
    input.release('KeyC');

    expect(given(input, sim)).toEqual([move(...UP, 'sneak')]);
    expect(given(input, sim)).toEqual([]);

    input.press('ShiftLeft');
    expect(given(input, sim)).toEqual([]);

    input.press('KeyC');
    expect(given(input, sim)).toEqual([move(...UP, 'run')]);
    input.release('ShiftLeft');
    expect(given(input, sim)).toEqual([move(...UP)]);
    // A key held down is one press, however often it is said.
    input.press('KeyC');
    expect(given(input, sim)).toEqual([]);
  });

  it('keep a press that was over before the tick came, for one tick', () => {
    const input = newInput();
    const sim = newSim();
    input.press('KeyW');
    input.release('KeyW');

    expect(given(input, sim)).toEqual([move(...UP)]);
    expect(given(input, sim)).toEqual([move(0, 0)]);
    expect(given(input, sim)).toEqual([]);
  });

  it('ask once for each press of a skill or a dodge, in the order pressed', () => {
    const input = newInput();
    const sim = newSim();
    input.press('KeyQ');
    input.release('KeyQ');
    input.press('Mouse0');
    input.press('Space');

    expect(given(input, sim)).toEqual([
      { kind: 'use', character: 0, skill: 'shield-bash' },
      { kind: 'use', character: 0, skill: 'cleave' },
      { kind: 'dodge', character: 0 },
    ]);
    // Still held, and not asked for again.
    expect(given(input, sim)).toEqual([]);

    input.release('Mouse0');
    input.press('Mouse0');
    input.release('Mouse0');
    input.press('Mouse0');

    expect(given(input, sim)).toHaveLength(2);
  });

  it('ask once for the hand, a swap, a drop or a throw at each press, after where he looks', () => {
    const input = newInput();
    const sim = newSim();
    input.point(3, 2);
    input.press('KeyT');
    input.press('KeyF');
    input.press('KeyG');
    input.release('KeyG');
    input.press('KeyH');
    input.release('KeyH');

    expect(given(input, sim).map(({ kind }) => kind)).toEqual([
      'aim',
      'throw',
      'interact',
      'swap',
      'drop',
    ]);
    // Held, it says nothing again.
    expect(given(input, sim)).toEqual([]);

    input.release('KeyF');
    input.press('KeyF');
    expect(given(input, sim)).toEqual([{ kind: 'interact', character: 0 }]);
  });

  it('raise the guard while it is held, and for a tick after a tap', () => {
    const input = newInput();
    const sim = newSim();
    input.press('Mouse2');

    expect(given(input, sim)).toEqual([{ kind: 'guard', character: 0, up: true }]);
    expect(given(input, sim)).toEqual([]);
    input.release('Mouse2');
    expect(given(input, sim)).toEqual([{ kind: 'guard', character: 0, up: false }]);

    input.press('Mouse2');
    input.release('Mouse2');
    expect(given(input, sim)).toEqual([{ kind: 'guard', character: 0, up: true }]);
    expect(given(input, sim)).toEqual([{ kind: 'guard', character: 0, up: false }]);
  });

  it('ask for a restart at each press of R or N, and command nothing', () => {
    const asked: string[] = [];
    const input = newInput(KEYS, (kind) => asked.push(kind));
    const sim = newSim();

    expect(input.press('KeyR')).toBe(true);
    // A key held down is one press.
    input.press('KeyR');
    expect(input.press('KeyN')).toBe(true);
    input.release('KeyR');
    input.press('KeyR');

    expect(asked).toEqual(['same', 'new', 'same']);
    expect(given(input, sim)).toEqual([]);
  });

  it('can be without anybody to hear of a restart', () => {
    const input = newInput();

    expect(input.press('KeyR')).toBe(true);
    expect(given(input, newSim())).toEqual([]);
  });

  it('take no notice of a key that is bound to nothing', () => {
    const input = newInput();

    expect(input.press('KeyO')).toBe(false);
    expect(input.press('KeyW')).toBe(true);
  });

  it('aim at the point under the cursor, once it has been seen, and again when either moves', () => {
    const input = newInput();
    const sim = newSim();

    expect(given(input, sim)).toEqual([]);
    input.point(0.25, 0.75);
    expect(given(input, sim)).toEqual([{ kind: 'aim', character: 0, x: 7.25, z: 0.75 }]);
    expect(given(input, sim)).toEqual([]);

    // The camera moves, so the same spot is another point of the floor.
    camera.x = 6.95;
    expect(given(input, sim)).toEqual([
      { kind: 'aim', character: 0, x: expect.closeTo(7.2, 9) as number, z: 0.75 },
    ]);
    camera.x = 7;
  });

  it('say where the cursor is once it has been seen, and not before', () => {
    const input = newInput();
    expect(input.cursor()).toBeNull();

    input.point(0.25, 0.75);

    expect(input.cursor()).toEqual({ u: 0.25, v: 0.75 });
  });

  it('release everything when told to, and give what undoes it', () => {
    const input = newInput();
    const sim = newSim();
    input.press('KeyW');
    input.press('ShiftLeft');
    input.press('Mouse2');
    expect(given(input, sim)).toHaveLength(2);
    // Pressed since the last tick: dropped too, whether it asks once or is held.
    input.press('KeyQ');
    input.press('KeyC');
    input.press('KeyD');
    input.release('KeyD');

    input.releaseAll();

    expect(given(input, sim)).toEqual([
      move(0, 0, 'sneak'),
      { kind: 'guard', character: 0, up: false },
    ]);
    expect(given(input, sim)).toEqual([]);
  });

  it('are given afresh after a reset, for the keys still held, without what was queued', () => {
    const input = newInput();
    const sim = newSim();
    input.press('KeyC');
    input.press('KeyW');
    input.point(0.5, 0.5);
    expect(given(input, sim)).toHaveLength(2);
    input.press('KeyQ');
    input.press('KeyD');
    input.release('KeyD');
    input.press('Mouse2');
    input.release('Mouse2');

    input.reset();

    expect(given(input, newSim())).toEqual([
      move(...UP),
      { kind: 'aim', character: 0, x: 7.5, z: 0.5 },
    ]);
  });

  it('call off what the character was doing when its run was saved', () => {
    const input = newInput();
    const sim = newSim();
    step(sim, [
      { kind: 'move', character: 0, x: 1, z: 0, pace: 'run' },
      { kind: 'guard', character: 0, up: true },
    ]);

    input.takeUp?.(sim);

    expect(given(input, sim)).toEqual([move(0, 0), { kind: 'guard', character: 0, up: false }]);
  });

  it('go on sneaking where the saved run did', () => {
    const input = newInput();
    const sim = newSim();
    step(sim, [{ kind: 'move', character: 0, x: 0, z: 0, pace: 'sneak' }]);

    input.takeUp?.(sim);
    expect(given(input, sim)).toEqual([]);
    input.press('KeyW');

    expect(given(input, sim)).toEqual([move(...UP, 'sneak')]);
  });

  it('give a guard that is still held to the new fight', () => {
    const input = newInput();
    input.press('Mouse2');
    const guard = { kind: 'guard', character: 0, up: true };
    expect(given(input, newSim())).toEqual([guard]);

    input.reset();

    expect(given(input, newSim())).toEqual([guard]);
  });

  it('keep the way he was pointed while the cursor is at his feet', () => {
    const input = newInput();
    const sim = newSim();
    const at = sim.characters[0]?.position ?? { x: 0, z: 0 };
    // Never pointed anywhere yet: he keeps the way he faces.
    input.point(0, 1e-9);
    expect(given(input, sim)).toEqual([]);

    input.point(0.6, 0.8);
    expect(given(input, sim)).toHaveLength(1);
    // As near as rounding brings it, on any side.
    for (const [u, v] of [
      [1e-15, 0],
      [-1e-15, -1e-15],
      [0, 0],
      [0.1, -0.1],
    ] as const) {
      input.point(u, v);
      for (const command of given(input, sim)) {
        if (command.kind !== 'aim') throw new Error('Not an aim');
        expect((command.z - at.z) / (command.x - at.x)).toBeCloseTo(0.8 / 0.6, 9);
        expect(command.x).toBeGreaterThan(at.x);
      }
    }

    // A new fight starts with the way he faces there.
    input.reset();
    expect(given(input, newSim())).toEqual([]);
  });

  it('leave the run as it was: asking for them changes nothing', () => {
    const input = newInput();
    const sim = newSim();
    input.press('KeyW');
    input.point(0.1, 0.1);
    const hash = hashSim(sim);

    input.commands(sim);

    expect(hashSim(sim)).toBe(hash);
  });
});

/** The window and the canvas, as far as the input listens to them. */
function wired(halted?: () => boolean) {
  const input = newInput(KEYS, undefined, skills, halted);
  const keys = new EventTarget();
  // 1000 by 1000 pixels showing a picture of 1000 by 500: bars of 250 above and below.
  const canvas = Object.assign(new EventTarget(), {
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 1000, height: 1000 }),
  });
  listen(input, { keys, canvas, picture: { width: 1000, height: 500 } });
  const send = (target: EventTarget, type: string, fields: object = {}): Event => {
    const event = Object.assign(new Event(type, { cancelable: true }), fields);
    target.dispatchEvent(event);
    return event;
  };
  return { input, keys, canvas, send, sim: newSim() };
}

describe('the key of the debug panel', () => {
  /** Listens alone, as in a room that has no player. */
  function listening() {
    const keys = new EventTarget();
    let asked = 0;
    listenForPanel(keys, KEYS, () => {
      asked += 1;
    });
    const press = (fields: object, target?: object): Event => {
      const event = Object.assign(new Event('keydown', { cancelable: true }), fields);
      if (target) Object.defineProperty(event, 'target', { value: target });
      keys.dispatchEvent(event);
      return event;
    };
    return { press, asked: () => asked };
  }

  it('asks for the panel once for each press', () => {
    const { press, asked } = listening();

    const down = press({ code: 'Backquote' });
    press({ code: 'Backquote', repeat: true });
    press({ code: 'Backquote' });

    expect(down.defaultPrevented).toBe(true);
    expect(asked()).toBe(2);
  });

  it('takes the key left of 1 as an ISO keyboard on a Mac sends it', () => {
    const { press, asked } = listening();

    press({ code: 'IntlBackslash' });

    expect(asked()).toBe(1);
  });

  it.each(['ctrlKey', 'metaKey', 'altKey'])('leaves it with %s to the browser', (modifier) => {
    const { press, asked } = listening();

    expect(press({ code: 'Backquote', [modifier]: true }).defaultPrevented).toBe(false);
    expect(asked()).toBe(0);
  });

  it('does nothing for another key, or while a field is typed into', () => {
    const { press, asked } = listening();

    press({ code: 'KeyW' });
    press({ code: 'Backquote' }, { tagName: 'INPUT' });

    expect(asked()).toBe(0);
  });
});

describe('the keys of the halt', () => {
  function listening() {
    const keys = new EventTarget();
    let presses = 0;
    listenForHalt(keys, KEYS, () => {
      presses += 1;
    });
    const press = (fields: object, target?: object): Event => {
      const event = Object.assign(new Event('keydown', { cancelable: true }), fields);
      if (target) Object.defineProperty(event, 'target', { value: target });
      keys.dispatchEvent(event);
      return event;
    };
    return { press, presses: () => presses };
  }

  it.each(['Escape', 'KeyP'])('tells of each press of %s once', (code) => {
    const { press, presses } = listening();

    press({ code });
    press({ code, repeat: true });
    press({ code });

    expect(presses()).toBe(2);
  });

  // A modal dialog closes itself on an Escape that nobody has taken, held keys and all.
  it('takes Escape from the browser, on each repeat of it too', () => {
    const { press } = listening();

    expect(press({ code: 'Escape' }).defaultPrevented).toBe(true);
    expect(press({ code: 'Escape', repeat: true }).defaultPrevented).toBe(true);
  });

  it.each(['ctrlKey', 'metaKey', 'altKey'])('leaves it with %s to the browser', (modifier) => {
    const { press, presses } = listening();

    expect(press({ code: 'KeyP', [modifier]: true }).defaultPrevented).toBe(false);
    expect(presses()).toBe(0);
  });

  it('does nothing for another key, or while a field is typed into', () => {
    const { press, presses } = listening();

    press({ code: 'KeyW' });
    press({ code: 'KeyP' }, { tagName: 'INPUT' });
    press({ code: 'Escape' }, { tagName: 'INPUT' });

    expect(presses()).toBe(0);
  });

  // A panel over the menu closes itself on Escape, and the run stays as it is beneath.
  it.each(['Escape', 'KeyP'])('leaves %s alone while something else has the keys', (code) => {
    const keys = new EventTarget();
    let open = true;
    let presses = 0;
    listenForHalt(
      keys,
      KEYS,
      () => {
        presses += 1;
      },
      () => open,
    );
    const press = (): Event => {
      const event = Object.assign(new Event('keydown', { cancelable: true }), { code });
      keys.dispatchEvent(event);
      return event;
    };

    expect(press().defaultPrevented).toBe(false);
    expect(presses).toBe(0);
    open = false;
    expect(press().defaultPrevented).toBe(true);
    expect(presses).toBe(1);
  });
});

describe('the keys of a halted run', () => {
  const CODES = ['KeyW', 'KeyC', 'Space', 'Mouse0', 'Mouse2', 'KeyQ', 'KeyF', 'KeyG', 'KeyT'];

  it('reach nothing, not even as a request that waits, and ask for no restart', () => {
    const asked: string[] = [];
    let halted = true;
    const input = newInput(
      KEYS,
      (kind) => asked.push(kind),
      skills,
      () => halted,
    );

    for (const code of [...CODES, 'KeyR', 'KeyN']) expect(input.press(code)).toBe(false);
    expect(given(input, newSim())).toEqual([]);
    halted = false;
    for (const code of CODES) input.release(code);

    expect(given(input, newSim())).toEqual([]);
    expect(asked).toEqual([]);
  });

  it('are released as it begins, and what was pressed for is dropped', () => {
    let halted = false;
    const input = newInput(KEYS, undefined, skills, () => halted);
    const sim = newSim();
    input.press('KeyW');
    expect(given(input, sim)).toEqual([move(...UP)]);
    input.press('Space');

    halted = true;
    input.releaseAll();
    halted = false;

    expect(given(input, sim)).toEqual([move(0, 0)]);
  });

  it('are not taken from the browser, nor is a click', () => {
    const { input, keys, canvas, send, sim } = wired(() => true);

    expect(send(keys, 'keydown', { code: 'KeyW' }).defaultPrevented).toBe(false);
    // Nor is one that is held: an arrow that walks scrolls "How to play" over the menu.
    expect(send(keys, 'keydown', { code: 'KeyW', repeat: true }).defaultPrevented).toBe(false);
    send(canvas, 'mousedown', { button: 0 });
    send(canvas, 'mousedown', { button: 2 });

    expect(given(input, sim)).toEqual([]);
  });
});

describe('a key of the page that presses a button', () => {
  // The halt's menu and the end screen are worked by Enter and Space, whatever those are bound to.
  it.each(['Space', 'Enter', 'NumpadEnter'])(
    'leaves %s to the button that has the focus',
    (code) => {
      const keys = new EventTarget();
      let presses = 0;
      listenForHalt(keys, { ...KEYS, [code]: { act: 'halt' } }, () => {
        presses += 1;
      });
      const send = (target: object): Event => {
        const event = Object.assign(new Event('keydown', { cancelable: true }), { code });
        Object.defineProperty(event, 'target', { value: target });
        keys.dispatchEvent(event);
        return event;
      };

      expect(send({ tagName: 'BUTTON' }).defaultPrevented).toBe(false);
      expect(presses).toBe(0);
      expect(send({ tagName: 'BODY' }).defaultPrevented).toBe(true);
      expect(presses).toBe(1);
    },
  );
});

describe('a key that is held', () => {
  const heldOn = (code: string, tagName: string, repeat = true): boolean => {
    const keys = new EventTarget();
    ignoreHeldKeys(keys);
    const event = Object.assign(new Event('keydown', { cancelable: true }), { code, repeat });
    Object.defineProperty(event, 'target', { value: { tagName } });
    keys.dispatchEvent(event);
    return event.defaultPrevented;
  };

  // As Enter bound to the halt: the menu that it opens gives its first button the focus.
  it.each(['Space', 'Enter', 'NumpadEnter'])('as %s presses no button again', (code) => {
    expect(heldOn(code, 'BUTTON')).toBe(true);
    expect(heldOn(code, 'BUTTON', false)).toBe(false);
  });

  it('as Escape closes one dialog and not the next', () => {
    expect(heldOn('Escape', 'DIALOG')).toBe(true);
    expect(heldOn('Escape', 'DIALOG', false)).toBe(false);
  });

  it('goes on in a field and where it scrolls', () => {
    expect(heldOn('Space', 'INPUT')).toBe(false);
    expect(heldOn('Enter', 'TEXTAREA')).toBe(false);
    expect(heldOn('ArrowDown', 'DIV')).toBe(false);
  });
});

describe('the keys of the browser', () => {
  it('are none of the bindings: no Ctrl, Alt or Cmd', () => {
    for (const code of Object.keys(KEYS)) expect(code).not.toMatch(/^(Control|Alt|Meta|OS)/);
  });

  it.each(['ctrlKey', 'altKey', 'metaKey'])(
    'leave F, G and T to the browser while %s is held',
    (held) => {
      const window = new EventTarget();
      const canvas = Object.assign(new EventTarget(), {
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 1, height: 1 }),
      });
      const input = newInput();
      listen(input, { keys: window, canvas, picture: { width: 1, height: 1 } });
      for (const code of ['KeyF', 'KeyG', 'KeyT']) {
        const event = Object.assign(new Event('keydown', { cancelable: true }), {
          code,
          [held]: true,
        });
        window.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
      }

      expect(given(input, newSim())).toEqual([]);
    },
  );
});

describe('listening to the window', () => {
  it('presses and releases keys by their code, and keeps the browser from acting on them', () => {
    const { input, keys, send, sim } = wired();

    const down = send(keys, 'keydown', { code: 'KeyW' });
    expect(down.defaultPrevented).toBe(true);
    expect(given(input, sim)).toEqual([move(...UP)]);

    send(keys, 'keyup', { code: 'KeyW' });
    expect(given(input, sim)).toEqual([move(0, 0)]);

    expect(send(keys, 'keydown', { code: 'KeyO' }).defaultPrevented).toBe(false);
  });

  it('leaves Space to a button that has the focus, which it presses', () => {
    const { input, keys, send, sim } = wired();
    const event = Object.assign(new Event('keydown', { cancelable: true }), { code: 'Space' });
    Object.defineProperty(event, 'target', { value: { tagName: 'BUTTON' } });

    keys.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(given(input, sim)).toEqual([]);
    expect(send(keys, 'keydown', { code: 'Space' }).defaultPrevented).toBe(true);
  });

  // Typing a number into the debug panel must not move the Warrior or swing his sword.
  it.each(['INPUT', 'SELECT', 'TEXTAREA'])('leaves the keys of a %s to it', (tagName) => {
    const { input, keys, send, sim } = wired();
    for (const code of ['KeyW', 'KeyE', 'Space', 'Backquote']) {
      const event = Object.assign(new Event('keydown', { cancelable: true }), { code });
      Object.defineProperty(event, 'target', { value: { tagName } });

      keys.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
    }

    expect(given(input, sim)).toEqual([]);
    expect(send(keys, 'keydown', { code: 'KeyW' }).defaultPrevented).toBe(true);
  });

  it('gives no command for the key of the debug panel', () => {
    const { input, keys, send, sim } = wired();

    send(keys, 'keydown', { code: 'Backquote' });

    expect(given(input, sim)).toEqual([]);
  });

  it('does not count the repeats of a held key', () => {
    const { input, keys, send, sim } = wired();

    send(keys, 'keydown', { code: 'KeyW', repeat: true });

    expect(given(input, sim)).toEqual([]);
  });

  // Space scrolls a page, and goes on doing so for as long as it is held.
  it('keeps the browser from acting on the repeats of a bound key too', () => {
    const { keys, send } = wired();

    send(keys, 'keydown', { code: 'Space' });

    expect(send(keys, 'keydown', { code: 'Space', repeat: true }).defaultPrevented).toBe(true);
    expect(send(keys, 'keydown', { code: 'KeyO', repeat: true }).defaultPrevented).toBe(false);
  });

  it('dodges at Space, once for each press', () => {
    const { input, keys, send, sim } = wired();

    send(keys, 'keydown', { code: 'Space' });
    send(keys, 'keydown', { code: 'Space', repeat: true });

    expect(given(input, sim)).toEqual([{ kind: 'dodge', character: 0 }]);
    expect(given(input, sim)).toEqual([]);
  });

  it.each(['ctrlKey', 'metaKey', 'altKey'])('leaves a key with %s to the browser', (modifier) => {
    const { input, keys, canvas, send, sim } = wired();

    const down = send(keys, 'keydown', { code: 'KeyW', [modifier]: true });
    send(canvas, 'mousedown', { button: 0, [modifier]: true });

    expect(down.defaultPrevented).toBe(false);
    expect(given(input, sim)).toEqual([]);
  });

  it('releases everything when Cmd goes down, for macOS then keeps the releases to itself', () => {
    const { input, keys, send, sim } = wired();
    send(keys, 'keydown', { code: 'KeyW' });
    expect(given(input, sim)).toHaveLength(1);

    send(keys, 'keydown', { code: 'MetaLeft', metaKey: true });

    expect(given(input, sim)).toEqual([move(0, 0)]);
  });

  it('releases everything when the window loses focus', () => {
    const { input, keys, canvas, send, sim } = wired();
    send(keys, 'keydown', { code: 'KeyW' });
    send(canvas, 'mousedown', { button: 2 });
    expect(given(input, sim)).toHaveLength(2);

    send(keys, 'blur');

    expect(given(input, sim)).toEqual([move(0, 0), { kind: 'guard', character: 0, up: false }]);
  });

  it('takes the mouse buttons on the canvas, and their release anywhere', () => {
    const { input, keys, canvas, send, sim } = wired();

    send(canvas, 'mousedown', { button: 0 });
    send(canvas, 'mousedown', { button: 2 });
    expect(given(input, sim)).toHaveLength(2);
    send(keys, 'mouseup', { button: 2 });
    expect(given(input, sim)).toEqual([{ kind: 'guard', character: 0, up: false }]);
  });

  it('shows no context menu', () => {
    const { keys, send } = wired();

    expect(send(keys, 'contextmenu').defaultPrevented).toBe(true);
  });

  // The camera looks ahead by the cursor: it must not swing about as numbers are tuned.
  it('keeps the cursor where it was while the mouse is over the debug panel', () => {
    const { input, keys, send } = wired();
    send(keys, 'mousemove', { clientX: 260, clientY: 645 });
    const before = { ...input.cursor() };

    const event = Object.assign(new Event('mousemove'), { clientX: 900, clientY: 300 });
    Object.defineProperty(event, 'target', {
      value: { closest: (selector: string) => (selector === '.lil-gui' ? {} : null) },
    });
    keys.dispatchEvent(event);

    expect(input.cursor()).toEqual(before);
  });

  it('gives the spot of the picture under the cursor, past the bars beside it', () => {
    const { input, keys, send, sim } = wired();

    send(keys, 'mousemove', { clientX: 260, clientY: 645 });

    expect(given(input, sim)).toEqual([{ kind: 'aim', character: 0, x: 7.25, z: 0.75 }]);
  });
});

describe('the aim of a player who stands higher', () => {
  it('is asked for at the height of his feet', () => {
    const [player, other] = room.spawns;
    if (!player || !other) throw new Error('The duel room has two spawns');
    const up = { ...player, position: { ...player.position, y: 3 } };
    const sim = createFight({ ...room, spawns: [up, other] }, 1, world);
    const heights: number[] = [];
    const input = createInput({
      character: 0,
      bindings: KEYS,
      skillAt: byPlaces(),
      aimAt: (_, out, height) => {
        heights.push(height);
        out.x = 0;
        out.z = 0;
        return true;
      },
    });
    input.point(0.5, 0.5);

    input.commands(sim);

    expect(heights).toEqual([3]);
  });
});

describe('the key of the oil', () => {
  const thrown = { kind: 'use', character: 0, skill: 'oil-flask' };

  it('asks for a flask to be thrown, once for each press, of one who has none', () => {
    const input = newInput();
    const sim = newSim();

    expect(input.press('Digit5')).toBe(true);

    expect(input.placing()).toBeNull();
    expect(given(input, sim)).toEqual([thrown]);
    expect(given(input, sim)).toEqual([]);
  });

  /** One who carries `left.count` flasks. */
  function withFlask(halted?: () => boolean) {
    const left = { count: 1 };
    const input = createInput({
      character: 0,
      bindings: KEYS,
      skillAt: byPlaces(),
      flask: () => (left.count > 0 ? 'oil-flask' : null),
      aimAt: () => false,
      isPlaced: (skill) => skill === 'cleave',
      halted,
    });
    return { input, left, sim: newSim() };
  }

  it('is held to aim with a flask, which is asked for once the key is let go', () => {
    const { input, sim } = withFlask();

    input.press('Digit5');
    expect(input.placing()).toBe('oil-flask');
    expect(given(input, sim)).toEqual([]);
    input.release('Digit5');

    expect(input.placing()).toBeNull();
    expect(given(input, sim)).toEqual([thrown]);
    expect(given(input, sim)).toEqual([]);
  });

  it('is asked for by a tap between two ticks', () => {
    const { input, sim } = withFlask();

    input.press('Digit5');
    input.release('Digit5');

    expect(given(input, sim)).toEqual([thrown]);
    expect(input.placing()).toBeNull();
  });

  // The guard, a dodge, the hand's work, a skill that is placed and one that is not, a drink of each
  // kind and the weapon.
  it.each([
    'Mouse2',
    'Space',
    'KeyF',
    'KeyG',
    'KeyT',
    'Mouse0',
    'KeyQ',
    'Digit3',
    'Digit4',
    'KeyX',
  ])('is called off by %s, with nothing thrown', (code) => {
    const { input, sim } = withFlask();
    input.press('Digit5');
    input.press(code);
    given(input, sim);

    input.release('Digit5');

    expect(input.placing()).not.toBe('oil-flask');
    expect(given(input, sim)).toEqual([]);
  });

  it('takes the place of a skill that is held', () => {
    const { input, sim } = withFlask();
    input.press('Mouse0');
    input.press('Digit5');
    input.release('Mouse0');
    expect(input.placing()).toBe('oil-flask');
    input.release('Digit5');

    expect(given(input, sim)).toEqual([thrown]);
  });

  it.each(['releaseAll', 'reset'] as const)('is forgotten by %s', (forget) => {
    const { input, sim } = withFlask();
    input.press('Digit5');
    input[forget]();
    expect(input.placing()).toBeNull();
    input.release('Digit5');

    expect(given(input, sim)).toEqual([]);
  });

  it('is not taken while the run is halted', () => {
    const { input, sim } = withFlask(() => true);

    expect(input.press('Digit5')).toBe(false);
    input.release('Digit5');

    expect(input.placing()).toBeNull();
    expect(given(input, sim)).toEqual([]);
  });

  it('aims nothing once the flask has left him while he holds', () => {
    const { input, left, sim } = withFlask();
    input.press('Digit5');

    left.count = 0;
    expect(input.placing()).toBeNull();
    input.release('Digit5');

    expect(given(input, sim)).toEqual([]);
  });
});
