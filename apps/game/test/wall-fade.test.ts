import type { Room } from '@mastema/contracts';
import type { Box, Command, Point } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { BURNABLES, CAMERAS, entry, FEEL, PIECES, ROOMS } from '../src/content';
import { createDuel } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { cameraAround, SCREEN_RIGHT, SCREEN_UP } from '../src/render/camera';
import { createCameraRig } from '../src/render/camera-rig';
import { createPlacing, type Seen, type Thing, withWalls } from '../src/render/cut';
import { createPlayerView } from '../src/render/view';
import {
  attachWallFade,
  createWallFade,
  type Fadeable,
  hides,
  type Someone,
  standsBefore,
} from '../src/render/wall-fade';
import { createDoorView } from '../src/scene/doors';
import { thingsOfPieces } from '../src/scene/pieces';
import { addShadowProxies } from '../src/scene/shadow-proxies';
import { boxesOf } from '../src/world/pieces';
import { headlessApp } from './headless';
import { withoutBrains } from './rooms';

const NUMBERS = entry(FEEL, 'standard').view.wallFade;
/** How much of a piece is gone once it has faded. */
const LOST = 1 - NUMBERS.opacity;
/** The middle of the body of a Warrior who stands at the middle of the room. */
const HIM = { x: 0, y: 0.9, z: 0, radius: 0.4, feet: 0 };
const { eye: EYE } = cameraAround({ x: 0, y: 0, z: 0 });

/** A pier of 1 by 1 by 3 m on the floor. */
const pier = (x: number, z: number): Box => ({
  centre: { x, y: 1.5, z },
  size: { x: 1, y: 3, z: 1 },
});

/** So far down the screen, which is towards the camera, and so far to the right of it. */
const at = (down: number, right: number): Box =>
  pier(-SCREEN_UP.x * down + SCREEN_RIGHT.x * right, -SCREEN_UP.z * down + SCREEN_RIGHT.z * right);

const hidden = (box: Box): boolean => hides(box, EYE, HIM, NUMBERS.margin);

describe('what hides somebody', () => {
  it('a piece between the eye and the Warrior fades, one beside him does not, and one behind him does not', () => {
    expect(hidden(at(1.5, 0))).toBe(true);

    expect(hidden(at(0, 1.6))).toBe(false);
    expect(hidden(at(0, -1.6))).toBe(false);
    expect(hidden(at(-1.5, 0))).toBe(false);
    // Even one that he leans against.
    expect(hidden(at(-1, 0))).toBe(false);
  });

  // Its edge stops short of the middle of his body, and it still covers a part of him.
  it('is a pier before him that covers one side of his body', () => {
    expect(hidden(pier(-0.7, 1.2))).toBe(true);
    expect(hidden(pier(1.2, -0.7))).toBe(true);
  });

  it('is no wall behind him, however long', () => {
    // As the far walls of a room: their ends reach towards the camera, far to the side.
    // As near as a body comes to a wall.
    const north: Box = { centre: { x: 0, y: 2, z: -0.91 }, size: { x: 30, y: 4, z: 1 } };
    const west: Box = { centre: { x: -0.91, y: 2, z: 0 }, size: { x: 1, y: 4, z: 30 } };

    expect(hidden(north)).toBe(false);
    expect(hidden(west)).toBe(false);
  });

  it('is a low wall close before him, and not one that the camera looks well over', () => {
    const parapet = (z: number): Box => ({
      centre: { x: 0, y: 0.5, z },
      size: { x: 20, y: 1, z: 0.4 },
    });

    expect(hidden(parapet(0.8))).toBe(true);
    expect(hidden(parapet(3))).toBe(false);
  });

  it('is what the line to him passes within the margin of', () => {
    // A thin post: so far to the side of the line, seen from above.
    const post = (away: number): Box => ({
      ...at(3, away + 0.01),
      size: { x: 0.02, y: 9, z: 0.02 },
    });
    // The box is grown along x and z, which is across the line by this much.
    const across = Math.abs(SCREEN_RIGHT.x) + Math.abs(SCREEN_RIGHT.z);

    expect(hidden(post(NUMBERS.margin * across - 0.05))).toBe(true);
    expect(hidden(post(NUMBERS.margin * across + 0.05))).toBe(false);
  });
});

