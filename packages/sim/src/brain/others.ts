// What a brain makes of the others it knows of: whom it fights, who is near, who is in the way, who
// is in the area of a blow and which way to back from them all. All by what the senses showed. The
// order of the list decides nothing here.
import { overlaps, type Area } from '../combat/areas';
import type { SweepHit } from '../world-query';
import type { Mind } from './mind';
import { shoots } from './shots';
import { type Awareness, isLevel, type Move, type Other, type Own, type View } from './view';

/** The order in which enemies are attended to. */
const RANK = { alerted: 4, suspicious: 3, searching: 2, gaveUp: 1, unaware: 0 } as const;

/** Whether it sees or hears the other: it knows where that one stands. */
const inTouch = ({ seen, heard }: Awareness): boolean => seen || heard;

function farFrom({ own }: View, { place }: Awareness): number {
  const x = place.x - own.position.x;
  const z = place.z - own.position.z;
  return x * x + z * z;
}

/** Whether another could hurt it from where it knows him to be: by a blow, or by a shot. */
const canHurt = (view: View, other: Other): boolean =>
  isLevel(view, other.known.place) || shoots(other);

/** Whether another stands so much higher or lower that the two bodies cannot meet. */
const isClear = ({ position, height }: Own, other: Other): boolean =>
  other.known.place.y >= position.y + height || position.y >= other.known.place.y + other.height;

/** Whether it sees that one staggered or recovering, within the reach of one of its skills. */
function isOpen(view: View, { known, radius }: Other): boolean {
  if (!known.seen || (known.action !== 'stagger' && known.phase !== 'recovery')) return false;
  if (!isLevel(view, known.place)) return false;
  const far = farFrom(view, known);
  // A loop, for a tick allocates nothing.
  for (const { reach, speed } of view.own.moves) {
    // One within the reach of a bow is within no step of it.
    if (speed > 0) continue;
    if (far <= (reach + radius) * (reach + radius)) return true;
  }
  return false;
}

/**
 * Whether one enemy matters more than another: by how sure it is of it, whether it could strike it
 * now, how fresh its place is, how near. Two that are alike in all that go by their places.
 */
function matters(view: View, one: Other, than: Other): boolean {
  const a = one.known;
  const b = than.known;
  // One that it saw fall is no foe any more, as long as there is another.
  if (a.fell > 0 !== b.fell > 0) return b.fell > 0;
  if (a.stage !== b.stage) return RANK[a.stage] > RANK[b.stage];
  const open = isOpen(view, one);
  if (open !== isOpen(view, than)) return open;
  if (a.tick !== b.tick) return a.tick > b.tick;
  const near = farFrom(view, a) - farFrom(view, b) || a.place.x - b.place.x;
  return (near || a.place.z - b.place.z) < 0;
}

/**
 * The enemy to fight: the one it has chosen, for a time and while it is in touch with it, and
 * otherwise the one that matters most.
 */
export function chooseFoe(view: View, mind: Mind, tick: number): Other | null {
  let best: Other | null = null;
  for (const other of view.others) {
    if (!other.hostile) continue;
    const keeps =
      other.id === mind.foe && mind.foeSince >= 0 && tick - mind.foeSince < view.lore.keepsFoe;
    if (keeps && inTouch(other.known)) return other;
    if (!best || matters(view, other, best)) best = other;
  }
  return best;
}

/**
 * How far away the nearest enemy is that it sees or hears and that could hurt it from where he is;
 * Infinity when there is none.
 */
export function nearestFoe(view: View): number {
  let nearest = Infinity;
  for (const other of view.others) {
    const { hostile, known } = other;
    if (hostile && inTouch(known) && canHurt(view, other)) {
      nearest = Math.min(nearest, farFrom(view, known));
    }
  }
  return Math.sqrt(nearest);
}

/** Whether an enemy that it sees or hears is within so many metres of the straight way to a place. */
export function isBarred(
  { others, own }: View,
  to: { readonly x: number; readonly z: number },
  within: number,
): boolean {
  const { x, z } = own.position;
  const wayX = to.x - x;
  const wayZ = to.z - z;
  const long = wayX * wayX + wayZ * wayZ;
  for (const { hostile, known } of others) {
    if (!hostile || !inTouch(known)) continue;
    const hisX = known.place.x - x;
    const hisZ = known.place.z - z;
    const along = long > 0 ? Math.min(1, Math.max(0, (hisX * wayX + hisZ * wayZ) / long)) : 0;
    const dx = hisX - wayX * along;
    const dz = hisZ - wayZ * along;
    if (dx * dx + dz * dz < within * within) return true;
  }
  return false;
}

/**
 * Whether it has an ally to call, of those that it came with: any of them, as long as it has not
 * called in this fight, and later one that it neither sees nor hears, unless it saw him fall. Whom it
 * came with it knows, but not how they fare.
 */
export function missesAllies(view: View, { calledAt, stageSince }: Mind): boolean {
  for (const { company, known } of view.others) {
    if (!company || known.fell > 0) continue;
    if (calledAt < stageSince || !inTouch(known)) return true;
  }
  return false;
}

