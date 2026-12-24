// What the picture reads of a fighter on every frame, written into what it hands in.
import { describe, expect, it } from 'vitest';

import { attackOf, cooldownOf, refusalOf, step, vitalsOf } from '../../src';
import { aim, BASH, CLEAVE, duel, fighter, run, SMASH, STAB, use } from './fixtures';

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
