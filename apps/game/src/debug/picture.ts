// The effects of the picture that can be switched off, to see or to measure what each one does.

/** The effects of the atmosphere, which work on the whole frame. */
export const FRAME_SWITCHES = ['fog', 'bloom', 'occlusion', 'vignette', 'grading'] as const;

/**
 * One name for each effect and for each saving: `off=fog,bloom` in the URL turns those two off.
 */
export const SWITCHES = [
  ...FRAME_SWITCHES,
  // The edges of the sight cone on the floor.
  'cone',
  // The blur and the darker edge of the picture while the player's head is wounded.
  'blur',
  // The floor that shows where he is then blind, and the edges of his cone drawn in.
  'blind',
  // The fading of what hides somebody.
  'fade',
  // Leaving out what is in the way of the player's room: neighbours' walls and the floors above him.
  'cut',
  // Leaving out the rooms two doorways or more from his that he does not see into. A part of the cut.
  'far',
  // The arrows that fly, stick and lie.
  'arrows',
  // The line along an archer's aim while he draws.
  'aim',
  // The signs that an enemy has noticed him: the mark over it and the start of its figure.
  'noticed',
  // The stoop and the heaving of an enemy that is low on energy.
  'tired',
  // The grain that hides the steps between dark shades.
  'dither',
  'flames',
  // The flames that go up from a web that is burnt.
  'blaze',
  // The patch that chars on a thing that warms. Without it the thing stays as whole wood.
  'char',
  // The embers over flames and the dust in shafts.
  'specks',
  // What gives fire and figures their colour back where the grading takes it.
  'fire-colour',
  // The soft edges of shadows. Without them every edge is as sharp as the shadow texture.
  'soft',
  // Without them every light shines through walls: for measuring only.
  'shadows',
  // One shadow mesh for each area. Without it every box casts by itself, and the picture is the same.
  'merged',
  // What is cut and casts no shadow is not drawn at all. Without it, it is drawn with none of its
  // pixels, and the picture is the same.
  'skipped',
  // The parts of pieces that repeat are one call while they are drawn whole. Without it each is drawn
  // by itself, and the picture is the same.
  'instanced',
] as const;

export type Switch = (typeof SWITCHES)[number];

/** The switches in a list with commas between them. It leaves out names that are none. */
export function switchesIn(list: string): Switch[] {
  const names = list.split(',');
  return SWITCHES.filter((name) => names.includes(name));
}

/** The effects as they stand while the game runs: the debug panel switches them. */
export interface Switches {
  readonly isOn: (name: Switch) => boolean;
  readonly set: (name: Switch, on: boolean) => void;
  /** Draws the picture anew, as after a number of the atmosphere has changed. */
  readonly apply: () => void;
}

/** `off` are those off at the start. `draw` is told those that are off whenever that may matter. */
export function createSwitches(
  off: readonly Switch[],
  draw: (off: readonly Switch[]) => void,
): Switches {
  const left = new Set(off);
  const apply = (): void => {
    draw(SWITCHES.filter((name) => left.has(name)));
  };
  return {
    isOn: (name) => !left.has(name),
    set: (name, on) => {
      if (on) left.delete(name);
      else left.add(name);
      apply();
    },
    apply,
  };
}
