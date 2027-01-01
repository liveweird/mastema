// The looks of the characters against the models that they name. A clip time is a number in
// content/looks: these tests hold that it shows what it is there for.
import type { Held, Look, Part, Shape, Stride } from '../contracts/src/index.ts';
import { areaOf, TICKS_PER_SECOND, type SimCharacter } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { beforeAll, describe, expect, it } from 'vitest';

import { CHARACTERS, FIGHTS, ITEMS, LOOKS, ROOMS, SKILLS, entry } from '../apps/game/src/content';
import { createDuel } from '../apps/game/src/duel';
import { createShown, shownOf } from '../apps/game/src/render/characters/clips';
import { clipsOf, createRig, type Rig } from '../apps/game/src/render/characters/rig';
import { createSling } from '../apps/game/src/render/characters/sling';
import type { Posed } from '../apps/game/src/render/characters/stance';
import { buildBones, readSkeleton, type Skeleton, type Vector } from './skeleton';

const looks = Object.values(LOOKS);

/** The point that a blow is judged by, in the units of the file, from the node that is held. */
function tipOf({ node, shapes }: Held, model: Skeleton): Vector {
  const tips =
    shapes.length === 0
      ? model.points(node)
      : shapes.flatMap(({ at, turn, rings }) =>
          turn.x === 0 && turn.z === 0
            ? rings.map(({ up, x, z }): Vector => [at.x + x, at.y + up, at.z + z])
            : [],
        );
  if (tips.length === 0) throw new Error(`Nobody measured '${node}'`);
  return tips.reduce((highest, tip) => (tip[1] > highest[1] ? tip : highest));
}

const FREE: Posed = {
  kind: 'free',
  skill: null,
  elapsed: 0,
  left: 0,
  windup: 0,
  active: 0,
  recovery: 0,
  every: 0,
  fallen: 0,
  part: 1,
  own: true,
  sneaking: false,
  parrying: false,
  invulnerable: false,
  poisoned: false,
  alight: false,
  alongX: 0,
  alongZ: 0,
  tick: 0,
  jarred: null,
  torch: false,
  atDoor: false,
  drinking: false,
  wields: null,
  spent: 0,
};

const partsOf = ({ clips, strikes }: Look): Part[] => {
  const { guard, parry, jarred, flinch, reel, feint, death, dodge } = clips;
  const { interact, pickUp, drink, throw: thrown } = clips;
  const recoveries = strikes.flatMap(({ recovery }) => recovery ?? []);
  const acts = [interact, pickUp, ...(drink ? [drink] : []), thrown, ...recoveries];
  return [guard, parry, jarred, flinch, reel, feint, death, ...acts, ...Object.values(dodge)];
};
/** What the hands hold: the weapon and what the right takes besides, and what the left holds. */
const heldBy = ({ weapon, second, shield }: Look): (Held | null)[] => [weapon, second, shield];
const RIGHT_HAND = ['handslot.r', 'handslot.r', 'handslot.l'] as const;
/** What strikes with no thing in a hand, by the skill: the bone that gets there. */
const LIMBS: Readonly<Record<string, string>> = { kick: 'toes.r' };

/** What the right hand strikes with for a skill: the thing of the weapon that gives it, or his own. */
function heldFor({ weapon, second }: Look, skill: string): Held {
  const does = second?.wielded ? entry(ITEMS, second.wielded).wield : null;
  return second && does?.skills.some((swap) => swap.skill === skill) ? second : weapon;
}

const isBow = (item: Held | null): boolean =>
  item?.shapes.some(({ what }) => what === 'bow') === true;

const stridesOf = ({ clips: { sneak, walk, run, left, right } }: Look): Stride[] => [
  sneak,
  walk,
  run,
  left,
  right,
];

const shapesOf = (look: Look): Shape[] => [
  ...look.attached.flatMap(({ shapes }) => shapes),
  ...heldBy(look).flatMap((item) => item?.shapes ?? []),
];

/**
 * The highest point of the body, of its head or of what it wears, in units of the file, without what
 * is mirrored.
 */
