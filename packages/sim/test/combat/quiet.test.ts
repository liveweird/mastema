// A quiet skill: its windup and its active part are not loud, and a blow of it that gets through is
// no noise of its striker. The one hit cries if he lives, and a blow of it makes nothing of the dead.
// A blow that meets a guard is steel on steel, and heard as any other.
import type { Character, Skill } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { awareness, type Command, type Sim, step } from '../../src';
import { archer, range, SHOT } from '../projectiles/fixtures';
import {
  aim,
  CLEAVE,
  fight,
  GOBLIN,
  guard,
  ofKind,
  type Placed,
  placed,
  RULES,
  use,
  WARRIOR,
  WHIRL,
} from './fixtures';

const QUIET: Skill = { ...CLEAVE, id: 'quiet-cleave', name: 'Quiet Cleave', quiet: true };

const LOUD = RULES.senses.noise.fighting;

/** A Cleave that is asked for on tick 2 lands on tick 29, and its recovery begins on tick 35. */
const LANDS = 29;
/** The ticks of the windup and the active part of that Cleave. */
const STRIKING = Array.from({ length: 33 }, (_, index) => 2 + index);

const NO_SIGHT = { cone: 0, lit: 0, dark: 0, around: 0, flame: 0, readsLate: 0 };

/** It sees nothing at all: what it knows, it knows by its ears. */
const listener = (stats: Character = GOBLIN): Character => ({
  ...stats,
  sight: NO_SIGHT,
  hearing: 1,
});

/** One that nothing but a hit tells anything, with health to spare. */
const numb = (health = 999): Character => ({ ...GOBLIN, sight: NO_SIGHT, hearing: 0, health });

interface Tick {
  readonly tick: number;
  readonly commands: readonly Command[];
}

/** Steps to the tick `until` and gives, for each character by id, its noises with their ticks. */
function noisy(sim: Sim, script: readonly Tick[], heardBy?: number, until = 80) {
  const made = sim.characters.map(() => [] as [number, number][]);
  const heard = new Set<number>();
  const kinds = new Set<string>();
  while (sim.tick < until) {
    step(
      sim,
      script.flatMap(({ tick, commands }) => (tick === sim.tick + 1 ? commands : [])),
    );
    for (const { kind } of sim.events) kinds.add(kind);
    for (const { id, noise } of sim.characters) if (noise > 0) made[id]?.push([sim.tick, noise]);
    if (heardBy === undefined) continue;
    for (const { id } of sim.characters) {
      if (id !== heardBy && awareness(sim, heardBy, id).heard) heard.add(id);
    }
  }
  return { made, heard: [...heard].sort(), kinds };
}

const ticksOf = (noises: readonly (readonly [number, number])[] | undefined) =>
  (noises ?? []).map(([tick]) => tick);

/**
 * A Warrior strikes a goblin ahead of him, and another goblin 5 m to his side listens. Gives the
 * noises of all three and whom the third heard.
 */
function strike(skill: Skill, struck: Placed, script: readonly Tick[] = []) {
  const sim = fight([
    placed({ skills: [skill] }),
    placed({ stats: numb(), x: 1.2, facing: 180, ...struck }),
    placed({ stats: listener(), z: 5 }),
  ]);
  step(sim);
  const asked = { tick: 2, commands: [use(0, skill)] };
  return { ...noisy(sim, [asked, ...script], 2), sim };
}

describe('a quiet blow that kills', () => {
  const frail = { stats: numb(10) };

  it('is heard by nobody 5 m off', () => {
    const { made, heard, sim } = strike(QUIET, frail);

    expect(sim.characters[1]?.dead).toBe(true);
    expect(made).toEqual([[], [], []]);
    expect(heard).toEqual([]);
    expect([awareness(sim, 2, 0).stage, awareness(sim, 2, 1).stage]).toEqual([
      'unaware',
      'unaware',
    ]);
  });

  it('is heard without `quiet`, and as loud as ever', () => {
    const { made, heard, sim } = strike(CLEAVE, frail);

    expect(sim.characters[1]?.dead).toBe(true);
    expect(ticksOf(made[0])).toEqual(STRIKING);
    expect(made[1]).toEqual([[LANDS, LOUD]]);
    // The dead are not heard, so it is the striker.
    expect(heard).toEqual([0]);
  });
});

describe('a quiet blow that does not kill', () => {
  it('leaves the one hit heard and the striker not', () => {
    const { made, heard } = strike(QUIET, {});

    expect(made).toEqual([[], [[LANDS, LOUD]], []]);
    expect(heard).toEqual([1]);
  });

  it('is heard of both without `quiet`', () => {
    const { heard } = strike(CLEAVE, {});

    expect(heard).toEqual([0, 1]);
  });

  it('and with a channel is never heard of its user, but of each that it hits', () => {
    const { made } = strike({ ...WHIRL, quiet: true }, {});

    expect(made[0]).toEqual([]);
    // Each of the four times that it works, from the end of the windup on tick 32.
    expect(made[1]).toEqual([
      [56, LOUD],
      [80, LOUD],
    ]);
  });
});

