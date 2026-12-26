// A blow and a height (decision 19 of docs/milestones/m4.md): it lands only on one whose feet are
// within the blow height of its striker's, up or down. An arrow flies where it flies.
import type { Skill } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  attackOf,
  type CharacterSpawn,
  createSim,
  describeEffects,
  type Sim,
  step,
} from '../../src';
import { WITH_EFFECTS } from '../effects/fixtures';
import { FakeWorld } from '../../src/testing/fake-world';
import { archer, range, SHOT } from '../projectiles/fixtures';
import { stair } from '../walks';
import {
  aim,
  CLEAVE,
  GOBLIN,
  move,
  ofKind,
  type Placed,
  placed,
  play,
  RULES,
  run,
  SMASH,
  STAB,
  use,
  WARRIOR,
  WHIRL,
} from './fixtures';

const STURDY = { ...GOBLIN, health: 10_000 };
const HARDY = { ...WARRIOR, health: 10_000 };

/** How high its feet are. */
type High = Placed & { readonly y?: number };

function at({ y = 0, ...rest }: High): CharacterSpawn {
  const spawn = placed(rest);
  return { ...spawn, position: { ...spawn.position, y } };
}

/** In a world of nothing, everyone stays at the height where it was put. */
function sceneOf(characters: readonly High[], rules = RULES): Sim {
  const sim = createSim({
    seed: 1,
    world: new FakeWorld([]),
    lights: [],
    rules,
    characters: characters.map(at),
  });
  step(sim);
  return sim;
}

/**
 * Whether one at the height `from` hits one 1.2 m ahead of it at the height `to`, with the striker
 * listed first or last.
 */
function lands(from: number, to: number, skill: Skill, first = true, stats = STURDY): boolean {
  const striker: High = { stats: HARDY, skills: [skill], y: from };
  const struck: High = { stats, x: 1.2, facing: 180, y: to };
  const sim = sceneOf(first ? [striker, struck] : [struck, striker]);
  const events = run(sim, 90, aim(first ? 0 : 1, 1.2, 0), use(first ? 0 : 1, skill));
  return ofKind(events, 'hit').length > 0;
}

/** Both list orders, which must say the same. */
function blow(from: number, to: number, skill: Skill = CLEAVE, stats = STURDY): boolean {
  const first = lands(from, to, skill, true, stats);
  expect(lands(from, to, skill, false, stats)).toBe(first);
  return first;
}

