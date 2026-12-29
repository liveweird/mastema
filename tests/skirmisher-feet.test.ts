import { join } from 'node:path';

import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { beforeAll, beforeEach, expect, it } from 'vitest';

import { entry, LOOKS, ROOMS } from '../apps/game/src/content';
import { createDuel } from '../apps/game/src/duel';
import { createGaits } from '../apps/game/src/render/characters/gait';
import { createRig, type Rig } from '../apps/game/src/render/characters/rig';
import { createIO } from '../tools/assets/gltf.mjs';
import { buildBones, type Vector } from './skeleton';

const look = entry(LOOKS, 'goblin-skirmisher');
const SIDES = ['l', 'r'] as const;
const FLOOR = 1.25;
const SUPPORT = 0.002;
const SLIDE = 0.008;
const LUNGE_LANDING = 0.55;
const ORIGIN = new pc.Vec3(2, FLOOR, -3);

/** Reproduce linear skinning for the mesh below the knees, including the claw tips. */
async function footHeights(entity: pc.Entity) {
  const io = await createIO();
  const file = join(import.meta.dirname, '../assets/characters', `${look.model}.glb`);
  const body = (await io.read(file))
    .getRoot()
    .listNodes()
    .find((node) => node.getName() === 'Skirmisher');
  const skin = body?.getSkin();
  const primitive = body?.getMesh()?.listPrimitives()[0];
  const points = primitive?.getAttribute('POSITION');
  const joints = primitive?.getAttribute('JOINTS_0');
  const weights = primitive?.getAttribute('WEIGHTS_0');
  const inverse = skin?.getInverseBindMatrices();
  if (!skin || !inverse || !points || !joints || !weights) {
    throw new Error('The skirmisher has no weighted surface to measure');
  }
  const bones = skin.listJoints().map((joint, i) => {
    const name = joint.getName();
    const node = entity.findByName(name);
    if (!node) throw new Error(`The skirmisher has no joint '${name}'`);
    return { name, node, bind: new pc.Mat4().set(inverse.getElement(i, [])), pose: new pc.Mat4() };
  });
  const vertices = Array.from({ length: points.getCount() }, (_, i) => {
    const shares = weights.getElement<number[]>(i, []);
    return {
      point: new pc.Vec3(...points.getElement<Vector>(i, [0, 0, 0])),
      influences: joints.getElement<number[]>(i, []).flatMap((joint, k) => {
        const bone = bones[joint];
        const share = shares[k] ?? 0;
        return bone && share > 0 ? [{ ...bone, share }] : [];
      }),
    };
  });
  const feet = SIDES.map((side) => {
    const names = new Set([`foot.${side}`, `toes.${side}`, `lowerleg.${side}`]);
    const foot = vertices.filter(
      ({ influences }) => influences.length > 0 && influences.every(({ name }) => names.has(name)),
    );
    if (foot.length === 0) throw new Error(`The skirmisher has no foot geometry on ${side}`);
    return foot;
  });
  const transformed = new pc.Vec3();
  return () => {
    for (const { bind, node, pose } of bones) pose.mul2(node.getWorldTransform(), bind);
    return feet.map((foot) =>
      foot.reduce((lowest, { point, influences }) => {
        const height = influences.reduce(
          (y, { pose, share }) => y + pose.transformPoint(point, transformed).y * share,
          0,
        );
        return Math.min(lowest, height - FLOOR);
      }, Infinity),
    );
  };
}

let rig: Rig;
let model: pc.Entity;
let feet: Awaited<ReturnType<typeof footHeights>>;
beforeAll(async () => {
  const { entity, tracks } = await buildBones(look.model);
  model = entity;
  entity.setLocalScale(look.scale, look.scale, look.scale);
  entity.setEulerAngles(0, 37, 0);
  rig = createRig(entity, look, tracks, () => []);
  feet = await footHeights(entity);
});

beforeEach(() => {
  model.setEulerAngles(0, 37, 0);
  model.setPosition(ORIGIN);
});

