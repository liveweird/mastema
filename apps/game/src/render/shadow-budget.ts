// Which lights cast shadows. A shadow of a flame costs six drawings of the room, so only the nearest
// lights have one. The game chooses, and not the engine, so that shadows go and come slowly and the
// torch of the player always has one, in his hand or wherever it lies. This changes how a shadow is
// drawn and nothing of its light: one that has lost its shadow shines through walls
// (docs/design/look.md). No engine here.
import type { SimLight } from '@mastema/sim';

/** How long a shadow takes to go or to come, in ticks. */
export const FADE_TICKS = 18;

/** What the choice goes by. */
export type BudgetLight = Pick<SimLight, 'position' | 'lit' | 'carriedBy'> & {
  readonly source: Pick<SimLight['source'], 'castsShadows'>;
};

export interface ShadowBudget {
  /**
   * Call it once for every tick, with the lights in their order, where the player is and the id of
   * the player's character. It allocates nothing.
   */
  step(lights: readonly BudgetLight[], from: SimLight['position'], own: number | null): void;
  /** Forgets everything: the next step chooses as at the start of a fight. */
  restart(): void;
  /** How strong the shadow of a light is, from 0 to 1. At 0 it casts none. */
  strengthOf(index: number): number;
}

interface Entry {
  /** From the player, in metres. Below 0 for the torches that always have a place. */
  distance: number;
  /** Whether it was in the player's hand when the fight began. */
  readonly began: boolean;
  /** Lit, and of a kind that casts shadows. */
  asks: boolean;
  /** Whether it asked on the tick before. */
  asked: boolean;
  kept: boolean;
  /** How far its shadow has come, from 0 to `FADE_TICKS`. */
  shown: number;
}

/** `lights` is the most that cast at once, `swapMargin` how much nearer another has to be. */
export function createShadowBudget(limits: {
  readonly lights: number;
  readonly swapMargin: number;
}): ShadowBudget {
  const entries: Entry[] = [];

  /** The nearest that asks and has no shadow, or the farthest that has one. */
  const pick = (kept: boolean): Entry | undefined => {
    let best: Entry | undefined;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!entry?.asks || entry.kept !== kept) continue;
      if (!best || (kept ? entry.distance > best.distance : entry.distance < best.distance)) {
        best = entry;
      }
    }
    return best;
  };

  const count = (key: 'kept' | 'shown'): number => {
    let sum = 0;
    for (let i = 0; i < entries.length; i++) if (entries[i]?.[key]) sum += 1;
    return sum;
  };

  const choose = (): void => {
    for (let room = limits.lights - count('kept'); room > 0; room--) {
      const nearest = pick(false);
      if (!nearest) return;
      nearest.kept = true;
    }
    for (;;) {
      const comes = pick(false);
      const goes = pick(true);
      if (!comes || !goes || comes.distance + limits.swapMargin >= goes.distance) return;
      comes.kept = true;
      goes.kept = false;
    }
  };

  /** Takes the faintest shadow that is on its way out away at once. */
  const cut = (): void => {
    let faintest: Entry | undefined;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!entry || entry.kept || entry.shown === 0) continue;
      if (!faintest || entry.shown < faintest.shown) faintest = entry;
    }
    if (faintest) faintest.shown = 0;
  };

  const fade = (): void => {
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (entry && !entry.kept && entry.shown > 0) entry.shown -= 1;
    }
    let casting = count('shown');
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!entry?.kept || entry.shown === FADE_TICKS) continue;
      if (entry.shown > 0) {
        entry.shown += 1;
      } else if (!entry.asked) {
        // One that is lit only now has its shadow at once, or it would shine through walls until
        // another has faded. That one is farther away, so its shadow is missed less.
        if (casting < limits.lights) casting += 1;
        else cut();
        entry.shown = FADE_TICKS;
      } else if (casting < limits.lights) {
        entry.shown = 1;
        casting += 1;
      }
    }
  };

  return {
    step: (lights, from, own) => {
      for (let i = 0; i < lights.length; i++) {
        const light = lights[i];
        if (!light) continue;
        // The first step of a fight sees the torches where they began.
        const entry = (entries[i] ??= {
          began: own !== null && light.carriedBy === own,
          distance: 0,
          asks: false,
          asked: false,
          kept: false,
          shown: 0,
        });
        const { x, y, z } = light.position;
        // The torch that began in his hand is his wherever it lies, and so is whatever he holds now.
        entry.distance =
          entry.began || (own !== null && light.carriedBy === own)
            ? -limits.swapMargin
            : Math.hypot(x - from.x, y - from.y, z - from.z);
        entry.asked = entry.asks;
        entry.asks = light.lit && light.source.castsShadows;
        if (!entry.asks) {
          entry.kept = false;
          entry.shown = 0;
        }
      }
      choose();
      fade();
    },
    restart: () => {
      entries.length = 0;
    },
    strengthOf: (index) => (entries[index]?.shown ?? 0) / FADE_TICKS,
  };
}
