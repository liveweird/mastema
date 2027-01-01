// The flask of oil is aimed by holding its key: the circle on the floor, the throw as it is let go,
// and the slowed time meanwhile. The keys, the markings and the run as the game puts them together.
import { carriedOf, type Command, flaskOf } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import {
  BURNABLES,
  entry,
  FEEL,
  ITEMS,
  LIGHT_SOURCES,
  OIL,
  PIECES,
  ROOMS,
  SKILLS,
} from '../src/content';
import { createDuel } from '../src/duel';
import { createSlowAim, isReady } from '../src/feel/slow-aim';
import { carriedFor, skillAt } from '../src/input/carried';
import { createInput } from '../src/input/input';
import { KEYS } from '../src/input/keys';
import { burnRadiusOf } from '../src/oil';
import { placingOf, scripted, setupOfShot, SHOTS } from '../src/debug/shots';
import { buildMarkings } from '../src/render/markings';
import { isPlaced } from '../src/render/markings/placing';
import { createPlayerView } from '../src/render/view';
import { worldBoxesOf } from '../src/world/pieces';
import { headlessApp } from './headless';
import { withFlasks } from './oil';

const WARRIOR = 0;
const interact: Command = { kind: 'interact', character: WARRIOR };
/** 2 m from him, on the open floor. */
const OPEN = { x: 1, z: -4.3 };

/** The room of fire with flasks at his feet, his keys, his cursor and the markings. */
function playing(flasks: number) {
  const room = withFlasks(flasks);
  const world = new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES));
  const cursor = { ...OPEN };
  const input = createInput({
    character: WARRIOR,
    bindings: KEYS,
    skillAt: (place) => skillAt(duel.sim, WARRIOR, place),
    flask: () => carriedFor(duel.sim, WARRIOR, 'oil'),
    aimAt: (_spot, out) => {
      Object.assign(out, cursor);
      return true;
    },
    isPlaced: (skill) => isPlaced(entry(SKILLS, skill)),
  });
  const duel = createDuel({ room, seed: 1, world, input });
  input.point(0.5, 0.5);
  const app = headlessApp();
  const view = createPlayerView(duel, WARRIOR, entry(FEEL, 'standard').view);
  const draw = buildMarkings(app, duel, view, () => true, {
    skill: input.placing,
    at: input.aimFrom,
  });
  const run = (ticks: number): void => {
    for (let tick = 0; tick < ticks; tick++) duel.tick();
  };
  const marking = (): pc.Entity => {
    const found = app.root.findByName(OIL);
    if (!(found instanceof pc.Entity)) throw new Error('There is no marking of the flask');
    return found;
  };
  /** Where the circle lies on this frame, or `null` while there is none. */
  const circle = (): { x: number; y: number; z: number } | null => {
    draw(1);
    if (!marking().enabled) return null;
    const { x, y, z } = marking().getLocalPosition();
    return { x, y, z };
  };
  /** Takes the flask that lies at his feet. */
  const take = (): void => {
    duel.play([interact]);
    run(60);
  };
  return { duel, input, cursor, run, marking, circle, take };
}

