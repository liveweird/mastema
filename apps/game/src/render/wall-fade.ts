// What of a room fades because it hides somebody from the camera, and how all of it goes to the
// share that is drawn of it, for that and for the cut and its far rooms (cut.ts). Who is seen is
// asked of the player's view: a wall that faded for an enemy he does not see would show where that
// one is. The boxes that stop light are not touched, so no light comes through
// (docs/design/look.md). No engine here, so that tests run it in Node.
import type { Feel } from '@mastema/contracts';
import { type Box, type Point, secondsToTicks, type Sim } from '@mastema/sim';

import type { Duel, Pose } from '../duel';
import type { CameraRig } from './camera-rig';
import type { Seen } from './cut';
import type { PlayerView } from './view';

/** A thing of a room that can be drawn in part. */
export interface Fadeable {
  readonly boxes: readonly Box[];
  /** `false` for what never fades for hiding somebody, such as a floor. It can still be cut. */
  readonly mayHide?: boolean;
  /**
   * The walls that it stands in or hangs on, as their places among the things: of it no more is
   * drawn than of any of them. A door and a cobweb have them (cut.ts).
   */
  readonly standsIn?: readonly number[];
  /** Set for what hangs on stone and is only drawn, as a cobweb does (scene/pieces.ts). */
  readonly hung?: boolean;
  /**
   * Set for what has to be read while the player stands before it, such as a door: whether he does.
   * So long, `door` of the numbers is left of it at the least.
   */
  readonly before?: (player: Someone) => boolean;
  /**
   * Set for what is not always where it was, as a torch is not (loose.ts): whether it takes the
   * share that the cut wants of it on this step at once, with nothing to fade from.
   */
  readonly atOnce?: () => boolean;
  /** Draws so much of it, from 0 (nothing) to 1 (all). */
  readonly setOpacity: (share: number) => void;
}

/**
 * Someone who may be hidden: the middle of its body, how far the body reaches from it, and the
 * height of its feet.
 */
export interface Someone extends Point {
  readonly radius: number;
  readonly feet: number;
}

/** So little over someone's feet may a top be that the box still counts as floor, in metres. */
const UNDERFOOT = 0.1;

/**
 * How far the box reaches past a point along one axis, towards the eye. Below 0 the whole box is
 * that far on the other side.
 */
function reach(from: number, eye: number, centre: number, size: number): number {
  return eye > from ? centre + size / 2 - from : from - (centre - size / 2);
}

/** Where the line from a point to the eye is between two planes across one axis. */
const span = { from: 0, to: 0 };

/**
 * Narrows `span` to where the line, which runs from `from` to `to` on one axis, is within `margin`
 * of the box on that axis. False when it nowhere is.
 */
function across(from: number, to: number, centre: number, size: number, margin: number): boolean {
  const low = centre - size / 2 - margin;
  const high = centre + size / 2 + margin;
  const run = to - from;
  if (run === 0) return from >= low && from <= high;
  const one = (low - from) / run;
  const other = (high - from) / run;
  span.from = Math.max(span.from, Math.min(one, other));
  span.to = Math.min(span.to, Math.max(one, other));
  return span.from <= span.to;
}

/**
 * Whether the box hides someone from the eye. What he could stand on where he is, a top no higher
 * than his feet, is floor and hides nothing. Else two things make it so. It stands on the eye's side of
 * him, seen from above: past the middle of his body towards the eye along x or z, and along neither
 * further off than his body reaches. So a wall that he leans against from before it does not count.
 * And the line from his middle to the eye passes within `margin` metres of it.
 */
export function hides({ centre, size }: Box, eye: Point, him: Someone, margin: number): boolean {
  if (centre.y + size.y / 2 <= him.feet + UNDERFOOT) return false;
  const alongX = reach(him.x, eye.x, centre.x, size.x);
  const alongZ = reach(him.z, eye.z, centre.z, size.z);
  if (Math.min(alongX, alongZ) <= -him.radius || Math.max(alongX, alongZ) <= 0) return false;
  span.from = 0;
  span.to = 1;
  return (
    across(him.x, eye.x, centre.x, size.x, margin) &&
    across(him.y, eye.y, centre.y, size.y, margin) &&
    across(him.z, eye.z, centre.z, size.z, margin)
  );
}

/**
 * Whether the box is floor that someone stands on: his body lies over it, and its top is at his feet.
 */