const { idle, sneak, walk, run, left, right, throw: throwClip } = look.clips;
// Slowing to stab selects Walking_A even while the goblin stands upright.
const strides = [sneak, walk, run, left, right] as const;
function strikeOf(skill: string) {
  const strike = look.strikes.find((candidate) => candidate.skill === skill);
  if (!strike) throw new Error(`The skirmisher has no ${skill} animation`);
  return strike;
}
const stab = strikeOf('goblin-stab');
const lunge = strikeOf('goblin-lunge');
const shout = strikeOf('goblin-shout');
const attacks = look.strikes.flatMap(({ skill, clip, end, recovery }) => [
  { name: skill, clip, start: 0, end },
  ...(recovery
    ? [{ name: `${skill} recovery`, clip: recovery.clip, start: recovery.from, end: recovery.to }]
    : []),
]);
const ranges = [
  {
    name: 'stationary crouch',
    clip: idle.clip,
    start: 0,
    end: idle.seconds,
    stride: null,
    crouch: true,
  },
  ...[sneak, left, right].map((stride) => ({
    name: `crouched ${stride.clip}`,
    clip: stride.clip,
    start: 0,
    end: stride.seconds,
    stride,
    crouch: true,
  })),
  {
    name: 'throw',
    clip: throwClip.clip,
    start: throwClip.from,
    end: throwClip.to,
    stride: null,
    crouch: false,
  },
  {
    name: 'crouched throw',
    clip: throwClip.clip,
    start: throwClip.from,
    end: throwClip.to,
    stride: null,
    crouch: true,
  },
  ...[
    ...Object.values(look.clips.dodge),
    look.clips.guard,
    look.clips.parry,
    look.clips.jarred,
    look.clips.flinch,
    look.clips.reel,
  ].map(({ clip, from, to }) => ({
    name: clip,
    clip,
    start: from,
    end: to,
    stride: null,
    crouch: false,
  })),
] as const;

it.each(ranges)(
  'keeps the skirmisher’s feet above the floor during $name',
  ({ name, clip, start, end, stride, crouch }) => {
    const samples = Math.ceil((end - start) * 120);
    let clearance = 0;
    for (let frame = 0; frame <= samples; frame++) {
      const time = start + ((end - start) * frame) / samples;
      rig.pose({ clip, time, legsWalk: false }, { stride, time, twist: stride ? 27 : 0 }, crouch);
      const heights = feet();
      const contact = Math.min(...heights);
      const message = `${name} at ${time.toFixed(3)}s`;
      expect(contact, message).toBeGreaterThanOrEqual(0);
      expect(contact, message).toBeLessThanOrEqual(SUPPORT);
      if (clip === idle.clip) expect(Math.max(...heights), message).toBeLessThanOrEqual(SUPPORT);
      clearance = Math.max(clearance, ...heights);
    }
    if (stride) expect(clearance, 'the swinging foot lifts').toBeGreaterThan(0.02);
  },
);

it.each(strides)('keeps the feet clear while stepping in $clip', (stride) => {
  for (const legsWalk of [true, false]) {
    const nearest = { l: Infinity, r: Infinity };
    const swing = { l: 0, r: 0 };
    let highest = 0;
    const samples = Math.ceil(stride.seconds * 120);
    for (let frame = 0; frame <= samples; frame++) {
      const time = (frame / samples) * stride.seconds;
      rig.pose(
        legsWalk
          ? { clip: stab.clip, time: stab.drawn, legsWalk }
          : { clip: stride.clip, time, legsWalk },
        { stride, time, twist: 22 },
        false,
      );
      const heights = feet();
      const contact = Math.min(...heights);
      expect(
        contact,
        `${stride.clip} at ${time.toFixed(3)}s (layered ${String(legsWalk)})`,
      ).toBeGreaterThanOrEqual(0);
      for (const [index, side] of SIDES.entries()) {
        const height = heights[index] ?? Infinity;
        nearest[side] = Math.min(nearest[side], height);
        swing[side] = Math.max(swing[side], height);
      }
      highest = Math.max(highest, contact);
    }
    for (const side of SIDES) {
      expect(nearest[side], `the ${side} foot makes contact`).toBeLessThanOrEqual(SUPPORT);
      expect(swing[side], `the ${side} foot lifts between plants`).toBeGreaterThan(0.02);
    }
    if (stride === run) expect(highest, 'the run has an airborne phase').toBeGreaterThan(0.02);
  }
});

