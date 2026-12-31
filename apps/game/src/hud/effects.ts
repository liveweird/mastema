// What of the effects shows in the HUD: a chip for each that lies on the player, and the colour that
// one gives an enemy's bar. No DOM, so that tests run it in Node.
import { type ActiveEffect, effectsOf, type Sim, TICKS_PER_SECOND } from '@mastema/sim';

import { EFFECTS, entry } from '../content';

export interface ChipView {
  /** Its id in content/effects. */
  effect: string;
  name: string;
  /** For how many seconds more it lasts, rounded up; `null` until it is treated. */
  seconds: number | null;
}

/** The effects that colour an enemy's bar. Of two that lie on it, the one named first. */
const TINTS = ['blinded', 'burning', 'venom', 'poison', 'bleeding'] as const;
export type Harm = (typeof TINTS)[number];

export function harmOf(all: readonly { readonly effect: string }[]): Harm | null {
  for (let tint = 0; tint < TINTS.length; tint++) {
    for (let i = 0; i < all.length; i++) {
      if (all[i]?.effect === TINTS[tint]) return TINTS[tint] ?? null;
    }
  }
  return null;
}

export const chipText = (seconds: number | null): string =>
  seconds === null ? 'until treated' : `${String(seconds)} s`;

/** Returns a function that reads the player's chips. It gives the same list, filled again. */
export function createChips(player: number): (sim: Sim) => readonly ChipView[] {
  const active: ActiveEffect[] = [];
  const kept: ChipView[] = [];
  const chips: ChipView[] = [];
  return (sim) => {
    effectsOf(sim, player, active);
    for (let i = 0; i < active.length; i++) {
      const one = active[i];
      if (!one) continue;
      const chip = (kept[i] ??= { effect: '', name: '', seconds: null });
      chip.effect = one.effect;
      chip.name = entry(EFFECTS, one.effect).name;
      chip.seconds = one.left === null ? null : Math.ceil(one.left / TICKS_PER_SECOND);
      chips[i] = chip;
    }
    chips.length = active.length;
    return chips;
  };
}