describe('a blow and a height', () => {
  it('lands on one who stands 1 m higher and not on one 3 m higher, both ways round', () => {
    expect(blow(0, 1)).toBe(true);
    expect(blow(1, 0)).toBe(true);
    expect(blow(0, 3)).toBe(false);
    expect(blow(3, 0)).toBe(false);
  });

  it('reaches as far up and down as the blow height says, from any floor', () => {
    const { blowHeight } = RULES.combat;
    for (const floor of [-2, 0, 3]) {
      expect(blow(floor, floor + blowHeight)).toBe(true);
      expect(blow(floor + blowHeight, floor)).toBe(true);
      expect(blow(floor, floor + blowHeight + 0.001)).toBe(false);
      expect(blow(floor + blowHeight + 0.001, floor)).toBe(false);
    }
  });

  it.each([0, -2])(
    'reaches as high as nine treads of a stair from %s m, and not as ten',
    (foot) => {
      // Nine treads are 1.125 m, ten are 1.25 m.
      for (let treads = 0; treads <= 24; treads += 1) {
        const rise = treads * 0.125;
        expect([treads, blow(foot, foot + rise)]).toEqual([treads, treads <= 9]);
        expect([treads, blow(foot + rise, foot)]).toEqual([treads, treads <= 9]);
      }
    },
  );

  it('lies where it lands for a circle too', () => {
    expect(blow(0, 1, SMASH)).toBe(true);
    expect(blow(0, 3, SMASH)).toBe(false);
    expect(blow(3, 0, SMASH)).toBe(false);
  });

  it.each([
    ['cone', CLEAVE],
    ['circle', SMASH],
  ])('holds for a reckless %s, for foe and ally alike', (_, skill) => {
    const reckless: Skill = { ...skill, reckless: true };
    for (const stats of [STURDY, HARDY]) {
      expect(blow(0, 1, reckless, stats)).toBe(true);
      expect(blow(0, 3, reckless, stats)).toBe(false);
      expect(blow(3, 0, reckless, stats)).toBe(false);
    }
  });

  it('holds for a channelled skill each time that it works', () => {
    expect(blow(0, 1, WHIRL)).toBe(true);
    expect(blow(3, 0, WHIRL)).toBe(false);
  });

  it('is shaped as before, and says to the picture at which height it lies', () => {
    const sim = sceneOf([
      { stats: HARDY, y: 3 },
      { stats: STURDY, x: 1.2, facing: 180 },
    ]);
    run(sim, 2, use(0, CLEAVE));
    expect(attackOf(sim, 0)?.area).toMatchObject({ y: 3, radius: 2.2, arc: 100 });
  });

  it('keeps to the height at which a circle was laid, while its striker climbs', () => {
    // A circle that is delayed is laid on the first tick. One who walks on in its windup takes its
    // feet up the stair, and the circle stays where it was drawn.
    const slow = { ...SMASH, walkShare: 1, windup: 1, aim: { ...SMASH.aim, range: 4 } } as Skill;
    const sim = createSim({
      seed: 1,
      world: new FakeWorld(stair(24, 0.125, 0.3)),
      lights: [],
      rules: RULES,
      characters: [at({ stats: HARDY, skills: [slow], x: -0.6 }), at({ stats: STURDY, x: -3 })],
    });
    step(sim);
    run(sim, 1, aim(0, 3, 0), move(0, 1, 0), use(0, slow));
    const laid = attackOf(sim, 0)?.area.y;
    run(sim, 30);
    expect(sim.characters[0]?.position.y).toBeGreaterThan(0);
    expect(attackOf(sim, 0)?.area.y).toBe(laid);
  });

  it('hits by the height at which its circle was laid, not by that of its striker’s feet', () => {
    const sim = sceneOf([
      { stats: HARDY, skills: [SMASH] },
      { stats: STURDY, x: 1.2, z: 0.4, facing: 180 },
      { stats: STURDY, x: 1.2, z: -0.4, facing: 180, y: 3 },
    ]);
    run(sim, 1, aim(0, 1.2, 0), use(0, SMASH));
    // Once the circle is laid its striker comes to stand 3 m higher. In a world of nothing he stays.
    (sim.characters[0]?.position as { y: number }).y = 3;

    const events = run(sim, 90);

    expect(ofKind(events, 'hit')).toMatchObject([{ character: 1 }]);
  });

  it('gives none of what it gives to one it does not reach', () => {
    const cuts = { ...STAB, gives: [{ effect: 'bleeding', on: 'hit' as const }] };
    const sim = sceneOf(
      [
        { stats: STURDY, skills: [cuts] },
        { stats: HARDY, x: 1.2, facing: 180, y: 3 },
      ],
      WITH_EFFECTS,
    );
    const events = run(sim, 90, use(0, cuts));
    expect(describeEffects(sim, 1)).toEqual([]);
    expect(ofKind(events, 'staggered')).toEqual([]);
  });
});

describe('an arrow is no blow', () => {
  it('hits one far below the archer', () => {
    const sim = range([{ stats: HARDY }, archer(4)]);
    // The archer stands 3 m up. In a world of nothing it stays there.
    const up = sim.characters[1]?.position as { y: number };
    up.y = 3;

    const events = play(sim, 130, { 2: [aim(1, 0, 0), use(1, SHOT)] });

    expect(ofKind(events, 'hit')).toMatchObject([{ character: 0, by: 1 }]);
  });
});
