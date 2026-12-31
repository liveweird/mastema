import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS } from '../src/content';
import { createDuel } from '../src/duel';
import { createSlowAim, isReady } from '../src/feel/slow-aim';
import { createUpdate } from '../src/loop';
import { boxesOf } from '../src/world/pieces';
import { withExit } from './rooms';

const FRAME = 1 / 60;
const NUMBERS = { speed: 0.25, most: 1.5, refill: 3, ease: 0.1 };
const newAim = () => createSlowAim(() => NUMBERS);

/** What the game gets of this many seconds of the clock, frame by frame. */
function over(aim: ReturnType<typeof newAim>, seconds: number, aiming: boolean): number {
  let sum = 0;
  for (let i = 0; i < Math.round(seconds / FRAME); i++)
    sum += aim.pass(FRAME, aiming ? 'cleave' : null, true);
  return sum;
}

describe('slowed time', () => {
  it('lets all time through while nobody aims', () => {
    expect(over(newAim(), 1, false)).toBeCloseTo(1, 9);
  });

  it('runs at its speed once it has eased in, and hardly slows a tap', () => {
    const aim = newAim();

    expect(aim.pass(FRAME, 'cleave', true)).toBeGreaterThan(0.8 * FRAME);
    over(aim, 0.2, true);
    expect(aim.pass(FRAME, 'cleave', true)).toBeCloseTo(0.25 * FRAME, 9);
  });

  it('is back at full speed soon after the attack is let go', () => {
    const aim = newAim();
    over(aim, 0.5, true);
    over(aim, 0.1, false);

    expect(aim.pass(FRAME, null, true)).toBeCloseTo(FRAME, 9);
  });

  it('runs out, and holding on brings none of it back', () => {
    const aim = newAim();
    over(aim, 1.7, true);

    for (let i = 0; i < 600; i++) expect(aim.pass(FRAME, 'cleave', true)).toBeCloseTo(FRAME, 9);
  });

  it('comes back as time goes by without it', () => {
    const aim = newAim();
    over(aim, 1.7, true);
    over(aim, 1, false);

    // A third of the refill gives a third of 1.5 s.
    over(aim, 0.4, true);
    expect(aim.pass(FRAME, 'cleave', true)).toBeCloseTo(0.25 * FRAME, 9);
    over(aim, 0.3, true);
    expect(aim.pass(FRAME, 'cleave', true)).toBeCloseTo(FRAME, 9);
  });

  it('is not given back by a stagger while the key is held on', () => {
    const aim = newAim();
    over(aim, 5, true);
    for (let i = 0; i < 30; i++) aim.pass(FRAME, 'cleave', false);

    expect(over(aim, 1, true)).toBeCloseTo(1, 9);
  });

  it('comes with a new press, also of another key while the first is held', () => {
    const aim = newAim();
    over(aim, 5, true);
    for (let i = 0; i < 12; i++) aim.pass(FRAME, 'overhead-smash', true);

    expect(aim.pass(FRAME, 'overhead-smash', true)).toBeCloseTo(0.25 * FRAME, 9);
  });

  it('is not for one who could not strike', () => {
    expect(newAim().pass(FRAME, 'cleave', false)).toBe(FRAME);
  });

  it('is whole again after a restart', () => {
    const aim = newAim();
    over(aim, 1.7, true);
    aim.clear();
    over(aim, 1.2, true);

    expect(aim.pass(FRAME, 'cleave', true)).toBeCloseTo(0.25 * FRAME, 9);
  });

  it.each([0, -1, Number.NaN])('takes a frame of %s seconds as no time at all', (seconds) => {
    expect(newAim().pass(seconds, 'cleave', true)).toBe(0);
  });

  it('makes the loop run fewer ticks, and draws between them', () => {
    const aim = newAim();
    let ticks = 0;
    const parts: number[] = [];
    const update = createUpdate(
      () => {
        ticks += 1;
      },
      (part) => parts.push(part),
      undefined,
      (seconds) => aim.pass(seconds, 'cleave', true),
    );
    for (let i = 0; i < 60; i++) update(FRAME);

    // A quarter of 60, and what the easing let through.
    expect(ticks).toBeGreaterThanOrEqual(15);
    expect(ticks).toBeLessThanOrEqual(20);
    expect(new Set(parts.slice(-4).map((part) => part.toFixed(2))).size).toBe(4);
  });
});

describe('whether he could strike at once', () => {
  it('is so while he is free, and not in a run that he has left', () => {
    const room = withExit(entry(ROOMS, 'practice'));
    const duel = createDuel({
      room,
      seed: 1,
      world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)),
    });
    duel.tick();
    expect(isReady(duel, 0, 'cleave')).toBe(true);

    duel.play([{ kind: 'interact', character: 0 }]);
    for (let tick = 0; tick < 121; tick++) duel.tick();

    expect(duel.ending?.escaped).toBe(true);
    expect(isReady(duel, 0, 'cleave')).toBe(false);
  });
});
