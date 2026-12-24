// The player's limited view as it is drawn: the marks of those he does not see, the edges of his
// sight cone, and what of everyone really shows.
import type * as pc from 'playcanvas';

import type { Switches } from '../../debug/picture';
import type { ShownCharacter } from '../../debug/reports';
import type { Duel } from '../../duel';
import type { CharacterView } from '../characters';
import { buildCone } from './cone';
import type { PlayerView } from './index';
import { buildMarks } from './marks';

export interface SightView {
  /** Brings the marks up to the fight, `part` of the way through its last tick. */
  readonly draw: (part: number) => void;
  /** For the debug hook: what the last frame has of each character. */
  readonly shown: () => readonly ShownCharacter[];
}

export function buildSight(
  app: pc.AppBase,
  duel: Duel,
  view: PlayerView,
  characters: CharacterView,
  { isOn }: Pick<Switches, 'isOn'>,
): SightView {
  const marks = buildMarks(app, duel, view);
  const drawCone =
    view.player === undefined
      ? () => undefined
      : buildCone(app, duel, view.player, () => isOn('cone'));
  return {
    draw: (part) => {
      marks.draw(part);
      drawCone(part);
    },
    shown: () =>
      duel.sim.characters.map(({ id }) => ({
        id,
        share: characters.drawn(id),
        mark: marks.drawn(id),
        at: characters.placeOf(id),
      })),
  };
}
