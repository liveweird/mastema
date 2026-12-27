// Whom a shot is meant for: of the enemies that the archer has noticed and whose middle he has a clear
// line to from his eyes, the nearest to where he aims (slice 12 of docs/milestones/m5.md).
import type { RoomDoorway } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { type Box, type CharacterSpawn, createSim, type Point, type Sim, step } from '../../src';
import { hasNoticed } from '../../src/senses';
import { FakeWorld } from '../../src/testing/fake-world';
import {
  aim,
  GOBLIN,
  ofKind,
  placed,
  type Placed,
  play,
  STAB,
  use,
  WARRIOR,
} from '../combat/fixtures';
import { block, slab } from '../walks';
import { archer, ARCHERY, arrowsIn, SHOT } from './fixtures';

const STURDY = { ...WARRIOR, health: 10_000 };
/** An enemy as small as a goblin: its middle is 0.6 m over its feet, a Warrior's 0.9 m. */
const SMALL = { ...GOBLIN, side: 'adventurers' as const, health: 10_000 };
/** The eye of the archer over his feet, and the middle of a Warrior over his. */
const EYE = GOBLIN.eyeHeight;
const MIDDLE = WARRIOR.height / 2;

/** The floor of the archer, and one 4 m below it, which reaches under all of it. */
const UPPER = slab(-2, 8, -6, 6, 0);
const LOWER = slab(-20, 20, -20, 20, -4);
const FLAT = slab(-20, 20, -20, 20, 0);

/** The tick on which the arrow leaves that is asked for on tick 2. */
const LOOSED = 2 + 54;

interface Cast extends Placed {
  readonly y?: number;
}

const stand = ({ y = 0, ...at }: Cast): CharacterSpawn => {
  const spawn = placed({ stats: STURDY, skills: [STAB], ...at });
  return { ...spawn, position: { ...spawn.position, y } };
};

const bow = (x: number, z = 0, y = 0): Cast => ({ ...archer(x, z), y });

interface Range {
  readonly boxes?: readonly Box[];
  readonly doorways?: readonly RoomDoorway[];
}

/**
 * The archer, who is listed first, shoots on tick 2 at the aim. All others stab the air from tick
 * 40, so that he hears them as the arrow leaves, wherever they are.
 */
function shoot(cast: readonly Cast[], at: Point, { boxes = [FLAT], doorways = [] }: Range = {}) {
  const sim: Sim = createSim({
    seed: 1,
    world: new FakeWorld(boxes),
    boxes,
    lights: [],
    rules: ARCHERY,
    characters: cast.map(stand),
    ...(doorways.length > 0 && { doorways }),
  });
  step(sim);
  const stabs = cast.slice(1).map((_, i) => use(i + 1, STAB));
  const before = play(sim, LOOSED - 1, { 2: [aim(0, at.x, at.z), use(0, SHOT)], 40: stabs });
  const noticed = cast.slice(1).map((_, i) => hasNoticed(sim, 0, i + 1));
  const events = [...before, ...play(sim, 150)];
  expect(ofKind(events, 'loosed')).toMatchObject([{ character: 0, tick: LOOSED }]);
  const arrow = arrowsIn(sim).find(({ state }) => state !== 'quiver');
  if (!arrow) return expect.fail('No arrow was loosed');
  const { x, y, z } = arrow.way;
  return {
    /** How far the arrow goes up for each metre along the floor. */
    slope: y / Math.sqrt(x * x + z * z),
    hit: ofKind(events, 'hit').map(({ character }) => character),
    noticed,
  };
}

/** The slope from the eye of an archer to a middle so high, so far off along the floor. */
const towards = (middle: number, far: number, eye = EYE): number => (middle - eye) / far;

