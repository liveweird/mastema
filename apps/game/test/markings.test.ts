import { type Area, attackOf, type Sim, step } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS, SKILLS } from '../src/content';
import { boxesOf } from '../src/world/pieces';
import { createDuel, createFight } from '../src/duel';
import { createAttackReader } from '../src/render/markings/attacks';
import {
  fillGeometry,
  type FlatGeometry,
  rimGeometry,
  type Shape,
  teethGeometry,
} from '../src/render/markings/geometry';
import {
  createLook,
  levelOf,
  lookAt,
  lookOf,
  type MarkingLook,
  middleOf,
} from '../src/render/markings/look';
import { yawDegrees } from '../src/render/characters/layout';

const shapeOf = (id: string): Shape => {
  const { aim } = entry(SKILLS, id);
  if (aim.kind === 'line' || aim.kind === 'self') throw new Error(`${id} has no area`);
  return aim.kind === 'circle'
    ? { radius: aim.radius, arc: 360 }
    : { radius: aim.reach, arc: aim.arc };
};

interface Vertex {
  readonly x: number;
  readonly z: number;
  readonly alpha: number;
}

function vertices({ positions, alphas }: FlatGeometry): Vertex[] {
  return alphas.map((alpha, i) => ({
    x: positions[3 * i] ?? Number.NaN,
    z: positions[3 * i + 2] ?? Number.NaN,
    alpha,
  }));
}

/** How far out a point is, and how far in degrees from the middle of the shape, which is +z. */
const polar = ({ x, z }: Vertex) => ({
  far: Math.hypot(x, z),
  off: Math.abs((Math.atan2(x, z) * 180) / Math.PI),
});

const inShape = (vertex: Vertex, { radius, arc }: Shape): boolean => {
  const { far, off } = polar(vertex);
  return far <= radius + 1e-6 && (far < 1e-6 || off <= arc / 2 + 1e-4);
};

/** The sum of the areas of the triangles, seen from above. */
function cover({ positions, indices }: FlatGeometry): number {
  let sum = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((corner) => {
      const at = 3 * (indices[i + corner] ?? 0);
      return { x: positions[at] ?? 0, z: positions[at + 2] ?? 0 };
    }) as [{ x: number; z: number }, { x: number; z: number }, { x: number; z: number }];
    sum += Math.abs((b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z)) / 2;
  }
  return sum;
}

const SKILL_IDS = ['cleave', 'shield-bash', 'overhead-smash', 'goblin-stab', 'goblin-lunge'];

describe.each(SKILL_IDS)('the marking of %s', (id) => {
  const shape = shapeOf(id);
  const parts = {
    fill: fillGeometry(shape),
    rim: rimGeometry(shape, 0.07),
    teeth: teethGeometry(shape, 0.07),
  };

  it.each(['fill', 'rim', 'teeth'] as const)('has its %s flat on the floor, inside it', (name) => {
    const geometry = parts[name];
    const all = vertices(geometry);

    expect(all.length).toBeGreaterThan(0);
    expect(all.filter((vertex) => !inShape(vertex, shape))).toEqual([]);
    expect(geometry.positions.filter((_, i) => i % 3 === 1).every((y) => y === 0)).toBe(true);
    expect(geometry.positions).toHaveLength(3 * geometry.alphas.length);
    expect(geometry.indices.every((i) => i >= 0 && i < geometry.alphas.length)).toBe(true);
    expect(geometry.alphas.every((alpha) => alpha >= 0 && alpha <= 1)).toBe(true);
  });

  it('fills the whole area, to its edge and to its corners', () => {
    const whole = (shape.arc / 360) * Math.PI * shape.radius ** 2;

    // Its straight chords cut a hair off the circle.
    expect(cover(parts.fill)).toBeGreaterThan(whole * 0.995);
    expect(cover(parts.fill)).toBeLessThanOrEqual(whole);
    const edge = vertices(parts.fill)
      .map(polar)
      .filter(({ far }) => far > shape.radius - 1e-6);
    expect(edge.length).toBeGreaterThan(3);
    if (shape.arc < 360) {
      expect(Math.max(...edge.map(({ off }) => off))).toBeCloseTo(shape.arc / 2, 4);
    }
  });

  it('draws its outline along the far edge and the sides', () => {
    const rim = vertices(parts.rim).map(polar);

    expect(Math.max(...rim.map(({ far }) => far))).toBeCloseTo(shape.radius, 6);
    if (shape.arc < 360) {
      // Both sides run from the point of the cone to its far edge.
      expect(rim.some(({ far }) => far < 1e-6)).toBe(true);
      expect(cover(parts.rim)).toBeGreaterThan(0.07 * shape.radius * 2);
    }
  });
});