function topOf(bones: pc.Entity, look: Look, model: Skeleton): number {
  const head = bones.findByName('head');
  const tops = look.attached.flatMap(({ bone, shapes }) =>
    shapes.flatMap(({ at, turn, mirrored, rings }) => {
      if (mirrored) return [];
      const turned = new pc.Quat().setFromEulerAngles(turn.x, turn.y, turn.z);
      return rings.map(({ up, x, z }) => {
        const point = turned.transformVector(new pc.Vec3(x, up, z));
        point.add(new pc.Vec3(at.x, at.y, at.z));
        return bones.findByName(bone)?.getWorldTransform().transformPoint(point).y ?? 0;
      });
    }),
  );
  // A head that the file keeps is a part of the body, and nothing that it wears.
  for (const { bone, point } of model.skinned((node) => !look.without.includes(node.getName()))) {
    const moved = bones
      .findByName(bone)
      ?.getWorldTransform()
      .transformPoint(new pc.Vec3(...point));
    tops.push(moved?.y ?? 0);
  }
  for (const name of look.gear) {
    const node = bones.findByName(name);
    if (!node || node.parent !== head) continue;
    for (const point of model.points(name)) {
      tops.push(node.getWorldTransform().transformPoint(new pc.Vec3(...point)).y);
    }
  }
  return Math.max(...tops);
}

const stands = { stride: null, time: 0, twist: 0 };

/**
 * How far a standing foot slides at a pace, as a share of the way that the body goes meanwhile. A
 * sneak bends the knees.
 */
function slideOf(rig: Rig, bones: pc.Entity, look: Look, pace: 'sneak' | 'walk' | 'run'): number {
  const stride = look.clips[pace];
  const samples = 400;
  const places = Array.from({ length: samples + 1 }, (_, i) => {
    const gait = { stride, time: (i / samples) * stride.seconds, twist: 0 };
    rig.pose(shownOf(look, FREE, gait, createShown()), gait, pace === 'sneak');
    return ['toes.l', 'toes.r'].map((toes) => bones.findByName(toes)?.getPosition().clone());
  });
  const steps = places.slice(1).flatMap((feet, i) =>
    feet.flatMap((to, foot) => {
      const from = places[i]?.[foot];
      return from && to ? [{ height: from.y, x: to.x - from.x, z: to.z - from.z }] : [];
    }),
  );
  const floor = Math.min(...steps.map(({ height }) => height));
  const standing = steps.filter(({ height }) => height < floor + 0.01);
  const slid = standing.reduce(
    (sum, { x, z }) => sum + Math.hypot(x * samples, z * samples + stride.metres),
    0,
  );
  return slid / standing.length / stride.metres;
}

const PRACTICE = entry(ROOMS, 'practice');
const fighters = createDuel({
  room: PRACTICE,
  seed: 1,
  world: new FakeWorld(PRACTICE.boxes),
}).sim.characters;

// The clips are most of a file, and `make assets` keeps those that the looks name.
it.each([...new Set(looks.map(({ model }) => model))])(
  'the file of %s has the clips that its looks name and no other: else run `make assets`',
  async (name) => {
    const named = looks.filter(({ model }) => model === name).flatMap((look) => [...clipsOf(look)]);

    expect((await readSkeleton(name)).clips.toSorted()).toEqual([...new Set(named)].sort());
  },
);

it('gives a grip to each whom a fight hands a torch', () => {
  const bearers = Object.values(FIGHTS).flatMap(({ spawns, torches }) =>
    torches.map((spawn) => spawns[spawn]?.character ?? ''),
  );

  expect(bearers).toContain('goblin-skirmisher');
  for (const id of bearers) expect(entry(LOOKS, id).torch, id).not.toBeNull();
});