function isUnder({ centre, size }: Box, him: Someone): boolean {
  return (
    Math.abs(centre.y + size.y / 2 - him.feet) <= UNDERFOOT &&
    Math.abs(him.x - centre.x) <= size.x / 2 + him.radius &&
    Math.abs(him.z - centre.z) <= size.z / 2 + him.radius
  );
}

/**
 * Whether someone stands before a box from its floor: his feet between its foot and its middle, and
 * no further than `reach` from it, seen from above.
 */
export function standsBefore(
  { centre, size }: Box,
  { x, z, feet }: Someone,
  reach: number,
): boolean {
  if (feet < centre.y - size.y / 2 || feet > centre.y) return false;
  const beside = Math.max(0, Math.abs(x - centre.x) - size.x / 2);
  const along = Math.max(0, Math.abs(z - centre.z) - size.z / 2);
  return Math.sqrt(beside * beside + along * along) <= reach;
}

export interface WallFade {
  /**
   * Moves every fade on by one tick. Of `people`, the first `count` stand for somebody, and the
   * first is the player's: what he stands on fades for nobody. `cut` is by
   * thing the share that the cut wants of it: 0 for none, below 1 for what the feel leaves of a
   * faded one, and 1, or none given, for all. `far` is by thing 1 for one of a far room, of which
   * nothing is drawn.
   */
  step(
    eye: Point,
    people: readonly Someone[],
    count: number,
    cut?: ArrayLike<number>,
    far?: ArrayLike<number>,
  ): void;
  /** Everything is whole again, and what the next step asks for is there at once. */
  reset(): void;
  /**
   * Forgets what each thing was told, so that the next `draw` tells all of them again: for when
   * something else has changed what telling them does, as the switch `skipped` does.
   */
  readonly refresh: () => void;
  /** Draws each thing as it is `part` of the way through the last tick. */
  readonly draw: (part: number) => void;
  /**
   * Has `draw` draw this share of every thing, whatever hides or cuts it, until the function that it
   * gives is called: for the build before the run (built.ts).
   */
  readonly warm: (share: number) => () => void;
  /**
   * Has the next `draw` leave out what hides the same people from this eye, and nothing else for
   * hiding: for the free camera over a halted run. It is left out whole, for the dots of a faded wall
   * would lie over a picture. `null` goes back to the last tick. The cut stays as it is: it goes by
   * the player's place.
   */
  readonly look: (eye: Point | null) => void;
}

/** How many ticks of a way are gone, after the last tick and after the one before it. */
interface Way {
  now: number;
  before: number;
}

interface Faded {
  readonly thing: Fadeable;
  /** To faded, for hiding somebody. */
  readonly hiding: Way;
  /** To faded, and to nothing, for the cut. */
  readonly faint: Way;
  readonly gone: Way;
  /** To read, while the player stands before it. */
  readonly read: Way;
  /** To nothing, for being in a far room. */
  readonly away: Way;
  /** Whether it hides somebody from the free camera. */
  hidesNow: boolean;
  /** What it was last told to draw. */
  drawn: number;
}

/** Moves a way on by a tick, to its end or back to its start. */
function go(way: Way, on: boolean, ticks: number): void {
  way.before = way.now;
  way.now = on ? Math.min(ticks, way.now + 1) : Math.max(0, way.now - 1);
}

/** Puts a way at its end or at its start, with no way to go. */
function put(way: Way, on: boolean, ticks: number): void {
  way.now = on ? ticks : 0;
  way.before = way.now;
}

/** Moves the two ways of the cut on by a tick, towards this share. */
function goToCut({ thing, faint, gone }: Faded, share: number, ticks: number): void {
  const none = share <= 0;
  if (thing.atOnce?.() === true) {
    put(gone, none, ticks);
    put(faint, !none && share < 1, ticks);
    return;
  }
  const unseen = gone.now === ticks;
  go(gone, none, ticks);
  // What goes to nothing keeps to its other way: from whole it goes there evenly.
  if (none) faint.before = faint.now;
  // While nothing of it is drawn, the other way can be where it will come out. Walked there, it
  // would show more of a faint thing on the way back than of the faint thing itself.
  else if (unseen) put(faint, share < 1, ticks);
  else go(faint, share < 1, ticks);
}

/** Moves the way of a far room on by a tick. */
function goAway({ thing, away }: Faded, far: boolean, ticks: number): void {
  if (thing.atOnce?.() === true) put(away, far, ticks);
  else go(away, far, ticks);
}