const world = new FakeWorld(boxesOf(entry(ROOMS, 'practice'), PIECES, BURNABLES));

/** The practice room with the Warrior using a skill, `ticks` ticks after he asked. */
function attacking(skill: string, ticks: number): Sim {
  const sim = createFight(entry(ROOMS, 'practice'), 1, world);
  step(sim, [
    { kind: 'aim', character: 0, x: -0.5, z: 0.5 },
    { kind: 'use', character: 0, skill },
  ]);
  for (let tick = 1; tick <= ticks; tick++) step(sim);
  return sim;
}

const attack = (sim: Sim) => {
  const found = attackOf(sim, 0);
  if (!found) throw new Error('He does not attack');
  return found;
};

const look = (sim: Sim, own: boolean, level = 1, part = 1): MarkingLook => {
  const out = createLook();
  lookAt(attack(sim), own, level, part, out);
  return out;
};

/** The shape is drawn about +z, so it is turned by the yaw of the area's direction. */
function placed(area: Area, x: number, z: number) {
  const yaw = (yawDegrees(area.dirX, area.dirZ) * Math.PI) / 180;
  return {
    x: area.x + x * Math.cos(yaw) + z * Math.sin(yaw),
    z: area.z - x * Math.sin(yaw) + z * Math.cos(yaw),
  };
}

describe('a marking placed in the world', () => {
  it('lies along the direction of the area the hit test reads', () => {
    const sim = attacking('cleave', 5);
    const { area } = attack(sim);
    const tip = placed(area, 0, area.radius);

    expect(tip.x).toBeCloseTo(area.x + area.dirX * area.radius, 9);
    expect(tip.z).toBeCloseTo(area.z + area.dirZ * area.radius, 9);
    // And the sim has him aim where he was told, which is not along an axis.
    expect(Math.abs(area.dirZ)).toBeGreaterThan(0.1);
  });

  it('takes its light from half way along a cone, and from the middle of a circle', () => {
    const cone = attack(attacking('cleave', 5)).area;
    const circle = attack(attacking('overhead-smash', 5)).area;
    const out = { x: 0, y: 0, z: 0 };

    expect(middleOf(cone, out).x).toBeCloseTo(cone.x + (cone.dirX * cone.radius) / 2, 9);
    expect(out.z).toBeCloseTo(cone.z + (cone.dirZ * cone.radius) / 2, 9);
    // A little above the floor, or the floor itself might be in the way of the light.
    expect(out.y).toBeGreaterThan(cone.y);
    expect(middleOf(circle, out)).toMatchObject({ x: circle.x, z: circle.z });
  });
});

describe('the light that a marking is seen by', () => {
  const duelRoom = entry(ROOMS, 'duel');
  const duelWorld = new FakeWorld(boxesOf(duelRoom, PIECES, BURNABLES));

  /** The goblin's stab in the duel room, the goblin put where it is asked for. */
  function stabAt(x: number, z: number) {
    const spawns = duelRoom.spawns.map((spawn) =>
      spawn.control === 'brain' ? { ...spawn, position: { x, y: 0, z } } : spawn,
    );
    const sim = createFight({ ...duelRoom, spawns }, 1, duelWorld);
    step(sim, [{ kind: 'use', character: 1, skill: 'goblin-stab' }]);
    const found = attackOf(sim, 1);
    if (!found) throw new Error('The goblin does not attack');
    return { sim, attack: found, area: found.area };
  }

  it('is the light level where an enemy’s lies', () => {
    const lit = stabAt(-4, -3.5);
    const dark = stabAt(6, 4);

    expect(levelOf(lit.sim, lit.area, false)).toBeGreaterThan(0.5);
    expect(levelOf(dark.sim, dark.area, false)).toBe(0);
  });

  it('decides how the marking of an enemy’s attack looks: in the dark it is not there', () => {
    const [lit, dark] = [stabAt(-4, -3.5), stabAt(6, 4)].map(({ sim, attack }) =>
      lookOf(sim, attack, false, 1, 1, createLook()),
    );

    expect(lit?.rim).toBeGreaterThan(0);
    expect([dark?.rim, dark?.fill, dark?.teeth]).toEqual([0, 0, 0]);
  });

  it('counts for as much as is drawn of the one who attacks', () => {
    const { sim, attack } = stabAt(-4, -3.5);
    const [whole, half, none] = [1, 0.5, 0].map((share) =>
      lookOf(sim, attack, false, share, 1, createLook()),
    );

    expect(half?.rim).toBeCloseTo((whole?.rim ?? 0) / 2, 9);
    expect(half?.fill).toBeCloseTo((whole?.fill ?? 0) / 2, 9);
    expect([none?.rim, none?.fill, none?.teeth]).toEqual([0, 0, 0]);
  });

  it('is none of your own’s concern: it is clear anywhere', () => {
    const dark = stabAt(6, 4);

    expect(levelOf(dark.sim, dark.area, true)).toBe(1);
  });
});

