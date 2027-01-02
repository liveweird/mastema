import { describe, expect, it } from 'vitest';

import { spiderAct, spiderAt, type SpiderAct } from '../src/debug/trial-spider';
import { createGait, type Place, restOf, stepGait } from '../src/render/spider/gait';
import { createLegJoints, solveLeg } from '../src/render/spider/ik';
import { createPose, poseSpider, type SpiderPose, TIP } from '../src/render/spider/pose';
import { turned } from '../src/render/spider/quat';
import { LEGS, type Vec } from '../src/render/spider/shape';
import { STRIKE, strikeAt, createStrike } from '../src/render/spider/strike';

/** Where the far end of a leg's last bone is, as the engine works it out from the bone. */
function tipOf(pose: SpiderPose, leg: number): Vec {
  const posed = pose.legs[leg];
  const length = LEGS[leg]?.lengths[2] ?? 0;
  if (!posed) throw new Error('no leg');
  const { at, turn } = posed.bones[2];
  const end = turned(turn, { x: length, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
  return { x: at.x + end.x, y: at.y + end.y, z: at.z + end.z };
}

const apart = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/**
 * How deep a point lies in an egg about `centre` with these half sizes, in the frame of `bone`:
 * below 1 is inside.
 */
function within(point: Vec, bone: SpiderPose['body'], centre: Vec, half: Vec): number {
  const { x, y, z, w } = bone.turn;
  const from = { x: point.x - bone.at.x, y: point.y - bone.at.y, z: point.z - bone.at.z };
  const own = turned({ x: -x, y: -y, z: -z, w }, from, from);
  return Math.hypot(
    (own.x - centre.x) / half.x,
    (own.y - centre.y) / half.y,
    (own.z - centre.z) / half.z,
  );
}

interface Measured {
  /** The most that a tip moved from one drawn moment to the next while its foot stood. */
  slide: number;
  /** The most that a tip was off the point that its foot was planted on. */
  off: number;
  lowest: number;
  /** The nearest to the middle of the body or the abdomen that a leg came: below 1 is inside. */
  deepest: number;
  unreached: number;
  steps: number;
}

/** Plays an act for this many ticks, drawing it twice a tick, and measures what the legs do. */
function measure(run: (tick: number, place: Place) => number | null, ticks: number): Measured {
  const place: Place = { x: 0, z: 0, heading: 0 };
  run(0, place);
  const gait = createGait(place);
  const pose = createPose();
  const found: Measured = { slide: 0, off: 0, lowest: 1, deepest: 9, unreached: 0, steps: 0 };
  let before: (Vec | null)[] = LEGS.map(() => null);
  const planted = LEGS.map(() => true);
  for (let tick = 1; tick <= ticks; tick++) {
    const was = { ...place };
    const struck = run(tick, place);
    stepGait(gait, place, tick, struck !== null);
    // A script that begins again sets the spider anew: that is no move.
    const leapt = Math.hypot(place.x - was.x, place.z - was.z) > 0.6;
    if (leapt) before = LEGS.map(() => null);
    for (const part of [0.5, 1]) {
      poseSpider(gait, tick, part, struck, pose);
      pose.legs.forEach((leg, i) => {
        const tip = tipOf(pose, i);
        const foot = gait.feet[i];
        if (!foot) return;
        if (!leg.reached) found.unreached += 1;
        found.lowest = Math.min(found.lowest, tip.y, leg.knee.y, leg.ankle.y);
        const last = before[i];
        // Planted both now and at the drawing before.
        if (leg.planted && last) found.slide = Math.max(found.slide, apart(tip, last));
        if (leg.planted) found.off = Math.max(found.off, apart(tip, leg.foot));
        before[i] = leg.planted ? tip : null;
        if (planted[i] && !leg.planted) found.steps += 1;
        planted[i] = leg.planted;
        for (const [from, to] of [
          [leg.hip, leg.knee],
          [leg.knee, leg.ankle],
          [leg.ankle, tip],
        ] as const) {
          // The thigh leaves the body at the hip: look from a fifth along it.
          for (let share = from === leg.hip ? 0.3 : 0; share <= 1; share += 0.1) {
            const point = {
              x: from.x + (to.x - from.x) * share,
              y: from.y + (to.y - from.y) * share,
              z: from.z + (to.z - from.z) * share,
            };
            found.deepest = Math.min(
              found.deepest,
              within(
                point,
                pose.abdomen,
                { x: 0, y: 0.03, z: -0.25 },
                { x: 0.21, y: 0.15, z: 0.25 },
              ),
              within(point, pose.body, { x: 0, y: 0.01, z: 0.02 }, { x: 0.13, y: 0.07, z: 0.18 }),
            );
          }
        }
      });
    }
  }
  return found;
}

const trial = (act: SpiderAct) => (tick: number, place: Place) => spiderAt(act, tick, place);

describe('the legs of a spider', () => {
  it.each(['stand', 'walk', 'run', 'strike', 'turn'] as const)(
    'stay planted, above the floor and out of the body: %s',
    (act) => {
      const found = measure(trial(act), 700);
      expect(found.unreached).toBe(0);
      expect(found.slide).toBeLessThan(1e-9);
      expect(found.off).toBeLessThan(1e-9);
      expect(found.lowest).toBeGreaterThan(0);
      expect(found.deepest).toBeGreaterThan(1);
    },
  );

  it('holds its feet through uneven going: starting, stopping, veering and backing', () => {
    let x = 0;
    let z = 0;
    let heading = 0;
    const found = measure((tick, place) => {
      const beat = Math.floor(tick / 40) % 7;
      const speed = [0, 1.5, 5, 0.4, 0, 3, -1.2][beat] ?? 0;
      heading += [0, 0.02, -0.04, 0.09, 0.05, 0, 0][beat] ?? 0;
      x += (Math.sin(heading) * speed) / 60;
      z += (Math.cos(heading) * speed) / 60;
      Object.assign(place, { x, z, heading });
      return null;
    }, 1200);
    expect(found.unreached).toBe(0);
    expect(found.slide).toBeLessThan(1e-9);
    expect(found.lowest).toBeGreaterThan(0);
    expect(found.deepest).toBeGreaterThan(1);
  });

  it('steps when it walks and seldom when it stands', () => {
    expect(measure(trial('walk'), 160).steps).toBeGreaterThan(30);
    const standing = measure(trial('stand'), 600).steps;
    expect(standing).toBeGreaterThan(2);
    expect(standing).toBeLessThan(12);
  });

  it('lifts the two groups of four by turns', () => {
    const place: Place = { x: 0, z: 0, heading: 0 };
    const gait = createGait(place);
    const together: number[][] = [];
    for (let tick = 1; tick < 120; tick++) {
      place.z += 1.5 / 60;
      stepGait(gait, place, tick);
      const up = LEGS.flatMap((leg, i) => (gait.feet[i]?.air === 1 ? [leg.group] : []));
      if (up.length > 0) together.push(up);
    }
    expect(together.length).toBeGreaterThan(5);
    together.forEach((up, i) => {
      expect(up).toEqual([up[0], up[0], up[0], up[0]]);
      if (i > 0) expect(up[0]).not.toBe(together[i - 1]?.[0]);
    });
  });

  it('brings its feet to rest under it once it stands', () => {
    const place: Place = { x: 0, z: 0, heading: 0 };
    const gait = createGait(place);
    let tick = 0;
    while (tick < 90) {
      place.z += 5 / 60;
      stepGait(gait, place, ++tick);
    }
    while (tick < 140) stepGait(gait, place, ++tick);
    const rest = { x: 0, z: 0 };
    LEGS.forEach((leg, i) => {
      restOf(leg, place.x, place.z, 0, rest);
      const foot = gait.feet[i];
      expect(Math.hypot((foot?.x ?? 9) - rest.x, (foot?.z ?? 9) - rest.z)).toBeLessThan(0.075);
      expect(foot?.y).toBe(0);
    });
  });

  it('is set anew where it is put elsewhere', () => {
    const place: Place = { x: 0, z: 0, heading: 0 };
    const gait = createGait(place);
    stepGait(gait, { x: 5, z: 0, heading: 0 }, 1);
    expect(gait.feet.every(({ x, air }) => x > 3.5 && air === -1)).toBe(true);
  });
});

describe('solving a leg', () => {
  const lengths = [0.43, 0.44, 0.27] as const;
  const hip = { x: 0, y: 0.33, z: 0 };

  it('puts the tip on the foot, with the knee above hip and foot', () => {
    const joints = createLegJoints();
    const foot = { x: 0.7, y: TIP, z: 0.1 };
    expect(solveLeg(hip, foot, lengths, 1, 0, 0, joints)).toBe(true);
    expect(joints.tip).toEqual(foot);
    expect(joints.knee.y).toBeGreaterThan(0.5);
    expect(apart(hip, joints.knee)).toBeCloseTo(lengths[0], 9);
    expect(apart(joints.knee, joints.ankle)).toBeCloseTo(lengths[1], 9);
    expect(apart(joints.ankle, joints.tip)).toBeCloseTo(lengths[2], 9);
  });

  it('straightens its last part for a far foot', () => {
    const joints = createLegJoints();
    expect(solveLeg(hip, { x: 1.06, y: TIP, z: 0 }, lengths, 1, 0, 0, joints)).toBe(true);
    expect(apart(joints.ankle, joints.tip)).toBeCloseTo(lengths[2], 9);
  });

  it('says when a foot is out of reach', () => {
    const joints = createLegJoints();
    const foot = { x: 2, y: TIP, z: 0 };
    expect(solveLeg(hip, foot, lengths, 1, 0, 0, joints)).toBe(false);
    expect(apart(joints.tip, foot)).toBeGreaterThan(0.5);
  });
});

describe('a strike', () => {
  it('rears, holds, lunges and draws back', () => {
    const at = (age: number) => strikeAt(age, createStrike());
    expect(at(-1)).toEqual(createStrike());
    expect(at(STRIKE.reared).reared).toBe(1);
    expect(at(STRIKE.held).reared).toBe(1);
    expect(at(STRIKE.held).fangs).toBe(1);
    expect(at(STRIKE.landed).lunged).toBe(1);
    expect(at(STRIKE.landed).reared).toBe(0);
    expect(at(STRIKE.bitten).fangs).toBeLessThan(0);
    expect(at(STRIKE.over - 1).lunged).toBeLessThan(0.02);
    expect(at(STRIKE.over)).toEqual(createStrike());
  });

  it('holds its front legs high while it is reared', () => {
    const place: Place = { x: 0, z: 0, heading: 0 };
    const gait = createGait(place);
    const pose = poseSpider(gait, STRIKE.held, 1, 0, createPose());
    for (const front of [0, 4]) expect(tipOf(pose, front).y).toBeGreaterThan(0.9);
    for (const back of [3, 7]) expect(tipOf(pose, back).y).toBeCloseTo(TIP, 9);
  });
});

describe('the switch of the trial', () => {
  it('knows its acts and no others', () => {
    expect(spiderAct('walk')).toBe('walk');
    expect(spiderAct('fly')).toBeNull();
    expect(spiderAct(null)).toBeNull();
  });
});
