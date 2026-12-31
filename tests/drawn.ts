// A figure as the game draws it, in Node: every triangle of it at the pose that it holds, how much
// of each eye the camera sees past them, and whether the head is on the body.
import type { Held, Look } from '../contracts/src/index.ts';
import * as pc from 'playcanvas';

import camera from '../content/cameras/standard.json';
import { CHARACTERS, entry, LOOKS } from '../apps/game/src/content';
import { createArcherBow } from '../apps/game/src/render/characters/archer-bow';
import { createShown, shownOf } from '../apps/game/src/render/characters/clips';
import type { Gait } from '../apps/game/src/render/characters/gait';
import { paintedLook } from '../apps/game/src/render/characters/painted-look';
import { createRig, type Rig } from '../apps/game/src/render/characters/rig';
import { skinOf } from '../apps/game/src/render/characters/rings';
import type { Posed } from '../apps/game/src/render/characters/stance';
import { BREATH, breathOf } from '../apps/game/src/render/characters/tired';
import { isEnemy } from '../apps/game/src/level-factors';
import { buildBones, readSkeleton, type Share } from './skeleton';

/** A corner of a triangle: where it lies from each node that it goes with, and by what share. */
type Corner = readonly {
  readonly node: pc.GraphNode;
  readonly at: pc.Vec3;
  readonly share: number;
}[];

/** Those that are drawn with a sculpt in place of the model of their look (SCULPTS, models.ts). */
const SCULPTED: ReadonlySet<string> = new Set([
  'warrior',
  'rogue',
  'hunter',
  'goblin-archer',
  'orc-warrior',
  'orc-brute',
]);

/** A look as the game draws it. Only such a look may be given to `buildFigure` and `readDrawn`. */
export const asDrawn = (look: Look): Look => paintedLook(look, SCULPTED.has(look.id));

/** The file that the game reads for a model that a look names. */
const fileFor = (look: Look, model: string): string =>
  model === look.model && SCULPTED.has(look.id) ? look.id : model;

/** What is in the hands, as models.ts puts it there. */
const held = ({ weapon, shield }: Look): Held[] => (shield ? [weapon, shield] : [weapon]);

/**
 * The bones of a look with what its hands hold, as models.ts makes them: sized, and what another
 * model lends put into the hand that had it there. `meshOf` gives what models.ts reads from the
 * mesh of such a thing, from its file.
 */
export async function buildFigure(look: Look) {
  const { entity, tracks } = await buildBones(fileFor(look, look.model));
  const points = new Map<string, number[]>();
  for (const item of held(look)) {
    let node = entity.findByName(item.node);
    if (item.model !== look.model) {
      const other = (await buildBones(item.model)).entity;
      node = other.findByName(item.node);
      const hand = entity.findByName(node?.parent?.name ?? '');
      if (node && hand) node.reparent(hand);
    }
    node?.setLocalScale(item.size, item.size, item.size);
    points.set(item.node, (await readSkeleton(fileFor(look, item.model))).points(item.node).flat());
  }
  const meshOf = (node: pc.GraphNode): number[] => points.get(node.name) ?? [];
  // Keeps the bow off the floor once the rig has its pose, as models.ts does. It draws no string.
  const bow = look.id === 'goblin-archer' ? createArcherBow(entity, look) : undefined;
  const settle = (): void => bow?.(null, 0);
  return { entity, tracks, meshOf, settle };
}

export interface Drawn {
  readonly rig: Rig;
  /** What the game does to what is in the hands after each pose of the rig. */
  readonly settle: () => void;
  readonly entity: pc.Entity;
  /**
   * How much of each eye the camera sees, from 0 to 1, at the pose that the figure holds. It faces
   * `turned` degrees away from the camera.
   */
  readonly eyesSeen: (turned: number) => number[];
  /** Whether a triangle of the head goes through one of the body, at the pose that it holds. */
  readonly headTouches: () => boolean;
}

/** How far down the camera looks, in degrees. */
const DOWN = Math.atan2(camera.eye.y, Math.hypot(camera.eye.x, camera.eye.z)) * pc.math.RAD_TO_DEG;

/** Where on the disc that an eye shows the camera it is looked at, in radii. */
const SPOTS = [
  [0, 0] as const,
  ...Array.from({ length: 8 }, (_, i) => {
    const turn = (i / 8) * 2 * Math.PI;
    return [0.7 * Math.cos(turn), 0.7 * Math.sin(turn)] as const;
  }),
];

/** A number of a list that is known to be long enough. */
const read = (of: ArrayLike<number>, i: number): number => of[i] ?? 0;

type Part = 'head' | 'body' | 'held';

/** A triangle, and the box that it lies in. */
interface Triangle {
  readonly corners: readonly [pc.Vec3, pc.Vec3, pc.Vec3];
  readonly low: pc.Vec3;
  readonly high: pc.Vec3;
}

