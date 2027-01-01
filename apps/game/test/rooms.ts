// Rooms for tests that move everyone themselves.
import type { Room } from '@mastema/contracts';
import { effectsOf, type Setup } from '@mastema/sim';

import { CONTENT, POTION } from '../src/content';
import { type Duel, rulesOf } from '../src/duel';
import type { Rise } from '../src/scene/drawn-stone';

/** For a room with no stone that is only drawn. */
export const NO_RISE: Rise = () => 0;

/** The room with no brain at work in it: nobody does anything but what the test commands. */
export function withoutBrains(room: Room): Room {
  return {
    ...room,
    spawns: room.spawns.map((spawn) => ({ ...spawn, control: 'player' })),
  };
}

/**
 * The practice room with a brute in the dummy's place, 2 m before the Warrior, and no brain at
 * work. Its Slam gives a head wound, as the Warrior's Overhead Smash does.
 */
export function withBrute(practice: Room): Room {
  return withoutBrains({
    ...practice,
    spawns: practice.spawns.map((spawn) =>
      spawn.control === 'player' ? spawn : { ...spawn, character: 'orc-brute' },
    ),
  });
}

/**
 * One character strikes where the other stands until the other has this effect. The Warrior is 0 and
 * the one before him 1.
 */
export function strikeUntil(duel: Duel, by: 0 | 1, skill: string, effect: string): void {
  const on = by === 0 ? 1 : 0;
  const found = () => effectsOf(duel.sim, on).some((active) => active.effect === effect);
  for (let tick = 0; tick < 400 && !found(); tick++) {
    const at = duel.sim.characters[on]?.position;
    if (!at) throw new Error('There is nobody to strike');
    duel.play([
      { kind: 'aim', character: by, x: at.x, z: at.z },
      { kind: 'use', character: by, skill },
    ]);
    duel.tick();
  }
  if (!found()) throw new Error(`The ${skill} never gave a ${effect}`);
}

/**
 * The room with treasure where the player stands, so that his hand finds it at once, and as many
 * more out of everyone's reach, each of this worth. With no brain at work.
 */
export function withTreasure(room: Room, more: number, worth = 0): Room {
  const alone = withoutBrains(room);
  const start = alone.spawns[0]?.position ?? { x: 0, y: 0, z: 0 };
  const far = Array.from({ length: more }, (_, i) => ({ position: { x: 90, y: 0, z: i }, worth }));
  return { ...alone, treasures: [{ position: { ...start }, worth }, ...far] };
}

/**
 * The room with these potions lying in it, the first where the player stands, so that his hand finds
 * it at once. With no brain at work.
 */
export function withFinds(room: Room, more: number): Room {
  const alone = withoutBrains(room);
  const start = alone.spawns[0]?.position ?? { x: 0, y: 0, z: 0 };
  const lying = (position: typeof start): Room['finds'][number] => ({
    item: POTION,
    position,
    heldBy: null,
  });
  const far = Array.from({ length: more }, (_, i) => lying({ x: 90, y: 0, z: i }));
  return { ...alone, finds: [lying({ ...start }), ...far] };
}

/** The room with these items lying where the player stands, with no brain at work. */
export function withFindsOf(room: Room, items: readonly string[]): Room {
  const alone = withoutBrains(room);
  const start = alone.spawns[0]?.position ?? { x: 0, y: 0, z: 0 };
  return { ...alone, finds: items.map((item) => ({ item, position: { ...start }, heldBy: null })) };
}

/**
 * The room without what is held by those who are to be left out of it: their drops, and the torches
 * of those who are not among its spawns, which are the first ones of the whole list. For one who is
 * to stand in a room without the others.
 */
export const withoutHeld = (room: Room): Room => ({
  ...room,
  finds: room.finds.filter(({ heldBy }) => heldBy === null),
  lights: room.lights.filter(
    ({ carriedBy }) => carriedBy === null || carriedBy < room.spawns.length,
  ),
});

/**
 * The room with one potion, which the one before the player holds. With no brain at work, and nobody
 * fallen yet.
 */
export function withDrop(room: Room): Room {
  const alone = withoutBrains(room);
  const holder = alone.spawns[1]?.position ?? { x: 0, y: 0, z: 0 };
  return { ...alone, finds: [{ item: POTION, position: { ...holder }, heldBy: 1 }] };
}

/** For `adapt`: the one before the player falls to any blow. */
export const withFrailFoe = ({ characters, ...setup }: Setup): Setup => ({
  ...setup,
  characters: characters.map((spawn, id) =>
    id === 1 ? { ...spawn, character: { ...spawn.character, health: 1 } } : spawn,
  ),
});

/** The room with all that is in it `by` metres higher, or lower where that is less than 0. */
export function raised(room: Room, by: number): Room {
  const up = <T extends { readonly y: number }>(at: T): T => ({ ...at, y: at.y + by });
  return {
    ...room,
    boxes: room.boxes.map((box) => ({ ...box, centre: up(box.centre) })),
    pieces: room.pieces.map((piece) => ({ ...piece, position: up(piece.position) })),
    burnables: room.burnables.map((thing) => ({ ...thing, position: up(thing.position) })),
    spawns: room.spawns.map((spawn) => ({ ...spawn, position: up(spawn.position) })),
    lights: room.lights.map((light) => ({
      ...light,
      position: up(light.position),
      towards: light.towards && up(light.towards),
    })),
  };
}

/**
 * The room with a way out where the player stands, and with no brain at work: his hand finds it at
 * once. A fight in it has not ended when the enemy dies.
 */
export function withExit(room: Room): Room {
  const alone = withoutBrains(room);
  const start = alone.spawns[0]?.position ?? { x: 0, y: 0, z: 0 };
  // What closes it goes through his own place, so that he finds it whichever way he faces.
  const centre = { ...start, y: start.y + 1 };
  const size = { x: 0.1, y: 2, z: 1 };
  return { ...alone, exits: [{ centre, size, side: 'adventurers' }] };
}

/** For `adapt`: the player carries these items, whatever his level gives him. */
export const withCarried =
  (carries: readonly string[]) =>
  ({ rules, characters, ...setup }: Setup): Setup => ({
    ...setup,
    // The rules of items and of their weapons' skills, as of a run in which somebody carries one.
    rules: { ...rulesOf(CONTENT, false, true), ...rules },
    characters: characters.map((spawn, id) => (id === 0 ? { ...spawn, carries } : spawn)),
  });

/** So many potions. */
export const withPotions = (potions: number) => withCarried(Array<string>(potions).fill(POTION));

/** This elixir. */
export const withElixir = (elixir: string) => withCarried([elixir]);
