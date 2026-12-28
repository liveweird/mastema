// The sparks where a blow meets a guard: where each is, and how it looks on a tick. They go by the
// ticks, so that the same fight gives the same picture. No engine here.
import type { Feel } from '@mastema/contracts';
import { secondsToTicks, type Sim, type SimEvent } from '@mastema/sim';

import type { Duel } from '../duel';

/** The events that make a spark, under the names of content/feel. */
export const SPARK_KINDS = ['parried', 'blocked', 'guardBroken'] as const;
export type SparkKind = (typeof SPARK_KINDS)[number];
/** The most sparks of one kind that show at once: both fighters may be struck on one tick. */
export const SPARK_SLOTS = 2;

/** Where the two meet: this high on the one who guards, and this far out past its body. */
const HEIGHT = 0.66;
const OUT = 0.25;
/** A spark starts at this share of its size and grows to all of it. */
const AT_FIRST = 0.55;
/** How far the shards of a broken guard fall, in metres. */
const FALL = 0.5;

/** One spark as it looks now. */
export interface SparkShown {
  x: number;
  y: number;
  z: number;
  /** The radius, in metres. */
  size: number;
  /** How strong it is, from 0 to 1. */
  alpha: number;
  /** The turn about the line of sight, in degrees, so that no two look alike. */
  turn: number;
}

export interface Sparks {
  /**
   * Writes into `out` the spark in a slot, `part` of the way through the last tick. False when the
   * slot shows nothing.
   */
  look(kind: SparkKind, slot: number, part: number, out: SparkShown): boolean;
}

/** A spark that was struck. `born` is -1 for a slot that was never used. */
interface Struck {
  born: number;
  /** The one who guards. */
  on: number;
  x: number;
  y: number;
  z: number;
}

const isSpark = (event: SimEvent): event is SimEvent & { readonly kind: SparkKind } =>
  (SPARK_KINDS as readonly string[]).includes(event.kind);

/** `share` says how much of a character is drawn: a spark shows as much as the one who guards. */
export function createSparks(
  duel: Pick<Duel, 'sim' | 'listen'>,
  numbers: Feel['sparks'],
  share: (id: number, part: number) => number,
): Sparks {
  const slots: Record<SparkKind, Struck[]> = { parried: [], blocked: [], guardBroken: [] };
  const next: Record<SparkKind, number> = { parried: 0, blocked: 0, guardBroken: 0 };
  const clear = (): void => {
    for (const kind of SPARK_KINDS) {
      slots[kind] = Array.from({ length: SPARK_SLOTS }, () => ({
        born: -1,
        on: 0,
        x: 0,
        y: 0,
        z: 0,
      }));
      next[kind] = 0;
    }
  };
  clear();

  const strike = (sim: Sim, event: SimEvent): void => {
    if (!isSpark(event) || !('by' in event)) return;
    const defender = sim.characters[event.character];
    const attacker = sim.characters[event.by];
    const spark = slots[event.kind][next[event.kind]];
    if (!defender || !attacker || !spark) return;
    next[event.kind] = (next[event.kind] + 1) % SPARK_SLOTS;
    const { at } = event;
    const dx = attacker.position.x - at.x;
    const dz = attacker.position.z - at.z;
    const far = Math.sqrt(dx * dx + dz * dz);
    const out = defender.stats.radius + OUT;
    spark.born = sim.tick;
    spark.on = event.character;
    spark.x = at.x + (far > 0 ? dx / far : defender.facing.x) * out;
    spark.y = at.y + defender.stats.height * HEIGHT;
    spark.z = at.z + (far > 0 ? dz / far : defender.facing.z) * out;
  };

  duel.listen({
    ticked: (sim) => {
      for (let i = 0; i < sim.events.length; i++) {
        const event = sim.events[i];
        if (event) strike(sim, event);
      }
    },
    restarted: clear,
    takenUp: clear,
  });

  return {
    look: (kind, slot, part, out) => {
      const spark = slots[kind][slot];
      if (!spark || spark.born < 0) return false;
      const life = secondsToTicks(numbers[kind].life);
      const age = Math.max(0, duel.sim.tick - 1 + part - spark.born);
      if (age >= life) return false;
      const drawn = share(spark.on, part);
      if (drawn <= 0) return false;
      const spent = age / life;
      out.x = spark.x;
      out.y = spark.y - (kind === 'guardBroken' ? FALL * spent * spent : 0);
      out.z = spark.z;
      out.size = numbers[kind].size * (AT_FIRST + (1 - AT_FIRST) * spent * (2 - spent));
      out.alpha = drawn * (1 - spent * spent);
      out.turn = (spark.born * 47 + slot * 23) % 360;
      return true;
    },
  };
}