describe('the mark of a shot', () => {
  const HIM: Cast = { x: 0 };
  const UNDER: Cast = { x: 1, y: -4 };

  it.each([
    ['listed before', [UNDER, HIM]],
    ['listed after', [HIM, UNDER]],
  ])('is not one below the floor, though nearer to the aim and %s', (_, others) => {
    const shot = shoot([bow(5), ...others], { x: 1, y: 0, z: 0 }, { boxes: [UPPER, LOWER] });

    expect(shot.noticed).toEqual([true, true]);
    expect(shot.hit).toEqual([others.indexOf(HIM) + 1]);
    expect(shot.slope).toBeCloseTo(towards(MIDDLE, 5), 9);
  });

  it('is nobody straight below the floor that the archer stands on: the shot flies level', () => {
    const shot = shoot([bow(5), { x: 5, y: -4 }], { x: 4, y: 0, z: 0 }, { boxes: [UPPER, LOWER] });

    expect(shot.noticed).toEqual([true]);
    expect(shot.slope).toBe(0);
    expect(shot.hit).toEqual([]);
  });

  // Seen from above both are where he aims, and of a tie the lower one would be first.
  it.each([
    ['the upper listed first', [HIM, { x: 0, y: -4 }], 1],
    ['the upper listed last', [{ x: 0, y: -4 }, HIM], 2],
  ])('is of two, one above the other, the one that he has a line to: %s', (_, others, upper) => {
    const shot = shoot([bow(5), ...others], { x: 0, y: 0, z: 0 }, { boxes: [UPPER, LOWER] });

    expect(shot.noticed).toEqual([true, true]);
    expect(shot.hit).toEqual([upper]);
  });

  it('is one far below, where the line to him is clear', () => {
    const ledge = slab(0, 8, -6, 6, 0);
    const shot = shoot(
      [bow(1), { x: -5, y: -4 }],
      { x: -5, y: 0, z: 0 },
      { boxes: [ledge, LOWER] },
    );

    expect(shot.slope).toBeCloseTo(towards(MIDDLE - 4, 6), 9);
    expect(shot.hit).toEqual([1]);
  });

  // The wall hides the one that is nearer to the aim.
  it('is of those that are left the nearest to the aim', () => {
    const wall = block(2.8, 3.2, -3, -0.3);
    const cast = [bow(6), { x: 0, z: -1.5 }, { x: 0, z: 1, stats: SMALL }];

    const shot = shoot(cast, { x: 0, y: 0, z: -1 }, { boxes: [FLAT, wall] });

    expect(shot.noticed).toEqual([true, true]);
    expect(shot.slope).toBeCloseTo(towards(0.6, Math.sqrt(37)), 9);
  });

  it('is nobody behind a wall: the shot flies level', () => {
    const wall = block(2.8, 3.2, -3, 3);

    const shot = shoot([bow(5), HIM], { x: 0, y: 0, z: 0 }, { boxes: [FLAT, wall] });

    expect(shot.noticed).toEqual([true]);
    expect(shot.slope).toBe(0);
  });

  it.each<[RoomDoorway['door'], number]>([
    ['shut', 0],
    ['none', towards(MIDDLE, 4)],
  ])('behind a doorway, where the door is %s', (door, slope) => {
    const walls = [block(-0.15, 0.15, -6, -1), block(-0.15, 0.15, 1, 6)];
    const doorway: RoomDoorway = {
      centre: { x: 0, y: 1.5, z: 0 },
      size: { x: 0.3, y: 3, z: 2 },
      between: [0, 1],
      door,
    };

    const shot = shoot(
      [bow(3), { x: -1 }],
      { x: -1, y: 0, z: 0 },
      {
        boxes: [FLAT, ...walls],
        doorways: [doorway],
      },
    );

    expect(shot.noticed).toEqual([true]);
    expect(shot.slope).toBeCloseTo(slope, 9);
  });

  // The line goes from his eyes to the middle of the other, whatever else of him shows.
  it.each([
    ['his middle is hidden, though his head shows', 1, 0],
    ['a line between their middles is stopped, but not one from the eyes', 4.2, towards(MIDDLE, 5)],
  ])('behind a wall as low as a tomb, where %s', (_, at, slope) => {
    const low = block(at - 0.1, at + 0.1, -3, 3, 1);

    const shot = shoot([bow(5), HIM], { x: 0, y: 0, z: 0 }, { boxes: [FLAT, low] });

    expect(shot.noticed).toEqual([true]);
    expect(shot.slope).toBeCloseTo(slope, 9);
  });
});
