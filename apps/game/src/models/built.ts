// What the model browser builds before it is ready: the stage under each preset, with the lamp out
// and lit, so that no later change of a light makes the engine build anything. A figure's acts need
// no pass of their own: the build switches on all that is hidden (render/built.ts).
import { buildAll, type Compiler } from '../render/built';
import type { ModelsState } from './address';
import { DEFAULT_LAMP, PRESETS } from './lighting';

/** The lights of the stage: a preset, and the lamp or none. */
export type Lights = Pick<ModelsState, 'light' | 'lamp'>;

const ALL_LIGHTS: readonly Lights[] = PRESETS.flatMap(({ id }) => [
  { light: id, lamp: null },
  { light: id, lamp: DEFAULT_LAMP },
]);

/**
 * Builds the stage under every light, and leaves it under the `asked`. `enter` begins the run of
 * these lights, and `draw` brings the picture up to it. `told` hears what share is built.
 */
export async function buildStage({
  app,
  enter,
  draw,
  asked,
  told,
}: {
  readonly app: Compiler;
  readonly enter: (lights: Lights) => void;
  readonly draw: () => void;
  readonly asked: Lights;
  readonly told: (share: number) => void;
}): Promise<void> {
  // A copy, for `asked` may be what `enter` writes to.
  const after: Lights = { light: asked.light, lamp: asked.lamp };
  for (const [built, lights] of ALL_LIGHTS.entries()) {
    enter(lights);
    await buildAll(app, [], draw);
    told((built + 1) / ALL_LIGHTS.length);
  }
  enter(after);
  draw();
}
