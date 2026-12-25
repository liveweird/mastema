// Who is listed first decides nothing about effects: two goblins that cut and poison one Warrior,
// who cuts both, played with the three listed every way round.
import type { Skill } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { describeCombat, describeEffects, type SimEvent, step } from '../../src';
import { between, RUNS } from '../fixtures';
import { aim, type Placed, use } from '../combat/fixtures';
import { CLEAVE, fight, GOBLIN, giving, numbersOf, STAB, tough, WARRIOR } from './fixtures';

const LISTINGS = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];

const BLADE: Skill = giving(
  CLEAVE,
  { effect: 'bleeding', on: 'hit' },
  { effect: 'head-wound', on: 'critical' },
);
const FANG: Skill = giving(
  STAB,
  { effect: 'bleeding', on: 'hit' },
  { effect: 'poison', on: 'hit' },
  { effect: 'leg-wound', on: 'critical' },
);

const scene = fc.record({
  health: fc.integer({ min: 6, max: 60 }),
  goblins: fc.tuple(fc.integer({ min: 6, max: 40 }), fc.integer({ min: 6, max: 40 })),
  degrees: fc.tuple(between(15, 40), between(15, 40)),
  facing: fc.constantFrom(0, 0, 180),
  starts: fc.tuple(fc.constantFrom(3, 5, 8), fc.constantFrom(5, 5, 9), fc.constantFrom(5, 5, 9)),
});

type Scene = typeof scene extends fc.Arbitrary<infer Drawn> ? Drawn : never;

function castOf({ health, goblins, degrees, facing }: Scene): Placed[] {
  return [
    { stats: tough(WARRIOR, { health }), skills: [BLADE], facing },
    ...[1, -1].map((side, index) => {
      const turned = side * (degrees[index] ?? 0);
      const way = (turned * Math.PI) / 180;
      return {
        stats: tough(GOBLIN, { health: goblins[index] ?? 1 }),
        skills: [FANG],
        x: 1.4 * Math.cos(way),
        z: 1.4 * Math.sin(way),
        facing: (turned + 540) % 360,
      };
    }),
  ];
}

/** An event with who it names, whoever is listed where. */
const told = (event: SimEvent, listed: readonly number[]): string =>
  JSON.stringify(
    Object.fromEntries(
      Object.entries(event).map(([key, value]) => [
        key,
        ['character', 'by', 'other'].includes(key) ? listed[value as number] : value,
      ]),
    ),
  );

/** Plays the scene with the three listed this way, and gives what each tick left. */
function watch(drawn: Scene, listed: readonly number[]) {
  const cast = castOf(drawn);
  const sim = fight(listed.map((who) => cast[who] ?? {}));
  const idOf = (who: number) => listed.indexOf(who);
  const seen: string[] = [];
  const kinds: SimEvent['kind'][] = [];
  for (let tick = 2; tick < 300; tick += 1) {
    step(
      sim,
      drawn.starts.flatMap((at, who) => {
        if (tick !== at && tick !== at + 90) return [];
        const id = idOf(who);
        return who === 0 ? [aim(id, 2, 0), use(id, BLADE)] : [use(id, FANG)];
      }),
    );
    const state = [0, 1, 2].map((who) => {
      const id = idOf(who);
      const { health, action } = describeCombat(sim, id);
      const effects = describeEffects(sim, id).map((active) => ({
        ...active,
        by: listed[active.by ?? -1],
      }));
      const { stats, dead } = numbersOf(sim, id);
      return { health, action, effects, stats, dead };
    });
    kinds.push(...sim.events.map((event) => event.kind));
    seen.push(JSON.stringify([state, sim.events.map((event) => told(event, listed)).sort()]));
  }
  return { seen, kinds };
}

describe('the order of the list', { timeout: 60_000 }, () => {
  it('decides nothing about effects, who gave them and who fell to them', async () => {
    const often = { hurt: 0, died: 0, afflicted: 0, together: 0 };
    await fc.assert(
      fc.property(scene, (drawn) => {
        const first = watch(drawn, LISTINGS[0] ?? []);
        for (const kind of first.kinds) {
          if (kind === 'hurt' || kind === 'died' || kind === 'afflicted') often[kind] += 1;
        }
        if (drawn.starts[1] === drawn.starts[2]) often.together += 1;
        for (const listed of LISTINGS.slice(1)) {
          const other = watch(drawn, listed);
          for (const [tick, line] of other.seen.entries()) {
            if (line !== first.seen[tick]) expect(line).toEqual(first.seen[tick]);
          }
        }
      }),
      RUNS,
    );

    for (const [what, times] of Object.entries(often)) expect(times, what).toBeGreaterThan(20);
  });
});