describe('floor', () => {
  /** A slab before him, whose top is at this height. */
  const slab = (top: number): Box => ({
    centre: { x: 0, y: top - 0.05, z: 1 },
    size: { x: 2, y: 0.1, z: 2 },
  });
  /** As short as a goblin, whose middle is within the margin of the floor. */
  const short = { x: 0, y: 0.6, z: 0, radius: 0.3, feet: 0 };

  it('hides nobody at or below his feet, however near the line to him it lies', () => {
    expect(hides(slab(0), EYE, short, NUMBERS.margin)).toBe(false);
    expect(hides(slab(-0.5), EYE, short, NUMBERS.margin)).toBe(false);
  });

  it('hides him once it is well over his feet, as the floor round a pit does', () => {
    expect(hides(slab(0.5), EYE, short, NUMBERS.margin)).toBe(true);
  });
});

/** A thing that notes what it is drawn at. */
function thing(...boxes: Box[]) {
  const drawn: number[] = [];
  const fadeable: Fadeable = { boxes, setOpacity: (share) => void drawn.push(share) };
  return { fadeable, drawn, last: () => drawn.at(-1) ?? 1 };
}

describe('the free camera over a halted run', () => {
  /** What is left of each pier for a camera at `eye` that looks at `target`, after a tick. */
  const before = at(1.5, 0);
  const behind = at(-1.5, 0);
  function looking() {
    const piers = [thing(before), thing(behind), thing(pier(20, 0))];
    const fade = createWallFade(
      piers.map(({ fadeable }) => fadeable),
      NUMBERS,
    );
    for (let tick = 0; tick < 60; tick++) fade.step(EYE, [HIM], 1);
    const shares = (): number[] => {
      fade.draw(1);
      return piers.map(({ last }) => Math.round(last() * 1000) / 1000);
    };
    return { fade, shares };
  }
  const FAINT = Math.round(NUMBERS.opacity * 1000) / 1000;
  const across = { x: -EYE.x, y: EYE.y, z: -EYE.z };

  it('has nothing left of what is before him from where it stands, and all of the rest', () => {
    const { fade, shares } = looking();
    expect(shares()).toEqual([FAINT, 1, 1]);

    fade.look(across);
    expect(shares()).toEqual([1, 0, 1]);

    fade.look(null);
    expect(shares()).toEqual([FAINT, 1, 1]);
  });

  // Or one could look through a wall into a room that he has not been in.
  it('looks through nothing that hides only a place', () => {
    const { fade, shares } = looking();

    fade.look({ x: 27, y: 9, z: 0 });

    expect(shares()).toEqual([1, 1, 1]);
  });
});

describe('the floor under the player', () => {
  /** A slab of a rim, and a goblin in the pit beside it whom it hides. */
  const slab: Box = { centre: { x: 0, y: -0.05, z: 1 }, size: { x: 2, y: 0.1, z: 2 } };
  const below = { x: 0, y: -2.4, z: -0.5, radius: 0.3, feet: -3 };
  const shareWith = (people: readonly Someone[]): number => {
    const { fadeable, last } = thing(slab);
    const fade = createWallFade([fadeable], NUMBERS);
    for (let tick = 0; tick < 12; tick++) fade.step(EYE, people, people.length);
    fade.draw(1);
    return last();
  };

  it('stays for one whom it hides below, and that beside him does not', () => {
    expect(shareWith([{ ...HIM, z: 1 }, below])).toBe(1);
    expect(shareWith([{ ...HIM, z: 4 }, below])).toBeCloseTo(NUMBERS.opacity, 9);
  });

  it('stays for the player alone: that under an enemy above him fades', () => {
    expect(shareWith([below, { ...HIM, z: 1 }])).toBeCloseTo(NUMBERS.opacity, 9);
  });
});

