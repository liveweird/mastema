import type { Look, Stride } from '@mastema/contracts';

/** Fraction of the cycle when the planted left ankle passes under the body. */
export const midstance = (clips: Look['clips'], stride: Stride): number =>
  stride === clips.walk ? 0.175 : 0.2;

/** Match the distance from the supporting foot when the pace changes.
 * The right foot follows half a cycle later. In flight keep the original phase. */
export function changePace(clips: Look['clips'], from: Stride, to: Stride, rounds: number): number {
  const phase = rounds - midstance(clips, from);
  const half = Math.round(phase * 2) / 2;
  const travelled = (phase - half) * from.metres;
  if (Math.abs(travelled) > clips.sneak.metres / 4) return rounds;
  return half + midstance(clips, to) + travelled / to.metres;
}
