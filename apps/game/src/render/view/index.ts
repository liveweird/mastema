// What the player is shown of the characters of a fight: what his own character sees, hears and
// remembers. Whatever draws, sounds or writes something of a character asks here how much of it.
import type { Feel } from '@mastema/contracts';
import { awareness, type Sim } from '@mastema/sim';

import type { Duel, Pose } from '../../duel';
import { createLimitedView, type LimitedView, viewTimes } from './limited-view';
import { followThreats, type Threats } from './threat';

/** How far above its head an enemy's bar hangs, in metres, and its threat mark over that. */
export const ABOVE_THE_HEAD = 0.35;

export interface PlayerView extends Pick<
  LimitedView,
  'share' | 'live' | 'ringSlots' | 'ring' | 'remembered'
> {
  /** The id of the player's character. Without one nothing is hidden. */
  readonly player: number | undefined;
  /**
   * Writes into `out` where a character is to be drawn, `part` of the way through the last tick: as
   * `poseBetween` of the duel, or where it was last seen. Returns `out`.
   */
  poseOf(id: number, part: number, out: Pose): Pose;
  /** What it shows of having noticed him. */
  readonly threats: Pick<Threats, 'mark' | 'start'>;
}

/**
 * Follows the senses of the player's character. Make it before anything that asks it, for it has to
 * hear of a tick first.
 */
export function createPlayerView(
  duel: Duel,
  player: number | undefined,
  numbers: Feel['view'],
): PlayerView {
  const view = createLimitedView(viewTimes(numbers), duel.sim.characters.length);
  /** The view ends with his death: there is nobody left to keep anything from. */
  let over = false;
  /** Himself he always sees, and with no eyes to see by everything shows. */
  const open = (id: number): boolean => player === undefined || id === player;
  duel.listen({
    ticked: (sim: Sim) => {
      if (player === undefined) return;
      over = sim.characters[player]?.dead === true;
      if (duel.ending?.escaped) view.hush();
      for (let id = 0; id < sim.characters.length; id++) {
        if (id === player) continue;
        const shown = over || sim.characters[id]?.dead === true;
        view.notice(id, sim.tick, awareness(sim, player, id), shown);
      }
    },
    restarted: () => {
      view.clear();
    },
  });
  const live = (id: number): boolean => open(id) || view.live(id);
  const share = (id: number, part: number): number => (open(id) ? 1 : view.share(id, part));
  // After the listener above, for it asks who is drawn on the same tick.
  const threats = followThreats(duel, { live, share }, player);
  return {
    player,
    threats,
    ringSlots: view.ringSlots,
    share,
    live,
    poseOf: (id, part, out) =>
      live(id) ? duel.poseBetween(id, part, out) : view.lastSight(id, out),
    ring: (id, slot, part, out) => !open(id) && !over && view.ring(id, slot, part, out),
    remembered: (id, part, out) => !open(id) && !over && view.remembered(id, part, out),
  };
}