describe('a piece that hides him', () => {
  it('goes to what is left of it over the time of the content, and comes back as fast', () => {
    const { fadeable, last } = thing(at(1.5, 0));
    const fade = createWallFade([fadeable], NUMBERS);
    const run = (ticks: number, people: readonly Someone[]): number => {
      for (let tick = 0; tick < ticks; tick++) fade.step(EYE, people, people.length);
      fade.draw(1);
      return last();
    };

    expect(run(1, [HIM])).toBeCloseTo(1 - LOST / 12, 9);
    expect(run(11, [HIM])).toBeCloseTo(NUMBERS.opacity, 9);
    expect(run(20, [HIM])).toBeCloseTo(NUMBERS.opacity, 9);
    expect(run(6, [])).toBeCloseTo(1 - LOST / 2, 9);
    expect(run(6, [])).toBe(1);
  });

  it('fades for any of its boxes and any of the people, up to the count', () => {
    const { fadeable, last } = thing(at(-3, 0), at(1.5, 0));
    const away = { ...HIM, x: -30 };
    const fade = createWallFade([fadeable], NUMBERS);

    fade.step(EYE, [HIM], 0);
    fade.draw(1);
    expect(last()).toBe(1);

    fade.step(EYE, [away, HIM], 2);
    fade.draw(1);
    expect(last()).toBeLessThan(1);
  });

  it('is drawn whole while the fading is switched off, and faded again afterwards', () => {
    const { fadeable, last } = thing(at(1.5, 0));
    let on = true;
    const fade = createWallFade([fadeable], NUMBERS, () => on);
    for (let tick = 0; tick < 12; tick++) fade.step(EYE, [HIM], 1);

    fade.draw(1);
    expect(last()).toBeCloseTo(NUMBERS.opacity, 9);
    on = false;
    fade.draw(1);
    expect(last()).toBe(1);
    on = true;
    fade.draw(1);
    expect(last()).toBeCloseTo(NUMBERS.opacity, 9);
  });

  it('draws the share it is warmed with of everything, hidden and cut or not', () => {
    const before = thing(at(1.5, 0));
    const clear = thing(at(-3, 0));
    const fade = createWallFade([before.fadeable, clear.fadeable], NUMBERS);
    // The first of the two is cut away whole.
    fade.reset();
    fade.step(EYE, [HIM], 1, [0, 1]);
    fade.draw(1);
    expect(before.last()).toBe(0);

    const warmed = fade.warm(0.999);
    fade.draw(1);
    expect([before.last(), clear.last()]).toEqual([0.999, 0.999]);

    warmed();
    fade.draw(1);
    expect([before.last(), clear.last()]).toEqual([0, 1]);
  });

  it('takes changed numbers of the feel at once', () => {
    const numbers = { ...NUMBERS };
    const post = thing(at(1.5, 0));
    const fade = createWallFade([post.fadeable], numbers);
    const run = (ticks: number): number => {
      for (let tick = 0; tick < ticks; tick++) fade.step(EYE, [HIM], 1);
      fade.draw(1);
      return post.last();
    };
    run(12);

    numbers.opacity = 0.5;
    expect(run(0)).toBeCloseTo(0.5, 9);

    // Twice as long: it stays as faded as it was, and comes back at half the speed.
    numbers.duration = 0.4;
    expect(run(1)).toBeCloseTo(0.5, 9);
    for (let tick = 0; tick < 12; tick++) fade.step(EYE, [], 0);
    fade.draw(1);
    expect(post.last()).toBeCloseTo(0.75, 9);

    // A margin that reaches what stood clear of the line.
    const beside = thing(at(3, 1.6));
    const other = createWallFade([beside.fadeable], numbers);
    other.step(EYE, [HIM], 1);
    other.draw(1);
    expect(beside.last()).toBe(1);
    numbers.margin = 3;
    other.step(EYE, [HIM], 1);
    other.draw(1);
    expect(beside.last()).toBeLessThan(1);
  });

  // What the switch `skipped` needs: it changes what being told a share does.
  it('is told everything anew after a refresh, once', () => {
    const faded = thing(at(1.5, 0));
    const whole = thing(at(-3, 0));
    const fade = createWallFade([faded.fadeable, whole.fadeable], NUMBERS);
    for (let tick = 0; tick < 12; tick++) fade.step(EYE, [HIM], 1);
    fade.draw(1);

    fade.refresh();
    fade.draw(1);
    fade.draw(1);

    const share = expect.closeTo(NUMBERS.opacity, 9) as number;
    expect(faded.drawn).toEqual([share, share]);
    // Even what has been whole all along, and so was never told.
    expect(whole.drawn).toEqual([1]);
  });

  it('is drawn between two ticks, told only of what changes, and whole again after a reset', () => {
    const { fadeable, drawn, last } = thing(at(1.5, 0));
    const other = thing(at(-3, 0));
    const fade = createWallFade([fadeable, other.fadeable], NUMBERS);

    fade.draw(1);
    fade.step(EYE, [HIM], 1);
    fade.draw(0.5);
    fade.draw(0.5);

    expect(drawn).toEqual([expect.closeTo(1 - LOST / 24, 9) as number]);
    expect(other.drawn).toEqual([]);

    fade.reset();
    fade.draw(1);
    expect(last()).toBe(1);
  });
});

