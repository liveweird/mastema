// Keys and mouse buttons turned into commands. A press is never lost between two ticks, and a
// command is given only when it differs from the last one. No engine and no DOM types here, so
// that tests run it in Node.
import {
  type Action as Doing,
  actionOf,
  type Command,
  type Pace,
  type Point,
  type Sim,
  type SimCharacter,
} from '@mastema/sim';

import { ELIXIR, OIL, POTION, WEAPON } from '../content';
import type { CommandSource } from '../duel';
import type { Restart } from '../restart';
import { SCREEN_RIGHT, SCREEN_UP } from '../render/camera';
import { type AimAt, type Spot, spotInPicture } from './aim';
import { type Listening, pressesButton, tagOf } from './held';
import type { AimAtThing } from './things';

/** What one key does. `move` is a direction on the screen. */
export type Action =
  /** Walk that way for as long as it is held. */
  | { readonly act: 'move'; readonly right: number; readonly up: number }
  /** Run for as long as it is held, unless sneaking. */
  | { readonly act: 'run' }
  /** Switch sneaking on or off, at each press. */
  | { readonly act: 'sneak' }
  /** Keep the guard up for as long as it is held. */
  | { readonly act: 'guard' }
  /** Ask for a dodge, at each press. */
  | { readonly act: 'dodge' }
  /**
   * Ask for the skill at this place among the player's, from 0, at each press; for one that the
   * player places, at each release.
   */
  | { readonly act: 'use'; readonly place: number }
  /** Ask to drink a potion, or the elixir that he carries, at each press. */
  | { readonly act: 'potion' | 'elixir' }
  /** Ask to throw a flask of oil at the cursor: with one carried, at each release. */
  | { readonly act: 'oil' }
  /** Ask to change to the weapon that he carries, or from it back, at each press. */
  | { readonly act: 'weapon' }
  /** Ask the free hand to work, or let go of the torch or throw it, at each press. */
  | { readonly act: 'interact' | 'swap' | 'drop' | 'throw' }
  /** Ask to fight again, at each press. It is no command: the run knows nothing of it. */
  | { readonly act: 'restart'; readonly seed: Restart }
  /**
   * Open or close the debug panel, at each press. It is no command either, and `listenForPanel`
   * answers it, for a room without a player has no input.
   */
  | { readonly act: 'panel' }
  /** Halt the run, or let it go on. No command either: `listenForHalt` answers it. */
  | { readonly act: 'halt' }
  /** Mute the sound, or unmute it, at each press. No command either: `listenForMute` answers it. */
  | { readonly act: 'mute' }
  /** Hide the interface, or show it. No command either: `listenForInterface` answers it. */
  | { readonly act: 'interface' };

/** The actions by the code of the key. */
export type Bindings = Readonly<Record<string, Action>>;

export interface Input extends CommandSource {
  /** A key went down. Returns whether it is bound to anything. */
  press(code: string): boolean;
  /** Whether a key is bound to anything. A halted run has no use for any. */
  binds(code: string): boolean;
  release(code: string): void;
  /** Releases every key, and drops what was pressed since the last tick. */
  releaseAll(): void;
  /** The cursor is over this spot of the picture. */
  point(u: number, v: number): void;
  /** Where the cursor is, or `null` before it has been seen. Good until it moves. */
  readonly cursor: () => Spot | null;
  /**
   * Writes the point of the floor that he aims at from where he stands, as a command would say it: of
   * a thing that the cursor is on, where the shot that he draws, or the skill that he places or waits
   * for, aims at it. Returns false, and leaves `out` as it was, while the cursor points nowhere.
   */
  readonly aimFrom: (at: Point, out: { x: number; z: number }) => boolean;
  /**
   * The skill that the player holds to place it, or the flask of oil that he holds to aim, or `null`.
   * Letting go asks for it.
   */
  readonly placing: () => string | null;
}

/**
 * A cursor this near to the player's feet, in metres, points nowhere: a hair's movement there would
 * spin him round. He keeps the way he was last pointed.
 */
