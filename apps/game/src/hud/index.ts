// The HUD over the canvas: DOM, which follows the fight and decides nothing.
import './hud.css';
import './end-screen.css';

import { entry, ITEMS, OIL, POTION, SKILLS } from '../content';
import type { Duel, Pose } from '../duel';
import { spotOf, type Spot } from '../input/aim';
import type { Bindings } from '../input/input';
import { keyPlace } from '../input/keys';
import type { LevelName } from '../level';
import { CAMERA_FOV, type CameraView } from '../render/camera';
import { ABOVE_THE_HEAD, type PlayerView } from '../render/view';
import type { Restart } from '../restart';
import { createBars, createFoeBar, type FoeBar } from './bars';
import { createEndScreen } from './end-screen';
import {
  createHudReader,
  ELIXIR_SLOT,
  keyOf,
  NO_ELIXIR,
  NO_WEAPON,
  TORCH_SLOT,
  WEAPON_SLOT,
} from './state';

/** The slots that are no skills: the act whose key each shows, and its name. */
const OTHERS: Readonly<Record<string, { readonly act: string; readonly name: string }>> = {
  guard: { act: 'guard', name: 'Guard' },
  dodge: { act: 'dodge', name: 'Dodge' },
  [POTION]: { act: 'potion', name: entry(ITEMS, POTION).name },
  [ELIXIR_SLOT]: { act: 'elixir', name: NO_ELIXIR },
  [WEAPON_SLOT]: { act: 'weapon', name: NO_WEAPON },
  [OIL]: { act: 'oil', name: entry(ITEMS, OIL).name },
  [TORCH_SLOT]: { act: 'swap', name: 'Torch' },
};

export interface HudOptions {
  readonly duel: Duel;
  /** The id of the player's character. */
  readonly player: number;
  readonly bindings: Bindings;
  /** The shape of the picture: its width by its height. */
  readonly aspect: number;
  /** The camera's view, which follows the player. */
  readonly view: CameraView;
  /** What of each character shows. */
  readonly limited: PlayerView;
  /** Whether the game runs by itself: paused, the line of the free hand stays empty. */
  readonly running: boolean;
  /** The number of the dungeon that is played, or `null` for a room. */
  readonly dungeon: number | null;
  /** How hard the run is. */
  readonly level: LevelName;
  readonly restart: (kind: Restart) => void;
  /** Why the last restart could not be made, or `null`. */
  readonly refusal: () => string | null;
}

function find(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`The page is missing ${selector}`);
  return found;
}

/**
 * Shows the HUD. Returns a function that brings it up to the fight, `part` of the way through its
 * last tick. It runs every frame.
 */
export function createHud(options: HudOptions): (part: number) => void {
  const { duel, player, bindings, aspect, view, limited, restart, refusal } = options;
  const hud = find('#hud');
  // The HUD covers the picture, not the bars beside it.
  hud.style.setProperty('--aspect', String(aspect));
  hud.hidden = false;

  const read = createHudReader(duel, player, limited, options.running);
  // The skills come first in the row, in their order: the slot of one is at its place.
  const skills = duel.sim.characters[player]?.skills.length ?? 0;
  const labels = read().slots.map(({ skill }, place) => ({
    skill,
    key: keyOf(bindings, OTHERS[skill]?.act ?? keyPlace(place, skills)),
    name: OTHERS[skill]?.name ?? entry(SKILLS, skill).name,
  }));
  const bars = createBars(find('#vitals'), labels, {
    hand: keyOf(bindings, 'interact'),
    sneak: keyOf(bindings, 'sneak'),
    swap: keyOf(bindings, 'swap'),
  });
  const { dungeon, level } = options;
  const keys = {
    same: keyOf(bindings, 'restart-same'),
    new: keyOf(bindings, 'restart-new'),
  };
  const endScreen = createEndScreen(find('#end'), { restart, refusal, dungeon, level, keys });
  const foes = find('#foes');
  const foeBars = new Map<number, FoeBar>(
    read().foes.map(({ id }) => [id, createFoeBar(foes, id)]),
  );

  const pose: Pose = { x: 0, y: 0, z: 0, facingX: 0, facingZ: 1 };
  const above = { x: 0, y: 0, z: 0 };
  const spot: Spot = { u: 0, v: 0 };

  const draw = (part: number): void => {
    const now = read(part);
    bars(now);
    endScreen(now);
    for (let i = 0; i < now.foes.length; i++) {
      const foe = now.foes[i];
      const bar = foe && foeBars.get(foe.id);
      const character = foe && duel.sim.characters[foe.id];
      if (!foe || !bar || !character) continue;
      limited.poseOf(foe.id, part, pose);
      above.x = pose.x;
      above.y = pose.y + character.stats.height + ABOVE_THE_HEAD;
      above.z = pose.z;
      const seen = spotOf(view, CAMERA_FOV, aspect, above, spot);
      bar.show(seen && foe.shown, foe.share, foe.strength, foe.harm);
      if (seen) bar.place(spot.u, spot.v);
    }
  };
  // A restart shows at once, also while paused.
  duel.listen({
    restarted: () => {
      draw(1);
    },
  });
  return draw;
}