const WARRIOR = 0;
const GOBLIN = 1;

/** The goblin behind a pillar as the camera sees it, and the Warrior 4 m west of the goblin. */
const ROOM: Room = withoutBrains({
  ...entry(ROOMS, 'duel'),
  boxes: [
    { stone: 'floor', centre: { x: 0, y: -0.15, z: 0 }, size: { x: 20, y: 0.3, z: 20 } },
    { stone: 'wall', centre: { x: 0, y: 1.45, z: 0 }, size: { x: 1, y: 3.1, z: 1 } },
  ],
  lights: [],
  spawns: entry(ROOMS, 'duel').spawns.map((spawn, id) => ({
    ...spawn,
    position: id === WARRIOR ? { x: -5, y: 0, z: -1.3 } : { x: -1, y: 0, z: -1.3 },
    facing: 0,
  })),
});

/** The pillar of `ROOM`, which fades, in a fight as the game wires it. */
function watched() {
  const duel = createDuel({
    room: ROOM,
    seed: 1,
    world: new FakeWorld(boxesOf(ROOM, PIECES, BURNABLES)),
  });
  const view = createPlayerView(duel, WARRIOR, entry(FEEL, 'standard').view);
  const rig = createCameraRig(entry(CAMERAS, 'standard'), { x: -5, y: 0, z: -1.3 });
  const { fadeable, last } = thing(boxesOf(ROOM, PIECES, BURNABLES)[1] as Box);
  const fade = createWallFade([fadeable], NUMBERS);
  attachWallFade(fade, { duel, view, rig, player: WARRIOR });
  const run = (...commands: Command[]): number => {
    duel.play(commands);
    for (let tick = 0; tick < 40; tick++) duel.tick();
    fade.draw(1);
    return last();
  };
  return { duel, view, run, last, fade };
}

/** Turns the Warrior to the goblin, or away from it. */
const turn = (to: 'it' | 'away'): Command => ({
  kind: 'aim',
  character: WARRIOR,
  x: to === 'it' ? 9 : -90,
  z: -1.3,
});

describe('a door', () => {
  it('fades when it hides him, as a wall does, and not while he stands before it', () => {
    const app = headlessApp();
    addShadowProxies(app, [], []);
    const doors = withoutBrains(entry(ROOMS, 'doors'));
    const duel = createDuel({
      room: doors,
      seed: 1,
      world: new FakeWorld(boxesOf(doors, PIECES, BURNABLES)),
    });
    const drawn: number[][] = [[], []];
    const leaves = drawn.map((shares) => {
      const place = new pc.Entity();
      app.root.addChild(place);
      return { place, setOpacity: (share: number) => void shares.push(share) };
    });
    const view = createDoorView(app, duel, doors.doorways, leaves, entry(FEEL, 'standard').door);
    const fade = createWallFade(view.walls, NUMBERS);
    const stand = (x: number): number | undefined => {
      const him = { x, y: 0.9, z: -3, radius: 0.4, feet: 0 };
      const { eye } = cameraAround(him);
      for (let tick = 0; tick < 20; tick++) fade.step(eye, [him], 1);
      fade.draw(1);
      return drawn[1]?.at(-1);
    };

    // The camera looks from +x, so he who is on the far side of the door is behind it. From so
    // near his hand reaches it, and so much is left of it that it reads as a door.
    expect(stand(-0.8)).toBeCloseTo(NUMBERS.door, 9);
    expect(drawn[0]).toEqual(drawn[1]);
    expect(stand(1.4)).toBe(1);
  });
});

