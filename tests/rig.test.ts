// The skeleton of each character as the game holds it, on the real models: where the body is drawn,
// which way it faces and where its feet go.
import type { Look } from '../contracts/src/index.ts';
import { TICKS_PER_SECOND } from '@mastema/sim';
import * as pc from 'playcanvas';
import { beforeAll, describe, expect, it } from 'vitest';

import { CHARACTERS, entry, LOOKS, SKILLS } from '../apps/game/src/content';
import { createShown, type Shown, shownOf } from '../apps/game/src/render/characters/clips';
import type { Gait } from '../apps/game/src/render/characters/gait';
import { createRig, type Rig } from '../apps/game/src/render/characters/rig';
import { skinOf } from '../apps/game/src/render/characters/rings';
import type { Posed } from '../apps/game/src/render/characters/stance';
import { BREATH, breathOf, GUARDED } from '../apps/game/src/render/characters/tired';
import { isEnemy } from '../apps/game/src/level-factors';
import { buildBones } from './skeleton';

/** How far from the simulation's place a body may be drawn, in metres. */
const NEAR = 0.06;

const STANDS: Gait = { stride: null, time: 0, twist: 0 };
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
const GUARD: Posed = { ...FREE, kind: 'guard', elapsed: 60 };

const upTo = (ticks: number): number[] => Array.from({ length: ticks }, (_, i) => i);
const inTicks = (seconds: number): number => Math.round(seconds * TICKS_PER_SECOND);

/** Everything that a character can be doing, tick by tick. */
function everything(id: string): Posed[] {
  const { skills, dodge } = entry(CHARACTERS, id);
  const [active, recovery] = [inTicks(dodge.duration), inTicks(dodge.recovery)];
  return [
    ...upTo(64).map((tick): Posed => ({ ...FREE, tick })),
    ...upTo(70).flatMap((elapsed): Posed[] => [
      { ...GUARD, elapsed },
      { ...GUARD, elapsed, parrying: true },
      { ...GUARD, elapsed: 70, jarred: elapsed },
      { ...FREE, kind: 'stagger', elapsed, left: 72 - elapsed },
      { ...FREE, kind: 'dead', fallen: elapsed },
    ]),
    ...upTo(12).flatMap((elapsed): Posed[] => [
      { ...FREE, kind: 'feint', elapsed, left: 12 - elapsed },
      { ...FREE, kind: 'stagger', elapsed, left: 12 - elapsed },
    ]),
    ...[
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
      [0.8, 0.6],
    ].flatMap(([alongX = 0, alongZ = 0]) =>
      upTo(active + recovery).map((elapsed): Posed => ({
        ...FREE,
        kind: 'dodge',
        elapsed,
        active,
        recovery,
        alongX,
        alongZ,
      })),
    ),
    ...skills.flatMap((name) => {
      const skill = entry(SKILLS, name);
      const [windup, strikes, after] = [skill.windup, skill.active, skill.recovery].map(inTicks);
      const [w = 0, a = 0, r = 0] = [windup, strikes, after];
      return upTo(w + a + r).map((elapsed): Posed => ({
        ...FREE,
        kind: 'attack',
        skill: name,
        windup: w,
        active: a,
        recovery: r,
        elapsed,
      }));
    }),
  ];
}

/** How far one bone is wrung against the one it hangs on, in degrees. A bent back is not wrung. */
const wrung = (from: pc.GraphNode, to: pc.GraphNode): number => {
  const { y, w } = from.getRotation().clone().invert().mul(to.getRotation());
  return turn(0, 2 * Math.atan2(y, w) * pc.math.RAD_TO_DEG);
};
const between = (a: pc.Quat, b: pc.Quat): number =>
  2 *
  Math.acos(Math.min(1, Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w))) *
  pc.math.RAD_TO_DEG;
const turn = (from: number, to: number): number => ((((to - from) % 360) + 540) % 360) - 180;

