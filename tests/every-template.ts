// Each template as it is, and as it is with its pyre, which burns and is wider than the brazier that
// it takes the place of: what holds of one has to hold of the other.
import type { Template } from '@mastema/contracts';
import { burning } from '@mastema/dungeon-gen';
import type { Point } from '@mastema/sim';

import { entry, LIGHT_SOURCES, TEMPLATES } from '../apps/game/src/content';
import { firesOf, reachesHeight, reachOf } from '../packages/sim/src/fires';

/** With what a test calls it: with its pyre it has the same id. */
export type NamedTemplate = Template & { readonly name: string };

export const EVERY_TEMPLATE: readonly NamedTemplate[] = Object.values(TEMPLATES).flatMap(
  (template) => [
    { ...template, name: template.id },
    ...template.dressing.pyres.map((pyre) => ({
      ...burning(template, pyre),
      name: `${template.id} with its pyre`,
    })),
  ],
);

/** Whether a body of this size that has its feet there burns, in a room of this template. */
export function burnsAt(
  template: Template,
  { x, y, z }: Point,
  { radius, height }: { readonly radius: number; readonly height: number },
): boolean {
  const fires = firesOf(
    template.lights.map((light) => ({ ...light, source: entry(LIGHT_SOURCES, light.source) })),
  );
  return fires.some(
    (fire) =>
      Math.hypot(x - fire.x, z - fire.z) <= reachOf(fire, radius) &&
      reachesHeight(fire.y, fire.radius, y, height),
  );
}
