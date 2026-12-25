// What each key and mouse button does. A key goes by its `event.code`, which is its place on the
// keyboard, whatever the layout prints on it. A mouse button is `Mouse0`, `Mouse1` or `Mouse2`.
import type { Bindings } from './input';

export const KEYS: Bindings = {
  KeyW: { act: 'move', right: 0, up: 1 },
  KeyS: { act: 'move', right: 0, up: -1 },
  KeyA: { act: 'move', right: -1, up: 0 },
  KeyD: { act: 'move', right: 1, up: 0 },
  ShiftLeft: { act: 'run' },
  ShiftRight: { act: 'run' },
  KeyC: { act: 'sneak' },
  Mouse0: { act: 'use', skill: 'cleave' },
  // A tap parries, a hold blocks, and a press during an early windup feints.
  Mouse2: { act: 'guard' },
  Space: { act: 'dodge' },
  KeyQ: { act: 'use', skill: 'shield-bash' },
  KeyE: { act: 'use', skill: 'overhead-smash' },
  Digit1: { act: 'use', skill: 'whirlwind' },
  Digit2: { act: 'use', skill: 'hold-ground' },
  KeyB: { act: 'use', skill: 'bandage' },
  // The free hand and the torch.
  KeyF: { act: 'interact' },
  KeyG: { act: 'drop' },
  KeyT: { act: 'throw' },
  // Once the fight has ended.
  KeyR: { act: 'restart', seed: 'same' },
  KeyN: { act: 'restart', seed: 'new' },
  // The debug panel, for tuning: it opens and closes it, in every room. The second is what a Mac
  // with an ISO keyboard sends for the key left of 1.
  Backquote: { act: 'panel' },
  IntlBackslash: { act: 'panel' },
};