function trianglesOf(part: Part, parts: readonly Part[], soup: Float64Array): Triangle[] {
  const out: Triangle[] = [];
  for (let i = 0; i < parts.length; i += 3) {
    if (parts[i] !== part) continue;
    const corner = (at: number): pc.Vec3 =>
      new pc.Vec3(read(soup, at * 3), read(soup, at * 3 + 1), read(soup, at * 3 + 2));
    const corners = [corner(i), corner(i + 1), corner(i + 2)] as const;
    const [a, b, c] = corners;
    out.push({
      corners,
      low: new pc.Vec3().copy(a).min(b).min(c),
      high: new pc.Vec3().copy(a).max(b).max(c),
    });
  }
  return out;
}

/** Whether the line from one point to another goes through a triangle. */
function pierces(from: pc.Vec3, to: pc.Vec3, { corners: [a, b, c] }: Triangle): boolean {
  const way = new pc.Vec3().sub2(to, from);
  const one = new pc.Vec3().sub2(b, a);
  const two = new pc.Vec3().sub2(c, a);
  const across = new pc.Vec3().cross(way, two);
  const det = one.dot(across);
  if (Math.abs(det) < 1e-12) return false;
  const off = new pc.Vec3().sub2(from, a);
  const u = off.dot(across) / det;
  const turned = new pc.Vec3().cross(off, one);
  const v = way.dot(turned) / det;
  const along = two.dot(turned) / det;
  return u >= 0 && v >= 0 && u + v <= 1 && along >= 0 && along <= 1;
}

const crosses = (one: Triangle, other: Triangle): boolean =>
  one.corners.some((from, i) => pierces(from, one.corners[(i + 1) % 3] ?? from, other));

/** Whether any triangle of the one goes through any of the other. */
function meet(ones: readonly Triangle[], others: readonly Triangle[]): boolean {
  return ones.some((one) =>
    others.some(
      (other) =>
        one.low.x <= other.high.x &&
        one.low.y <= other.high.y &&
        one.low.z <= other.high.z &&
        other.low.x <= one.high.x &&
        other.low.y <= one.high.y &&
        other.low.z <= one.high.z &&
        (crosses(one, other) || crosses(other, one)),
    ),
  );
}

/** Points all through one breath. */
export const LUNGS = Array.from({ length: 8 }, (_, i) =>
  breathOf(Math.round(((i + 0.5) * BREATH) / 8), 0),
);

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
  own: false,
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
const GUARD: Posed = { ...FREE, kind: 'guard', elapsed: 60 };

/** Every look that shows that it is tired. */
export const ENEMIES = Object.values(LOOKS)
  .filter(({ id }) => isEnemy(entry(CHARACTERS, id)))
  .map(asDrawn);

type Stance = readonly [Gait, Posed];

/** What an enemy of this look can be doing while its stoop shows. */
export function stancesOf({ clips }: Look): [name: string, stances: Stance[]][] {
  const { walk, run, left, right, sneak } = clips;
  const moves = [walk, run, left, right, sneak].flatMap((stride) =>
    [0, 1, 2, 3].map((i): Gait => ({ stride, twist: 0, time: (i / 4) * stride.seconds })),
  );
  const still: Gait = { stride: null, time: 0, twist: 0 };
  return [
    ['standing', [0, 24, 48].map((tick): Stance => [still, { ...FREE, tick }])],
    ['walking and running', moves.map((gait): Stance => [gait, FREE])],
    ['behind its guard', [still, ...moves].map((gait): Stance => [gait, GUARD])],
  ];
}

/** Holds a figure in a stance, this far tired and this full of air. */
export function holdTired(
  { rig, settle }: Drawn,
  look: Look,
  [gait, doing]: Stance,
  spent: number,
  breath: number,
): void {
  const winded = { spent, breath, guard: doing.kind === 'guard' };
  rig.pose(shownOf(look, doing, gait, createShown()), gait, false, 0, winded);
  settle();
}

