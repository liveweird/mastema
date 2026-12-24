// The lights of a whole room as the engine gets them.
import type { Room } from '@mastema/contracts';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { ATMOSPHERES, entry, PIECES, ROOMS } from '../src/content';
import type { Switch } from '../src/debug/picture';
import { createDuel } from '../src/duel';
import { NUMBERS } from '../src/render/cards';
import { Hands } from '../src/render/characters/torch';
import { FADE_TICKS } from '../src/render/shadow-budget';
import { buildLights } from '../src/scene/lights';
import { boxesOf } from '../src/world/pieces';
import { headlessApp } from './headless';
import { withoutBrains } from './rooms';

const { shadows } = entry(ATMOSPHERES, 'catacomb');
const plain = withoutBrains(entry(ROOMS, 'duel'));

type Light = Room['lights'][number];

const [torch] = plain.lights;
const [first] = plain.spawns;
if (!torch || !first) throw new Error('The duel room has no light or nobody in it');

const player = { ...first, position: { x: -6, y: 0, z: 0 } };

/** So many torches in a row beside the player. */
const row = (count: number): Light[] =>
  Array.from({ length: count }, (_, i) => ({
    ...torch,
    mount: 'stand',
    position: { x: 1.2 * i - 6, y: 1.7, z: 2 },
  }));

/** The duel room with these lights and the player alone, and what is drawn of them. */
function draw(lights: Light[], off: Switch[] = ['flames', 'specks']) {
  const room: Room = { ...plain, spawns: [player], lights };
  const app = headlessApp();
  const boxes = boxesOf(room, PIECES);
  const duel = createDuel({ room, seed: 1, world: new FakeWorld(boxes) });
  const hands = new Hands();
  const follow = buildLights(app, room, boxes, duel, {
    shadows,
    hands,
    isOn: (name) => !off.includes(name),
  });
  follow(1);
  /** How strong the shadow of each light is, as the engine draws it. */
  const strengths = (): number[] =>
    app.root
      .findComponents('light')
      .map(({ castShadows, shadowIntensity }) => (castShadows ? shadowIntensity : 0));
  return {
    app,
    hands,
    duel,
    follow,
    strengths,
    casting: (): number[] => strengths().flatMap((strength, i) => (strength > 0 ? [i] : [])),
  };
}

