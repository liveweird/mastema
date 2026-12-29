import type { Held, Look } from '@mastema/contracts';

/** The painted Warrior and Rogue bring their own geometry for held equipment. */
export function paintedLook(look: Look, painted: boolean): Look {
  if (!painted || (look.id !== 'warrior' && look.id !== 'rogue')) return look;
  const fitted = (item: Held): Held => ({
    ...item,
    shapes: [],
    size: look.id === 'rogue' ? 1 : item.size,
  });
  return {
    ...look,
    attached: [],
    weapon: fitted(look.weapon),
    second: look.second && fitted(look.second),
    shield: look.shield && fitted(look.shield),
  };
}
