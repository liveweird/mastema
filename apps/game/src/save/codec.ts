// The commands of a run as compact text: bytes, then base64. A chunk stands alone, so that a run can
// be written down bit by bit. No engine, so that tests run it in Node.
//
// A chunk holds the skills that it names (how many, then each as its length and its code units), how
// many ticks it has, and for each tick how far it lies after the one before (the first after tick 0)
// and its commands. A command is a byte that holds its kind, whether another follows on this tick
// and its character, and then what its kind needs. A whole number takes 7 bits a byte, the lowest
// first. A coordinate takes its 8 bytes, so that it comes back to the last bit.
import type { Command, Given } from '@mastema/sim';

/** A text that is no chunk of commands. */
export class CommandsError extends Error {
  override readonly name = 'CommandsError';
}

/** The kind in a command's byte. A move has one for each pace, a guard one for up and one for down. */
const KIND = {
  sneak: 0,
  walk: 1,
  run: 2,
  aim: 3,
  lower: 4,
  raise: 5,
  use: 6,
  dodge: 7,
  interact: 8,
  drop: 9,
  throw: 10,
  swap: 11,
} as const;
/** Over the kind: another command of the same tick follows. */
const MORE = 0x10;
/** The top 3 bits hold the character. From this one on they hold 7 and the rest follows. */
const FAR = 7;
const SHIFT = 5;

interface Out {
  readonly bytes: number[];
  whole(value: number): void;
  real(value: number): void;
}

function output(): Out {
  const bytes: number[] = [];
  const float = new DataView(new ArrayBuffer(8));
  return {
    bytes,
    whole: (value) => {
      if (!Number.isSafeInteger(value) || value < 0) {
        throw new Error(`${String(value)} cannot be written as a whole number`);
      }
      let rest = value;
      for (; rest >= 0x80; rest = Math.floor(rest / 0x80)) bytes.push((rest % 0x80) | 0x80);
      bytes.push(rest);
    },
    real: (value) => {
      float.setFloat64(0, value);
      for (let i = 0; i < 8; i++) bytes.push(float.getUint8(i));
    },
  };
}

function kindOf(command: Command): number {
  if (command.kind === 'move') return KIND[command.pace];
  if (command.kind === 'guard') return command.up ? KIND.raise : KIND.lower;
  return KIND[command.kind];
}

function write(out: Out, command: Command, more: boolean, skills: readonly string[]): void {
  const { character } = command;
  if (!Number.isSafeInteger(character) || character < 0) {
    throw new Error(`There is no character ${String(character)}`);
  }
  out.bytes.push(kindOf(command) | (more ? MORE : 0) | (Math.min(character, FAR) << SHIFT));
  if (character >= FAR) out.whole(character - FAR);
  if (command.kind === 'move' || command.kind === 'aim') {
    out.real(command.x);
    out.real(command.z);
  } else if (command.kind === 'use') {
    out.whole(skills.indexOf(command.skill));
  }
}

/** A chunk that is written tick by tick. It keeps the bytes, so no command has to be copied. */
export interface ChunkWriter {
  /** How many ticks with commands it holds. */
  readonly ticks: number;
  /** The ticks must rise and each must have a command, as those of a recording do. */
  add(tick: number, given: readonly Command[]): void;
  /** The chunk as text. It is then empty, for the next one. */
  take(): string;
}

export function createChunkWriter(): ChunkWriter {
  let body = output();
  let skills: string[] = [];
  let ticks = 0;
  let last = 0;
  return {
    get ticks() {
      return ticks;
    },
    add: (tick, given) => {
      if (tick <= last || given.length === 0) {
        throw new Error(`Tick ${String(tick)} cannot follow tick ${String(last)} in a chunk`);
      }
      body.whole(tick - last);
      for (let i = 0; i < given.length; i++) {
        const command = given[i];
        if (!command) continue;
        if (command.kind === 'use' && !skills.includes(command.skill)) skills.push(command.skill);
        write(body, command, i < given.length - 1, skills);
      }
      last = tick;
      ticks += 1;
    },
    take: () => {
      const head = output();
      head.whole(skills.length);
      for (const skill of skills) {
        head.whole(skill.length);
        for (let i = 0; i < skill.length; i++) head.whole(skill.charCodeAt(i));
      }
      head.whole(ticks);
      let binary = '';
      for (const byte of head.bytes) binary += String.fromCharCode(byte);
      for (const byte of body.bytes) binary += String.fromCharCode(byte);
      body = output();
      skills = [];
      ticks = 0;
      last = 0;
      return btoa(binary);
    },
  };
}

