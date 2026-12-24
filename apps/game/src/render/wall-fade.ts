// What of a room fades because it hides somebody from the camera. Who is seen is asked of the
// player's view: a wall that faded for an enemy he does not see would show where that one is. The
// boxes that stop light are not touched, so no light comes through (docs/design/look.md). No engine
// here, so that tests run it in Node.
import type { Feel } from '@mastema/contracts';
import { type Box, type Point, secondsToTicks } from '@mastema/sim';

import type { Duel, Pose } from '../duel';
import type { CameraRig } from './camera-rig';
import type { PlayerView } from './view';

/** A thing of a room that can be drawn in part. */
export interface Fadeable {
  readonly boxes: readonly Box[];
  /** Draws so much of it, from 0 (nothing) to 1 (all). */
  readonly setOpacity: (share: number) => void;
}

/** Someone who may be hidden: the middle of its body, and how far the body reaches from it. */
export interface Someone extends Point {
  readonly radius: number;
}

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
 * Whether the box hides someone from the eye. Two things make it so. It stands on the eye's side of
 * him, seen from above: past the middle of his body towards the eye along x or z, and along neither
 * further off than his body reaches. So a wall that he leans against from before it does not count.
 * And the line from his middle to the eye passes within `margin` metres of it.
 */
export function hides({ centre, size }: Box, eye: Point, him: Someone, margin: number): boolean {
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

export interface WallFade {
  /** Moves every fade on by one tick. Of `people`, the first `count` stand for somebody. */
  step(eye: Point, people: readonly Someone[], count: number): void;
  /** Everything is whole again. */
  reset(): void;
  /** Draws each thing as it is `part` of the way through the last tick. */
  readonly draw: (part: number) => void;
  /**
   * Has `draw` take every thing for a faded one that leaves nothing out, until the function that it
   * gives is called. The engine builds the shader of what a faded thing is drawn with when it first
   * draws with it, which has taken half a second: call that function after the first frame.
   */
  readonly warm: () => () => void;
}

/** So near to all of a thing that the dither leaves out no dot of it. */
const ALL_BUT = 0.999;

interface Faded {
  readonly thing: Fadeable;
  /** How many ticks of the way to faded it is, after the last tick and after the one before. */
  now: number;
  before: number;
  /** What it was last told to draw. */
  drawn: number;
}

/**
 * `numbers` are read where they are used: the debug panel changes them while the game runs. While
 * `isOn` says no, everything is drawn whole.
 */
export function createWallFade(
  things: readonly Fadeable[],
  numbers: Feel['view']['wallFade'],
  isOn: () => boolean = () => true,
): WallFade {
  // Whole ticks, so that a fade ends on its tick and not a rounding error later.
  const whole = (): number => Math.max(1, secondsToTicks(numbers.duration));
  /** How many ticks `now` and `before` count to. */
  let ticks = whole();
  /** The most of a thing that is drawn. */
  let most = 1;
  const all: Faded[] = things.map((thing) => ({ thing, now: 0, before: 0, drawn: 1 }));

  /** Counts in the ticks of a changed duration, so that each thing stays as faded as it is. */
  const recount = (): void => {
    const next = whole();
    if (next === ticks) return;
    for (const faded of all) {
      faded.now = Math.round((faded.now * next) / ticks);
      faded.before = Math.round((faded.before * next) / ticks);
    }
    ticks = next;
  };

  const hiding = (
    { boxes }: Fadeable,
    eye: Point,
    people: readonly Someone[],
    count: number,
  ): boolean => {
    for (let b = 0; b < boxes.length; b++) {
      const box = boxes[b];
      for (let p = 0; p < count; p++) {
        const person = people[p];
        if (box && person && hides(box, eye, person, numbers.margin)) return true;
      }
    }
    return false;
  };

  return {
    step: (eye, people, count) => {
      recount();
      for (let i = 0; i < all.length; i++) {
        const faded = all[i];
        if (!faded) continue;
        faded.before = faded.now;
        faded.now = hiding(faded.thing, eye, people, count)
          ? Math.min(ticks, faded.now + 1)
          : Math.max(0, faded.now - 1);
      }
    },
    reset: () => {
      for (const faded of all) {
        faded.now = 0;
        faded.before = 0;
      }
    },
    warm: () => {
      most = ALL_BUT;
      return () => {
        most = 1;
      };
    },
    draw: (part) => {
      const on = isOn();
      for (let i = 0; i < all.length; i++) {
        const faded = all[i];
        if (!faded) continue;
        const way = (faded.before + (faded.now - faded.before) * part) / ticks;
        const share = Math.min(most, on ? 1 - (1 - numbers.opacity) * way : 1);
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
}

/** Steps the fades with the fight: for the player's character, and for the living that he sees. */
export function attachWallFade(fade: WallFade, { duel, view, rig, player }: Watched): void {
  /** Each of them, filled again on every tick. */
  const people: { x: number; y: number; z: number; radius: number }[] = [];
  const pose: Pose = { x: 0, y: 0, z: 0, facingX: 0, facingZ: 1 };
  duel.listen({
    ticked: (sim) => {
      let count = 0;
      for (let id = 0; id < sim.characters.length; id++) {
        const character = sim.characters[id];
        // The dead are shown to all, seen or not: no wall fades for them.
        if (!character || (id !== player && (character.dead || !view.live(id)))) continue;
        view.poseOf(id, 1, pose);
        const someone = (people[count] ??= { x: 0, y: 0, z: 0, radius: 0 });
        someone.x = pose.x;
        someone.y = pose.y + character.stats.height / 2;
        someone.z = pose.z;
        someone.radius = character.stats.radius;
        count++;
      }
      fade.step(rig.now.eye, people, count);
    },
    restarted: () => {
      fade.reset();
    },
  });
}
