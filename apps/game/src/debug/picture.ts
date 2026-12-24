// The effects of the picture that can be switched off, to see or to measure what each one does.

/** The effects of the atmosphere, which work on the whole frame. */
export const FRAME_SWITCHES = ['fog', 'bloom', 'occlusion', 'vignette', 'grading'] as const;

/**
 * One name for each effect: `off=fog,bloom` in the URL turns those two off. `cone` is the edges of
 * the sight cone on the floor.
 */
export const SWITCHES = [...FRAME_SWITCHES, 'cone'] as const;

export type Switch = (typeof SWITCHES)[number];

/** The switches in a list with commas between them. It leaves out names that are none. */
export function switchesIn(list: string): Switch[] {
  const names = list.split(',');
  return SWITCHES.filter((name) => names.includes(name));
}
