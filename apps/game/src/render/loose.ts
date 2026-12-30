// What is no thing of a room, for it was not where it is when the room was built: an arrow at rest,
// a torch that no hand holds, what a fallen guard held, and the dead. What of it lies on a floor
// that is cut, or in a far room, goes with it (ADR 0012), by the rule and the fade of the things of
// the room.
// The picture alone: nothing of the simulation changes. No engine here, so that tests run it in
// Node.
import type { Feel } from '@mastema/contracts';
import type { Box, Point, Sim } from '@mastema/sim';

import type { Placed, RoomCut, Thing } from './cut';
import { createWallFade, type Someone, type WallFade } from './wall-fade';

/**
 * How it is after a tick. It `lies` somewhere; or it is `free`, in a hand, in the air or on its
 * feet, and all of it is drawn at once; or it is `gone`, nowhere, so that it has nothing to fade
 * from where it is next found.
 */
export type Lying = 'lies' | 'free' | 'gone';

export interface Loose {
  /** The size of the box about it, in metres. */
  readonly size: Point;
  /** While it lies, writes into `under` the middle of the underside of that box. */
  readonly where: (sim: Sim, under: { x: number; y: number; z: number }) => Lying;
  /** Draws so much of it, from 0 (nothing) to 1 (all). */
  readonly setOpacity: (share: number) => void;
}

export interface LooseFade extends Pick<WallFade, 'draw' | 'refresh' | 'warm'> {
  /** Moves every fade on by one tick. Call it after the cut has been asked for that tick. */
  readonly step: (sim: Sim) => void;
  /** Everything is whole again, and what the next step asks for is there at once. */
  readonly reset: () => void;
}

export interface LooseOptions {
  /** Says where a thing of these boxes belongs (`createPlacing` of cut.ts). */
  readonly place: (boxes: readonly Box[]) => Placed;
  readonly cut: Pick<RoomCut, 'of' | 'farOf'>;
  /** Read where they are used: the debug panel changes them while the game runs. */
  readonly numbers: Feel['view']['wallFade'];
  /** While it says no, nothing is cut. */
  readonly isOn: () => boolean;
  /** While it says no, nothing is left out for being far. */
  readonly isFarOn?: () => boolean;
}

/** None of them hides anybody, so no eye is asked and nobody looked for. */
const NOWHERE = { x: 0, y: 0, z: 0 };
const NOBODY: readonly Someone[] = [];

/** The fades of one list of loose things, for as long as it is that list. */
interface Group {
  readonly all: readonly Loose[];
  readonly fade: WallFade;
  readonly step: (sim: Sim) => void;
}

/** A loose thing as the cut and the fade see it. */
interface Followed extends Thing {
  floor: number;
  area: number;
  /** How it is after the tick. It allocates only when it has come to lie in another place. */
  readonly follow: (sim: Sim) => Lying;
}

function followed(one: Loose, place: LooseOptions['place']): Followed {
  const { size } = one;
  const box = { centre: { x: 0, y: 0, z: 0 }, size };
  const under = { x: 0, y: 0, z: 0 };
  /** Where it lay when its floor and its area were last asked for. */
  const placed = { x: Number.NaN, y: Number.NaN, z: Number.NaN };
  let was: Lying = 'gone';
  let atOnce = true;
  const thing: Followed = {
    boxes: [box],
    mayHide: false,
    door: false,
    floor: 0,
    area: -1,
    setOpacity: one.setOpacity,
    atOnce: () => atOnce,
    follow: (sim) => {
      const is = one.where(sim, under);
      atOnce = is !== 'lies' || was === 'gone';
      was = is;
      if (is !== 'lies') return is;
      if (under.x === placed.x && under.y === placed.y && under.z === placed.z) return is;
      Object.assign(placed, under);
      Object.assign(box.centre, under);
      box.centre.y += size.y / 2;
      Object.assign(thing, place(thing.boxes));
      return is;
    },
  };
  return thing;
}

function createGroup(all: readonly Loose[], options: LooseOptions): Group {
  const { place, cut, numbers, isOn, isFarOn } = options;
  const things = all.map((one) => followed(one, place));
  const shares = new Float64Array(things.length).fill(1);
  const far = new Uint8Array(things.length);
  const fade = createWallFade(things, numbers, () => false, isOn, isFarOn);
  return {
    all,
    fade,
    step: (sim) => {
      for (let i = 0; i < things.length; i++) {
        const thing = things[i];
        if (!thing) continue;
        const lies = thing.follow(sim) === 'lies';
        shares[i] = lies ? cut.of(thing) : 1;
        far[i] = lies && cut.farOf(thing) ? 1 : 0;
      }
      fade.step(NOWHERE, NOBODY, 0, shares, far);
    },
  };
}

/**
 * The fades of the loose things. Each source gives its list, which it may replace by another, as
 * the arrows do when a restart changes their number.
 */
export function createLooseFade(
  sources: readonly (() => readonly Loose[])[],
  options: LooseOptions,
): LooseFade {
  const groups = sources.map((source) => createGroup(source(), options));
  /** Brings the groups up to the lists of their sources. */
  const current = (): readonly Group[] => {
    for (let i = 0; i < sources.length; i++) {
      const all = sources[i]?.();
      if (all && all !== groups[i]?.all) {
        const group = createGroup(all, options);
        // What the old list was drawn at says nothing of what the new one is.
        group.fade.refresh();
        groups[i] = group;
      }
    }
    return groups;
  };
  return {
    step: (sim) => {
      for (const group of current()) group.step(sim);
    },
    reset: () => {
      for (const { fade } of current()) fade.reset();
    },
    draw: (part) => {
      for (let i = 0; i < groups.length; i++) groups[i]?.fade.draw(part);
    },
    refresh: () => {
      for (const { fade } of groups) fade.refresh();
    },
    warm: (share) => {
      const leaves = current().map(({ fade }) => fade.warm(share));
      return () => {
        for (const leave of leaves) leave();
      };
    },
  };
}
