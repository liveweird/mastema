// The characters in the picture, drawn with models or with plain shapes.
import type * as pc from 'playcanvas';

import type { Duel } from '../../duel';
import type { Options } from '../../options';
import type { PlayerView } from '../view';
import { type CharacterView, followFigures } from './figures';
import { buildModels } from './models';
import { buildShapes } from './shapes';

export type { CharacterView } from './figures';

/** What the figures are built for. */
export interface Fight {
  readonly app: pc.AppBase;
  readonly duel: Duel;
  /** What of each character shows. */
  readonly view: PlayerView;
  /** How much a figure that is not the player's gives off (`view.glow` in content/feel). */
  readonly glow: number;
}

/** Builds a figure for each character of the fight. */
export async function buildCharacters(
  fight: Fight,
  figures: Options['figures'],
): Promise<CharacterView> {
  const built = figures === 'models' ? await buildModels(fight) : buildShapes(fight);
  return followFigures(fight.app, fight.duel, fight.view, built);
}
