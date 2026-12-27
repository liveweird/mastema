// The sounds that no event tells of: footfalls, and the swing of a blow. They are read from what
// the characters did in the last tick. No engine here.
import type { Feel, SensesRules, Skill } from '@mastema/contracts';
import { type Action, actionOf, secondsToTicks, type Sim, type SimCharacter } from '@mastema/sim';

import type { SoundName } from '../audio/sounds';

/** A move in a tick shorter than this, in metres, is standing still. */
export const STILL = 1e-4;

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
  /** The ticks that it has been loading for, in the recovery of a skill that reloads. */
  loading: number;
}

/** What is heard of each skill that loads its weapon again, `after` seconds of its recovery. */
export type Reloads = Readonly<
  Record<string, readonly { readonly after: number; readonly sound: SoundName }[]>
>;

/** The skill that it uses, or `null`. A dodge has an active part too, and its own sound. */
function skillOf({ skills }: SimCharacter, { kind, skill }: Action): Skill | null {
  if (kind !== 'attack' && kind !== 'channel') return null;
  for (let i = 0; i < skills.length; i++) if (skills[i]?.id === skill) return skills[i] ?? null;
  return null;
}

/**
 * `swings` names the skills that sound of something else than a swing, as they begin to act. One
 * that hurts nobody, or that shoots, sounds only if it is named there. `reloads` names those that
 * load again in their recovery, which nobody else hears.
 */
export function createMotion(
  stride: Feel['sound']['stride'],
  noise: SensesRules['noise'],
  swings: Readonly<Record<string, SoundName>>,
  reloads: Reloads = {},
): Motion {
  let traces: Trace[] = [];
  const scratch: Action = { kind: 'free', phase: null, skill: null };
  /** One who sets off takes his first step after half a stride. */
  const rest = (): number => stride.walk / 2;

  /**
   * The pace that the simulation counted: by its noise, which is that of the pace as the tread has
   * it, for one who slides along a wall is slower than he sounds. Louder than a run is fighting, and
   * nobody runs while he fights.
   */
  const paceOf = ({ noise: made, intent, stats }: SimCharacter): keyof typeof STEPS => {
    if (made === noise.running * stats.tread) return 'run';
    return made === noise.sneaking * stats.tread || intent.pace === 'sneak' ? 'sneak' : 'walk';
  };

  return {
    read: (sim, emit) => {
      for (const character of sim.characters) {
        const { id, position, dead } = character;
        const trace = traces[id];
        if (!trace || dead) continue;
        const dx = position.x - trace.x;
        const dz = position.z - trace.z;
        trace.x = position.x;
        trace.z = position.z;
        const moved = Math.sqrt(dx * dx + dz * dz);
        if (moved < STILL) trace.gone = rest();
        else {
          const pace = paceOf(character);
          trace.gone += moved;
          if (trace.gone >= stride[pace]) {
            trace.gone %= stride[pace];
            emit(STEPS[pace].sound, id, noise[STEPS[pace].noise] * character.stats.tread);
          }
        }
        actionOf(sim, id, scratch);
        const skill = scratch.phase === 'active' ? skillOf(character, scratch) : null;
        const named = skill ? swings[skill.id] : undefined;
        const stroke = skill !== null && skill.harm !== 'none' && skill.ammunition === null;
        const striking = skill !== null && (named !== undefined || stroke);
        if (striking && !trace.striking) {
          // The simulation gives a quiet skill, and one that hurts nobody, no noise.
          const heard = skill.harm !== 'none' && !skill.quiet;
          emit(named ?? 'swing', id, heard ? noise.fighting : 0);
        }
        trace.striking = striking;
        const recovering = scratch.phase === 'recovery' ? skillOf(character, scratch) : null;
        const reload = recovering ? reloads[recovering.id] : undefined;
        if (!reload) trace.loading = 0;
        else {
          for (const { after, sound } of reload) {
            if (secondsToTicks(after) === trace.loading) emit(sound, id, 0);
          }
          trace.loading += 1;
        }
      }
    },
    reset: (sim) => {
      traces = sim.characters.map(({ position: { x, z } }) => ({
        x,
        z,
        gone: rest(),
        striking: false,
        loading: 0,
      }));
    },
  };
}