/** The commands of a list as one chunk. */
export function encodeCommands(commands: readonly Given[]): string {
  const chunk = createChunkWriter();
  for (const { tick, given } of commands) chunk.add(tick, given);
  return chunk.take();
}

interface In {
  byte(): number;
  whole(): number;
  real(): number;
  done(): boolean;
}

/** Reads the bytes in order. Each read takes at least one, so no count of a broken chunk runs long. */
function input(bytes: Uint8Array): In {
  const view = new DataView(bytes.buffer);
  let at = 0;
  const skip = (count: number): number => {
    if (at + count > bytes.length) throw new CommandsError('The commands end too soon');
    at += count;
    return at - count;
  };
  const byte = (): number => view.getUint8(skip(1));
  return {
    byte,
    whole: () => {
      let value = 0;
      // Eight bytes hold 56 bits, more than a safe integer has.
      for (let factor = 1; factor < 0x80 ** 8; factor *= 0x80) {
        const next = byte();
        value += (next % 0x80) * factor;
        if (next >= 0x80) continue;
        if (!Number.isSafeInteger(value)) break;
        return value;
      }
      throw new CommandsError('A number of the commands is too large');
    },
    real: () => view.getFloat64(skip(8)),
    done: () => at === bytes.length,
  };
}

function read(from: In, header: number, skills: readonly string[]): Command {
  const short = header >> SHIFT;
  const character = short < FAR ? short : FAR + from.whole();
  if (!Number.isSafeInteger(character)) throw new CommandsError('There is no such character');
  const kind = header % MORE;
  switch (kind) {
    case KIND.sneak:
    case KIND.walk:
    case KIND.run: {
      const pace = kind === KIND.sneak ? 'sneak' : kind === KIND.walk ? 'walk' : 'run';
      return { kind: 'move', character, x: from.real(), z: from.real(), pace };
    }
    case KIND.aim:
      return { kind: 'aim', character, x: from.real(), z: from.real() };
    case KIND.lower:
    case KIND.raise:
      return { kind: 'guard', character, up: kind === KIND.raise };
    case KIND.use: {
      const skill = skills[from.whole()];
      if (skill === undefined) throw new CommandsError('A command names a skill that is not there');
      return { kind: 'use', character, skill };
    }
    case KIND.dodge:
      return { kind: 'dodge', character };
    case KIND.interact:
      return { kind: 'interact', character };
    case KIND.drop:
      return { kind: 'drop', character };
    case KIND.throw:
      return { kind: 'throw', character };
    case KIND.swap:
      return { kind: 'swap', character };
    default:
      throw new CommandsError(`There is no command of kind ${String(kind)}`);
  }
}

function bytesOf(text: string): Uint8Array {
  let binary: string;
  try {
    binary = atob(text);
  } catch {
    throw new CommandsError('The commands are no base64');
  }
  return Uint8Array.from(binary, (letter) => letter.charCodeAt(0));
}

/** The commands of one chunk. Whatever the text is, it gives them or throws a `CommandsError`. */
export function decodeCommands(text: string): Given[] {
  const from = input(bytesOf(text));
  const skills: string[] = [];
  for (let left = from.whole(); left > 0; left--) {
    let skill = '';
    for (let length = from.whole(); length > 0; length--) {
      const code = from.whole();
      if (code > 0xffff) throw new CommandsError('A skill has a letter that there is not');
      skill += String.fromCharCode(code);
    }
    skills.push(skill);
  }
  const commands: Given[] = [];
  let tick = 0;
  for (let left = from.whole(); left > 0; left--) {
    const after = from.whole();
    tick += after;
    if (after === 0 || !Number.isSafeInteger(tick)) {
      throw new CommandsError('The ticks of the commands do not rise');
    }
    const given: Command[] = [];
    let header: number;
    do {
      header = from.byte();
      given.push(read(from, header, skills));
    } while ((header & MORE) !== 0);
    commands.push({ tick, given });
  }
  if (!from.done()) throw new CommandsError('The commands go on after their last tick');
  return commands;
}
