// Where skills land: the edges of a cone and of a circle, and the area a character has.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { type Area, areaOf, attackOf, type Command, step } from '../../src';
import { overlaps } from '../../src/combat/areas';
import { between, RUNS } from '../fixtures';
import { aim, CLEAVE, duel, fight, move, placed, run, SMASH, use } from './fixtures';
import { insideByAngles } from './oracle';

/** The goblin's radius. */
const BODY = 0.3;
/** Just inside, and just outside. */
const HAIR = 1e-6;

const CONE: Area = { kind: 'cone', x: 0, y: 0, z: 0, dirX: 1, dirZ: 0, radius: 2.2, arc: 100 };
const CIRCLE: Area = { kind: 'circle', x: 0, y: 0, z: 0, dirX: 1, dirZ: 0, radius: 1.4, arc: 360 };

/** The point `far` from the origin at this angle from +x. */
function at(degrees: number, far: number): [number, number] {
  const radians = (degrees * Math.PI) / 180;
  return [Math.cos(radians) * far, Math.sin(radians) * far];
}

/** A point `out` from the straight edge at `edge` degrees, `along` it, away from the middle. */
function besideEdge(edge: number, along: number, out: number): [number, number] {
  const [x, z] = at(edge, along);
  const side = edge >= 0 ? 90 : -90;
  const [dx, dz] = at(edge + side, out);
  return [x + dx, z + dz];
}

describe('the edges of a cone', () => {
  it.each<[string, [number, number], boolean]>([
    ['ahead, at the far edge', [2.2 + BODY - HAIR, 0], true],
    ['ahead, past the far edge', [2.2 + BODY + HAIR, 0], false],
    ['at its own point', [0, 0], true],
    ['at the side of the arc, at the far edge', at(49.9, 2.2 + BODY - HAIR), true],
    ['at the side of the arc, past the far edge', at(49.9, 2.2 + BODY + HAIR), false],
    ['beside the left edge, reaching into it', besideEdge(50, 1, BODY - HAIR), true],
    ['beside the left edge, clear of it', besideEdge(50, 1, BODY + HAIR), false],
    ['beside the right edge, reaching into it', besideEdge(-50, 1, BODY - HAIR), true],
    ['beside the right edge, clear of it', besideEdge(-50, 1, BODY + HAIR), false],
    ['beyond the far corner, reaching it', at(57, 2.2 + 0.05), true],
    ['beyond the far corner, clear of it', besideEdge(50, 2.2 + BODY, BODY), false],
    ['behind its point, reaching it', [-BODY + HAIR, 0], true],
    ['behind its point, clear of it', [-BODY - HAIR, 0], false],
  ])('%s', (_where, [x, z], hit) => {
    expect(overlaps(CONE, x, z, BODY)).toBe(hit);
  });
});

describe('the edges of a circle', () => {
  it.each([0, 37, 90, 180, 270])('at %s degrees', (degrees) => {
    expect(overlaps(CIRCLE, ...at(degrees, 1.4 + BODY - HAIR), BODY)).toBe(true);
    expect(overlaps(CIRCLE, ...at(degrees, 1.4 + BODY + HAIR), BODY)).toBe(false);
  });

  it('holds its middle', () => {
    expect(overlaps(CIRCLE, 0, 0, BODY)).toBe(true);
  });
});

it('a body overlaps an area exactly when some point of the area is within its radius', async () => {
  let inside = 0;
  let outside = 0;
  await fc.assert(
    fc.property(
      between(1, 360),
      between(0.1, 5),
      between(0, 360),
      between(-4, 4),
      between(-4, 4),
      between(0.1, 1),
      (arc, radius, facing, x, z, body) => {
        const [dirX, dirZ] = at(facing, 1);
        const area: Area = { kind: 'cone', x: 0.5, y: 0, z: -0.5, dirX, dirZ, radius, arc };
        const oracle = insideByAngles(area, x, z, body);
        fc.pre(oracle !== 'edge');

        expect(overlaps(area, x, z, body)).toBe(oracle);
        if (oracle) inside += 1;
        else outside += 1;
      },
    ),
    { ...RUNS, numRuns: 3000 },
  );
  expect(inside).toBeGreaterThan(300);
  expect(outside).toBeGreaterThan(300);
});

