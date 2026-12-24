// What the picture reads of a fighter on every frame, written into what it hands in.
import { describe, expect, it } from 'vitest';

import { attackOf, cooldownOf, dodgeOf, guardOf, refusalOf, step, vitalsOf } from '../../src';
import { aim, BASH, CLEAVE, dodge, duel, fighter, guard, run, SMASH, STAB, use } from './fixtures';

describe('the vitals of a fighter', () => {
  it('are its health and energy, as combat keeps them', () => {
    const sim = duel(1.5);
    const out = { health: 0, energy: 0, elapsed: 0, left: 0 };

    run(sim, 30, use(0, CLEAVE));

    expect(vitalsOf(sim, 0, out)).toBe(out);
    expect(out).toMatchObject({ health: fighter(sim, 0).health, energy: fighter(sim, 0).energy });
    expect(vitalsOf(sim, 1).health).toBe(60 - 20);
    expect(out.energy).toBeLessThan(100);
  });

  it('count what it is doing from the tick it began, and how long it still lasts', () => {
    const sim = duel(1.5);
    expect(vitalsOf(sim, 0)).toMatchObject({ elapsed: 0, left: 0 });

    // A Cleave: 27 ticks of windup, 6 active and 24 of recovery.
    step(sim, [use(0, CLEAVE)]);
    expect(vitalsOf(sim, 0)).toMatchObject({ elapsed: 0, left: 57 });

    run(sim, 27);
    expect(vitalsOf(sim, 0)).toMatchObject({ elapsed: 27, left: 30 });
    // The goblin is staggered for the 15 ticks after the hit, which was this one.
    expect(vitalsOf(sim, 1)).toMatchObject({ elapsed: 0, left: 16 });

    run(sim, 30);
    expect(vitalsOf(sim, 0)).toMatchObject({ elapsed: 0, left: 0 });
  });

  it('say how many ticks a skill still cools down, as long as it is refused for it', () => {
    const sim = duel(1.5);
    expect(cooldownOf(sim, 0, 'shield-bash')).toBe(0);
    expect(cooldownOf(sim, 0, 'no such skill')).toBe(0);

    run(sim, 100, use(0, BASH), aim(0, 1.5, 0));

    // Committed on the 10th of those ticks, for 240.
    expect(cooldownOf(sim, 0, 'shield-bash')).toBe(240 - 90 - 1);
    expect(refusalOf(sim, 0, 'shield-bash')).toBe('cooldown');

    run(sim, 148);
    expect(cooldownOf(sim, 0, 'shield-bash')).toBe(1);
    expect(refusalOf(sim, 0, 'shield-bash')).toBe('cooldown');

    run(sim, 1);
    expect(cooldownOf(sim, 0, 'shield-bash')).toBe(0);
    expect(refusalOf(sim, 0, 'shield-bash')).not.toBe('cooldown');
  });
});

describe('an attack written into what is handed in', () => {
  it('fills the same objects again, and gives what a fresh one would', () => {
    const sim = duel(1.5);
    step(sim, [use(0, CLEAVE), aim(0, 1.5, 0), use(1, STAB)]);
    const out = attackOf(sim, 0);
    if (!out) throw new Error('There is no attack');
    const { area, ticks } = out;

    run(sim, 20);
    const again = attackOf(sim, 1, out);

    expect(again).toBe(out);
    expect(again?.area).toBe(area);
    expect(again?.ticks).toBe(ticks);
    expect(again).toEqual(attackOf(sim, 1));
  });

  it('copies an area that lies still, and leaves the fighter alone', () => {
    const sim = duel(1.5);
    step(sim, [use(0, CLEAVE)]);
    const out = attackOf(sim, 0);
    if (!out) throw new Error('There is no attack');
    run(sim, 60);

    step(sim, [use(0, SMASH), aim(0, 1, 1)]);
    attackOf(sim, 0, out);
    expect(out.area).toEqual(fighter(sim, 0).area);
    expect(out.area).toMatchObject({ kind: 'circle', x: 1, z: 1 });

    out.area.x = 99;
    expect(fighter(sim, 0).area?.x).toBe(1);
  });

  it('is null when the character does not attack, and the object is left as it was', () => {
    const sim = duel(1.5);
    step(sim, [use(0, CLEAVE)]);
    const out = attackOf(sim, 0);
    if (!out) throw new Error('There is no attack');
    const before = { ...out.area };

    expect(attackOf(sim, 1, out)).toBeNull();
    expect(out.area).toEqual(before);
  });
});

describe('why a dodge would be refused', () => {
  it('is for want of energy, as `step` itself finds', () => {
    const sim = duel(1.5);
    expect(refusalOf(sim, 0, null)).toBeNull();

    // Four dodges of 25 one after another spend all there is.
    for (let i = 0; i < 4; i++) run(sim, 30, dodge(0));

    expect(refusalOf(sim, 0, null)).toBe('energy');
    step(sim, [dodge(0)]);
    expect(sim.events).toContainEqual(
      expect.objectContaining({ kind: 'refused', skill: null, reason: 'energy' }),
    );
  });
});

describe('a guard and a dodge written into what is handed in', () => {
  it('fills the same object again for a guard, and gives what a fresh one would', () => {
    const sim = duel(1.5);
    run(sim, 3, guard(0));
    const out = guardOf(sim, 0);
    if (!out) throw new Error('There is no guard');

    run(sim, 20);

    expect(guardOf(sim, 0, out)).toBe(out);
    expect(out).toEqual(guardOf(sim, 0));
    expect(guardOf(sim, 1, out)).toBeNull();
  });

  it('fills the same objects again for a dodge', () => {
    const sim = duel(1.5);
    step(sim, [dodge(0)]);
    const out = dodgeOf(sim, 0);
    if (!out) throw new Error('There is no dodge');
    const { direction, ticks } = out;

    run(sim, 20);
    const again = dodgeOf(sim, 0, out);

    expect(again).toBe(out);
    expect(again?.direction).toBe(direction);
    expect(again?.ticks).toBe(ticks);
    expect(again).toEqual(dodgeOf(sim, 0));
    expect(dodgeOf(sim, 1, out)).toBeNull();
  });
});
