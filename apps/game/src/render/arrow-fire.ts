// The flames of arrows (docs/design/look.md, "Arrows"): a small one at each that burns, in the air and
// where it has come to rest, and one at the free hand of the player while his next is lit. They are
// cards as any flame is and give no light, so that the picture keeps to the light level. No engine
// here but its colours, so that tests run it in Node.
import { arrowFlame, arrowsIn, hasLitArrow, inHandOf, type Point } from '@mastema/sim';
import * as pc from 'playcanvas';

import { COMBAT_RULES, entry, LIGHT_SOURCES } from '../content';
import type { Duel, Place } from '../duel';
import type { Rise } from '../scene/drawn-stone';
import type { Tongue } from '../scene/light-looks';
import { createArrowReader, type DrawnArrow } from './arrows';
import type { FlameView } from './flame-view';

/** The most burning arrows that have a flame at once. */
export const MOST_ARROW_FLAMES = 4;

const ON_AN_ARROW: Tongue = { at: { x: 0, y: -0.04, z: 0 }, width: 0.22, height: 0.42, glow: 3 };
const AT_THE_HAND: Tongue = { at: { x: 0, y: -0.04, z: 0 }, width: 0.18, height: 0.34, glow: 3 };
/** How far behind its head the flame of an arrow stands, in metres: there the cloth is. */
const BEHIND = 0.14;
/** The seeds of its tongues begin here: clear of those of the lights, the things and the bodies. */
const SEEDS = 20_000;

export interface ArrowFire {
  /** The most tongues that it ever adds: none in a room without a fire. */
  readonly most: number;
  /** Adds the flames, `part` of the way through the last tick. It allocates nothing. */
  readonly add: (flames: FlameView, part: number) => void;
}

export interface ArrowFireOptions {
  /** The id of the player's character: it decides what is seen. */
  readonly player: number | undefined;
  /** Whether the room has a fire, or can: without one no arrow is ever lit. */
  readonly fire: boolean;
  /** Where the hand of a character is, or `null` while its figure is not drawn. */
  readonly hand: (character: number) => Point | null;
  readonly rise: Rise;
  /** The share of the arrow at this place among them that is drawn, as the cut has it. */
  readonly share: (place: number) => number;
}

export function createArrowFire(
  duel: Pick<Duel, 'sim' | 'listen'>,
  { player, fire, hand, rise, share }: ArrowFireOptions,
): ArrowFire {
  const read = createArrowReader(duel, player, rise);
  const { light } = entry(COMBAT_RULES, 'rules').fire.catches;
  const colour = new pc.Color().linear(new pc.Color(...entry(LIGHT_SOURCES, light).colour));
  const at: DrawnArrow = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0 };
  const foot: Place = { x: 0, y: 0, z: 0 };

  /** Whether the player holds a lit arrow in a hand that is free: a torch would fill it. */
  const holdsOne = (character: number): boolean => {
    const { sim } = duel;
    if (!hasLitArrow(sim, character)) return false;
    for (let i = 0; i < sim.lights.length; i++) {
      const light = sim.lights[i];
      if (light && inHandOf(light) === character) return false;
    }
    return true;
  };

  return {
    most: fire ? MOST_ARROW_FLAMES + 1 : 0,
    add: (flames, part) => {
      if (!fire) return;
      const { sim } = duel;
      const arrows = arrowsIn(sim);
      let count = 0;
      for (let place = 0; place < arrows.length && count < MOST_ARROW_FLAMES; place++) {
        const arrow = arrows[place];
        if (!arrow || arrowFlame(sim, place) === 0) continue;
        const drawn = share(place);
        if (drawn === 0 || !read(place, part, at)) continue;
        foot.x = at.x - arrow.way.x * BEHIND;
        foot.y = at.y - arrow.way.y * BEHIND;
        foot.z = at.z - arrow.way.z * BEHIND;
        flames.add(ON_AN_ARROW, foot, colour, 1, 1, SEEDS + place, 0, drawn);
        count += 1;
      }
      if (player === undefined || !holdsOne(player)) return;
      const held = hand(player);
      if (held) flames.add(AT_THE_HAND, held, colour, 1, 1, SEEDS - 1);
    },
  };
}