export async function readDrawn(look: Look): Promise<Drawn> {
  const { entity, tracks, meshOf, settle } = await buildFigure(look);
  const find = (within: pc.GraphNode, name: string): pc.GraphNode => {
    const found = within.findByName(name);
    if (!found) throw new Error(`The model of '${look.id}' has no '${name}'`);
    return found;
  };
  const corners: Corner[] = [];
  /** What each corner is part of. A thing in a hand is neither head nor body. */
  const parts: Part[] = [];
  const take = (
    shares: readonly Share[],
    of: (name: string) => pc.GraphNode,
    held = false,
  ): void => {
    const most = shares.reduce((a, b) => (b.share > a.share ? b : a)).bone;
    parts.push(held ? 'held' : most === 'head' ? 'head' : 'body');
    corners.push(
      shares.map(({ bone, point, share }) => ({
        node: of(bone),
        at: new pc.Vec3(...point),
        share,
      })),
    );
  };
  const inFiles = held(look).filter((item) => item.shapes.length === 0);
  const own = await readSkeleton(fileFor(look, look.model));
  const gear = new Set([
    ...look.gear,
    ...inFiles.filter((i) => i.model === look.model).map((i) => i.node),
  ]);
  const shown = (node: { getName: () => string; getSkin: () => unknown }): boolean =>
    node.getSkin() ? !look.without.includes(node.getName()) : gear.has(node.getName());
  for (const shares of own.corners(shown)) {
    take(shares, (name) => find(entity, name), gear.has(shares[0]?.bone ?? ''));
  }
  for (const item of inFiles.filter((each) => each.model !== look.model)) {
    const other = await readSkeleton(item.model);
    for (const shares of other.corners((node) => node.getName() === item.node)) {
      take(shares, (name) => find(entity, name), true);
    }
  }
  const shapes = [
    ...look.attached.map(
      ({ bone, shapes: of }) => [bone, of, bone.startsWith('handslot')] as const,
    ),
    ...held(look).map((item) => [item.node, item.shapes, true] as const),
  ];
  for (const [name, of, inHand] of shapes) {
    const { positions } = skinOf(of, look.palette);
    for (let i = 0; i < positions.length; i += 3) {
      const point: [number, number, number] = [
        read(positions, i),
        read(positions, i + 1),
        read(positions, i + 2),
      ];
      take([{ bone: name, point, share: 1 }], (bone) => find(entity, bone), inHand);
    }
  }
  const rig = createRig(entity, look, tracks, meshOf);
  const soup = new Float64Array(corners.length * 3);
  const head = find(entity, 'head');

  /** Puts every corner where it is at the pose that the figure holds. */
  const place = (): void => {
    const point = new pc.Vec3();
    for (const [i, corner] of corners.entries()) {
      let [x, y, z] = [0, 0, 0];
      for (const { node, at, share } of corner) {
        node.getWorldTransform().transformPoint(at, point);
        x += share * point.x;
        y += share * point.y;
        z += share * point.z;
      }
      soup[i * 3] = x;
      soup[i * 3 + 1] = y;
      soup[i * 3 + 2] = z;
    }
  };

  const eyesSeen = (turned: number): number[] => {
    const eyes = look.eyes;
    if (!eyes) return [];
    place();
    // Towards the camera, and two ways across that.
    const [down, turn] = [DOWN * pc.math.DEG_TO_RAD, turned * pc.math.DEG_TO_RAD];
    const to = new pc.Vec3(
      Math.cos(down) * Math.sin(turn),
      Math.sin(down),
      Math.cos(down) * Math.cos(turn),
    );
    const across = new pc.Vec3(Math.cos(turn), 0, -Math.sin(turn));
    const up = new pc.Vec3().cross(to, across);
    const world = head.getWorldTransform();
    const radius = (eyes.size / 2) * world.getScale().x;
    return [-1, 1].map((side) => {
      const centre = world.transformPoint(
        new pc.Vec3((side * eyes.apart) / 2, eyes.up, eyes.ahead),
      );
      // Every corner as the camera sees it from the eye: across, up and nearer.
      const flat = new Float64Array(soup.length);
      for (let i = 0; i < soup.length; i += 3) {
        const x = read(soup, i) - centre.x;
        const y = read(soup, i + 1) - centre.y;
        const z = read(soup, i + 2) - centre.z;
        flat[i] = x * across.x + y * across.y + z * across.z;
        flat[i + 1] = x * up.x + y * up.y + z * up.z;
        flat[i + 2] = x * to.x + y * to.y + z * to.z;
      }
      const near: number[] = [];
      for (let i = 0; i < flat.length; i += 9) {
        const xs = [read(flat, i), read(flat, i + 3), read(flat, i + 6)];
        const ys = [read(flat, i + 1), read(flat, i + 4), read(flat, i + 7)];
        if (Math.min(...xs) > radius || Math.max(...xs) < -radius) continue;
        if (Math.min(...ys) > radius || Math.max(...ys) < -radius) continue;
        near.push(i);
      }
      const clear = SPOTS.filter(([u, v]) => {
        const [x, y] = [u * radius, v * radius];
        /** How far the surface of the eye is nearer than its middle, there. */
        const front = Math.sqrt(Math.max(0, radius * radius - x * x - y * y));
        return !near.some((i) => {
          const [ax, ay, az] = [read(flat, i) - x, read(flat, i + 1) - y, read(flat, i + 2)];
          const [bx, by, bz] = [read(flat, i + 3) - x, read(flat, i + 4) - y, read(flat, i + 5)];
          const [cx, cy, cz] = [read(flat, i + 6) - x, read(flat, i + 7) - y, read(flat, i + 8)];
          const a = bx * cy - by * cx;
          const b = cx * ay - cy * ax;
          const c = ax * by - ay * bx;
          if (!((a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0))) return false;
          const sum = a + b + c;
          return sum !== 0 && (a * az + b * bz + c * cz) / sum > front;
        });
      });
      return clear.length / SPOTS.length;
    });
  };
  const headTouches = (): boolean => {
    place();
    return meet(trianglesOf('head', parts, soup), trianglesOf('body', parts, soup));
  };
  return { rig, settle, entity, eyesSeen, headTouches };
}
