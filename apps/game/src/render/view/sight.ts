// The player's limited view as it is drawn: the marks of those he does not see, the threat marks of
// those he does, the edges of his sight cone, the fan where a wound has made him blind, and what of
// everyone really shows.
import type { Feel } from '@mastema/contracts';
import type * as pc from 'playcanvas';

import type { Switches } from '../../debug/picture';
import type { ShownCharacter } from '../../debug/reports';
import type { Duel } from '../../duel';
import type { CharacterView } from '../characters';
import { buildBlind } from '../markings/blind';
import { buildCone } from './cone';
import type { PlayerView } from './index';
import { buildMarks } from './marks';
import { buildThreatMarks } from './threat-view';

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
  lostSight: Feel['view']['lostSight'],
): SightView {
  const marks = buildMarks(app, duel, view);
  const drawThreats = buildThreatMarks(app, duel, view, () => isOn('noticed'));
  const { player } = view;
  const none = (): void => undefined;
  const drawCone = player === undefined ? none : buildCone(app, duel, player, isOn);
  const drawBlind = player === undefined ? none : buildBlind(app, duel, player, lostSight, isOn);
  return {
    draw: (part) => {
      marks.draw(part);
      drawThreats(part);
      drawCone(part);
      drawBlind(part);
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