describe.each(looks)('the look of $id', (look) => {
  let model: Skeleton;
  /** The models that what the hands hold is from. */
  let heldFrom: Skeleton[];
  let bones: pc.Entity;
  let rig: Rig;
  beforeAll(async () => {
    model = await readSkeleton(look.model);
    heldFrom = await Promise.all(
      heldBy(look).map((item) => readSkeleton(item?.model ?? look.model)),
    );
    const { entity, tracks } = await buildBones(look.model);
    bones = entity;
    rig = createRig(entity, look, tracks, () => []);
  });

  it('names clips that the model has, and times within them', () => {
    for (const { clip, from, to } of partsOf(look)) {
      expect(to, clip).toBeGreaterThan(from);
      expect(to, clip).toBeLessThanOrEqual(model.seconds(clip) + 1e-3);
    }
    for (const { clip, drawn, contact, through, end } of look.strikes) {
      expect([drawn, contact, through, end], clip).toEqual(
        [drawn, contact, through, end].sort((a, b) => a - b),
      );
      expect(end, clip).toBeLessThanOrEqual(model.seconds(clip) + 1e-3);
    }
    for (const { clip, seconds } of [look.clips.idle, ...stridesOf(look)]) {
      expect(seconds, clip).toBeCloseTo(model.seconds(clip), 3);
    }
  });

  it('has the 41 bones, and every clip that it names', () => {
    expect(model.bones).toBe(41);
    for (const clip of clipsOf(look)) expect(model.seconds(clip), clip).toBeGreaterThan(0);
  });

  it('names gear that the model has', () => {
    for (const name of look.gear) expect(model.nodeOf(name).getMesh(), name).not.toBeNull();
    for (const [i, item] of heldBy(look).entries()) {
      if (!item) continue;
      const node = heldFrom[i]?.nodeOf(item.node);
      expect(node?.getMesh(), item.node).toBeTruthy();
      // One that another model lends goes to the same hand.
      expect(node?.getParentNode()?.getName()).toBe(RIGHT_HAND[i]);
    }
  });

  // A guard has to be read from the figure, from above and at the distance of the camera.
  it('brings its left hand in front of the body when it guards, with a shield or without', () => {
    const reach = (kind: 'free' | 'guard'): number => {
      const posed: Posed = { ...FREE, kind, elapsed: 60, own: false };
      rig.pose(shownOf(look, posed, stands, createShown()), stands, false);
      return (bones.findByName('handslot.l')?.getPosition().z ?? 0) * look.scale;
    };
    expect(reach('guard')).toBeGreaterThan(reach('free') + 0.1);
  });

  // A field that is left out would be white.
  it('gives a colour to every field of the palette that is seen, and to no other', () => {
    const used = model.fields((node) =>
      node.getSkin() === null
        ? look.gear.includes(node.getName())
        : !look.without.includes(node.getName()),
    );
    for (const [i, item] of heldBy(look).entries()) {
      if (!item || item.shapes.length > 0) continue;
      const fields = heldFrom[i]?.fields((node) => node.getName() === item.node);
      for (const field of fields ?? []) used.add(field);
    }
    const painted = new Set(shapesOf(look).map(({ what }) => what));
    for (const { what, column, row } of look.palette) {
      if (painted.has(what)) used.add(`${String(column)},${String(row)}`);
    }
    expect(look.palette.map(({ what }) => what)).toEqual(expect.arrayContaining([...painted]));

    expect(
      look.palette.map(({ column, row }) => `${String(column)},${String(row)}`).sort(),
    ).toEqual([...used].sort());
  });

  // The game leaves such curves out, for the look sets the size of the head.
  it('uses no clip that changes the size of a bone', () => {
    const clips = [...partsOf(look), ...stridesOf(look), ...look.strikes, look.clips.idle];
    for (const { clip } of clips) expect(model.resizes(clip), clip).toBeLessThan(0.01);
  });

  // Longer legs go further in a step, so it is the reshaped body that walks here.
  it('knows how far and which way each stride goes', () => {
    for (const stride of stridesOf(look)) {
      const { clip, seconds, metres, towards } = stride;
      const samples = 400;
      const places = Array.from({ length: samples + 1 }, (_, i) => {
        const gait = { stride, time: (i / samples) * seconds, twist: 0 };
        rig.pose(shownOf(look, FREE, gait, createShown()), gait, false);
        return ['toes.l', 'toes.r'].map((toes) => {
          const { x, y, z } = bones.findByName(toes)?.getPosition() ?? pc.Vec3.ZERO;
          return { x, y, z };
        });
      });
      const steps = places.slice(1).flatMap((feet, i) =>
        feet.flatMap((to, foot) => {
          const from = places[i]?.[foot];
          return from ? [{ height: from.y, x: to.x - from.x, z: to.z - from.z }] : [];
        }),
      );
      // A foot stands while it is as low as it gets. The body goes the other way from it.
      const floor = Math.min(...steps.map(({ height }) => height));
      const standing = steps.filter(({ height }) => height < floor + 0.01);
      const mean = (axis: 'x' | 'z') =>
        -standing.reduce((sum, each) => sum + each[axis], 0) / standing.length;
      const [x, z] = [mean('x') * samples, mean('z') * samples];
      const went = Math.hypot(x, z);
      expect.soft(Math.abs(went - metres) / went, `${clip} goes ${String(went)}`).toBeLessThan(0.1);
      const angle = (Math.atan2(x, z) * 180) / Math.PI;
      expect(Math.abs(angle - towards), `${clip} goes to ${String(angle)}`).toBeLessThan(6);
    }
  });

  it('has rings that go up, or a shape would be seen from inside', () => {
    for (const { what, rings } of shapesOf(look)) {
      const heights = rings.map(({ up }) => up);
      expect(heights.length, what).toBeGreaterThan(1);
      expect(heights, what).toEqual(heights.toSorted((a, b) => a - b));
    }
  });

  // A second blade or a bow in the left hand is picture alone: the rules give such a one no shield.
  it('holds a shield when its character has one, and else nothing, a second blade or a bow', () => {
    const { shield, skills } = entry(CHARACTERS, look.id);
    const blade =
      look.weapon.shapes.length > 0 &&
      JSON.stringify(look.shield?.shapes) === JSON.stringify(look.weapon.shapes);
    const shoots = skills.some((skill) => entry(SKILLS, skill).ammunition !== null);
    const bow = shoots && isBow(look.shield);

    expect(look.shield === null || blade || bow).toBe(!shield);
  });

  it('takes a thing up only for skills that its character has', () => {
    const { skills } = entry(CHARACTERS, look.id);
    for (const item of heldBy(look)) {
      for (const skill of item?.only?.for ?? []) expect(skills).toContain(skill);
    }
    // What the right hand takes besides the weapon is never there at the same time.
    if (look.second?.wielded) {
      // The thing of a weapon takes the place of his own, and is for no skill alone.
      expect(Object.keys(ITEMS)).toContain(look.second.wielded);
      expect([look.weapon.wielded, look.second.only, look.shield?.wielded ?? null]).toEqual([
        null,
        null,
        null,
      ]);
    } else if (look.second) {
      const first = look.weapon.only?.for;
      expect(first).toBeDefined();
      for (const skill of look.second.only?.for ?? []) expect(first).not.toContain(skill);
      expect(look.second.only).not.toBeNull();
    }
  });

  it('hangs on its body what it takes up only for some skills, and takes it in hand again', () => {
    const height = entry(CHARACTERS, look.id).height;
    rig.pose(shownOf(look, FREE, stands, createShown()), stands, false);
    for (const [i, item] of heldBy(look).entries()) {
      if (!item?.only) continue;
      const hand = bones.findByName(RIGHT_HAND[i] ?? '');
      // The bones of the test carry no meshes: a node of another model stands in as one by its name.
      let node = hand?.findByName(item.node);
      if (!node) {
        node = new pc.GraphNode(item.node);
        hand?.addChild(node);
      }
      const { stowed } = item.only;
      const bone = bones.findByName(stowed.bone);
      if (!bone) throw new Error('The model lacks a part');
      const before = node.getPosition().clone();
      const put = createSling(node, bone, stowed);

      put(true);

      const at = node.getPosition().clone().mulScalar(look.scale);
      expect(Math.hypot(at.x, at.z), item.node).toBeLessThan(0.55);
      expect(at.y, item.node).toBeGreaterThan(height * 0.2);
      expect(at.y, item.node).toBeLessThan(height * 0.75);

      put(false);

      expect(node.parent).toBe(hand);
      expect(node.getPosition().distance(before)).toBeLessThan(1e-6);
    }
  });

  it('has a place on its back for what that hand holds, if it can hold a torch', () => {
    if (!look.torch) return;
    expect(look.torch.shield !== null).toBe(look.shield !== null);
  });

  // The torch fills the shield hand (docs/design/combat.md).
  it.skipIf(!look.torch?.shield)('hangs it behind its back, and takes it up again', () => {
    const { shield, torch } = look;
    const back = torch?.shield;
    if (!shield || !back) return;
    rig.pose(shownOf(look, FREE, stands, createShown()), stands, false);
    const node = bones.findByName(shield.node);
    const bone = bones.findByName(back.bone);
    const chest = bones.findByName('chest');
    if (!node || !bone || !chest) throw new Error('The model lacks a part');
    const onTheArm = {
      parent: node.parent,
      at: node.getPosition().clone(),
      turn: node.getRotation().clone(),
    };
    const sling = createSling(node, bone, back);

    sling(true);

    // One whose back is built bent, as a goblin's, is measured with the bend taken out again, which
    // turns about the foot of his spine.
    const spine = bones.findByName('spine')?.getPosition();
    if (!spine) throw new Error('The model lacks a spine');
    const bent = look.bones
      .filter(({ bone }) => bone === 'spine' || bone === 'chest')
      .reduce((sum, { lean }) => sum + lean, 0);
    const straight = new pc.Quat().setFromAxisAngle(pc.Vec3.RIGHT, -bent);
    // It faces +z: behind it is -z. The shield covers the back, neither the floor nor the head.
    const at = node.getPosition().clone().sub(spine);
    straight.transformVector(at, at).add(spine).mulScalar(look.scale);
    expect(at.z).toBeLessThan(-0.2);
    expect(at.z).toBeGreaterThan(-0.6);
    expect(Math.abs(at.x)).toBeLessThan(0.15);
    const height = entry(CHARACTERS, look.id).height;
    expect(at.y).toBeGreaterThan(height * 0.45);
    expect(at.y).toBeLessThan(height * 0.8);
    // Its face, which is along its own +z, looks back. A bow has none: its +z is the way it bends,
    // and it lies flat on the back.
    const face = node.getRotation().transformVector(pc.Vec3.BACK, new pc.Vec3());
    straight.transformVector(face, face);
    if (isBow(shield)) expect(Math.abs(face.z)).toBeLessThan(0.35);
    else expect(face.z).toBeLessThan(-0.9);

    sling(false);

    expect(node.parent).toBe(onTheArm.parent);
    expect(node.getPosition().distance(onTheArm.at)).toBeLessThan(1e-6);
    expect(node.getRotation().equalsApprox(onTheArm.turn)).toBe(true);
  });

  // The simulation counts its body to this height. Ears may stand higher, as a crest would.
  it('is as tall as its body when it stands', () => {
    const body = entry(CHARACTERS, look.id);
    rig.pose(shownOf(look, FREE, stands, createShown()), stands, false);
    const top = topOf(bones, look, model) * look.scale;

    expect(Math.abs(top - body.height), `${String(top)} m`).toBeLessThan(0.05);
  });

  describe.each(look.strikes)('$skill', (strike) => {
    const skill = entry(SKILLS, strike.skill);
    const [windup = 0, active = 0, recovery = 0] = [skill.windup, skill.active, skill.recovery].map(
      (seconds) => Math.round(seconds * TICKS_PER_SECOND),
    );
    const shield = skill.needsHand ? look.shield : null;
    const held = shield ?? heldFor(look, strike.skill);
    const limb = LIMBS[strike.skill];
    let tip: Vector | undefined;
    /** Where the blow is after so many ticks, in metres from the feet, with the body facing +z. */
    const blowAt = (elapsed: number): Vector => {
      const doing = { windup, active, recovery, elapsed, left: 0, part: 1, skill: strike.skill };
      rig.pose(
        shownOf(look, { ...FREE, ...doing, kind: 'attack' }, stands, createShown()),
        stands,
        false,
      );
      tip ??=
        shield || limb ? [0, 0, 0] : tipOf(held, heldFrom[held === look.second ? 1 : 0] ?? model);
      const name = limb ?? held.node;
      const node = bones.findByName(name);
      if (!node) throw new Error(`There is no '${name}'`);
      const at = new pc.Vec3(...tip).mulScalar(limb ? 1 : held.size);
      const { x, y, z } = node.getWorldTransform().transformPoint(at).mulScalar(look.scale);
      return [x, y, z];
    };

    // A blow of the hand has a place where it hits. A shot, a call and what is done to oneself do not.
    const reaches = skill.aim.kind !== 'line' && skill.aim.kind !== 'self';

    // Nor does a wave of the hand that puts out a flame across the room: no blade gets there.
    it.skipIf(!reaches || skill.quenches)(
      'is where it can hit, on the first tick on which it can',
      () => {
        const body = fighters[0];
        if (!body) throw new Error('The practice room is empty');
        const ahead: SimCharacter = {
          ...body,
          position: { x: 0, y: 0, z: 0 },
          facing: { x: 0, z: 1 },
          intent: { ...body.intent, aiming: false },
        };
        const area = areaOf(ahead, skill);
        const [x, , z] = blowAt(windup);

        expect(Math.hypot(x - area.x, z - area.z)).toBeLessThan(area.radius);
        const angle = Math.abs((Math.atan2(x - area.x, z - area.z) * 180) / Math.PI);
        if (area.kind === 'cone') expect(angle).toBeLessThan(area.arc / 2);
      },
    );

    it.skipIf(!reaches)('is quick when it strikes, and slower before and after', () => {
      const speeds = Array.from({ length: windup + active + recovery - 1 }, (_, i) => {
        const [a, b] = [blowAt(i), blowAt(i + 1)];
        return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      });
      const fastest = speeds.indexOf(Math.max(...speeds)) + 1;

      expect(fastest).toBeGreaterThan(windup - 3);
      expect(fastest).toBeLessThan(windup + active);
    });
  });
});

