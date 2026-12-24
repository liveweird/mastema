// The characters in the picture, drawn with models or with plain shapes.
import type * as pc from 'playcanvas';

import type { Duel } from '../../duel';
import type { Options } from '../../options';
import { buildModels } from './models';
import { buildShapes } from './shapes';

/** Brings the figures up to the fight, `part` of the way through its last tick. */
export type CharacterView = (part: number) => void;

/** Builds a figure for each character of the fight. */
export function buildCharacters(
  app: pc.AppBase,
  duel: Duel,
  figures: Options['figures'],
): CharacterView | Promise<CharacterView> {
  return figures === 'models' ? buildModels(app, duel) : buildShapes(app, duel);
}
