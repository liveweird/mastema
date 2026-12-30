import type { Held, Look } from '@mastema/contracts';

export const ARCHER_CORDS = ['Archer_StringTop', 'Archer_StringBottom'] as const;
export const HUNTER_CORDS = ['Hunter_StringTop', 'Hunter_StringBottom'] as const;

/** The painted characters bring their own body and fitted equipment. */
export function paintedLook(look: Look, painted: boolean): Look {
  if (!painted) return look;
  if (look.id === 'goblin-archer') {
    const scale = 0.64;
    return {
      ...look,
      scale,
      // Match the combat height while retaining the fitted fall offset in model units.
      rests: look.rests * (scale / look.scale),
      attached: [],
      // Before the hood, which hides the painted ones from a camera that looks down.
      eyes: look.eyes && { ...look.eyes, apart: 0.158, up: 0.165, ahead: 0.45, size: 0.066 },
      gear: [...ARCHER_CORDS],
      weapon: {
        ...look.weapon,
        shapes: [],
        size: 1,
        brightness: 1,
        only: {
          for: ['goblin-stab'],
          stowed: {
            bone: 'hips',
            at: { x: -0.34, y: 0.14, z: 0.12 },
            turn: { x: -115, y: 12, z: 6 },
          },
          both: false,
        },
      },
      shield: {
        model: look.model,
        node: 'Archer_Bow',
        shapes: [],
        size: 1,
        brightness: 1,
        wielded: null,
        only: null,
      },
    };
  }
  if (look.id === 'orc-warrior' || look.id === 'orc-brute') {
    // Before the sockets, which the brow hides from a camera that looks down.
    const glints =
      look.id === 'orc-warrior'
        ? { apart: 0.26, up: 0.31, ahead: 0.43, size: 0.07 }
        : { apart: 0.2, up: 0.3, ahead: 0.66, size: 0.09 };
    const fitted = (item: Held): Held => ({
      ...item,
      shapes: [],
      size: 1,
      brightness: 1,
    });
    return {
      ...look,
      attached: [],
      without: [],
      eyes: look.eyes && { ...look.eyes, ...glints },
      weapon: fitted(look.weapon),
      shield: look.shield && fitted(look.shield),
    };
  }
  if (look.id !== 'warrior' && look.id !== 'rogue' && look.id !== 'hunter') return look;
  const fitted = (item: Held): Held => ({
    ...item,
    shapes: [],
    size: look.id === 'warrior' ? item.size : 1,
  });
  return {
    ...look,
    attached: [],
    gear: look.id === 'hunter' ? [...HUNTER_CORDS] : look.gear,
    weapon: fitted(look.weapon),
    second: look.second?.model === look.model ? fitted(look.second) : look.second,
    shield: look.shield && fitted(look.shield),
  };
}