describe('a quiet blow that meets a guard', () => {
  const guarding = (ticks: number, stats = numb()) =>
    [{ stats }, [{ tick: ticks, commands: [guard(1)] }]] as const;

  it.each([
    ['is blocked', 'blocked', guarding(2)],
    ['is parried', 'parried', guarding(LANDS - 3)],
    ['breaks the guard', 'guardBroken', guarding(2, { ...numb(), energy: 5 })],
  ] as const)('%s: steel on steel, so both are heard', (_what, kind, [struck, script]) => {
    const { made, heard, kinds, sim } = strike(QUIET, struck, script);

    expect(kinds).toContain(kind);
    expect(kinds).not.toContain('hit');
    expect(sim.characters[1]?.dead).toBe(false);
    // The windup was quiet: the first noise is the meeting.
    expect(made).toEqual([[[LANDS, LOUD]], [[LANDS, LOUD]], []]);
    expect(heard).toEqual([0, 1]);
  });
});

describe('a quiet arrow', () => {
  const SILENT: Skill = { ...SHOT, id: 'quiet-shot', harm: 'pierce', quiet: true };
  const BOW: Skill = { ...SILENT, id: 'loud-shot', quiet: false };

  /**
   * A shot from 10 m at a numb Warrior, which arrives on tick 82: what became of it, and the noises
   * of the Warrior and of the archer.
   */
  function shot(skill: Skill, health: number, guards = false) {
    const stats = { ...WARRIOR, sight: NO_SIGHT, hearing: 0, health };
    const sim = range([{ stats }, archer(10, 0, { skills: [skill] })]);
    const asked = [aim(1, 0, 0), use(1, skill), ...(guards ? [guard(0)] : [])];
    const { made, kinds } = noisy(sim, [{ tick: 2, commands: asked }], undefined, 100);
    const met = ['hit', 'blocked', 'died'].filter((kind) => kinds.has(kind));
    return { met, noises: made.map((noises) => noises.map(([, noise]) => noise)) };
  }

  it('that kills is no noise of anyone', () => {
    expect(shot(SILENT, 5)).toEqual({ met: ['hit', 'died'], noises: [[], []] });
  });

  it('that does not kill, or meets a guard, is heard where it strikes', () => {
    expect(shot(SILENT, 100)).toEqual({ met: ['hit'], noises: [[LOUD], []] });
    expect(shot(SILENT, 100, true)).toEqual({ met: ['blocked'], noises: [[LOUD], []] });
  });

  it('of a skill that is not quiet is heard where it kills, and in its draw', () => {
    const {
      met,
      noises: [struck, draw],
    } = shot(BOW, 5);

    expect(met).toEqual(['hit', 'died']);
    expect(struck).toEqual([LOUD]);
    expect(draw?.length).toBeGreaterThan(50);
  });
});

describe('two blows on one tick', () => {
  const LOUDLY: Skill = { ...CLEAVE, id: 'loud-cleave' };

  /**
   * Two Warriors, one behind a numb goblin and one ahead of it, listed this way, both strike it on
   * the same tick. Gives the noise of the goblin, of the one behind and of the one ahead then, and
   * whether it died.
   */
  function both(listed: readonly number[], health: number, skills: readonly [Skill, Skill]) {
    const cast = [
      { skills: [skills[0]], x: -1.2 },
      { skills: [skills[1]], x: 1.2, facing: 180 },
    ];
    const sim = fight([
      placed({ stats: numb(health) }),
      ...listed.map((who) => placed(cast[who] ?? {})),
    ]);
    const idOf = (who: number) => listed.indexOf(who) + 1;
    step(sim);
    const asked = [use(idOf(0), skills[0]), use(idOf(1), skills[1])];
    while (sim.tick < LANDS) step(sim, sim.tick === 1 ? asked : []);
    expect(ofKind(sim.events, 'hit')).toHaveLength(2);
    const noise = (id: number) => sim.characters[id]?.noise;
    return [noise(0), noise(idOf(0)), noise(idOf(1)), sim.characters[0]?.dead];
  }

  // Behind, a Cleave takes 30, and it is dealt first. Ahead, it takes 20.
  it.each<[string, number, [Skill, Skill], [number, number, number, boolean]]>([
    ['a quiet one and a loud one, and it lives', 999, [QUIET, LOUDLY], [LOUD, 0, LOUD, false]],
    ['the loud one takes the last health', 40, [QUIET, LOUDLY], [LOUD, 0, LOUD, true]],
    ['the quiet one takes the last health', 40, [LOUDLY, QUIET], [LOUD, LOUD, 0, true]],
    ['the quiet one takes all, the loud one nothing', 25, [QUIET, LOUDLY], [LOUD, 0, LOUD, true]],
    ['two quiet ones, and it lives', 999, [QUIET, QUIET], [LOUD, 0, 0, false]],
    ['two quiet ones that kill it only together', 40, [QUIET, QUIET], [0, 0, 0, true]],
    ['two quiet ones, of which the first is enough', 25, [QUIET, QUIET], [0, 0, 0, true]],
  ])('%s, listed both ways round', (_what, health, skills, due) => {
    // Two skills of one character each, so the same id twice does no harm.
    expect(both([0, 1], health, skills)).toEqual(due);
    expect(both([1, 0], health, skills)).toEqual(due);
  });
});