const AT_HIS_FEET = 0.2;

export interface InputOptions {
  /** The id of the player's character. */
  readonly character: number;
  readonly bindings: Bindings;
  /**
   * The id of the player's skill that is now at the place that a key asks for (`keyPlace`), or
   * `undefined`. It is asked at each press, and on every frame while he places.
   */
  readonly skillAt: (place: number) => string | undefined;
  /** The id of the elixir that he carries now, or `null`. */
  readonly elixir?: (() => string | null) | undefined;
  /** The id of the weapon that he carries now, or `null`. */
  readonly weapon?: (() => string | null) | undefined;
  /**
   * The id of the flask of oil that he carries now, or `null`. With one he holds the key to aim it;
   * with none the press asks at once, to be told so.
   */
  readonly flask?: (() => string | null) | undefined;
  readonly aimAt: AimAt;
  /** The place of a thing that the cursor is on, for a skill that aims at such things. */
  readonly aimAtThing?: AimAtThing | undefined;
  /** Whether the player places this skill: holds its key to aim and lets go to strike. */
  readonly isPlaced?: ((skill: string) => boolean) | undefined;
  /** Whether this skill looses a shot, whose mark is taken as its windup ends. */
  readonly isShot?: ((skill: string) => boolean) | undefined;
  /** Told when a key that asks to fight again is pressed. */
  readonly restart?: ((kind: Restart) => void) | undefined;
  /** Whether the run is halted: then no key or button is taken. */
  readonly halted?: (() => boolean) | undefined;
}

