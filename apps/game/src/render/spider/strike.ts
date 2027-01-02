// The strike as a player reads it: the front rears up with the front legs raised and holds there,
// then falls forward in a short lunge, bites and draws back. All of it goes by the ticks since it
// began. No engine, so that tests run it in Node.

/** The tick by which each part of a strike is over. */
export const STRIKE = { reared: 22, held: 44, landed: 52, bitten: 68, over: 104 } as const;

export interface Strike {
  /** How far the front is reared up, from 0 to 1. */
  reared: number;
  /** How far it has lunged, from 0 to 1. */
  lunged: number;
  /** How far the raised legs have come down, from 0 to 1. */
  landed: number;
  /** How far the legs that struck have gone back, from 0 to 1. */
  back: number;
  /** How far the fangs stand open, from -0.4, shut hard, to 1. */
  fangs: number;
}

export const createStrike = (): Strike => ({ reared: 0, lunged: 0, landed: 0, back: 0, fangs: 0 });

const share = (age: number, from: number, to: number): number =>
  Math.min(1, Math.max(0, (age - from) / (to - from)));
const eased = (t: number): number => t * t * (3 - 2 * t);
/** Slow to start and fast at the end, as a thing that drops. */
const dropped = (t: number): number => t * t;

/** Writes where a strike is `age` ticks after it began. Below 0 and after its end there is none. */
export function strikeAt(age: number, out: Strike): Strike {
  const on = age >= 0 && age < STRIKE.over;
  const at = on ? age : 0;
  const up = eased(share(at, 0, STRIKE.reared));
  const fall = dropped(share(at, STRIKE.held, STRIKE.landed));
  const home = eased(share(at, STRIKE.bitten, STRIKE.over));
  out.reared = up * (1 - fall);
  out.lunged = fall * (1 - home);
  out.landed = fall;
  out.back = home;
  const shut = share(at, STRIKE.landed - 2, STRIKE.landed + 2) * (1 - home);
  out.fangs = up * (1 - share(at, STRIKE.landed - 2, STRIKE.landed + 2)) - 0.4 * shut;
  return out;
}