describe('the lights of a room', () => {
  it('all cast while they are no more than the budget', () => {
    expect(draw(row(8)).casting()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('cast by the budget, which follows the player and starts again with the fight', () => {
    const { duel, follow, casting } = draw(row(11));
    const nearest = [0, 1, 2, 3, 4, 5, 6, 7];
    expect(casting()).toEqual(nearest);

    duel.play([{ kind: 'move', character: 0, x: 1, z: 0, pace: 'run' }]);
    for (let tick = 0; tick < 240; tick++) duel.tick();
    follow(1);
    expect(casting()).toHaveLength(8);
    expect(casting()).toContain(10);
    expect(casting()).not.toContain(0);

    duel.restart();
    follow(1);
    expect(casting()).toEqual(nearest);
  });

  it('fade one shadow out and the next one in as the player walks', () => {
    const { duel, follow, strengths } = draw(row(9));
    const seen: number[][] = [];
    duel.play([{ kind: 'move', character: 0, x: 1, z: 0, pace: 'run' }]);
    for (let tick = 0; tick < 240; tick++) {
      duel.tick();
      follow(1);
      seen.push(strengths());
    }

    // The first and the last light change places, each through every step between.
    const between = (index: number): number[] =>
      seen.flatMap((now) => now[index] ?? []).filter((strength) => strength > 0 && strength < 1);
    const steps = Array.from({ length: FADE_TICKS - 1 }, (_, i) => (i + 1) / FADE_TICKS);
    expect(between(8)).toEqual(steps);
    expect(between(0)).toEqual(steps.toReversed());
    expect(seen.at(-1)).toEqual([0, 1, 1, 1, 1, 1, 1, 1, 1]);
  });

  it('always cast from the hand of the player, even with 8 nearer to its feet', () => {
    const near = row(8).map((light, i) => ({
      ...light,
      position: { x: 0.1 * i - 6.4, y: 0.1, z: 0 },
    }));
    const own: Light = { ...torch, mount: 'hand', carriedBy: 0 };
    const { duel, casting } = draw([...near, own]);
    const feet = duel.sim.characters[0]?.position ?? { x: NaN, y: NaN, z: NaN };
    const far = duel.sim.lights.map(({ position: { x, y, z } }) =>
      Math.hypot(x - feet.x, y - feet.y, z - feet.z),
    );
    expect(Math.max(...far.slice(0, 8))).toBeLessThan(far[8] ?? NaN);

    expect(casting()).toContain(8);
    expect(casting()).toHaveLength(8);
  });

  it('show flames and specks only while those are switched on', () => {
    const off: Switch[] = [];
    const { app, follow } = draw(row(2), off);
    const shown = (): boolean[] =>
      ['flames', 'specks'].map(
        (name) =>
          (app.root.findByName(name) as pc.Entity).render?.meshInstances[0]?.visible ?? false,
      );
    follow(1);
    expect(shown()).toEqual([true, true]);

    off.push('flames');
    follow(1);
    expect(shown()).toEqual([false, true]);

    off.splice(0, 1, 'specks');
    follow(1);
    expect(shown()).toEqual([true, false]);
  });

  it('leave a flame as it is when another light is out', () => {
    /** The numbers of the last card. */
    const lastCard = (lit: boolean): number[] => {
      const { app } = draw(
        row(2).map((light, i) => ({ ...light, lit: i > 0 || lit })),
        ['specks'],
      );
      const instance = (app.root.findByName('flames') as pc.Entity).render?.meshInstances[0];
      const numbers = instance?.instancingData?.vertexBuffer?.lock();
      if (!instance || !(numbers instanceof Float32Array)) throw new Error('There are no flames');
      const last = (instance.instancingCount - 1) * NUMBERS;
      return [...numbers.slice(last, last + NUMBERS)];
    };

    expect(lastCard(false)).toEqual(lastCard(true));
  });

  it('shine from their place, while a hand holds the torch and its flame', () => {
    const own: Light = { ...torch, mount: 'hand', carriedBy: 0 };
    const { app, duel, hands, follow } = draw([own], ['specks']);
    const light = app.root.findComponent('light')?.entity;
    const stick = light?.children[0];
    /** Where the first tongue burns, over the floor and sideways. */
    const flame = (): number[] => {
      const instance = (app.root.findByName('flames') as pc.Entity).render?.meshInstances[0];
      const numbers = instance?.instancingData?.vertexBuffer?.lock();
      if (!(numbers instanceof Float32Array)) throw new Error('There are no flames');
      return [...numbers.slice(0, 3)];
    };
    const at = duel.sim.lights[0]?.position ?? { x: NaN, y: NaN, z: NaN };
    follow(1);
    const free = flame();
    expect(stick?.getPosition().x).toBeCloseTo(at.x, 5);

    // A hand half a metre further on.
    const body = new pc.Entity();
    body.addChild(new pc.Entity('hand'));
    body.setLocalPosition(at.x + 0.5, at.y - 0.4, at.z);
    const hold = hands.give(0, body, { bone: 'hand', at: { x: 0, y: 0, z: 0 }, above: 0.4 });
    hold(true);
    follow(1);
    expect(flame()[0]).toBeCloseTo((free[0] ?? NaN) + 0.5, 5);
    expect(flame()[1]).toBeCloseTo(free[1] ?? NaN, 5);
    expect(stick?.getPosition().x).toBeCloseTo(at.x + 0.5, 5);
    expect(light?.getPosition().x).toBeCloseTo(at.x, 5);

    hold(false);
    follow(1);
    expect(flame()).toEqual(free);
    expect(stick?.getPosition().x).toBeCloseTo(at.x, 5);
  });
});
