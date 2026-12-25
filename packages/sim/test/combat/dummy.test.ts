// The training dummy.
import { describe, expect, it } from 'vitest';

import { step } from '../../src';
import { dummyCommand } from '../../src/brain/dummy';
import {
  fight,
  GOBLIN,
  GOBLIN_SKILLS,
  health,
  ofKind,
  placed,
  run,
  STAB,
  use,
  WARRIOR,
} from './fixtures';

const room = (everySeconds = 2, control: 'brain' | 'player' = 'brain') =>
  fight([
    placed({ x: 1, facing: 180, stats: { ...WARRIOR, health: 999 } }),
    placed({ stats: GOBLIN, x: -1, facing: 0, control, everySeconds }),
  ]);

describe('the training dummy', () => {
  it('uses its skills in turn, every so often, and never walks or turns', () => {
    const sim = room();

    const events = run(sim, 600);

    expect(ofKind(events, 'skillStarted').map(({ tick, skill }) => [tick, skill])).toEqual([
      [120, 'goblin-stab'],
      [240, 'goblin-lunge'],
      [360, 'goblin-stab'],
      [480, 'goblin-lunge'],
      [600, 'goblin-stab'],
    ]);
    // Only the leap of its lunge moved it, as far as the body before it.
    expect(sim.characters[1]?.position.x).toBeCloseTo(1 - 0.71, 9);
    expect(sim.characters[1]?.intent.move).toEqual({ x: 0, z: 0 });
    expect(sim.characters[1]?.facing).toEqual({ x: 1, z: 0 });
    // It hits the one who stands before it.
    expect(health(sim)).toBe(999 - 2 * (12 + 22));
  });

  it('passes over a skill that harms nobody', () => {
    const shout = { ...STAB, id: 'goblin-shout', harm: 'none' as const };
    const skills = [shout, ...GOBLIN_SKILLS, shout];

    const used = [120, 240, 360].map((tick) => dummyCommand(tick, 120, 1, skills));

    expect(used).toMatchObject([
      { skill: 'goblin-stab' },
      { skill: 'goblin-lunge' },
      { skill: 'goblin-stab' },
    ]);
    expect(dummyCommand(120, 120, 1, [shout])).toBeNull();
  });

  it('gives no command when the caller drives it, nor once it is dead', () => {
    expect(run(room(2, 'player'), 600)).toEqual([]);

    const sim = room();
    (sim.characters[1] as { dead: boolean }).dead = true;
    expect(run(sim, 600)).toEqual([]);
  });

  it('is overruled by the caller', () => {
    const sim = room(1);
    for (let tick = 1; tick < 60; tick += 1) step(sim);

    step(sim, [use(1, GOBLIN_SKILLS[1] ?? STAB)]);

    expect(ofKind(sim.events, 'skillStarted')).toMatchObject([{ skill: 'goblin-lunge' }]);
  });

  it('with no skills gives no command', () => {
    expect(dummyCommand(120, 120, 0, [])).toBeNull();
  });
});
