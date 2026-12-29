import type { Held, Look } from '@mastema/contracts';

/** The painted player characters bring their own body and fitted equipment. */
export function paintedLook(look: Look, painted: boolean): Look {
  if (!painted || (look.id !== 'warrior' && look.id !== 'rogue' && look.id !== 'hunter'))
    return look;
  const fitted = (item: Held): Held => ({
    ...item,
    shapes: [],
    size: look.id === 'warrior' ? item.size : 1,
  });
  return {
    ...look,
    attached: [],
    gear: look.id === 'hunter' ? ['Hunter_StringTop', 'Hunter_StringBottom'] : look.gear,
    weapon: fitted(look.weapon),
    second: look.second?.model === look.model ? fitted(look.second) : look.second,
    shield: look.shield && fitted(look.shield),
  };
}