// Death_A translates the hand slots away from the hands unless the look fixes their offsets.
it('keeps the skirmisher’s knife and shield in its fists as it falls', async () => {
  const look = entry(LOOKS, 'goblin-skirmisher');
  const { entity, tracks } = await buildBones(look.model);
  const rig = createRig(entity, look, tracks, () => []);
  const { clip, from, to } = look.clips.death;
  for (const side of ['r', 'l']) {
    const slot = entity.findByName(`handslot.${side}`);
    if (!slot) throw new Error('Missing hand slot');
    rig.pose(shownOf(look, FREE, stands, createShown()), stands, false);
    const grip = slot.getLocalPosition().clone();
    for (const time of [from, (from + to) / 2, to]) {
      rig.pose({ clip, time, legsWalk: false }, stands, false);
      expect(slot.getLocalPosition().distance(grip) * look.scale).toBeLessThan(0.01);
    }
  }
});

// The crouch of a sneak is in the code and shortens every step alike, so feet are compared by the
// share of the way that they slide: a faster sneak slides more metres a second.
describe('the feet of the Rogue', () => {
  it.each(['sneak', 'walk', 'run'] as const)(
    'slide no more than those of the Warrior at a %s',
    async (pace) => {
      const [rogue = 1, warrior = 0] = await Promise.all(
        ['rogue', 'warrior'].map(async (id) => {
          const look = entry(LOOKS, id);
          const { entity, tracks } = await buildBones(look.model);
          return slideOf(
            createRig(entity, look, tracks, () => []),
            entity,
            look,
            pace,
          );
        }),
      );

      expect(rogue).toBeLessThanOrEqual(warrior + 1e-6);
    },
  );
});
