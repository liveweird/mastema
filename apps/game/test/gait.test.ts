import type { Command, Pace } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { entry, LOOKS, ROOMS } from '../src/content';
import { createDuel, type Duel } from '../src/duel';
import { createGaits } from '../src/render/characters/gait';

const WARRIOR = 0;
const DUMMY = 1;
const room = entry(ROOMS, 'practice');
const looks = [entry(LOOKS, 'warrior'), entry(LOOKS, 'goblin-skirmisher')];
const { clips, scale } = entry(LOOKS, 'warrior');

const move = (x: number, z: number, pace: Pace = 'walk'): Command => ({
  kind: 'move',
  character: WARRIOR,
  x,
  z,
  pace,
});
const aim = (x: number, z: number): Command => ({ kind: 'aim', character: WARRIOR, x, z });

function newWalk(live: (id: number) => boolean = () => true) {
  const duel = createDuel({ room, seed: 1, world: new FakeWorld([]) });
  return { duel, gaitOf: createGaits(duel, looks, live) };
}

function run(duel: Duel, ticks: number, ...commands: Command[]): void {
  duel.play(commands);
  for (let tick = 0; tick < ticks; tick++) duel.tick();
}

const placeOf = (duel: Duel) => {
  const position = duel.sim.characters[WARRIOR]?.position;
  if (!position) throw new Error('There is no Warrior');
  return { ...position };
};

/** Looks far along +x and goes at an angle from there, in degrees towards his left. */
function goAt(degrees: number, pace?: Pace) {
  const walk = newWalk();
  run(walk.duel, 30, aim(1000, 0));
  const angle = (degrees * Math.PI) / 180;
  // Facing +x, his left is −z.
  run(walk.duel, 10, move(Math.cos(angle), -Math.sin(angle), pace));
  return walk;
}

describe('the legs of a character', () => {
  it('stand while it stands', () => {
    const { duel, gaitOf } = newWalk();
    run(duel, 10);

    expect(gaitOf(WARRIOR, 1).stride).toBeNull();
    expect(gaitOf(DUMMY, 1).stride).toBeNull();
  });

  // This is what keeps a foot on the floor from sliding.
  it('go through their clip by the distance covered', () => {
    const { duel, gaitOf } = goAt(0);
    const before = { ...gaitOf(WARRIOR, 1) };
    const from = placeOf(duel);
    run(duel, 7);
    const to = placeOf(duel);
    const after = gaitOf(WARRIOR, 1);

    const { seconds, metres } = clips.walk;
    const rounds = Math.hypot(to.x - from.x, to.z - from.z) / (metres * scale);
    expect(after.stride).toEqual(clips.walk);
    expect((after.time - before.time + seconds) % seconds).toBeCloseTo(rounds * seconds, 6);
  });

  it('are drawn between two ticks where the body is drawn', () => {
    const { duel, gaitOf } = goAt(0);
    const before = gaitOf(WARRIOR, 1).time;
    run(duel, 1);
    const [start, middle, end] = [0, 0.5, 1].map((part) => gaitOf(WARRIOR, part).time);

    expect(start).toBeCloseTo(before, 9);
    expect(middle).toBeCloseTo(((start ?? 0) + (end ?? 0)) / 2, 9);
  });

  it.each([
    [0, 'walk', 1],
    [60, 'left', 1],
    [-60, 'right', 1],
    [180, 'walk', -1],
    [-120, 'left', -1],
    [120, 'right', -1],
  ] as const)('take the clip for the way they go, at %s degrees', (degrees, name, direction) => {
    const { duel, gaitOf } = goAt(degrees);
    const { stride, time, twist } = gaitOf(WARRIOR, 1);
    expect(stride).toEqual(clips[name]);
    expect(Math.abs(twist)).toBeLessThan(0.5);

    run(duel, 1);
    const { seconds } = clips[name];
    const by = (gaitOf(WARRIOR, 1).time - time + seconds) % seconds;
    // One going backwards goes backwards through the clip.
    expect(direction === 1 ? by : seconds - by).toBeLessThan(seconds / 10);
  });

  it('turn the hips by what no clip goes to, and never far', () => {
    expect(goAt(20).gaitOf(WARRIOR, 1).twist).toBeCloseTo(20, 1);
    for (let degrees = -180; degrees < 180; degrees += 15) {
      for (const pace of ['sneak', 'walk', 'run'] as const) {
        const { twist } = goAt(degrees, pace).gaitOf(WARRIOR, 1);
        expect(Math.abs(twist)).toBeLessThanOrEqual(30.5);
      }
    }
  });

  // Circling behind a raised guard is the most common move of all.
  it('go sideways behind a raised guard with the clips for that, slowed', () => {
    for (const [degrees, name] of [
      [90, 'left'],
      [-90, 'right'],
    ] as const) {
      const { duel, gaitOf } = goAt(degrees);
      run(duel, 10, { kind: 'guard', character: WARRIOR, up: true });

      const { stride, twist } = gaitOf(WARRIOR, 1);
      expect(stride).toEqual(clips[name]);
      expect(Math.abs(twist)).toBeLessThanOrEqual(30.5);
    }
  });

  it.each([
    ['sneak', 'sneak'],
    ['walk', 'walk'],
    ['run', 'run'],
  ] as const)('%s with a clip for that speed', (pace, name) => {
    expect(goAt(0, pace).gaitOf(WARRIOR, 1).stride).toEqual(clips[name]);
  });

  it('stay as they were while he is not to be seen, and go on from there', () => {
    let seen = true;
    const { duel, gaitOf } = newWalk(() => seen);
    run(duel, 10, aim(-1000, 0), move(-1, 0));
    const { stride, time } = { ...gaitOf(WARRIOR, 1) };
    expect(time).toBeGreaterThan(0);
    seen = false;
    run(duel, 10);

    expect(gaitOf(WARRIOR, 1)).toMatchObject({ stride, time });
    seen = true;
    run(duel, 1);
    // One tick further, not the 10 that he walked unseen.
    const step = (3.3 / 60 / (clips.walk.metres * scale)) * clips.walk.seconds;
    expect(gaitOf(WARRIOR, 1).time).toBeCloseTo(time + step, 6);
  });

  it('forget the walk when the fight starts again', () => {
    const { duel, gaitOf } = goAt(0);
    duel.restart();

    expect(gaitOf(WARRIOR, 1).stride).toBeNull();
    run(duel, 1);
    expect(gaitOf(WARRIOR, 1).stride).toBeNull();
  });
});