/**
 * `numbers` are read where they are used: the debug panel changes them while the game runs. While
 * `isOn` says no, nothing is faded for hiding somebody, while `isCutOn` says no, nothing for
 * the cut, and while `isFarOn` says no, nothing for being far.
 */
export function createWallFade(
  things: readonly Fadeable[],
  numbers: Feel['view']['wallFade'],
  isOn: () => boolean = () => true,
  isCutOn: () => boolean = () => true,
  isFarOn: () => boolean = () => true,
): WallFade {
  // Whole ticks, so that a fade ends on its tick and not a rounding error later.
  const whole = (): number => Math.max(1, secondsToTicks(numbers.duration));
  /** How many ticks a way counts to. */
  let ticks = whole();
  /** What is drawn of every thing, or `null` for what hides and cuts it. */
  let forced: number | null = null;
  /** Whether the free camera looks, and whom the last step was told of. */
  let isFree = false;
  const known: { people: readonly Someone[]; count: number } = { people: [], count: 0 };
  const start = (): Way => ({ now: 0, before: 0 });
  const all: Faded[] = things.map((thing) => ({
    thing,
    hiding: start(),
    faint: start(),
    gone: start(),
    read: start(),
    away: start(),
    hidesNow: false,
    drawn: 1,
  }));
  const ways: readonly Way[] = all.flatMap(({ hiding, faint, gone, read, away }) => [
    hiding,
    faint,
    gone,
    read,
    away,
  ]);
  /** Whether the next step begins a fight: there is nothing yet to fade from. */
  let fresh = false;

  /** Counts in the ticks of a changed duration, so that each thing stays as faded as it is. */
  const recount = (): void => {
    const next = whole();
    if (next === ticks) return;
    for (const way of ways) {
      way.now = Math.round((way.now * next) / ticks);
      way.before = Math.round((way.before * next) / ticks);
    }
    ticks = next;
  };

  const hidesOne = (
    { boxes, mayHide }: Fadeable,
    eye: Point,
    people: readonly Someone[],
    count: number,
  ): boolean => {
    if (mayHide === false) return false;
    for (let b = 0; b < boxes.length; b++) {
      const box = boxes[b];
      for (let p = 0; p < count; p++) {
        const person = people[p];
        if (!box || !person || !hides(box, eye, person, numbers.margin)) continue;
        const player = people[0];
        if (!player || !isUnder(box, player)) return true;
      }
    }
    return false;
  };

  /** How far along a way is, `part` of the way through the last tick. */
  const along = ({ now, before }: Way, part: number): number =>
    (before + (now - before) * part) / ticks;

  /** Which switches are on as a frame is drawn: of hiding, of the cut and of the far rooms. */
  const is = { hiding: true, cut: true, far: true };

  /** What is left of a thing by what it hides, by the cut and by how far off it is. */
  const leftOf = ({ hiding, faint, gone, away, hidesNow }: Faded, part: number) => {
    const lost = 1 - numbers.opacity;
    const seen = isFree ? 1 - Number(hidesNow) : 1 - lost * along(hiding, part);
    const hidden = is.hiding ? seen : 1;
    const inTheWay = is.cut ? (1 - lost * along(faint, part)) * (1 - along(gone, part)) : 1;
    const near = is.far ? 1 - along(away, part) : 1;
    return Math.min(hidden, inTheWay) * near;
  };

  /**
   * What is to be drawn of a thing then: a door and a cobweb go with their walls, but a door is read
   * from before it.
   */
  const shareOf = (faded: Faded, part: number): number => {
    const { standsIn } = faded.thing;
    let share = leftOf(faded, part);
    if (standsIn) {
      for (let k = 0; k < standsIn.length; k++) {
        const wall = all[standsIn[k] ?? -1];
        if (wall) share = Math.min(share, leftOf(wall, part));
      }
    }
    return Math.max(share, numbers.door * along(faded.read, part));
  };

  return {
    step: (eye, people, count, cut, far) => {
      recount();
      known.people = people;
      known.count = count;
      for (let i = 0; i < all.length; i++) {
        const faded = all[i];
        if (!faded) continue;
        go(faded.hiding, hidesOne(faded.thing, eye, people, count), ticks);
        goToCut(faded, cut?.[i] ?? 1, ticks);
        goAway(faded, far?.[i] === 1, ticks);
        const player = count > 0 ? people[0] : undefined;
        go(faded.read, player !== undefined && faded.thing.before?.(player) === true, ticks);
      }
      if (!fresh) return;
      fresh = false;
      // From all whole, the step has begun just the ways that lead somewhere.
      for (const way of ways) put(way, way.now > 0, ticks);
    },
    reset: () => {
      for (const way of ways) put(way, false, ticks);
      fresh = true;
    },
    refresh: () => {
      for (let i = 0; i < all.length; i++) {
        const faded = all[i];
        // No share is equal to this.
        if (faded) faded.drawn = Number.NaN;
      }
    },
    warm: (share) => {
      forced = share;
      return () => {
        forced = null;
      };
    },
    look: (eye) => {
      isFree = eye !== null;
      if (!eye) return;
      for (const faded of all) {
        faded.hidesNow = hidesOne(faded.thing, eye, known.people, known.count);
      }
    },
    draw: (part) => {
      is.hiding = isOn();
      is.cut = isCutOn();
      is.far = isFarOn();
      for (let i = 0; i < all.length; i++) {
        const faded = all[i];
        if (!faded) continue;
        const share = forced ?? shareOf(faded, part);
        if (share === faded.drawn) continue;
        faded.drawn = share;
        faded.thing.setOpacity(share);
      }
    },
  };
}