describe('a door and the wall that it stands in', () => {
  /** A doorway with its floor at 0, at this place. */
  const doorway = ({ x, z }: { x: number; z: number }): Box => ({
    centre: { x, y: 1.35, z },
    size: { x: 1, y: 3.3, z: 1 },
  });
  /** A wall that hides him, and a door far off that does not, which stands in it. */
  function pair(more: Partial<Fadeable> = {}) {
    const wall = thing(at(1.5, 0));
    const door = thing(doorway({ x: -20, z: -20 }));
    const fade = createWallFade(
      [wall.fadeable, { ...door.fadeable, standsIn: [0], ...more }],
      NUMBERS,
    );
    const run = (ticks: number, people: readonly Someone[], cut?: readonly number[]): number[] => {
      for (let tick = 0; tick < ticks; tick++) fade.step(EYE, people, people.length, cut);
      fade.draw(1);
      return [wall.last(), door.last()];
    };
    return { run, fade };
  }

  it('is drawn no more than its wall while that hides him, tick by tick', () => {
    const { run } = pair();

    expect(run(1, [HIM])).toEqual([
      expect.closeTo(1 - LOST / 12, 9),
      expect.closeTo(1 - LOST / 12, 9),
    ]);
    expect(run(11, [HIM])[1]).toBeCloseTo(NUMBERS.opacity, 9);
    expect(run(12, [])).toEqual([1, 1]);
  });

  it('is as faint as its wall that the cut makes faint, and gone with one that it takes', () => {
    const { run } = pair();

    expect(run(12, [], [NUMBERS.opacity, 1])[1]).toBeCloseTo(NUMBERS.opacity, 9);
    expect(run(12, [], [0, 1])[1]).toBe(0);
  });

  it('does not take its wall with it', () => {
    const { run } = pair();

    expect(run(12, [], [1, NUMBERS.opacity])).toEqual([1, expect.closeTo(NUMBERS.opacity, 9)]);
  });

  it('keeps so much that it reads as a door while he stands before it', () => {
    let there = true;
    const { run } = pair({ before: () => there });

    expect(run(12, [HIM])).toEqual([
      expect.closeTo(NUMBERS.opacity, 9),
      expect.closeTo(NUMBERS.door, 9),
    ]);
    // It goes as it came, over the time of a fade.
    there = false;
    expect(run(6, [HIM])[1]).toBeLessThan(NUMBERS.door);
    expect(run(6, [HIM])[1]).toBeCloseTo(NUMBERS.opacity, 9);
    // Nothing is added to a whole one.
    there = true;
    expect(run(24, [])[1]).toBe(1);
  });

  it('is kept for the player alone, not for an enemy who stands before it', () => {
    const enemy = { ...HIM, x: 0.3 };
    const { run } = pair({ before: (someone) => someone === enemy });

    expect(run(12, [HIM, enemy])[1]).toBeCloseTo(NUMBERS.opacity, 9);
    expect(run(12, [enemy, HIM])[1]).toBeCloseTo(NUMBERS.door, 9);
  });

  it('is before whom his hand reaches from the floor of the door, on either side', () => {
    const box = doorway({ x: 0, z: 0 });
    const from = (x: number, z: number, feet: number): boolean =>
      standsBefore(box, { x, y: feet + 0.9, z, radius: 0.4, feet }, 1.5);

    expect(from(-1.9, 0, 0)).toBe(true);
    expect(from(1.9, 0, 0)).toBe(true);
    expect(from(0, 1.9, 0)).toBe(true);
    expect(from(-2.1, 0, 0)).toBe(false);
    expect(from(1.6, 1.6, 0)).toBe(false);
    // A storey over it, and one under it.
    expect(from(1, 0, 3)).toBe(false);
    expect(from(1, 0, -3)).toBe(false);
  });
});

