import { describe, expect, it } from 'vitest';

import type { Deeds, FightRecord } from './difficulty/batch';
import { classLineOf, lineOf, reportOn } from './difficulty/report';

const deeds = (
  character: string,
  parry: number,
  skills: Deeds['skills'],
  healthLeft: number,
): Deeds => ({
  character,
  verbs: { block: 0, parry, dodge: 0, feint: 0 },
  skills,
  healthLeft,
  shots: {},
  quivers: {},
  ambushes: 0,
  lastHarm: null,
  took: 0,
  fled: 0,
  landed: 0,
  opened: 0,
  moments: { guardBroken: 0, hitFromBehind: 0, searched: 0 },
});

/** A fight of so many seconds after 2 s of looking for each other. */
const fight = (
  winner: FightRecord['winner'],
  seconds: number,
  cleave: Deeds['skills'][string],
  parry = 0,
): FightRecord => ({
  seed: 1,
  winner,
  timedOut: winner === null,
  ticks: (seconds + 2) * 60,
  metAt: 120,
  deeds: [
    deeds(
      'warrior',
      parry,
      { cleave, smash: { uses: 1, hits: 1, damage: 30 } },
      winner === 'adventurers' ? 40 : 0,
    ),
  ],
});

const records = [
  fight('adventurers', 10, { uses: 4, hits: 2, damage: 40 }, 3),
  fight('adventurers', 20, { uses: 2, hits: 1, damage: 20 }),
  fight('greenskins', 41, { uses: 0, hits: 0, damage: 0 }),
  fight(null, 88, { uses: 2, hits: 1, damage: 20 }),
];

describe('the report on a batch', () => {
  it('counts as won only what that side won', () => {
    expect(reportOn('duel', 'adventurers', records)).toMatchObject({
      fights: 4,
      won: 2,
      rate: 50,
      margin: 49,
      timedOut: 1,
      under15s: 0.25,
      over40s: 0.5,
    });
  });

  it('gives each verb and each skill of a fighter', () => {
    const [warrior] = reportOn('duel', 'adventurers', records).sides;

    expect(warrior?.verbs.parry).toEqual({ perFight: 0.75, fights: 1 });
    // 80 health of the 200 that he took in all.
    expect(warrior?.skills['cleave']).toEqual({
      perFight: 2,
      fights: 3,
      hits: 0.5,
      damage: 20,
      ofDamage: 0.4,
    });
    // Only over the fights he survived.
    expect(warrior?.healthLeft.tenth).toBe(40);
  });

  it('is one line for a pull request', () => {
    const report = { ...reportOn('duel', 'adventurers', records), fights: 2000, won: 1704 };

    expect(lineOf({ ...report, rate: 85.2, margin: 1.6, timedOut: 9 }, 143.4)).toBe(
      'duel: 1,704 of 2,000 won, 85.2 % ±1.6, 9 timed out, 143 s',
    );
  });

  it('says so of a rate that cannot fail the run', () => {
    const report = reportOn('two-goblins', 'adventurers', records);

    expect(lineOf(report, 2.4, true)).toBe(
      'two-goblins: 2 of 4 won, 50.0 % ±49.0, 1 timed out, 2 s (watched)',
    );
  });
});

describe('the line of a class', () => {
  /** A fight in which the Rogue died to a lunge, or lived, and whose opening came off or not. */
  const of = (cameOff: boolean | undefined, lastHarm: string, healthLeft: number): FightRecord => ({
    seed: 1,
    winner: healthLeft > 0 ? 'adventurers' : 'greenskins',
    timedOut: false,
    ticks: 600,
    metAt: 0,
    ...(cameOff !== undefined && { cameOff }),
    deeds: [
      {
        ...deeds('rogue', 0, { backstab: { uses: 2, hits: 1, damage: 60 } }, healthLeft),
        ambushes: 1,
        lastHarm,
      },
    ],
  });
  const line = (records: readonly FightRecord[]) =>
    classLineOf(reportOn('rogue-one-goblin', 'adventurers', records), records, 3, true);

  it('adds the openings that came off, what his skills did, how he died and how long', () => {
    const records = [
      of(true, 'goblin-stab', 40),
      of(false, 'goblin-lunge', 0),
      of(true, 'goblin-lunge', 0),
      of(false, 'bleeding', 0),
    ];

    expect(line(records)).toBe(
      'rogue-one-goblin: 1 of 4 won, 25.0 % ±42.4, 0 timed out, 3 s (watched); ' +
        'opening came off 50.0 %; a fight: backstab 2.00 uses 1.00 hits 60.0 damage, ' +
        '1.00 ambushes; died by goblin-lunge 67 %, bleeding 33 %; fights 10 s (10 to 10)',
    );
  });

  it('says nothing of an opening where none was tried, nor of a death where he lived', () => {
    expect(line([of(undefined, 'goblin-stab', 40)])).toBe(
      'rogue-one-goblin: 1 of 1 won, 100.0 % ±0.0, 0 timed out, 3 s (watched); ' +
        'a fight: backstab 2.00 uses 1.00 hits 60.0 damage, 1.00 ambushes; fights 10 s (10 to 10)',
    );
  });

  it('adds of each shot what hit, what a guard met and what missed, and what is in the quivers', () => {
    const hunts = (left: number, ranDry: boolean): FightRecord => ({
      seed: 1,
      winner: 'adventurers',
      timedOut: false,
      ticks: 600,
      metAt: 0,
      deeds: [
        {
          ...deeds('hunter', 0, { 'quick-shot': { uses: 4, hits: 2, damage: 32 } }, 40),
          shots: {
            'quick-shot': { loosed: 4, blocked: 1 },
            'aimed-shot': { loosed: 0, blocked: 0 },
          },
          quivers: { arrow: { left, ranDry }, bolt: { left: 10, ranDry: false } },
        },
      ],
    });

    expect(line([hunts(16, false), hunts(0, true)])).toContain(
      '0.00 ambushes; shots: quick-shot 50 % hit, 25 % blocked, 25 % missed; ' +
        'left at the end: arrow 8.0 (dry in 50.0 %), bolt 10.0 (dry in 0.0 %); fights 10 s',
    );
  });
});
