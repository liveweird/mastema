// The spare fire lights of the trial (`fires=`, src/debug/trial-fires.ts): step 1 of
// docs/milestones/m8.md.
import type { Point } from '@mastema/sim';
import { lightLevelAt } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, LIGHT_SOURCES, PIECES, ROOMS } from '../src/content';
import { createTrialFires, withSpareFires } from '../src/debug/trial-fires';
import { createDuel } from '../src/duel';
import { MOST_SPARE_FIRES, OPTION_KEYS, readOptions } from '../src/options';
import { savedDungeon } from '../src/page/save';
import { SPARE_FLAME } from '../src/scene/light-looks';
import { boxesOf } from '../src/world/pieces';

const practice = entry(ROOMS, 'practice');

function run(spares: number, seed = 1) {
  const room = withSpareFires(practice, spares);
  const duel = createDuel({ room, seed, world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)) });
  const ticks = (count: number): void => {
    for (let i = 0; i < count; i++) duel.tick();
  };
  return { room, duel, ticks, fires: createTrialFires(duel, spares, room.lights.length) };
}

/** A place in the practice room, so far over its floor as a spare flame burns. */
const PLACE: Point = { x: 2, y: SPARE_FLAME, z: 2 };

describe('a run that asks for no spare fires', () => {
  it('has the room as it is, the same object', () => {
    expect(withSpareFires(practice, 0)).toBe(practice);
  });

  it.each(['', '?dungeon=1', '?fires=0', '?fires=few', '?fires=-1', '?fires=1.5'])(
    'is what the address "%s" asks for',
    (query) => {
      expect(readOptions(query).fires).toBe(0);
    },
  );
});

describe('the spare fires', () => {
  it('are as many as the address says, four at the most', () => {
    expect(readOptions('?fires=3').fires).toBe(3);
    expect(readOptions('?fires=40').fires).toBe(MOST_SPARE_FIRES);
    expect(OPTION_KEYS).toContain('fires');
  });

  it('wait dark at the end of the list of lights, far under the room', () => {
    const { room } = run(3);

    expect(room.lights.slice(0, -3)).toEqual(practice.lights);
    for (const spare of room.lights.slice(-3)) {
      expect(spare).toMatchObject({ source: 'brazier', lit: false, mount: 'none' });
      expect(spare.position.y).toBeLessThan(-50);
    }
  });

  it('move no flicker of another light, and nobody', () => {
    const without = run(0);
    const spared = run(3);

    without.ticks(90);
    spared.ticks(90);

    const others = (of: typeof without) => of.duel.sim.lights.slice(0, practice.lights.length);
    expect(others(spared).map(({ brightness }) => brightness)).toEqual(
      others(without).map(({ brightness }) => brightness),
    );
    expect(spared.duel.sim.characters.map(({ position }) => position)).toEqual(
      without.duel.sim.characters.map(({ position }) => position),
    );
  });

  it('light their place as a brazier does, and leave it as it was', () => {
    const { duel, ticks, fires } = run(3);
    const floor = { x: PLACE.x + 1, y: 0.01, z: PLACE.z };
    const before = lightLevelAt(duel.sim, floor);
    const waited = { ...duel.sim.lights.at(-2)?.position };

    fires.set(1, PLACE);

    const spare = duel.sim.lights.at(-2);
    expect(spare).toMatchObject({ lit: true, position: PLACE });
    expect(spare?.brightness).toBe(entry(LIGHT_SOURCES, 'brazier').brightness);
    expect(lightLevelAt(duel.sim, floor)).toBeGreaterThan(before);
    ticks(1);
    expect(spare?.brightness).toBeGreaterThan(0);

    fires.set(1, null);
    ticks(1);

    expect(spare?.lit).toBe(false);
    expect(spare?.brightness).toBe(0);
    expect(spare?.position).toEqual(waited);
  });

  it('are lit anew after a restart, from dark', () => {
    const { duel, fires } = run(1);
    fires.set(0, PLACE);

    duel.restart();

    expect(duel.sim.lights.at(-1)?.lit).toBe(false);
    fires.set(0, PLACE);
    expect(duel.sim.lights.at(-1)?.lit).toBe(true);
  });

  it.each([-1, 3, 0.5])('refuses the spare %s of three', (spare) => {
    const { fires } = run(3);

    expect(() => {
      fires.set(spare, PLACE);
    }).toThrow(/no spare fire/);
  });

  it('are lit before the player one after another, and put out from the last', () => {
    const { duel, fires } = run(2);
    const lit = (): boolean[] => duel.sim.lights.slice(-2).map((light) => light.lit);

    expect(fires.light()).toBe('Lit fire 1 of 2');
    expect(fires.light()).toBe('Lit fire 2 of 2');
    expect(fires.light()).toBe('All 2 fires burn');
    expect(lit()).toEqual([true, true]);
    const player = duel.sim.characters[0]?.position;
    const flame = duel.sim.lights.at(-1)?.position;
    expect(flame?.y).toBeCloseTo((player?.y ?? 0) + SPARE_FLAME);
    expect(
      Math.hypot((flame?.x ?? 99) - (player?.x ?? 0), (flame?.z ?? 99) - (player?.z ?? 0)),
    ).toBeLessThan(3);

    expect(fires.putOut()).toBe('Put out fire 2 of 2');
    expect(lit()).toEqual([true, false]);
    expect(fires.putOut()).toBe('Put out fire 1 of 2');
    expect(fires.putOut()).toBe('No fire burns');
  });

  it('keep a dungeon from being saved, for a save could not run their lighting again', () => {
    expect(savedDungeon(readOptions('?dungeon=3&fires=3'))).toBeNull();
    expect(readOptions('?dungeon=3&fires=3&resume=1').resume).toBe(false);
  });
});