it.each([
  { stride: sneak, side: 'l', from: 0.02, to: 0.4, twist: 12 },
  { stride: walk, side: 'l', from: 0.14, to: 0.21, twist: 22 },
  { stride: run, side: 'l', from: 0.17, to: 0.21, twist: 0 },
  { stride: left, side: 'l', from: 0.21, to: 0.17, twist: 14 },
  { stride: right, side: 'r', from: 0.67, to: 0.71, twist: -18 },
] as const)(
  'keeps the supporting foot in place on the floor during $stride.clip',
  ({ stride, side, from, to, twist }) => {
    const foot = model.findByName(`foot.${side}`);
    if (!foot) throw new Error('Missing ankle');
    // Cover the same amount of ground that gait.ts uses to advance a cycle.
    const angle = (stride.towards + twist) * pc.math.DEG_TO_RAD;
    const travel = model
      .getWorldTransform()
      .transformVector(new pc.Vec3(Math.sin(angle), 0, Math.cos(angle)).mulScalar(stride.metres));
    const anchor = new pc.Vec3();
    for (let frame = 0; frame <= 24; frame++) {
      const phase = from + ((to - from) * frame) / 24;
      const time = phase * stride.seconds;
      const displacement = travel.clone().mulScalar(phase - from);
      model.setPosition(displacement.add(ORIGIN));
      rig.pose({ clip: stride.clip, time, legsWalk: false }, { stride, time, twist }, false);
      const at = foot.getPosition();
      if (frame === 0) anchor.copy(at);
      const message = `${stride.clip} at phase ${phase.toFixed(3)}`;
      const height = feet()[SIDES.indexOf(side)] ?? Infinity;
      expect(height, message).toBeLessThanOrEqual(SUPPORT);
      expect(Math.hypot(at.x - anchor.x, at.z - anchor.z), message).toBeLessThan(SLIDE);
    }
  },
);

it.each(attacks)('keeps the feet and claws clear during $name', ({ name, clip, start, end }) => {
  const samples = Math.ceil((end - start) * 120);
  let apex = 0;
  for (let frame = 0; frame <= samples; frame++) {
    const time = start + ((end - start) * frame) / samples;
    rig.pose({ clip, time, legsWalk: false }, { stride: null, time, twist: 0 }, false);
    const height = Math.min(...feet());
    const message = `${name} at ${time.toFixed(3)}s`;
    expect(height, message).toBeGreaterThanOrEqual(0);
    if (clip === lunge.clip && time > lunge.drawn && time < LUNGE_LANDING) {
      if (time >= lunge.contact && time <= lunge.through) apex = Math.max(apex, height);
    } else {
      expect(height, message).toBeLessThanOrEqual(SUPPORT);
    }
  }
  if (clip === lunge.clip) expect(apex, 'the lunge leaves the ground').toBeGreaterThan(0.02);
});

it.each([
  { strike: stab, side: 'l', from: stab.drawn, to: stab.through },
  { strike: lunge, side: 'r', from: 0, to: lunge.drawn },
  { strike: lunge, side: 'r', from: LUNGE_LANDING, to: lunge.end },
  { strike: shout, side: 'l', from: 0, to: shout.end },
  { strike: shout, side: 'r', from: 0, to: shout.end },
] as const)(
  'holds the braced $side foot in $strike.skill from $from to $to',
  ({ strike, side, from, to }) => {
    const foot = model.findByName(`foot.${side}`);
    if (!foot) throw new Error('Missing ankle');
    const anchor = new pc.Vec3();
    for (let frame = 0; frame <= 60; frame++) {
      const time = from + ((to - from) * frame) / 60;
      rig.pose(
        { clip: strike.clip, time, legsWalk: false },
        { stride: null, time, twist: 0 },
        false,
      );
      const at = foot.getPosition();
      if (frame === 0) anchor.copy(at);
      const message = `${strike.skill} at ${time.toFixed(3)}s`;
      const height = feet()[SIDES.indexOf(side)] ?? Infinity;
      expect(height, message).toBeLessThanOrEqual(SUPPORT);
      expect(Math.hypot(at.x - anchor.x, at.z - anchor.z), message).toBeLessThan(SLIDE);
    }
  },
);