describe('the attack that a marking shows', () => {
  const room = entry(ROOMS, 'practice');
  const newDuel = () => createDuel({ room, seed: 1, world });

  it('is the one that runs, after each tick', () => {
    const duel = newDuel();
    const read = createAttackReader(duel, () => true);
    while (duel.sim.tick < 300) {
      duel.tick();
      expect(read(1)).toEqual(attackOf(duel.sim, 1));
    }
  });

  // The dummy stabs on tick 120. What it does once it is out of sight must not show.
  it('stays as it was seen last, while its attacker is not seen', () => {
    const duel = newDuel();
    let seen = true;
    const read = createAttackReader(duel, () => seen);
    while (duel.sim.tick < 130) duel.tick();
    const kept = structuredClone(read(1));
    expect(kept?.elapsed).toBeGreaterThan(0);
    seen = false;
    for (let tick = 0; tick < 100; tick++) duel.tick();

    expect(attackOf(duel.sim, 1)).toBeNull();
    expect(read(1)).toEqual(kept);
    seen = true;
    duel.tick();
    expect(read(1)).toBeNull();
  });

  it('is none that started unseen, and none after a restart', () => {
    const duel = newDuel();
    let seen = false;
    const read = createAttackReader(duel, () => seen);
    while (duel.sim.tick < 130) duel.tick();
    expect(read(1)).toBeNull();
    seen = true;
    duel.tick();
    expect(read(1)).not.toBeNull();
    seen = false;

    duel.restart();

    expect(read(1)).toBeNull();
  });
});

describe('the look of a marking', () => {
  it('fills with the progress of the windup, smoothly between ticks', () => {
    const sim = attacking('cleave', 9);

    expect(look(sim, true).progress).toBeCloseTo(9 / 24, 9);
    expect(look(sim, true, 1, 0.5).progress).toBeCloseTo(8.5 / 24, 9);
    expect(look(attacking('cleave', 0), true, 1, 0).progress).toBe(0);
    expect(look(attacking('cleave', 24), true).progress).toBe(1);
    expect(look(attacking('cleave', 30), true).progress).toBe(1);
  });

  it('shows commitment plainly on your own', () => {
    const before = look(attacking('cleave', 13), true);
    const after = look(attacking('cleave', 14), true);

    expect([before.stage, after.stage]).toEqual(['windup', 'committed']);
    expect([before.teeth, after.teeth]).toEqual([0, 1]);
    expect(after.rimWidth).toBeGreaterThan(before.rimWidth);
    expect(after.colour).not.toEqual(before.colour);
    expect(after.fill).toBeGreaterThan(before.fill);
  });

  // docs/design/combat.md: commitment does not show to others.
  it('does not show an enemy’s commitment', () => {
    const before = look(attacking('cleave', 13), false);
    const after = look(attacking('cleave', 14), false);

    expect({ ...after, progress: 0 }).toEqual({ ...before, progress: 0 });
    expect(after.teeth).toBe(0);
  });

  it('flashes while it can hit, and is gone in the recovery', () => {
    const windup = look(attacking('cleave', 23), true);
    const active = look(attacking('cleave', 24), true);
    const recovery = look(attacking('cleave', 30), true);

    expect(active.stage).toBe('active');
    expect(active.fill).toBeGreaterThan(windup.fill);
    expect(recovery.fill).toBe(0);
    expect(recovery.rim).toBe(0);
    expect(recovery.teeth).toBe(0);
  });

  it('is clear for your own, even in the dark', () => {
    const own = look(attacking('cleave', 10), true, 0);

    expect(own.rim).toBeGreaterThan(0.5);
    expect(own).toEqual(look(attacking('cleave', 10), true, 1));
  });

  it('is faint for an enemy, and scaled by the light where it lies', () => {
    const sim = attacking('cleave', 10);
    const own = look(sim, true);
    const lit = look(sim, false, 1);
    const dim = look(sim, false, 0.25);
    const dark = look(sim, false, 0);

    expect(lit.rim).toBeLessThan(own.rim);
    expect(lit.fill).toBeLessThan(own.fill + own.rim);
    expect(dim.rim).toBeCloseTo(lit.rim / 4, 9);
    expect(dim.fill).toBeCloseTo(lit.fill / 4, 9);
    expect([dark.rim, dark.fill, dark.teeth]).toEqual([0, 0, 0]);
  });

  it('writes into what it is given, so that a frame allocates nothing', () => {
    const out = createLook();
    const { colour } = out;

    lookAt(attack(attacking('cleave', 20)), true, 1, 1, out);

    expect(out.colour).toBe(colour);
  });
});