describe.each(Object.values(LOOKS))('the skeleton of $id', (look: Look) => {
  let model: pc.Entity;
  let rig: Rig;
  const shown: Shown = createShown();
  const hold = (doing: Posed, gait = STANDS, sneaking = false): void => {
    rig.pose(shownOf(look, doing, gait, shown), gait, sneaking);
  };
  const bone = (name: string): pc.GraphNode => {
    const found = model.findByName(name);
    if (!found) throw new Error(`There is no bone '${name}'`);
    return found;
  };
  beforeAll(async () => {
    const { entity, tracks } = await buildBones(look.model);
    model = entity;
    // As models.ts sizes what a hand holds, before the skeleton is made.
    for (const item of [look.weapon, look.shield]) {
      if (item) entity.findByName(item.node)?.setLocalScale(item.size, item.size, item.size);
    }
    rig = createRig(entity, look, tracks);
  });

  /** How far the body is drawn from its place, in metres. */
  const astray = (): number => {
    const { x, z } = bone('hips').getPosition();
    return Math.hypot(x, z) * look.scale;
  };

  // The clips travel by themselves. If the picture did too, he would strike at what is not there.
  it('is drawn where the simulation has it, whatever it does', () => {
    for (const doing of everything(look.id)) {
      for (const sneaking of [false, true]) {
        hold(doing, STANDS, sneaking);
        expect(astray(), JSON.stringify(doing)).toBeLessThan(NEAR);
        expect(bone('root').getPosition().length()).toBeLessThan(1e-6);
      }
    }
  });

  const { sneak, walk, run, left, right } = look.clips;
  const ways = [
    [sneak, 1],
    [sneak, -1],
    [walk, 1],
    [walk, -1],
    [run, 1],
    [left, 1],
    [left, -1],
    [right, 1],
    [right, -1],
  ] as const;
  const TWISTS = [-30, 0, 30];
  /** Every clip of the legs at times all through it, and every twist. */
  const gaits = ways.flatMap(([stride]) =>
    TWISTS.flatMap((twist) =>
      upTo(16).map((i): Gait => ({ stride, twist, time: (i / 16) * stride.seconds })),
    ),
  );

  it('is drawn there too while it walks', () => {
    for (const gait of gaits) {
      for (const doing of [FREE, GUARD]) {
        hold(doing, gait);
        expect(astray(), JSON.stringify(gait)).toBeLessThan(NEAR);
      }
    }
  });

  it('keeps chest and arms as the guard has them while the legs walk', () => {
    hold(GUARD);
    const chest = bone('chest').getRotation().clone();
    const hand = bone('hand.l').getRotation().clone();

    for (const gait of gaits) {
      hold(GUARD, gait);
      expect(between(chest, bone('chest').getRotation()), JSON.stringify(gait)).toBeLessThan(1);
      expect(between(hand, bone('hand.l').getRotation()), JSON.stringify(gait)).toBeLessThan(1);
    }
  });

  /** An enemy alone shows that it is tired: the player has his bar. */
  const ofAnEnemy = it.runIf(isEnemy(entry(CHARACTERS, look.id)));
  /** Holds it as one who is this far out of breath, at this point of a breath. */
  const pant = (spent: number, breath: number, gait = STANDS, doing = FREE): void => {
    const winded = { spent, breath, guard: doing.kind === 'guard' };
    rig.pose(shownOf(look, doing, gait, shown), gait, false, 0, winded);
  };
  const height = (name: string): number => bone(name).getPosition().y * look.scale;
  /** How far down the face looks, in degrees: 0 is straight ahead. */
  const faceDown = (): number => {
    const ahead = bone('head')
      .getRotation()
      .transformVector(new pc.Vec3(0, 0, 1), new pc.Vec3());
    return Math.asin(-ahead.y) * pc.math.RAD_TO_DEG;
  };
  /** Where every bone is and how it lies. */
  const whole = (): number[] => {
    const all: number[] = [];
    model.forEach((node) => {
      const { x, y, z } = node.getPosition();
      const turned = node.getRotation();
      all.push(x, y, z, turned.x, turned.y, turned.z, turned.w);
    });
    return all;
  };
  /** Every tick of one breath. */
  const BREATHS = upTo(BREATH).map((tick) => breathOf(tick + 1, 0));
  /** Standing, at times all through the clip in which it does. */
  const standing = upTo(16).map((i): Posed => ({ ...FREE, tick: i * 4 }));

  ofAnEnemy('stoops when it is out of breath, with head and arms down', () => {
    for (const breath of [-1, 1]) {
      hold(FREE);
      const [head, hand, other] = [height('head'), height('hand.r'), height('hand.l')];
      const forward = bone('head').getPosition().z * look.scale;
      pant(1, breath);

      expect(head - height('head'), String(breath)).toBeGreaterThan(0.03);
      expect(bone('head').getPosition().z * look.scale - forward).toBeGreaterThan(0.05);
      expect(height('hand.r')).toBeLessThan(hand);
      // A hand with a shield or a bow is held up: it comes no lower, and no higher with the stoop.
      const wide = look.shield || look.attached.some(({ bone }) => bone === 'handslot.l');
      if (!wide) expect(height('hand.l')).toBeLessThan(other);
      else if (breath < 0) expect(height('hand.l')).toBeCloseTo(other, 2);
    }
  });

  ofAnEnemy('heaves with each breath', () => {
    pant(1, -1);
    const [head, one, other] = ['head', 'upperarm.r', 'upperarm.l'].map(height);
    pant(1, 1);

    expect(height('head') - (head ?? 0)).toBeGreaterThan(0.04);
    // An arm that holds something off the floor may stay up, so the freer of the two shoulders.
    const rose = [height('upperarm.r') - (one ?? 0), height('upperarm.l') - (other ?? 0)];
    expect(Math.max(...rose)).toBeGreaterThan(0.07);
  });

  // The camera looks down at about 42 degrees: a face that hangs further is not seen, nor its eyes.
  ofAnEnemy('hangs its head, and keeps its face to be seen all through a breath', () => {
    for (const [gait, doing] of [
      ...standing.map((doing) => [STANDS, doing] as const),
      ...gaits.map((gait) => [gait, FREE] as const),
    ]) {
      hold(doing, gait);
      const fresh = faceDown();
      const down = BREATHS.map((breath) => {
        pant(1, breath, gait, doing);
        return faceDown();
      });

      const [least, most] = [Math.min(...down), Math.max(...down)];
      expect(most, JSON.stringify(gait)).toBeLessThan(45);
      expect(most - least).toBeLessThan(15);
      expect(least - fresh).toBeGreaterThan(14);
    }
  });

  /** What the hands of this look hold that is drawn from shapes of its own: each point of it. */
  const held = (): (readonly [pc.GraphNode, number[]])[] => [
    ...[look.weapon, look.shield].flatMap((item) =>
      item && item.shapes.length > 0
        ? [[bone(item.node), skinOf(item.shapes, look.palette).positions] as const]
        : [],
    ),
    ...look.attached
      .filter(({ bone: on }) => on.startsWith('handslot'))
      .map(({ bone: on, shapes }) => [bone(on), skinOf(shapes, look.palette).positions] as const),
  ];
  /** The height of the lowest point of each, in metres. */
  const lowest = (things: ReturnType<typeof held>): number[] =>
    things.map(([node, points]) => {
      const at = node.getWorldTransform();
      const point = new pc.Vec3();
      let low = Infinity;
      for (let i = 0; i < points.length; i += 3) {
        point.set(points[i] ?? 0, points[i + 1] ?? 0, points[i + 2] ?? 0);
        low = Math.min(low, at.transformPoint(point, point).y);
      }
      return low * look.scale;
    });

  ofAnEnemy('puts nothing that it holds further into the floor than it is without', () => {
    const things = held();
    // Its weapon at the least.
    expect(things.length).toBeGreaterThan(0);
    for (const [gait, doing] of [
      ...standing.map((doing) => [STANDS, doing] as const),
      ...gaits.map((gait) => [gait, FREE] as const),
      [STANDS, GUARD] as const,
    ]) {
      hold(doing, gait);
      const fresh = lowest(things);
      for (const spent of doing.kind === 'guard' ? [GUARDED] : [0.5, 1]) {
        for (const breath of BREATHS) {
          pant(spent, breath, gait, doing);
          lowest(things).forEach((low, i) => {
            const floor = Math.min(0, fresh[i] ?? 0) - 0.02;
            if (low >= floor) return;
            expect.fail(
              `thing ${String(i)} at ${low.toFixed(2)} m, under ${floor.toFixed(2)}, at spent ` +
                `${String(spent)}, breath ${breath.toFixed(2)}, ${JSON.stringify(gait)}`,
            );
          });
        }
      }
    }
  });

  ofAnEnemy('moves what it holds and its hands smoothly from tick to tick', () => {
    const hands = [bone('hand.l'), bone('hand.r')];
    const slots = [bone('handslot.l'), bone('handslot.r')];
    const snapshot = () => ({
      at: hands.map((node) => node.getPosition().clone().mulScalar(look.scale)),
      lay: slots.map((node) => node.getRotation().clone()),
    });
    for (const gait of [STANDS, ...gaits]) {
      hold(FREE, gait);
      let was: ReturnType<typeof snapshot> | null = null;
      for (const breath of [...BREATHS, ...BREATHS.slice(0, 1)]) {
        pant(1, breath, gait);
        const now = snapshot();
        for (const [i, at] of (was ? now.at : []).entries()) {
          expect(at.distance(was?.at[i] ?? at), JSON.stringify(gait)).toBeLessThan(0.07);
        }
        for (const [i, lay] of (was ? now.lay : []).entries()) {
          const other = was?.lay[i] ?? lay;
          const same = lay.x * other.x + lay.y * other.y + lay.z * other.z + lay.w * other.w;
          const turn = 2 * Math.acos(Math.min(1, Math.abs(same))) * pc.math.RAD_TO_DEG;
          expect(turn, JSON.stringify(gait)).toBeLessThan(6);
        }
        was = now;
      }
    }
  });

  ofAnEnemy('keeps arms, shield and weapon where its guard has them', () => {
    const things = [...held().map(([node]) => node), bone('hand.l'), bone('hand.r')];
    const places = (): number[] =>
      things.flatMap((node) => {
        const { x, y, z } = node.getPosition();
        const turned = node.getRotation();
        return [x, y, z, turned.x, turned.y, turned.z, turned.w];
      });
    for (const gait of [STANDS, ...gaits]) {
      hold(GUARD, gait);
      const up = places();
      for (const breath of [-1, 0, 1]) {
        pant(GUARDED, breath, gait, GUARD);
        places().forEach((at, i) => {
          expect(at).toBeCloseTo(up[i] ?? 0, 4);
        });
      }
    }
  });

  ofAnEnemy('keeps its feet on the floor and its place while it pants and walks', () => {
    for (const gait of gaits) {
      hold(FREE, gait);
      const feet = [height('toes.l'), height('toes.r')];
      pant(1, 1, gait);

      expect(astray(), JSON.stringify(gait)).toBeLessThan(NEAR);
      expect(height('toes.l')).toBeCloseTo(feet[0] ?? 0, 3);
      expect(height('toes.r')).toBeCloseTo(feet[1] ?? 0, 3);
    }
  });

  ofAnEnemy('holds itself as ever once it has its breath back', () => {
    for (const doing of [FREE, GUARD]) {
      hold(doing);
      const before = whole();
      pant(1, 1, STANDS, doing);
      pant(0, 1, STANDS, doing);

      expect(whole()).toEqual(before);
    }
  });

  it('refuses a leaning leg, for the legs walk', async () => {
    const { entity, tracks } = await buildBones(look.model);
    const bones = [{ bone: 'upperleg.l', scale: 1, length: 1, lean: 5 }];

    expect(() => createRig(entity, { ...look, bones }, tracks)).toThrow('cannot lean');
  });

  it('turns no joint of the back far, so that it is not wrung', () => {
    for (const gait of gaits) {
      hold(GUARD, gait);
      const [hips, spine, chest] = [bone('hips'), bone('spine'), bone('chest')];
      const joints = [wrung(hips, spine), wrung(spine, chest)];
      for (const joint of joints) {
        expect(Math.abs(joint), JSON.stringify([gait, joints])).toBeLessThan(45);
      }
    }
  });

  // In degrees. Bent knees bend the path of a foot a little too.
  it.each([
    ['free', FREE, false, 10],
    ['guarding', GUARD, false, 10],
    ['sneaking', FREE, true, 12],
  ] as const)('puts its feet the way it goes, %s', (_, doing, sneaking, leeway) => {
    // One who sneaks never goes as fast as the other clips.
    const slow = ways.filter(([stride]) => stride !== walk && stride !== run);
    for (const [stride, direction] of sneaking ? slow : ways) {
      for (const twist of TWISTS) {
        const samples = 100;
        const steps = ['toes.l', 'toes.r'].flatMap((toes) => {
          const places = upTo(samples).map((i) => {
            hold(doing, { stride, twist, time: (i / samples) * stride.seconds }, sneaking);
            return bone(toes).getPosition().clone();
          });
          return places.slice(1).map((to, i) => ({
            height: to.y,
            x: to.x - (places[i]?.x ?? 0),
            z: to.z - (places[i]?.z ?? 0),
          }));
        });
        const floor = Math.min(...steps.map(({ height }) => height));
        const standing = steps.filter(({ height }) => height < floor + 0.01);
        const sum = (axis: 'x' | 'z') => standing.reduce((all, each) => all - each[axis], 0);
        const went = Math.atan2(sum('x') * direction, sum('z') * direction) * pc.math.RAD_TO_DEG;
        const meant = stride.towards + twist + (direction === 1 ? 0 : 180);
        expect(Math.abs(turn(meant, went)), `${stride.clip} by ${String(twist)}`).toBeLessThan(
          leeway,
        );
      }
    }
  });

  it('crouches when it sneaks, with its head over its feet and its eyes ahead', () => {
    hold(FREE);
    const tall = bone('head').getPosition().clone();
    const facing = bone('head').getRotation().clone();
    const lowest = () =>
      Math.min(...['toes.l', 'toes.r'].map((name) => bone(name).getPosition().y));
    const floor = lowest();
    hold(FREE, STANDS, true);

    expect(bone('head').getPosition().y).toBeLessThan(tall.y - 0.1);
    expect(between(facing, bone('head').getRotation())).toBeLessThan(5);
    expect(lowest()).toBeCloseTo(floor, 6);
  });

  // Legs longer than those of the file held it up.
  it('lies on the floor when it has fallen, with its feet there too', () => {
    hold(FREE);
    const feet = () => ['toes.l', 'toes.r'].map((name) => bone(name).getPosition().y * look.scale);
    const floor = Math.min(...feet());
    hold({ ...FREE, kind: 'dead', fallen: 70 });

    expect(bone('hips').getPosition().y * look.scale).toBeCloseTo(look.rests, 6);
    for (const foot of feet()) expect(Math.abs(foot - floor)).toBeLessThan(0.06);
  });

  it('holds the same pose again, whatever it did before', () => {
    const places = () =>
      ['head', 'hand.l', 'hand.r', 'toes.l', 'toes.r'].map((name) =>
        bone(name).getPosition().clone(),
      );
    hold(GUARD);
    const before = places();
    for (const gait of gaits.slice(-40)) hold(GUARD, gait, true);
    hold({ ...FREE, kind: 'dodge', elapsed: 9, active: 18, recovery: 9, alongX: 1 });
    hold(GUARD);

    places().forEach((place, i) => {
      expect(place.distance(before[i] ?? pc.Vec3.ZERO)).toBeLessThan(1e-5);
    });
  });
});
