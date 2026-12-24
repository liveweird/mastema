// A skill or a dodge that cannot start yet waits, one at a time, for up to 12 ticks.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { type Command, step } from '../../src';
import { RUNS } from '../fixtures';
import {
  BASH,
  CLEAVE,
  dodge,
  duel,
  fight,
  GOBLIN,
  guard,
  ofKind,
  placed,
  play,
  run,
  SMASH,
  STAB,
  use,
  WARRIOR,
} from './fixtures';

/** A Cleave asked for on tick 2 leaves the Warrior free on tick 59. */
const FREE = 59;

/** What is begun after a Cleave when these commands are given, by their ticks. */
function after(script: Readonly<Record<number, Command[]>>) {
  const sim = duel(9);
  const events = play(sim, 120, { ...script, 2: [use(0, CLEAVE), ...(script[2] ?? [])] });
  return events.flatMap((event) => {
    if (event.tick === 2) return [];
    if (event.kind === 'skillStarted') return [`${event.skill} ${String(event.tick)}`];
    if (event.kind === 'dodged') return [`dodge ${String(event.tick)}`];
    return event.kind === 'refused' ? [`refused ${event.reason} ${String(event.tick)}`] : [];
  });
}

describe('a request made while busy', () => {
  it('a command up to 12 ticks early starts on the first free tick, and an older one is dropped', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: -5, max: 40 }), fc.boolean(), (early, dodges) => {
        const asked = FREE - early;

        const begun = after({ [asked]: [dodges ? dodge(0) : use(0, SMASH)] });

        const what = dodges ? 'dodge' : 'overhead-smash';
        expect(begun).toEqual(early <= 12 ? [`${what} ${String(Math.max(FREE, asked))}`] : []);
      }),
      { ...RUNS, numRuns: 200 },
    );
  });

  it.each<[number, string[]]>([
    [12, [`overhead-smash ${String(FREE)}`]],
    [13, []],
  ])('made %s ticks early begins %s', (early, begun) => {
    expect(after({ [FREE - early]: [use(0, SMASH)] })).toEqual(begun);
  });

  it('is replaced by a newer one', () => {
    expect(after({ 50: [use(0, SMASH)], 55: [dodge(0)] })).toEqual([`dodge ${String(FREE)}`]);
    expect(after({ 50: [dodge(0)], 55: [use(0, SMASH)] })).toEqual([
      `overhead-smash ${String(FREE)}`,
    ]);
    // The newer one waits from its own tick.
    expect(after({ 40: [use(0, SMASH)], 58: [use(0, CLEAVE)] })).toEqual([
      `cleave ${String(FREE)}`,
    ]);
  });

  it('meets its refusal when it could have started, and not before', () => {
    expect(after({ 50: [use(0, STAB)] })).toEqual([`refused unknown ${String(FREE)}`]);
  });

  it('is told of too little energy for a dodge when it could have started', () => {
    const sim = duel(9, { stats: { ...WARRIOR, energy: 30 } });

    const events = play(sim, 70, { 2: [use(0, CLEAVE)], 50: [dodge(0)] });

    expect(ofKind(events, 'refused')).toEqual([
      expect.objectContaining({ skill: null, reason: 'energy', tick: FREE }),
    ]);
    expect(sim.characters[0]?.intent.request).toBe('none');
  });

  it('is refused when what it was for has gone', () => {
    const sim = fight([placed({}), placed({ stats: { ...GOBLIN, health: 1 }, x: 1.5 })]);
    step(sim);

    // The bash is asked for while the Cleave that kills its target is still being swung.
    const events = play(sim, 70, { 2: [use(0, CLEAVE)], 50: [use(0, BASH)] });

    expect(ofKind(events, 'died')).toHaveLength(1);
    expect(ofKind(events, 'refused')).toEqual([
      expect.objectContaining({ skill: 'shield-bash', reason: 'target', tick: FREE }),
    ]);
  });

  it('is not tried again once it has been refused', () => {
    const sim = duel(9, { stats: { ...WARRIOR, energy: 20 } });
    const events = play(sim, 200, { 2: [use(0, CLEAVE)], 50: [use(0, SMASH)] });

    expect(ofKind(events, 'refused')).toHaveLength(1);
    expect(ofKind(events, 'skillStarted')).toHaveLength(1);
  });

  it('starts from a stagger when it is over, and on that tick escapes a blow', () => {
    // Two goblins: the second's blow falls on the tick on which the first one's stagger ends.
    const sim = fight([
      placed({}),
      placed({ stats: GOBLIN, x: 1.5, facing: 180 }),
      placed({ stats: GOBLIN, x: -1.5 }),
    ]);
    step(sim);

    const events = play(sim, 45, { 2: [use(1, STAB)], 15: [use(2, STAB)], 39: [dodge(0)] });

    expect(ofKind(events, 'hit').map(({ tick, by }) => [tick, by])).toEqual([[26, 1]]);
    expect(ofKind(events, 'dodged').map(({ tick }) => tick)).toEqual([39]);
  });

  it('waits through a feint', () => {
    const sim = duel(9);

    const events = play(sim, 40, { 2: [use(0, CLEAVE)], 8: [use(0, SMASH)], 9: [guard(0)] });

    expect(ofKind(events, 'skillStarted').map(({ skill, tick }) => [skill, tick])).toEqual([
      ['cleave', 2],
      ['overhead-smash', 18],
    ]);
  });

  it('is never begun, nor refused, by one who has died', () => {
    const sim = duel(1.5, { stats: { ...WARRIOR, health: 1 } });
    // The stab kills on tick 26, a tick after the dodge is asked for.
    play(sim, 26, { 2: [use(1, STAB)], 3: [use(0, CLEAVE)], 25: [dodge(0)] });
    expect(sim.characters[0]?.dead).toBe(true);

    const events = [...run(sim, 40), ...run(sim, 40, dodge(0))];

    expect(events.filter(({ kind }) => kind === 'dodged' || kind === 'refused')).toEqual([]);
  });
});
