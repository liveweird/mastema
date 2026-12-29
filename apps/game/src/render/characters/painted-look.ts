import type { Held, Look } from '@mastema/contracts';

/** The painted Warrior already includes the armor and all three pieces of equipment. */
export function paintedLook(look: Look, painted: boolean): Look {
  if (!painted || look.id !== 'warrior') return look;
  const withoutShapes = (item: Held): Held => ({ ...item, shapes: [] });
  return {
    ...look,
    attached: [],
    weapon: withoutShapes(look.weapon),
    second: look.second && withoutShapes(look.second),
    shield: look.shield && withoutShapes(look.shield),
  };
}
