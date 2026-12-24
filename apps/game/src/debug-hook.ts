// What the browser tests, and a developer in the console, reach on `window.__mastema`.
import {
  type Command,
  describeBrain,
  describeCombat,
  describeSenses,
  hashSim,
  type Intent,
  lightLevelAt,
  type Sim,
  type SimEvent,
} from '@mastema/sim';

import type { Duel } from './duel';
import { stepTo } from './loop';

/** One character, as plain data: a copy, which the run does not change. */
export interface CharacterState {
  readonly id: number;
  /** Its id in content/characters. */
  readonly character: string;
  readonly control: 'player' | 'brain';
  readonly position: { readonly x: number; readonly y: number; readonly z: number };
  readonly facing: { readonly x: number; readonly z: number };
  readonly intent: Readonly<Intent>;
  readonly noise: number;
  readonly dead: boolean;
  /** What the folders of the simulation say about it. */
  readonly combat: ReturnType<typeof describeCombat>;
  readonly senses: ReturnType<typeof describeSenses>;
  readonly brain: ReturnType<typeof describeBrain>;
}

export interface GameState {
  readonly tick: number;
  /** By id. */
  readonly characters: readonly CharacterState[];
}

/** An event and the tick it happened in. */
export type TickEvent = SimEvent & { readonly tick: number };

export interface DebugHook {
  /**
   * Resolves when the GPU has finished the first frame, with the milliseconds since the page
   * started to load.
   */
  readonly ready: Promise<number>;
  readonly backend: string;
  /**
   * Brings the simulation to exactly tick `tick`, draws one frame of it and resolves when the GPU
   * has finished. A run only goes forward: for an earlier tick it rejects and changes nothing.
   * Reload the page to start again. The same tick can be drawn twice. Calls of `frame`, `run` and
   * `play` run one at a time, in order. It rejects when the game is not paused, for then the run
   * moves by itself.
   */
  readonly frame: (tick: number) => Promise<void>;
  /** As `frame`, without drawing: for a test that only needs what the run does. */
  readonly run: (tick: number) => Promise<void>;
  /**
   * Gives these commands to the simulation on the next tick it runs, after those of the keys and the
   * mouse, so they have the last word. The keys say theirs again only when they change.
   */
  readonly play: (commands: readonly Command[]) => Promise<void>;
  /** How many frames have been drawn since the page loaded. */
  readonly framesDrawn: () => number;
  /** The tick the simulation is at. */
  readonly tick: number;
  readonly state: () => GameState;
  /** `hashSim` of the simulation. */
  readonly hash: () => number;
  /** Everything that happened in this fight so far. */
  readonly events: () => readonly TickEvent[];
  /** The names of the sounds that the player has heard in this fight, in order. */
  readonly sounds: () => readonly string[];
  /** The light level at a point, in metres, as the simulation computes it now. */
  readonly lightLevelAt: (x: number, y: number, z: number) => number;
}

declare global {
  interface Window {
    __mastema?: DebugHook;
  }
}

/** What the game gives the hook. */
export interface DebugParts {
  readonly backend: string;
  readonly paused: boolean;
  readonly duel: Duel;
  /** Brings the picture up to the last tick. */
  readonly draw: () => void;
  readonly renderFrame: () => Promise<void>;
  readonly framesDrawn: () => number;
  /** Left out, the fight is silent. */
  readonly sounds?: () => readonly string[];
}

function stateOf(sim: Sim): GameState {
  return {
    tick: sim.tick,
    characters: sim.characters.map(
      ({ id, stats, control, position, facing, intent, noise, dead }) => ({
        id,
        character: stats.id,
        control,
        position: { ...position },
        facing: { ...facing },
        intent: { ...intent, move: { ...intent.move }, aim: { ...intent.aim } },
        noise,
        dead,
        combat: describeCombat(sim, id),
        senses: describeSenses(sim, id),
        brain: describeBrain(sim, id),
      }),
    ),
  };
}

export function createDebugHook(parts: DebugParts): DebugHook {
  const { duel, paused } = parts;
  const events: TickEvent[] = [];
  duel.listen({
    ticked: (sim) => {
      for (const event of sim.events) events.push({ tick: sim.tick, ...event });
    },
    restarted: () => {
      events.length = 0;
    },
  });
  const firstFrame = parts.renderFrame();
  // The call made last, done or refused. The next one waits for it.
  let last: Promise<unknown> = firstFrame;
  const inTurn = (act: () => Promise<void> | void): Promise<void> => {
    const done = last.then(act);
    last = done.catch(() => undefined);
    return done;
  };
  const advance = (tick: number): void => {
    stepTo(duel.sim, tick, () => {
      duel.tick();
    });
  };
  const whilePaused = (act: () => Promise<void> | void): Promise<void> =>
    paused ? inTurn(act) : Promise.reject(new Error('Open the game with paused=1 to do this'));

  return {
    ready: firstFrame.then(() => performance.now()),
    backend: parts.backend,
    frame: (tick) =>
      whilePaused(() => {
        advance(tick);
        parts.draw();
        return parts.renderFrame();
      }),
    run: (tick) =>
      whilePaused(() => {
        advance(tick);
      }),
    play: (commands) =>
      inTurn(() => {
        duel.play(commands);
      }),
    framesDrawn: parts.framesDrawn,
    get tick() {
      return duel.sim.tick;
    },
    state: () => stateOf(duel.sim),
    hash: () => hashSim(duel.sim),
    events: () => [...events],
    sounds: () => [...(parts.sounds?.() ?? [])],
    lightLevelAt: (x, y, z) => lightLevelAt(duel.sim, { x, y, z }),
  };
}
