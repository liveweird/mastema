// The commands of a run as text (`src/save/codec.ts`): every command comes back to the last bit, and
// no text makes the reader hang or give out a command that there is not.
import type { Command, Given } from '@mastema/sim';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { CommandsError, decodeCommands, encodeCommands } from '../src/save/codec';

const character = fc.oneof(fc.nat(9), fc.nat({ max: Number.MAX_SAFE_INTEGER }));
/** Any double: -0, NaN and the infinities too. */
const coordinate = fc.double();
const skill = fc.string({ unit: 'binary' });

/** A record with a prototype, as the simulation's commands are. */
const plain = <T>(shape: { [K in keyof T]: fc.Arbitrary<T[K]> }) =>
  fc.record<T>(shape, { noNullPrototype: true });

const command: fc.Arbitrary<Command> = fc.oneof(
  plain({
    kind: fc.constant('move' as const),
    character,
    x: coordinate,
    z: coordinate,
    pace: fc.constantFrom('sneak' as const, 'walk' as const, 'run' as const),
  }),
  plain({ kind: fc.constant('aim' as const), character, x: coordinate, z: coordinate }),
  plain({ kind: fc.constant('guard' as const), character, up: fc.boolean() }),
  plain({ kind: fc.constant('use' as const), character, skill }),
  plain({
    kind: fc.constantFrom(
      'dodge' as const,
      'interact' as const,
      'swap' as const,
      'drop' as const,
      'throw' as const,
    ),
    character,
  }),
);

/** Ticks that rise, each with its commands. */
const given: fc.Arbitrary<Given[]> = fc
  .array(
    fc.record({
      after: fc.integer({ min: 1, max: 100_000 }),
      given: fc.array(command, { minLength: 1, maxLength: 5 }),
    }),
    { maxLength: 40 },
  )
  .map((steps) => {
    let tick = 0;
    return steps.map((one) => ({ tick: (tick += one.after), given: one.given }));
  });

const bytesOf = (text: string): number => atob(text).length;
const textOf = (bytes: readonly number[]): string => btoa(String.fromCharCode(...bytes));

/** Whether this is a list that the simulation could have been given. */
function isGiven(commands: readonly Given[]): boolean {
  // What can be written again, and comes out the same, holds nothing that there is not.
  expect(decodeCommands(encodeCommands(commands))).toStrictEqual(commands);
  return true;
}

/** What the reader makes of a text: commands, or its own refusal and nothing else. */
function read(text: string): boolean {
  let commands: Given[];
  try {
    commands = decodeCommands(text);
  } catch (error) {
    expect(error).toBeInstanceOf(CommandsError);
    return true;
  }
  return isGiven(commands);
}

const SAMPLE: Given[] = [
  { tick: 1, given: [{ kind: 'move', character: 0, x: -0, z: NaN, pace: 'sneak' }] },
  {
    tick: 300,
    given: [
      { kind: 'use', character: 0, skill: 'cleave' },
      { kind: 'aim', character: 0, x: Infinity, z: -Infinity },
      { kind: 'guard', character: 12, up: true },
    ],
  },
  { tick: 301, given: [{ kind: 'use', character: 3, skill: 'bandage' }] },
];

describe('the commands as text', () => {
  it('gives every command back to the last bit, a chunk at a time', async () => {
    await fc.assert(
      fc.property(given, fc.integer({ min: 1, max: 12 }), (commands, size) => {
        const chunks: string[] = [];
        for (let from = 0; from < commands.length; from += size) {
          chunks.push(encodeCommands(commands.slice(from, from + size)));
        }

        // `toStrictEqual` tells -0 from 0 and holds the keys to be the same.
        expect(chunks.flatMap((chunk) => decodeCommands(chunk))).toStrictEqual(commands);
      }),
    );
  });

  it('keeps what a plain text would lose', () => {
    expect(decodeCommands(encodeCommands(SAMPLE))).toStrictEqual(SAMPLE);
    expect(decodeCommands(encodeCommands([]))).toStrictEqual([]);
  });

  // A swap is kind 11: what a file of before holds, it reads as before.
  it('writes a swap in a byte of its own kind, and reads a drop as it did', () => {
    const commands: Given[] = [
      { tick: 1, given: [{ kind: 'drop', character: 0 }] },
      { tick: 2, given: [{ kind: 'swap', character: 0 }] },
    ];

    const text = encodeCommands(commands);

    expect(Array.from(atob(text), (letter) => letter.charCodeAt(0))).toEqual([0, 2, 1, 9, 1, 11]);
    expect(decodeCommands(text)).toStrictEqual(commands);
  });

  it('takes 18 bytes for a tick with one aim', () => {
    const aimAt = (tick: number): Given => ({
      tick,
      given: [{ kind: 'aim', character: 0, x: 1 / 3, z: -2 / 3 }],
    });

    const one = bytesOf(encodeCommands([aimAt(1)]));
    const two = bytesOf(encodeCommands([aimAt(1), aimAt(2)]));

    expect(two - one).toBe(18);
  });

  it.each([
    ['ticks that do not rise', [SAMPLE[1], SAMPLE[0]]],
    ['a tick without a command', [{ tick: 1, given: [] }]],
    ['a tick that is no whole number', [{ tick: 1.5, given: SAMPLE[0]?.given }]],
    ['a character below 0', [{ tick: 1, given: [{ kind: 'dodge', character: -1 }] }]],
    ['half a character', [{ tick: 1, given: [{ kind: 'dodge', character: 0.5 }] }]],
  ])('refuses to write %s', (_what, commands) => {
    expect(() => encodeCommands(commands as Given[])).toThrow(Error);
  });
});

describe('a broken chunk', () => {
  const bytes = Array.from(atob(encodeCommands(SAMPLE)), (letter) => letter.charCodeAt(0));
  /** A whole number that says far more than there is. */
  const HUGE = [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x0f];

  it('that is cut off anywhere is refused', () => {
    for (let length = 0; length < bytes.length; length++) {
      expect(() => decodeCommands(textOf(bytes.slice(0, length)))).toThrow(CommandsError);
    }
  });

  it.each([
    ['that is no base64', '%%%'],
    ['with something after its last tick', textOf([...bytes, 0])],
    ['with more skills than it holds', textOf(HUGE)],
    ['with a skill longer than it is', textOf([1, ...HUGE])],
    ['with more ticks than it holds', textOf([0, ...HUGE])],
    ['with a number without end', textOf(Array<number>(20).fill(0xff))],
    ['with a tick on the tick before it', textOf([0, 1, 0, 7])],
    ['with a kind that there is not', textOf([0, 1, 1, 15])],
    ['with a skill that it does not name', textOf([0, 1, 1, 6, 0])],
    ['with a letter that there is not', textOf([1, 1, ...HUGE])],
  ])('%s is refused', (_what, text) => {
    expect(() => decodeCommands(text)).toThrow(CommandsError);
  });

  it('of any text gives commands or the one refusal', async () => {
    const anyByte = fc.integer({ min: 0, max: 255 });
    const changed = fc
      .record({ at: fc.nat(bytes.length - 1), to: anyByte })
      .map(({ at, to }) => textOf(bytes.map((byte, i) => (i === at ? to : byte))));
    const random = fc.array(anyByte, { maxLength: 200 }).map(textOf);

    await fc.assert(fc.property(fc.oneof(fc.string(), random, changed), read), { numRuns: 1000 });
  });
});