export interface Watched {
  readonly duel: Pick<Duel, 'listen'>;
  /** Who of the others he sees. It has to hear of a tick before this does. */
  readonly view: Pick<PlayerView, 'live' | 'poseOf'>;
  /** Where the camera stands after a tick. It has to be stepped before this is. */
  readonly rig: Pick<CameraRig, 'now'>;
  /** The id of the player's character. */
  readonly player: number;
  /**
   * The share that the cut wants of each thing, asked with where the player's feet are and what he
   * sees. `far` is by thing what it then says of far rooms.
   */
  readonly cut?: {
    (feet: Point, seen?: Seen): ArrayLike<number>;
    readonly far?: ArrayLike<number>;
  };
  /** The fades of what is no thing of the room (loose.ts): stepped after the cut is asked. */
  readonly loose?: { readonly step: (sim: Sim) => void; readonly reset: () => void };
}

/** Steps the fades with the fight: for the player's character, and for the living that he sees. */
export function attachWallFade(fade: WallFade, watched: Watched): void {
  const { duel, view, rig, player, cut, loose } = watched;
  /** Each of them, filled again on every tick. */
  const people: { x: number; y: number; z: number; radius: number; feet: number }[] = [];
  const pose: Pose = { x: 0, y: 0, z: 0, facingX: 0, facingZ: 1 };
  const eyes = { x: 0, y: 0, z: 0 };
  /** What he sees, filled again on every tick. */
  let seen: { -readonly [K in keyof Seen]: Seen[K] } | undefined;
  const reset = (): void => {
    fade.reset();
    loose?.reset();
  };
  // The fight begins: what hides him or is in the way does so from its first tick.
  reset();
  const step = (sim: Sim): void => {
    let count = 0;
    for (let i = 0; i < sim.characters.length; i++) {
      // The player's first, then the others in their order.
      const id = i === 0 ? player : i <= player ? i - 1 : i;
      const character = sim.characters[id];
      // The dead are shown to all, seen or not: no wall fades for them.
      if (!character || (id !== player && (character.dead || !view.live(id)))) continue;
      view.poseOf(id, 1, pose);
      const someone = (people[count] ??= { x: 0, y: 0, z: 0, radius: 0, feet: 0 });
      someone.x = pose.x;
      someone.y = pose.y + character.stats.height / 2;
      someone.z = pose.z;
      someone.radius = character.stats.radius;
      someone.feet = pose.y;
      count++;
    }
    // By where he is after the tick, dead or alive: the camera stays on him.
    const him = sim.characters[player];
    let shares: ArrayLike<number> | undefined;
    if (him && cut) {
      eyes.x = him.position.x;
      eyes.y = him.position.y + him.stats.eyeHeight;
      eyes.z = him.position.z;
      seen ??= { tick: 0, eyes, sim, people, count: 0 };
      seen.tick = sim.tick;
      seen.sim = sim;
      seen.count = count;
      shares = cut(him.position, seen);
    }
    fade.step(rig.now.eye, people, count, shares, cut?.far);
    loose?.step(sim);
  };
  duel.listen({
    // A step after a reset puts each thing where it belongs, with nothing to fade from.
    drawsOnly: true,
    ticked: step,
    restarted: reset,
    takenUp: (sim) => {
      reset();
      step(sim);
    },
  });
}
