// Each template with each of its piles standing, the pieces of its things among its own: all that
// holds of a template holds of these too. A room gets one pile at the most (`dress.ts`).
import type { TemplatePile } from '@mastema/contracts';

import { BURNABLES } from '../apps/game/src/content';
import { burnablePiecesOf } from '../apps/game/src/world/pieces';
import { EVERY_TEMPLATE, type NamedTemplate } from './every-template';

/** A template with the things of a pile standing in it, solid as they are whole and burning. */
export const standingPile = (template: NamedTemplate, pile: TemplatePile): NamedTemplate => ({
  ...template,
  pieces: [...template.pieces, ...burnablePiecesOf({ burnables: pile }, BURNABLES)],
});

/** Every template with every one of its piles, with its brazier and with its pyre. */
export const PILED: readonly NamedTemplate[] = EVERY_TEMPLATE.flatMap((template) =>
  template.dressing.burnables.map((pile, at) => ({
    ...standingPile(template, pile),
    name: `${template.name} and pile ${String(at + 1)}`,
  })),
);
