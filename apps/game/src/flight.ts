// What the game reads of a torch in the air. The simulation keeps it on the light and sends no event
// when a throw lands, so it is read here, in one place, and never written.
import type { Point, SimLight } from '@mastema/sim';

/** The way of a torch in the air: straight to where something stops it, from there straight down. */
export interface Thrown {
  readonly from: Point;
  readonly stop: Point;
  readonly to: Point;
  /** The tick on which it left the hand. */
  readonly since: number;
}

/** A light as `step` keeps it. The package gives out less. `flight.test.ts` holds it to this. */
type Flying = SimLight & { readonly thrown: Thrown | null; readonly landedAt: number };

/** The way of a light that is in the air, or `null`. */
export const thrownOf = (light: SimLight): Thrown | null => (light as Flying).thrown;

/** Whether it came down on this tick, from a throw or off a door that opened. */
export const landedOn = (light: SimLight, tick: number): boolean =>
  (light as Flying).landedAt === tick;