describe('the walls that a door stands in', () => {
  const box = (x: number, y: number, z: number, high: number, long: number): Box => ({
    centre: { x, y: y + high / 2, z },
    size: { x: 0.3, y: high, z: long },
  });
  const stands = (boxes: Box, more: Partial<Thing> = {}): Thing => ({
    boxes: [boxes],
    floor: 0,
    area: 0,
    door: false,
    setOpacity: () => undefined,
    ...more,
  });

  it('are those that reach into its doorway past the middle of its height', () => {
    const things = withWalls([
      // The wall on either side of it.
      stands(box(0, -0.3, -1.5, 3, 1)),
      stands(box(0, -0.3, 1.5, 3, 1)),
      // The floor under it, a low wall beside it, a wall of the storey above and one well apart.
      stands(box(0, -0.3, 0, 0.3, 4)),
      stands(box(0, -0.3, 1.5, 1.3, 1)),
      stands(box(0, 2.7, 0, 3, 4)),
      stands(box(0, -0.3, 3, 3, 1)),
      // A wall that never hides anybody is not one.
      stands(box(0, -0.3, 0, 3, 4), { mayHide: false }),
      stands(box(0, -0.3, 0, 3.3, 2.1), { door: true }),
    ]);

    expect(things.map(({ standsIn }) => standsIn)).toEqual([
      ...Array<undefined>(7).fill(undefined),
      [0, 1],
    ]);
  });

  // In the dungeons of the real templates, a doorway has a wall at each of its ends.
  it('are one at each end of every door of a dungeon', () => {
    headlessApp();
    const wrong: string[] = [];
    for (let seed = 0; seed < 20; seed++) {
      const { room } = dungeonOf(seed);
      const place = createPlacing(room.areas, boxesOf(room, PIECES, BURNABLES));
      const solid = room.pieces.filter(({ piece }) => entry(PIECES, piece).boxes.length > 0);
      const walls = thingsOfPieces(
        solid.map((standing) => ({
          standing,
          place: new pc.Entity(),
          setOpacity: () => undefined,
        })),
      );
      const doors = room.doorways.filter(({ door }) => door !== 'none');
      const things = withWalls([
        ...walls.map((part) => ({ ...part, ...place(part.boxes), door: false })),
        ...doors.map((doorway) =>
          stands(doorway, { ...place([doorway]), door: true, boxes: [doorway] }),
        ),
      ]);
      things.slice(walls.length).forEach(({ standsIn = [] }, i) => {
        const door = doors[i] as Box;
        const along = door.size.x < door.size.z ? 'z' : 'x';
        const ends = standsIn.map((wall) =>
          Math.sign((things[wall]?.boxes[0]?.centre[along] ?? NaN) - door.centre[along]),
        );
        if (!ends.includes(-1) || !ends.includes(1)) {
          wrong.push(`seed ${String(seed)}: door ${String(i)} has ${JSON.stringify(ends)}`);
        }
      });
    }

    expect(wrong).toEqual([]);
  });
});

describe('who the walls fade for', () => {
  it('nothing fades for an enemy who is not seen', () => {
    const { view, run } = watched();

    expect(run(turn('away'))).toBe(1);
    expect(view.live(GOBLIN)).toBe(false);

    expect(run(turn('it'))).toBeCloseTo(NUMBERS.opacity, 9);
    expect(view.live(GOBLIN)).toBe(true);

    expect(run(turn('away'))).toBe(1);
  });

  // The figure of one he has just lost still fades out, where he saw it last.
  it('nothing fades for an enemy who is not seen, though the figure still fades out', () => {
    const { duel, view, run, last, fade } = watched();
    run(turn('it'));

    duel.play([turn('away')]);
    for (let tick = 0; tick < 40 && view.live(GOBLIN); tick++) duel.tick();
    fade.draw(1);

    expect(view.live(GOBLIN)).toBe(false);
    expect(view.share(GOBLIN, 1)).toBeGreaterThan(0);
    // On that very tick the wall is one step of twelve on its way back.
    expect(last()).toBeCloseTo(1 - (LOST * 11) / 12, 9);
  });

  it('is whole again in a new fight', () => {
    const { duel, run, last, fade } = watched();
    run(turn('it'));

    duel.restart();
    fade.draw(1);

    expect(last()).toBe(1);
  });

  /** A fight of one tick in which the two lie or stand as said, and all are shown. */
  function fadedFor(dead: readonly boolean[], places: readonly Point[]): number {
    const sim = {
      characters: places.map((position, id) => ({
        id,
        position,
        dead: dead[id] === true,
        stats: { height: 1.8, radius: 0.4 },
      })),
    };
    let ticked = (): void => undefined;
    const { fadeable, last } = thing(at(1.5, 0));
    const fade = createWallFade([fadeable], NUMBERS);
    attachWallFade(fade, {
      duel: {
        listen: (listener) => {
          ticked = () => listener.ticked?.(sim as never, []);
        },
      },
      view: {
        live: () => true,
        poseOf: (id, _part, out) => Object.assign(out, places[id], { facingX: 1, facingZ: 0 }),
      },
      rig: { now: cameraAround({ x: 0, y: 0, z: 0 }) },
      player: WARRIOR,
    });
    ticked();
    fade.draw(1);
    return last();
  }

  const clear = { x: -20, y: 0, z: 0 };
  const behindIt = { x: 0, y: 0, z: 0 };

  it('not for the dead, who are shown whether he sees them or not', () => {
    expect(fadedFor([false, false], [clear, behindIt])).toBeLessThan(1);
    expect(fadedFor([false, true], [clear, behindIt])).toBe(1);
  });

  it('for the player, dead or alive, on whom the camera stays', () => {
    expect(fadedFor([true, false], [behindIt, clear])).toBeLessThan(1);
  });

  it('are left out while a saved run is run again, and are where they belong after', () => {
    const { duel, last, fade } = watched();
    for (let tick = 0; tick < 40; tick++) duel.tick([]);
    fade.draw(1);
    expect(last()).toBe(1);

    duel.takenUp();
    fade.draw(1);

    expect(last()).toBeCloseTo(NUMBERS.opacity, 9);
  });

  it('have faded with the first tick, of the fight and of a new one', () => {
    const { duel, last, fade } = watched();
    const afterOneTick = (): number => {
      duel.tick();
      fade.draw(1);
      return last();
    };

    expect(afterOneTick()).toBeCloseTo(NUMBERS.opacity, 9);
    duel.restart();
    expect(afterOneTick()).toBeCloseTo(NUMBERS.opacity, 9);
  });
});