describe('holding the key of the oil', () => {
  it('shows an outline where the flask would come down, as wide as its pool burns', () => {
    const { input, run, take, circle, marking } = playing(1);
    take();
    expect(circle()).toBeNull();

    input.press('Digit5');
    run(30);

    const shown = circle();
    expect(shown?.x).toBeCloseTo(OPEN.x, 6);
    expect(shown?.y).toBeCloseTo(0, 6);
    expect(shown?.z).toBeCloseTo(OPEN.z, 6);
    // The outline alone: its thin rim.
    const [fill, thin, heavy, teeth] = marking().children;
    expect([fill?.enabled, thin?.enabled, heavy?.enabled, teeth?.enabled]).toEqual([
      false,
      true,
      false,
      false,
    ]);
    const radius = entry(LIGHT_SOURCES, 'oil-fire').burns?.radius ?? 0;
    expect(burnRadiusOf(entry(ITEMS, OIL).throw?.spills ?? '')).toBe(radius);
    const box = thin instanceof pc.Entity ? thin.render?.meshInstances[0]?.mesh?.aabb : undefined;
    expect(box?.halfExtents.x).toBeCloseTo(radius, 2);
    expect(box?.halfExtents.z).toBeCloseTo(radius, 2);
  });

  it('follows the cursor', () => {
    const { input, cursor, run, take, circle } = playing(1);
    take();
    input.press('Digit5');
    run(30);

    Object.assign(cursor, { x: 2, z: -2 });
    run(1);

    expect(circle()?.x).toBeCloseTo(2, 6);
    expect(circle()?.z).toBeCloseTo(-2, 6);
  });

  it.each([
    ['on the open floor', OPEN],
    ['beyond the 10 m that it flies', { x: -30, z: -4.3 }],
    ['behind a wall', { x: 3, z: -20 }],
    ['behind a barrel', { x: 9, z: -6.3 }],
  ])('and letting go throws it where the circle lay, %s', (_where, at) => {
    const { duel, input, cursor, run, take, circle } = playing(1);
    take();
    Object.assign(cursor, at);
    input.press('Digit5');
    run(45);
    const shown = circle();
    expect(carriedOf(duel.sim, WARRIOR, OIL)).toBe(1);

    input.release('Digit5');
    run(1);
    expect(circle()).toBeNull();
    run(60);

    const flask = flaskOf(duel.sim, 0);
    expect(flask?.flying).toBe(false);
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(flask?.position[axis], axis).toBeCloseTo(shown?.[axis] ?? Number.NaN, 5);
    }
  });

  it('is a tap too, which throws at once', () => {
    const { duel, input, run, take } = playing(1);
    take();

    input.press('Digit5');
    input.release('Digit5');
    run(1);

    expect(carriedOf(duel.sim, WARRIOR, OIL)).toBe(0);
    expect(input.placing()).toBeNull();
  });

  it('shows nothing once the guard has called it off, and nothing is spent', () => {
    const { duel, input, run, take, circle } = playing(1);
    take();
    input.press('Digit5');
    run(5);

    input.press('Mouse2');
    run(5);
    input.release('Digit5');
    run(60);

    expect(circle()).toBeNull();
    expect(carriedOf(duel.sim, WARRIOR, OIL)).toBe(1);
    expect(flaskOf(duel.sim, 0)).toBeNull();
  });

  it('slows time, as a skill that is placed does', () => {
    const { duel, input, run, take } = playing(1);
    take();
    input.press('Digit5');
    run(1);
    const aim = createSlowAim(() => entry(FEEL, 'standard').slowAim);
    const skill = input.placing();

    expect(skill).toBe(OIL);
    expect(isReady(duel, WARRIOR, OIL)).toBe(true);
    expect(aim.pass(0.2, skill, true)).toBeLessThan(0.2);
  });

  it('with no flask shows no circle, slows nothing and says that he has none', () => {
    const { duel, input, run, circle } = playing(1);
    const refused: string[] = [];
    duel.listen({
      ticked: ({ events }) => {
        for (const event of events) if (event.kind === 'refused') refused.push(event.reason);
      },
    });

    input.press('Digit5');
    expect(input.placing()).toBeNull();
    run(1);

    expect(circle()).toBeNull();
    expect(refused).toEqual(['supplies']);
    expect(isReady(duel, WARRIOR, OIL)).toBe(false);
  });
});

it('the shot of it shows the circle on the floor, with the flask still in his hand', () => {
  const shot = entry(SHOTS, 'oil-aim');
  const room = entry(ROOMS, shot.room ?? '');
  const world = new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES));
  const duel = createDuel({ room, seed: shot.seed, world, adapt: setupOfShot(shot) });
  const app = headlessApp();
  const view = createPlayerView(duel, WARRIOR, entry(FEEL, 'standard').view);
  const draw = buildMarkings(app, duel, view, () => true, placingOf(shot));

  const step = scripted(duel, shot);
  while (duel.sim.tick < shot.tick) step();
  draw(1);

  expect(carriedOf(duel.sim, WARRIOR, OIL)).toBe(1);
  const marking = app.root.findByName(OIL) as pc.Entity;
  expect(marking.enabled).toBe(true);
  expect(marking.getLocalPosition().x).toBeCloseTo(shot.placing?.x ?? 0, 6);
  expect(marking.getLocalPosition().z).toBeCloseTo(shot.placing?.z ?? 0, 6);
});