it('holds the supporting ankles in a crouch and through the throw', () => {
  for (const [side, clip, start, end] of [
    ['l', idle.clip, 0, idle.seconds],
    ['r', idle.clip, 0, idle.seconds],
    ['l', throwClip.clip, throwClip.from, 0.65],
    ['r', throwClip.clip, 0.65, throwClip.to],
  ] as const) {
    const foot = model.findByName(`foot.${side}`);
    if (!foot) throw new Error('Missing ankle');
    let first: pc.Vec3 | undefined;
    for (let frame = 0; frame <= 60; frame++) {
      const time = start + ((end - start) * frame) / 60;
      rig.pose(
        { clip, time, legsWalk: false },
        { stride: null, time, twist: 0 },
        clip === idle.clip,
      );
      const at = foot.getPosition();
      first ??= at.clone();
      expect(Math.hypot(at.x - first.x, at.z - first.z)).toBeLessThan(0.002);
    }
  }
});

it('matches planted feet to the distance covered by the crouched stride', () => {
  const foot = model.findByName('foot.l');
  if (!foot) throw new Error('Missing ankle');
  const first = new pc.Vec3();
  for (let i = 0; i <= 40; i++) {
    const time = (i / 100) * sneak.seconds;
    rig.pose(
      { clip: look.clips.guard.clip, time: look.clips.guard.to, legsWalk: true },
      { stride: sneak, time, twist: 0 },
      true,
    );
    expect(Math.min(...feet())).toBeGreaterThanOrEqual(0);
    const at = foot
      .getPosition()
      .clone()
      .sub(model.forward.clone().mulScalar((sneak.metres * look.scale * i) / 100));
    if (i === 0) first.copy(at);
    expect(at.distance(first)).toBeLessThan(0.002);
  }
});

it('keeps the same plant when a walk becomes a run and then a moving stab', () => {
  const practice = entry(ROOMS, 'practice');
  const spawns = practice.spawns.map((spawn, i) =>
    i === 0 ? { ...spawn, character: look.id, facing: 0 } : spawn,
  );
  const duel = createDuel({ room: { ...practice, spawns }, seed: 1, world: new FakeWorld([]) });
  const gaitOf = createGaits(duel, [look, look], () => true);
  const foot = model.findByName('toes.l');
  if (!foot) throw new Error('Missing toes');
  const at = (expected: typeof walk): pc.Vec3 => {
    const gait = gaitOf(0, 1);
    expect(gait.stride).toBe(expected);
    const body = duel.sim.characters[0];
    if (!body) throw new Error('Missing skirmisher');
    const { x, z } = body.position;
    model.setPosition(x, FLOOR, z);
    model.setEulerAngles(0, 0, 0);
    rig.pose(
      expected === sneak
        ? { clip: stab.clip, time: stab.drawn, legsWalk: true }
        : { clip: expected.clip, time: gait.time, legsWalk: false },
      gait,
      false,
    );
    return foot.getPosition().clone();
  };
  const forward = { kind: 'move', character: 0, x: 0, z: 1 } as const;
  duel.play([{ kind: 'aim', character: 0, x: 1, z: 100 }]);
  for (let i = 0; i < 16; i++) duel.tick();
  duel.play([{ ...forward, pace: 'walk' }]);
  for (let i = 0; i < 7; i++) duel.tick();
  const mark = at(walk);
  duel.play([{ ...forward, pace: 'run' }]);
  duel.tick();
  expect(at(run).distance(mark)).toBeLessThan(SUPPORT);
  duel.play([{ kind: 'use', character: 0, skill: stab.skill }]);
  duel.tick();
  expect(at(sneak).distance(mark)).toBeLessThan(SUPPORT);
});