interface Key {
  readonly action: Action;
  down: boolean;
  /** Pressed since the last tick: it counts for that tick, even if it is up again. */
  tapped: boolean;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type CommandOf<K extends Command['kind']> = Extract<Command, { kind: K }>;

export function createInput({
  character,
  bindings,
  skillAt,
  elixir = () => null,
  weapon = () => null,
  flask = () => null,
  aimAt,
  aimAtThing = () => false,
  isPlaced = () => false,
  isShot = () => false,
  restart,
  halted = () => false,
}: InputOptions): Input {
  const keys = new Map(
    Object.entries(bindings).map(([code, action]) => [
      code,
      { action, down: false, tapped: false },
    ]),
  );
  // A list as well, for going through a map would allocate on every tick.
  const all: Key[] = [...keys.values()];
  let sneaking = false;
  /** What was pressed for since the last tick and is asked once, such as a skill, in order. */
  const asked: Command[] = [];
  /**
   * The key that is held to place its skill, and the place that it asks for; `null` for the key of
   * the oil, which has none.
   */
  let placing: { readonly code: string; readonly place: number | null } | null = null;
  /**
   * The skill or the flask that he places: what is at its place now, or what he carries, for he may
   * change his weapon meanwhile and a flask may leave him.
   */
  const placed = (): string | null => {
    if (placing === null) return null;
    return placing.place === null ? flask() : (skillAt(placing.place) ?? null);
  };
  /** The skill that is asked for and not yet begun, which he still aims for. */
  let waiting: string | null = null;
  /** The shot that he draws, which he aims for until it is loosed. */
  let drawing: string | null = null;
  const doing: Doing = { kind: 'free', phase: null, skill: null };
  const spot: Spot = { u: 0, v: 0 };
  let pointed = false;

  // What is held, as of this tick.
  let right = 0;
  let up = 0;
  let running = false;
  let guarding = false;

  // One command of each kind that holds, filled again when it changes. What the simulation holds at
  // the start of a fight is what they say at first.
  const move: Mutable<CommandOf<'move'>> = { kind: 'move', character, x: 0, z: 0, pace: 'walk' };
  const aim: Mutable<CommandOf<'aim'>> = { kind: 'aim', character, x: 0, z: 0 };
  const guard: Mutable<CommandOf<'guard'>> = { kind: 'guard', character, up: false };
  let aimed = false;
  const floor = { x: 0, z: 0 };
  const under = { x: 0, z: 0 };
  /** From the player to where he was last pointed, no longer than `AT_HIS_FEET`. */
  const ahead = { x: 0, z: 0 };
  const commands: Command[] = [];

  const readKeys = (): void => {
    right = 0;
    up = 0;
    running = false;
    guarding = false;
    for (let i = 0; i < all.length; i++) {
      const key = all[i];
      if (!key || !(key.down || key.tapped)) continue;
      key.tapped = false;
      const { action } = key;
      if (action.act === 'move') {
        right += action.right;
        up += action.up;
      } else if (action.act === 'run') running = true;
      else if (action.act === 'guard') guarding = true;
    }
  };

  const giveMove = (): void => {
    const alongRight = Math.sign(right);
    const alongUp = Math.sign(up);
    const x = SCREEN_RIGHT.x * alongRight + SCREEN_UP.x * alongUp;
    const z = SCREEN_RIGHT.z * alongRight + SCREEN_UP.z * alongUp;
    // Sneaking wins, so that a slip on Shift never makes a noise.
    let pace: Pace = running ? 'run' : 'walk';
    if (sneaking) pace = 'sneak';
    if (x === move.x && z === move.z && pace === move.pace) return;
    move.x = x;
    move.z = z;
    move.pace = pace;
    commands.push(move);
  };

  const aimFrom = (at: Point, out: { x: number; z: number }): boolean => {
    if (!pointed) return false;
    const skill = drawing ?? placed() ?? waiting;
    // Else on the floor that he stands on, or he would aim past what the cursor is on.
    if (!(skill !== null && aimAtThing(skill, spot, at, under)) && !aimAt(spot, under, at.y)) {
      return false;
    }
    const x = under.x - at.x;
    const z = under.z - at.z;
    const far = Math.hypot(x, z);
    if (far >= AT_HIS_FEET) {
      ahead.x = (x / far) * AT_HIS_FEET;
      ahead.z = (z / far) * AT_HIS_FEET;
    } else {
      if (ahead.x === 0 && ahead.z === 0) return false;
      under.x = at.x + ahead.x;
      under.z = at.z + ahead.z;
    }
    out.x = under.x;
    out.z = under.z;
    return true;
  };

  const giveAim = (at: Point): void => {
    if (!aimFrom(at, floor)) return;
    if (aimed && floor.x === aim.x && floor.z === aim.z) return;
    aimed = true;
    aim.x = floor.x;
    aim.z = floor.z;
    commands.push(aim);
  };

  /**
   * The skill that has been asked for and not yet begun: the newest one asked since the last tick,
   * or else the one that the simulation holds back until he is free.
   */
  const stillAsked = ({ request, skill }: SimCharacter['intent']): string | null => {
    for (let i = asked.length - 1; i >= 0; i--) {
      const once = asked[i];
      if (once?.kind === 'use') return once.skill;
    }
    return request === 'use' ? skill : null;
  };

  /** The shot that he draws after the last tick, or `null`. */
  const drawnBy = (sim: Sim): string | null => {
    const { phase, skill } = actionOf(sim, character, doing);
    return phase === 'windup' && skill !== null && isShot(skill) ? skill : null;
  };

  const releaseAll = (): void => {
    for (const key of all) {
      key.down = false;
      key.tapped = false;
    }
    asked.length = 0;
    placing = null;
    waiting = null;
  };

  return {
    binds: (code) => !halted() && keys.has(code),
    press: (code) => {
      const key = keys.get(code);
      if (!key || halted()) return false;
      // Already down: the same press, said again.
      if (key.down) return true;
      key.down = true;
      key.tapped = true;
      const { action } = key;
      if (action.act === 'sneak') sneaking = !sneaking;
      else if (action.act === 'use') {
        const skill = skillAt(action.place);
        // A place without a skill sends nothing, and calls nothing off.
        if (skill === undefined) return true;
        // Another skill takes the place of the one that is held.
        placing = isPlaced(skill) ? { code, place: action.place } : null;
        if (!placing) asked.push({ kind: 'use', character, skill });
      } else if (action.act === 'potion' || action.act === 'elixir') {
        placing = null;
        const item = action.act === 'potion' ? POTION : (elixir() ?? ELIXIR);
        asked.push({ kind: 'use', character, skill: item });
      } else if (action.act === 'oil') {
        placing = flask() === null ? null : { code, place: null };
        if (!placing) asked.push({ kind: 'use', character, skill: OIL });
      } else if (action.act === 'weapon') {
        placing = null;
        asked.push({ kind: 'use', character, skill: weapon() ?? WEAPON });
      } else if (action.act === 'guard') placing = null;
      else if (action.act === 'restart') restart?.(action.seed);
      else if (
        action.act === 'dodge' ||
        action.act === 'interact' ||
        action.act === 'swap' ||
        action.act === 'drop' ||
        action.act === 'throw'
      ) {
        placing = null;
        asked.push({ kind: action.act, character });
      }
      return true;
    },
    release: (code) => {
      const key = keys.get(code);
      if (key) key.down = false;
      if (placing?.code !== code) return;
      const skill = placed();
      if (skill !== null) asked.push({ kind: 'use', character, skill });
      placing = null;
    },
    releaseAll,
    point: (u, v) => {
      pointed = true;
      spot.u = u;
      spot.v = v;
    },
    cursor: () => (pointed ? spot : null),
    aimFrom,
    placing: placed,
    commands: (sim) => {
      const player = sim.characters[character];
      commands.length = 0;
      if (!player) return commands;
      readKeys();
      giveMove();
      waiting = stillAsked(player.intent);
      drawing = drawnBy(sim);
      giveAim(player.position);
      if (guarding !== guard.up) {
        guard.up = guarding;
        commands.push(guard);
      }
      for (let i = 0; i < asked.length; i++) {
        const once = asked[i];
        if (once) commands.push(once);
      }
      asked.length = 0;
      return commands;
    },
    reset: () => {
      // The keys that are still held stay held, and are given to the new fight.
      for (const key of all) key.tapped = false;
      asked.length = 0;
      placing = null;
      waiting = null;
      drawing = null;
      sneaking = false;
      move.x = 0;
      move.z = 0;
      move.pace = 'walk';
      guard.up = false;
      aimed = false;
      ahead.x = 0;
      ahead.z = 0;
    },
    takeUp: (sim) => {
      const intent = sim.characters[character]?.intent;
      if (!intent) return;
      // As if the keys had said it: what none of them holds now is called off on the next tick.
      move.x = intent.move.x;
      move.z = intent.move.z;
      move.pace = intent.pace;
      sneaking = intent.pace === 'sneak';
      guard.up = intent.guard;
    },
  };
}

/** The fields of the browser's events that are read here. */
interface Pressed extends Event {
  readonly code: string;
  readonly repeat?: boolean;
  readonly button: number;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  readonly target: EventTarget | null;
  readonly clientX: number;
  readonly clientY: number;
}

export interface Listened {
  /** The window. */
  readonly keys: Listening;
  readonly canvas: Listening & {
    getBoundingClientRect(): { left: number; top: number; width: number; height: number };
  };
  /** The resolution of the picture that the canvas shows. */
  readonly picture: { readonly width: number; readonly height: number };
}

/** A key typed into a field, such as a number of the debug panel, belongs to the field. */
function typed(event: Pressed): boolean {
  return ['INPUT', 'SELECT', 'TEXTAREA'].includes(tagOf(event) ?? '');
}

/** Ctrl, Alt and Cmd belong to the browser. */
function forTheBrowser({ ctrlKey, metaKey, altKey }: Pressed): boolean {
  return ctrlKey === true || metaKey === true || altKey === true;
}

/** Whether the mouse is over the debug panel, which lil-gui draws. */
function overPanel({ target }: Pressed): boolean {
  const at = target as { closest?: (selector: string) => unknown } | null;
  return (at?.closest?.('.lil-gui') ?? null) !== null;
}

/** Hands the window's keys and mouse to the input. */
export function listen(input: Input, { keys, canvas, picture }: Listened): void {
  const spot: Spot = { u: 0, v: 0 };
  const on = (target: Listening, type: string, listener: (event: Pressed) => void): void => {
    target.addEventListener(type, (event) => {
      listener(event as Pressed);
    });
  };
  on(keys, 'keydown', (event) => {
    // While Cmd is down, macOS tells nobody that a key came up.
    if (event.code.startsWith('Meta')) input.releaseAll();
    if (forTheBrowser(event) || pressesButton(event) || typed(event)) return;
    // A repeat is no new press, but the browser would still act on it: Space scrolls.
    if (event.repeat === true ? input.binds(event.code) : input.press(event.code)) {
      event.preventDefault();
    }
  });
  on(keys, 'keyup', (event) => {
    input.release(event.code);
  });
  on(keys, 'blur', () => {
    input.releaseAll();
  });
  on(canvas, 'mousedown', (event) => {
    if (!forTheBrowser(event)) input.press(`Mouse${String(event.button)}`);
  });
  // On the window: a button may come up outside the canvas.
  on(keys, 'mouseup', (event) => {
    input.release(`Mouse${String(event.button)}`);
  });
  // On the window: the end screen lies over the canvas, and Windows opens the menu on release.
  on(keys, 'contextmenu', (event) => {
    event.preventDefault();
  });
  on(keys, 'mousemove', (event) => {
    // There the cursor stays where it was: the camera looks ahead by it.
    if (overPanel(event)) return;
    const { clientX, clientY } = event;
    const box = canvas.getBoundingClientRect();
    spotInPicture(clientX - box.left, clientY - box.top, box, picture, spot);
    input.point(spot.u, spot.v);
  });
}

/**
 * Calls `told` at each press of a key with this act, and keeps the browser from acting on it. While
 * `elsewhere` says so, the key is something else's: nothing is told, and the browser acts on it.
 */
function listenForAct(
  keys: Listening,
  bindings: Bindings,
  act: Action['act'],
  told: () => void,
  elsewhere: () => boolean = () => false,
): void {
  keys.addEventListener('keydown', (event) => {
    const pressed = event as Pressed;
    if (bindings[pressed.code]?.act !== act) return;
    if (forTheBrowser(pressed) || pressesButton(pressed) || typed(pressed) || elsewhere()) return;
    pressed.preventDefault();
    if (pressed.repeat !== true) told();
  });
}

/** Calls `toggle` at each press of the key of the debug panel. */
export function listenForPanel(keys: Listening, bindings: Bindings, toggle: () => void): void {
  listenForAct(keys, bindings, 'panel', toggle);
}

/**
 * Calls `press` at each press of a key of the halt. An Escape that nobody takes, a repeat of a held
 * one too, would close the menu again, for a modal dialog closes itself on it. `elsewhere` says
 * whether such a dialog lies over the menu: then Escape is left to it.
 */
export function listenForHalt(
  keys: Listening,
  bindings: Bindings,
  press: () => void,
  elsewhere?: () => boolean,
): void {
  listenForAct(keys, bindings, 'halt', press, elsewhere);
}

/** Calls `toggle` at each press of the key that mutes. */
export function listenForMute(keys: Listening, bindings: Bindings, toggle: () => void): void {
  listenForAct(keys, bindings, 'mute', toggle);
}

/**
 * Calls `toggle` at each press of the key that hides the interface. `elsewhere` says whether a dialog
 * lies over all that it would hide.
 */
export function listenForInterface(
  keys: Listening,
  bindings: Bindings,
  toggle: () => void,
  elsewhere?: () => boolean,
): void {
  listenForAct(keys, bindings, 'interface', toggle, elsewhere);
}