describe('a thing of a far room', () => {
  const far = [1];
  const run = (fade: ReturnType<typeof createWallFade>, ticks: number, isFar: boolean): void => {
    for (let tick = 0; tick < ticks; tick++) fade.step(EYE, [], 0, undefined, isFar ? far : [0]);
    fade.draw(1);
  };

  it('goes to nothing over the time of the content, by ticks, and comes back as fast', () => {
    const { fadeable, last } = thing(at(-3, 0));
    const fade = createWallFade([fadeable], NUMBERS);

    run(fade, 1, true);
    expect(last()).toBeCloseTo(1 - 1 / 12, 9);
    run(fade, 11, true);
    expect(last()).toBe(0);
    run(fade, 6, false);
    expect(last()).toBeCloseTo(0.5, 9);
    run(fade, 6, false);
    expect(last()).toBe(1);
  });

  it('is gone with the first step after a reset', () => {
    const { fadeable, last } = thing(at(-3, 0));
    const fade = createWallFade([fadeable], NUMBERS);

    fade.reset();
    run(fade, 1, true);

    expect(last()).toBe(0);
  });

  it('takes its door with it', () => {
    const wall = thing(at(-3, 0));
    const door = thing(at(-3, 2));
    const fade = createWallFade([wall.fadeable, { ...door.fadeable, standsIn: [0] }], NUMBERS);

    for (let tick = 0; tick < 12; tick++) fade.step(EYE, [], 0, undefined, [1, 0]);
    fade.draw(1);

    expect([wall.last(), door.last()]).toEqual([0, 0]);
  });

  it('is drawn to the bit as ever while the switch `far` is off', () => {
    const drawnOf = (isFarOn: () => boolean, away: number): number[] => {
      const hidden = thing(at(1.5, 0));
      const cut = thing(at(-3, 0));
      const fade = createWallFade(
        [hidden.fadeable, cut.fadeable],
        NUMBERS,
        undefined,
        undefined,
        isFarOn,
      );
      for (let tick = 0; tick < 17; tick++) {
        fade.step(EYE, [HIM], tick < 9 ? 1 : 0, [1, NUMBERS.opacity], [away, away]);
        fade.draw(0.3);
      }
      return [...hidden.drawn, ...cut.drawn];
    };

    expect(drawnOf(() => false, 1)).toEqual(drawnOf(() => true, 0));
    expect(drawnOf(() => true, 1)).not.toEqual(drawnOf(() => true, 0));
  });
});

