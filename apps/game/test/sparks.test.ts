import type { Command } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, FEEL, PIECES, ROOMS } from '../src/content';
import { boxesOf } from '../src/world/pieces';
import { createDuel, type Duel } from '../src/duel';
import { starGeometry } from '../src/feel/spark-geometry';
import { createSparks, SPARK_KINDS, SPARK_SLOTS, type SparkKind } from '../src/feel/sparks';

const room = entry(ROOMS, 'practice');
const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));
const numbers = entry(FEEL, 'standard').sparks;
const WARRIOR = 0;
/** The first tick on which the dummy's first stab can hit. */
const BLOW = 144;

const newSparkView = () => ({ x: 0, y: 0, z: 0, size: 0, alpha: 0, turn: 0 });

function fight(share: (id: number, part: number) => number = () => 1) {
  const duel = createDuel({ room, seed: 1, world });
  return { duel, sparks: createSparks(duel, numbers, share) };
}

function runTo(duel: Duel, tick: number, ...commands: Command[]): void {
  duel.play(commands);
  while (duel.sim.tick < tick) duel.tick();
}

const guard: Command = { kind: 'guard', character: WARRIOR, up: true };

/** The sparks that show now, by kind. */
function showing(sparks: ReturnType<typeof createSparks>, part = 1) {
  const found: (ReturnType<typeof newSparkView> & { kind: SparkKind })[] = [];
  for (const kind of SPARK_KINDS) {
    for (let slot = 0; slot < SPARK_SLOTS; slot++) {
      const out = newSparkView();
      if (sparks.look(kind, slot, part, out)) found.push({ kind, ...out });
    }
  }
  return found;
}

/** A guard raised this many ticks before the blow. */
function meet(early: number, share?: (id: number, part: number) => number) {
  const made = fight(share);
  runTo(made.duel, BLOW - early - 1);
  runTo(made.duel, BLOW, guard);
  return made;
}

describe('the sparks', () => {
  it('are none until a blow meets a guard', () => {
    const { duel, sparks } = fight();
    runTo(duel, BLOW);

    // The blow that lands on his body makes none.
    expect(duel.sim.events.some(({ kind }) => kind === 'hit')).toBe(true);
    expect(showing(sparks)).toEqual([]);
  });

  it('are gone once a saved run has been run again', () => {
    const { duel, sparks } = meet(6);
    expect(showing(sparks)).toHaveLength(1);

    duel.takenUp();

    expect(showing(sparks)).toEqual([]);
  });

  it('show a parry where the two meet, between them and at the height of the shield', () => {
    const { sparks } = meet(6);

    const [spark, ...more] = showing(sparks);
    expect(more).toEqual([]);
    expect(spark?.kind).toBe('parried');
    // The Warrior stands at x = 1 and the dummy at x = -1.
    expect(spark?.x).toBeLessThan(1 - 0.4);
    expect(spark?.x).toBeGreaterThan(0);
    expect(spark?.z).toBeCloseTo(0, 3);
    expect(spark?.y).toBeGreaterThan(0.9);
    expect(spark?.y).toBeLessThan(1.5);
    expect(spark?.alpha).toBe(1);
  });

  it('show a block as a block, smaller and shorter than a parry', () => {
    const { duel, sparks } = meet(40);

    const [spark] = showing(sparks);
    expect(spark?.kind).toBe('blocked');
    expect(numbers.blocked.size).toBeLessThan(numbers.parried.size);
    expect(numbers.blocked.glow).toBeLessThan(numbers.parried.glow);
    runTo(duel, BLOW + Math.round(numbers.blocked.life * 60));
    expect(showing(sparks)).toEqual([]);
  });

  it('grow and fade with the ticks, and not with the clock, so that a picture repeats', () => {
    const { duel, sparks } = meet(6);
    const [first] = showing(sparks);
    const [again] = showing(sparks);
    runTo(duel, BLOW + 8);
    const [later] = showing(sparks);

    expect(again).toEqual(first);
    expect(later?.size).toBeGreaterThan(first?.size ?? 0);
    expect(later?.alpha).toBeLessThan(first?.alpha ?? 0);
    runTo(duel, BLOW + Math.round(numbers.parried.life * 60));
    expect(showing(sparks)).toEqual([]);
  });

  it('show a broken guard', () => {
    const { duel, sparks } = fight();
    runTo(duel, 1, guard);
    const broke = (): boolean => duel.sim.events.some(({ kind }) => kind === 'guardBroken');
    while (!broke() && duel.sim.tick < 4000) duel.tick();

    expect(showing(sparks).map(({ kind }) => kind)).toEqual(['guardBroken']);
  });

  it('show as much as is drawn of the one who guards', () => {
    const asked = new Set<number>();
    const half = meet(6, (id) => {
      asked.add(id);
      return 0.5;
    });
    expect(showing(half.sparks)[0]?.alpha).toBe(0.5);
    expect([...asked]).toEqual([WARRIOR]);

    expect(showing(meet(6, () => 0).sparks)).toEqual([]);
  });

  it('go with a restart', () => {
    const { duel, sparks } = meet(6);

    duel.restart();

    expect(showing(sparks)).toEqual([]);
  });
});

describe('the shape of a spark', () => {
  it.each([
    [8, 0.16],
    [5, 0.3],
    [10, 0],
  ])('has %s rays about a core of %s, within a circle of radius 1', (rays, core) => {
    const { positions, alphas, indices } = starGeometry(rays, core);
    const far = Array.from({ length: positions.length / 3 }, (_, i) =>
      Math.hypot(positions[i * 3] ?? 0, positions[i * 3 + 1] ?? 0),
    );

    expect(Math.max(...far)).toBeCloseTo(1, 9);
    expect(alphas).toHaveLength(far.length);
    expect(Math.max(...indices)).toBeLessThan(far.length);
    expect(indices.length % 3).toBe(0);
    expect(indices.length / 3).toBeGreaterThanOrEqual(rays);
  });
});
