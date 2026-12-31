// The characters in the picture, drawn with models or with plain shapes.
import type * as pc from 'playcanvas';

import type { Switches } from '../../debug/picture';
import type { Duel } from '../../duel';
import type { Options } from '../../options';
import type { PlayerView } from '../view';
import { type CharacterView, followFigures } from './figures';
import type { BodyFires } from './body-fire';
import type { Gait } from './gait';
import { buildModels } from './models';
import { buildShapes } from './shapes';
import type { Posed } from './stance';
import type { Hands } from './torch';

export type { CharacterView } from './figures';

/** What the figures are built for. */
export interface Fight {
  readonly app: pc.AppBase;
  readonly duel: Duel;
  /** What of each character shows. */
  readonly view: PlayerView;
  /** How much a figure that is not the player's gives off (`view.glow` in content/feel). */
  readonly glow: number;
  /** Whether they cast shadows. The plain shapes never do. */
  readonly casts: boolean;
  /** Where their torches are to be drawn. */
  readonly hands: Hands;
  /** Where the fire on those who burn is to be drawn. */
  readonly fires: Pick<BodyFires, 'give' | 'follow'>;
  /** Which effects are on: the switches `noticed` and `tired` are asked on every frame. */
  readonly isOn: Switches['isOn'];
  /**
   * What a character is doing, `part` of the way through the last tick, in place of what is read
   * from the fight (posed.ts). The figures write to what it gives, so fill it anew on every call.
   */
  readonly posed?: (id: number, part: number) => Posed;
  /** How its legs go, in place of what follows from its walk (gait.ts). Shapes have none. */
  readonly gaitOf?: (id: number, part: number) => Gait;
}

/** Builds a figure for each character of the fight. */
export async function buildCharacters(
  fight: Fight,
  figures: Options['figures'],
): Promise<CharacterView> {
  const built = figures === 'models' ? await buildModels(fight) : buildShapes(fight);
  return followFigures(
    fight.duel,
    fight.view,
    built,
    () => fight.isOn('noticed'),
    () => fight.isOn('tired'),
    fight.fires,
    fight.posed,
  );
}
