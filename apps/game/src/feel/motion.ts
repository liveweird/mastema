// The sounds that no event tells of: footfalls, and the swing of a blow. They are read from what
// the characters did in the last tick. No engine here.
import type { Feel, SensesRules } from '@mastema/contracts';
import { type Action, actionOf, type Sim, TICKS_PER_SECOND } from '@mastema/sim';

import type { SoundName } from '../audio/sounds';

/** A move in a tick shorter than this, in metres, is standing still. */
const STILL = 1e-4;
/** A speed this much above the walking speed, as a share, is a run. */
const RUNNING = 1.05;

const STEPS = {
  sneak: { sound: 'stepSneak', noise: 'sneaking' },
  walk: { sound: 'stepWalk', noise: 'walking' },
  run: { sound: 'stepRun', noise: 'running' },
} as const;

/** A sound of one character, and how far it carries, in metres. */
export type Emit = (sound: SoundName, character: number, reach: number) => void;

export interface Motion {
  /** Reads the tick that has just run. */
  read(sim: Sim, emit: Emit): void;
  /** A new fight: forgets where everyone was. */
  reset(sim: Sim): void;
}

interface Trace {
  x: number;
  z: number;
  /** How far it has gone since its last footfall, in metres. */
  gone: number;
  striking: boolean;
}

export function createMotion(stride: Feel['sound']['stride'], noise: SensesRules['noise']): Motion {
  let traces: Trace[] = [];
  const scratch: Action = { kind: 'free', phase: null, skill: null };
  /** One who sets off takes his first step after half a stride. */
  const rest = stride.walk / 2;

  return {
    read: (sim, emit) => {
      for (const { id, position, stats, intent, dead } of sim.characters) {
        const trace = traces[id];
        if (!trace || dead) continue;
        const dx = position.x - trace.x;
        const dz = position.z - trace.z;
        trace.x = position.x;
        trace.z = position.z;
        const moved = Math.sqrt(dx * dx + dz * dz);
        if (moved < STILL) trace.gone = rest;
        else {
          let pace: keyof typeof STEPS = 'walk';
          if (intent.pace === 'sneak') pace = 'sneak';
          else if (moved * TICKS_PER_SECOND > stats.speed.walk * RUNNING) pace = 'run';
          trace.gone += moved;
          if (trace.gone >= stride[pace]) {
            trace.gone %= stride[pace];
            emit(STEPS[pace].sound, id, noise[STEPS[pace].noise]);
          }
        }
        const striking = actionOf(sim, id, scratch).phase === 'active';
        // The simulation counts the noise of an attack in its windup only. The blow is heard as far.
        if (striking && !trace.striking) emit('swing', id, noise.fighting);
        trace.striking = striking;
      }
    },
    reset: (sim) => {
      traces = sim.characters.map(({ position: { x, z } }) => ({
        x,
        z,
        gone: rest,
        striking: false,
      }));
    },
  };
}
