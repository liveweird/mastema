// What the model browser builds before it is ready: the stage under each preset, with the lamp out
// and lit, and a thing in each of its states, so that no later change of them makes the engine build
// anything. A figure's acts need no pass of their own: the build switches on all that is hidden
// (render/built.ts).
import { buildAll, type Compiler } from '../render/built';
import type { ModelsState } from './address';
import { DEFAULT_LAMP, PRESETS } from './lighting';

/** The lights of the stage, a preset and the lamp or none, and the state of a thing in `clip`. */
export type Lights = Pick<ModelsState, 'light' | 'lamp' | 'clip'>;

const ALL_LIGHTS: readonly Omit<Lights, 'clip'>[] = PRESETS.flatMap(({ id }) => [
  { light: id, lamp: null },
  { light: id, lamp: DEFAULT_LAMP },
]);

/**
 * Builds the stage under every light in each of these states, and leaves it as `asked`. `enter`
 * begins the run of these, and `draw` brings the picture up to it. `told` hears what share is built.
 */
export async function buildStage({
  app,
  enter,
  draw,
  asked,
  states,
  told,
}: {
  readonly app: Compiler;
  readonly enter: (lights: Lights) => void;
  readonly draw: () => void;
  readonly asked: Lights;
  /** The states of a thing, and one for what has none. */
  readonly states: readonly string[];
  readonly told: (share: number) => void;
}): Promise<void> {
  // A copy, for `asked` may be what `enter` writes to.
  const after: Lights = { light: asked.light, lamp: asked.lamp, clip: asked.clip };
  const all = ALL_LIGHTS.flatMap((lights) => states.map((clip) => ({ ...lights, clip })));
  for (const [built, lights] of all.entries()) {
    enter(lights);
    await buildAll(app, [], draw);
    told((built + 1) / all.length);
  }
  enter(after);
  draw();
}