describe('what the cut is asked with', () => {
  it('is his eyes, the simulation, who is seen and the tick, and its far things are taken', () => {
    const lineOfSight = (): boolean => false;
    const stats = { height: 1.8, radius: 0.4, eyeHeight: 1.6 };
    const sim = {
      tick: 7,
      world: { lineOfSight },
      characters: [
        { id: 0, position: { x: 1, y: 3, z: 2 }, dead: false, stats },
        { id: 1, position: { x: 5, y: 0, z: 6 }, dead: false, stats },
        { id: 2, position: { x: 9, y: 0, z: 9 }, dead: true, stats },
      ],
    };
    let ticked = (): void => undefined;
    const { fadeable, last } = thing(at(-3, 0));
    const fade = createWallFade([fadeable], NUMBERS);
    const asked: unknown[] = [];
    const cut = Object.assign(
      (feet: Point, seen?: Seen) => {
        asked.push({ feet, ...seen, people: seen?.people.slice(0, seen.count) });
        return [1];
      },
      { far: [1] },
    );
    attachWallFade(fade, {
      duel: {
        listen: (listener) => {
          ticked = () => listener.ticked?.(sim as never, []);
        },
      },
      view: {
        live: () => true,
        poseOf: (id, _part, out) =>
          Object.assign(out, sim.characters[id]?.position, { facingX: 1, facingZ: 0 }),
      },
      rig: { now: cameraAround({ x: 0, y: 0, z: 0 }) },
      player: WARRIOR,
      cut,
    });

    ticked();
    fade.draw(1);

    expect(asked).toEqual([
      {
        feet: { x: 1, y: 3, z: 2 },
        tick: 7,
        eyes: { x: 1, y: 4.6, z: 2 },
        sim,
        count: 2,
        people: [
          expect.objectContaining({ x: 1, y: 3.9, z: 2 }) as unknown,
          expect.objectContaining({ x: 5, y: 0.9, z: 6 }) as unknown,
        ],
      },
    ]);
    expect(last()).toBe(0);
  });
});

describe('what hangs on stone', () => {
  const box = (x: number, y: number, z: number, wide: number, high: number, long: number): Box => ({
    centre: { x, y: y + high / 2, z },
    size: { x: wide, y: high, z: long },
  });
  const stands = (boxes: Box, more: Partial<Thing> = {}): Thing & { last: () => number } => {
    const drawn: number[] = [];
    return {
      boxes: [boxes],
      floor: 0,
      area: 0,
      door: false,
      setOpacity: (share) => void drawn.push(share),
      last: () => drawn.at(-1) ?? 1,
      ...more,
    };
  };
  /** A web in the corner of two walls, whose faces are at x = 0 and at z = 0. */
  const web = box(0.44, 1.5, 0.44, 0.92, 1.1, 0.92);
  const walls = [box(-0.5, -0.3, 1, 1, 2.95, 2), box(1, -0.3, -0.5, 2, 2.95, 1)];

  it('stands in all that its box meets, though that never hides, but a door or another web', () => {
    const things = withWalls([
      ...walls.map((wall) => stands(wall)),
      stands(box(-0.5, -0.3, -0.5, 1.1, 2.95, 1.1), { mayHide: false }),
      // The floor under it, a wall of the storey above and one well apart.
      stands(box(1, -0.3, 1, 2, 0.3, 2)),
      stands(box(-0.5, 2.7, 1, 1, 3, 2)),
      stands(box(3, -0.3, 1, 1, 2.95, 2)),
      stands(box(0, -0.3, 0.5, 0.3, 3.3, 2), { door: true }),
      stands(web, { hung: true }),
      stands(web, { hung: true }),
    ]);

    expect(things.slice(-2).map(({ standsIn }) => standsIn)).toEqual([
      [0, 1, 2],
      [0, 1, 2],
    ]);
  });

  it.each([
    ['cut', 0],
    ['faint', NUMBERS.opacity],
  ])('is drawn no more than either of its walls while that one is %s', (_, share) => {
    for (const which of [0, 1]) {
      const all = [...walls.map((wall) => stands(wall)), stands(web, { hung: true })];
      const fade = createWallFade(withWalls(all), NUMBERS);
      const cut = [1, 1, 1];
      cut[which] = share;

      for (let tick = 0; tick < 12; tick++) fade.step(EYE, [], 0, cut);
      fade.draw(1);

      expect(all.at(-1)?.last(), String(which)).toBeCloseTo(share, 9);
    }
  });
});
