import type { Point } from '@mastema/sim';
import { describe, expect, it } from 'vitest';

import { entry, LIGHT_SOURCES, PIECES, ROOMS } from '../src/content';
import { boxesOf } from '../src/world/pieces';
import { type LightLook, lookOf } from '../src/scene/light-looks';

const lights = Object.values(ROOMS).flatMap((room) =>
  room.lights.map((light) => ({
    room: room.id,
    light,
    source: entry(LIGHT_SOURCES, light.source),
    look: lookOf(light, entry(LIGHT_SOURCES, light.source), boxesOf(room, PIECES)),
  })),
);

function lookAt(source: string): { look: LightLook; position: Point } {
  const found = lights.find(({ room, light }) => room === 'light-kinds' && light.source === source);
  if (!found) throw new Error(`light-kinds has no ${source}`);
  return { look: found.look, position: found.light.position };
}

/** The tallest that a flame is drawn, as a share of its plain height. */
const LEAP = 1.6;

describe('what each light is drawn as', () => {
  it.each(lights)(
    'has flames exactly when it burns: $light.source in $room',
    ({ source, look }) => {
      expect(look.tongues.length > 0).toBe(source.drawnAs === 'flame');
    },
  );

  it.each(lights)('keeps its light within its flame: $light.source in $room', ({ look }) => {
    for (const { at, height } of look.tongues.slice(0, 1)) {
      expect(Math.abs(at.y)).toBeLessThan(height / 2);
      expect([at.x, at.z]).toEqual([0, 0]);
    }
  });

  it.each(['brazier', 'pyre'])('holds the flames of a %s up from the floor', (kind) => {
    const { look, position } = lookAt(kind);
    const foot = Math.min(...look.pieces.map(({ at }) => at.y)) + position.y;
    const feet = look.tongues.map(({ at, height }) => position.y + at.y - height / 2);

    expect(foot).toBeGreaterThan(0);
    expect(foot).toBeLessThan(0.5);
    for (const height of feet) expect(height).toBeGreaterThan(0.2);
  });

  it('burns higher the more there is to burn', () => {
    const height = (kind: string): number =>
      Math.max(...lookAt(kind).look.tongues.map((tongue) => tongue.height));

    expect(height('brazier')).toBeGreaterThan(height('torch'));
    expect(height('pyre')).toBeGreaterThan(height('brazier'));
    // Even when it leaps, it stays about as high as the walls.
    expect(height('pyre') * LEAP).toBeLessThan(2.5);
  });

  it('is light alone for a shaft', () => {
    expect(lookAt('shaft').look).toEqual({ yaw: 0, pieces: [], tongues: [] });
  });

  it.each(['fungus', 'rune'])('glows by itself and stands on the floor: %s', (kind) => {
    const { look, position } = lookAt(kind);

    expect(look.pieces.some(({ glow }) => glow > 0)).toBe(true);
    // Something that does not glow reaches the floor.
    expect(
      look.pieces.some(({ glow, at, size }) => glow === 0 && position.y + at.y - size.y / 2 < 0.02),
    ).toBe(true);
  });

  it('refuses a fire it has no look for', () => {
    const { light, source } = lights[0] ?? {};
    if (!light || !source) throw new Error('There is no light');

    expect(() => lookOf({ ...light, mount: 'none' }, { ...source, id: 'bonfire' }, [])).toThrow(
      'bonfire',
    );
  });

  it('gives a torch in the hand its stick, and no stand', () => {
    const torch = lights.find(({ light }) => light.source === 'torch');
    if (!torch) throw new Error('There is no torch');
    const { pieces } = lookOf({ ...torch.light, mount: 'hand' }, torch.source, []);

    expect(pieces.length).toBe(2);
    expect(Math.min(...pieces.map(({ at }) => at.y))).toBeGreaterThan(-0.5);
  });
});