/** How many enemies it sees that a blow all round itself would hit, `reach` metres away at most. */
export function surrounding(view: View, reach: number): number {
  let count = 0;
  for (const { hostile, known, radius } of view.others) {
    const most = reach + radius;
    if (!hostile || !known.seen || !isLevel(view, known.place)) continue;
    if (farFrom(view, known) <= most * most) count += 1;
  }
  return count;
}

// Scratch, made once so that a tick allocates nothing.
const area: Area = { kind: 'cone', x: 0, y: 0, z: 0, dirX: 1, dirZ: 0, radius: 0, arc: 360 };

/** How many enemies a skill would hit that it aims at the one it fights: that one, and who else it
 * sees in the area. */
export function caughtBy(view: View, move: Move): number {
  const { own, towards, distance } = view;
  const circle = move.spread > 0;
  const off = circle ? Math.min(distance, move.range) : 0;
  area.kind = circle ? 'circle' : 'cone';
  area.x = own.position.x + towards.x * off;
  area.z = own.position.z + towards.z * off;
  area.dirX = towards.x;
  area.dirZ = towards.z;
  area.radius = circle ? move.spread : move.reach;
  area.arc = move.arc;
  let caught = 1;
  for (const other of view.others) {
    if (!other.hostile || other === view.foe || !other.known.seen) continue;
    if (!isLevel(view, other.known.place)) continue;
    const { x, z } = other.known.place;
    if (overlaps(area, x, z, other.radius)) caught += 1;
  }
  return caught;
}

/**
 * How much of `length` metres along a unit vector its body can go before it meets a body that it
 * knows of, from 0 to 1. The one it fights is not in its way, unless `passes` is another than him or
 * `null` for nobody, nor is one who stands on the place
 * that it walks to, `goal` as seen from its body. When a body is nearer than `most`, the way out of
 * that body is written into `hit`.
 */
export function pastBodies(
  { own, others, foe }: View,
  x: number,
  z: number,
  length: number,
  most: number,
  hit: SweepHit,
  goal: Readonly<{ x: number; z: number }> | null,
  passes: View['foe'] = foe,
): number {
  let free = most;
  let met = false;
  for (const other of others) {
    if (other === passes || !inTouch(other.known) || isClear(own, other)) continue;
    const dx = other.known.place.x - own.position.x;
    const dz = other.known.place.z - own.position.z;
    const along = dx * x + dz * z;
    if (along <= 0) continue;
    const room = own.radius + other.radius;
    // To walk round him would be to circle the place for as long as he stands there.
    if (goal && (dx - goal.x) * (dx - goal.x) + (dz - goal.z) * (dz - goal.z) < room * room) {
      continue;
    }
    const inside = room * room - (dx * dx + dz * dz - along * along);
    if (inside <= 0) continue;
    const at = Math.max(0, along - Math.sqrt(inside));
    const fraction = at / length;
    if (fraction > free || fraction >= 1) continue;
    const nx = x * at - dx;
    const nz = z * at - dz;
    const long = Math.sqrt(nx * nx + nz * nz) || 1;
    // Of two bodies met at once, the one that comes first by its way out.
    if (met && fraction === free && (nx / long - hit.normalX || nz / long - hit.normalZ) >= 0)
      continue;
    free = fraction;
    met = true;
    hit.normalX = nx / long;
    hit.normalZ = nz / long;
  }
  return free;
}

/**
 * Whether a body that it knows of covers a place, and it has come as near to that body as `near`
 * metres from touching it: it will not get to that place.
 */
export function isTaken(
  { own, others, foe }: View,
  { x, z }: Readonly<{ x: number; z: number }>,
  near: number,
): boolean {
  const { position } = own;
  for (const other of others) {
    if (other === foe || !inTouch(other.known) || isClear(own, other)) continue;
    const { place } = other.known;
    const room = own.radius + other.radius;
    const off = (place.x - x) * (place.x - x) + (place.z - z) * (place.z - z);
    const away =
      (place.x - position.x) * (place.x - position.x) +
      (place.z - position.z) * (place.z - position.z);
    if (off < room * room && away < (room + near) * (room + near)) return true;
  }
  return false;
}

/** Whole numbers of this size add up the same in any order. */
const FINE = 1 << 30;

/**
 * For two or more enemies within `within` metres: writes into `out` the unit vector to their middle,
 * as seen from its body, and returns whether there are so many. Where they cancel each other out,
 * `out` is 0, 0.
 */
export function middleOfFoes(view: View, within: number, out: { x: number; z: number }): boolean {
  const { position } = view.own;
  let count = 0;
  let x = 0;
  let z = 0;
  for (const other of view.others) {
    if (!other.hostile || !inTouch(other.known) || !canHurt(view, other)) continue;
    const dx = other.known.place.x - position.x;
    const dz = other.known.place.z - position.z;
    const far = Math.sqrt(dx * dx + dz * dz);
    if (far > within || far === 0) continue;
    count += 1;
    x += Math.round((dx / far) * FINE);
    z += Math.round((dz / far) * FINE);
  }
  const long = Math.sqrt(x * x + z * z);
  out.x = long > 0 ? x / long : 0;
  out.z = long > 0 ? z / long : 0;
  return count >= 2;
}