describe('the area of a character', () => {
  const circle = (...commands: Command[]) => {
    const sim = fight([placed({})]);
    run(sim, 1, ...commands);
    const [character] = sim.characters;
    if (!character) throw new Error('No character');
    return areaOf(character, SMASH);
  };

  it('is a cone at its place, along its facing', () => {
    const sim = fight([placed({ x: 1, z: 2, facing: 90 })]);
    const [character] = sim.characters;

    expect(character && areaOf(character, CLEAVE)).toEqual({
      kind: 'cone',
      x: 1,
      y: 0,
      z: 2,
      dirX: 0,
      dirZ: 1,
      radius: 2.2,
      arc: 100,
    });
  });

  it('is a circle at the point aimed at', () => {
    expect(circle(aim(0, 1, 1))).toMatchObject({ x: 1, z: 1, radius: 1.4, arc: 360 });
  });

  it.each([10, 1e300])('pulls a circle aimed %s m away in to its range', (far) => {
    const area = circle(aim(0, far, far));

    expect(area.x).toBeCloseTo(2.2 / Math.SQRT2, 12);
    expect(area.z).toBeCloseTo(2.2 / Math.SQRT2, 12);
  });

  it('is a circle straight ahead, at its range, for one who has not aimed', () => {
    expect(circle()).toMatchObject({ x: 2.2, z: 0 });
  });

  it('is a circle about the character when it aims at its own feet', () => {
    expect(circle(aim(0, 0, 0))).toMatchObject({ x: 0, z: 0 });
  });
});

describe('the area of an attack', () => {
  it('goes with the character and its facing until commitment, and then with its place', () => {
    const sim = duel(3);

    run(sim, 10, use(0, CLEAVE), aim(0, 0, 5));
    expect(attackOf(sim, 0)?.area.dirZ).toBeCloseTo(1, 12);

    run(sim, 20, aim(0, -5, 0));
    expect(attackOf(sim, 0)?.committed).toBe(true);
    expect(attackOf(sim, 0)?.area.dirX).toBeGreaterThan(-0.9);
    const locked = attackOf(sim, 0)?.area;
    run(sim, 5, move(0, 0, -1));
    expect(attackOf(sim, 0)?.area.dirX).toBe(locked?.dirX);
    expect(attackOf(sim, 0)?.area.z).toBeLessThan(locked?.z ?? 0);
  });

  it('lies where it was first put when the skill is delayed', () => {
    const sim = duel(3);

    run(sim, 1, use(0, SMASH), aim(0, 1.5, 0.5));
    const first = attackOf(sim, 0)?.area;
    for (let tick = 0; tick < 55; tick += 1) {
      step(sim, [aim(0, -1, -1)]);
      expect(attackOf(sim, 0)?.area).toEqual(first);
    }
    expect(first).toMatchObject({ x: 1.5, z: 0.5 });
  });

  it('of an instant circle follows the aim until commitment and then lies', () => {
    const quick = { ...SMASH, id: 'quick', timing: 'instant' as const };
    const sim = duel(3, { skills: [quick] });

    run(sim, 1, use(0, quick), aim(0, 1, 0));
    run(sim, 1, aim(0, 0, 1));
    expect(attackOf(sim, 0)?.area).toMatchObject({ x: 0, z: 1 });
    run(sim, 40);
    expect(attackOf(sim, 0)?.committed).toBe(true);
    run(sim, 1, aim(0, -1, 0));
    expect(attackOf(sim, 0)?.area).toMatchObject({ x: 0, z: 1 });
  });
});
