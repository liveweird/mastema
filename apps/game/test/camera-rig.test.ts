import { type Command, hashSim } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { BURNABLES, CAMERAS, entry, PIECES, ROOMS } from '../src/content';
import { createDuel } from '../src/duel';
import { createAim, type Spot, spotOf } from '../src/input/aim';
import { createInput } from '../src/input/input';
import { KEYS } from '../src/input/keys';
import { CAMERA_FOV, cameraAround, SCREEN_RIGHT, SCREEN_UP } from '../src/render/camera';
import { createCameraRig, followWithRig } from '../src/render/camera-rig';
import { boxesOf } from '../src/world/pieces';

const NUMBERS = { lookAhead: 2.5, halfLife: 0.1 };
const AT_ONCE = { lookAhead: 2.5, halfLife: 0 };
const START = { x: 0, y: 0, z: 0 };
const RIGHT_EDGE = { u: 1, v: 0.5 };
const ASPECT = 16 / 9;
const room = entry(ROOMS, 'duel');
const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));
const view = () => cameraAround(START);

/** Where the rig looks, along the floor, after `ticks` of a character and a cursor that hold. */
function after(ticks: number, cursor: Spot | null, numbers = NUMBERS) {
  const rig = createCameraRig(numbers, START);
  for (let tick = 0; tick < ticks; tick++) rig.step(START, cursor);
  return rig.now.target;
}

describe('the camera that follows', () => {
  it('starts on the character, at the angle of the content', () => {
    const at = { x: 3, y: 0, z: -2 };

    expect(createCameraRig(NUMBERS, at).now).toEqual(cameraAround(at));
  });

  it('looks ahead towards the cursor, up the screen and to its right', () => {
    const right = after(1, RIGHT_EDGE, AT_ONCE);
    expect(right.x).toBeCloseTo(2.5 * SCREEN_RIGHT.x, 9);
    expect(right.z).toBeCloseTo(2.5 * SCREEN_RIGHT.z, 9);

    const up = after(1, { u: 0.5, v: 0 }, AT_ONCE);
    expect(up.x).toBeCloseTo(2.5 * SCREEN_UP.x, 9);
    expect(up.z).toBeCloseTo(2.5 * SCREEN_UP.z, 9);

    const fifth = after(1, { u: 0.6, v: 0.5 }, AT_ONCE);
    expect(fifth.x).toBeCloseTo(0.5 * SCREEN_RIGHT.x, 9);
  });

  it('looks no further in a corner of the picture than at its side', () => {
    const corner = after(1, { u: 1, v: 0 }, AT_ONCE);

    expect(Math.hypot(corner.x, corner.z)).toBeCloseTo(2.5, 9);
  });

  it('reads its numbers where it uses them', () => {
    const numbers = { ...AT_ONCE };
    const rig = createCameraRig(numbers, START);
    rig.step(START, RIGHT_EDGE);

    numbers.lookAhead = 5;
    rig.step(START, RIGHT_EDGE);
    expect(Math.hypot(rig.now.target.x, rig.now.target.z)).toBeCloseTo(5, 9);

    numbers.lookAhead = 0;
    numbers.halfLife = 0.1;
    for (let tick = 0; tick < 6; tick++) rig.step(START, RIGHT_EDGE);
    expect(Math.hypot(rig.now.target.x, rig.now.target.z)).toBeCloseTo(2.5, 9);
  });

  // The debug panel writes into the content while the game runs.
  it('takes a changed eye from the content at once, and so does up the screen', () => {
    const { eye } = entry(CAMERAS, 'standard');
    const before = { ...eye };
    try {
      eye.x = 0;
      eye.z = 20;

      expect(cameraAround(START).eye).toEqual({ x: 0, y: before.y, z: 20 });
      expect(SCREEN_UP.z).toBe(-1);
      expect(SCREEN_RIGHT.x).toBe(1);
    } finally {
      Object.assign(eye, before);
    }
  });

  it('stays on the character without a cursor', () => {
    expect(after(60, null)).toEqual(START);
  });

  it('goes half of the way in its half-life', () => {
    // 0.1 s is 6 ticks.
    const { x, z } = after(6, RIGHT_EDGE);

    expect(Math.hypot(x, z)).toBeCloseTo(1.25, 9);
  });

  it('the camera rests where its aim rests, and never overshoots', async () => {
    const metres = fc.integer({ min: -900, max: 900 }).map((value) => value / 100);
    const share = fc.integer({ min: 0, max: 100 }).map((value) => value / 100);
    await fc.assert(
      fc.property(
        fc.record({ x: metres, z: metres }),
        fc.record({ u: share, v: share }),
        (character, cursor) => {
          const at = { x: character.x, y: 0, z: character.z };
          const goal = createCameraRig(AT_ONCE, START);
          goal.step(at, cursor);
          const { x, z } = goal.now.target;
          const rig = createCameraRig(NUMBERS, START);
          let left = Math.hypot(x, z);
          for (let tick = 0; tick < 200; tick++) {
            rig.step(at, cursor);
            const { target } = rig.now;
            const still = Math.hypot(x - target.x, z - target.z);
            // Never further off than before, and on the line to where it goes, never past it.
            expect(still).toBeLessThanOrEqual(left);
            expect(Math.hypot(target.x, target.z) + still).toBeCloseTo(Math.hypot(x, z), 9);
            left = still;
          }
          // Not only near it: at it, so that the aim on the floor comes to rest as well.
          expect(rig.now.target).toEqual(goal.now.target);
          expect(rig.now.eye).toEqual(goal.now.eye);
        },
      ),
    );
  });

  it('stands between two ticks, and writes into what it is given', () => {
    const rig = createCameraRig(AT_ONCE, START);
    rig.step({ x: 2, y: 0, z: 0 }, null);
    rig.step({ x: 4, y: 0, z: 2 }, null);
    const out = view();

    expect(rig.between(0.25, out)).toBe(out);

    expect(out).toEqual(cameraAround({ x: 2.5, y: 0, z: 0.5 }));
    expect(rig.between(1, out)).toEqual(rig.now);
  });

  it('eases to a zoom as it does to a place, and comes to rest at it', () => {
    const rig = createCameraRig(NUMBERS, START);
    rig.zoomTo(0.5);
    expect(rig.now).toEqual(cameraAround(START));

    for (let tick = 0; tick < 6; tick++) rig.step(START, null);
    expect(rig.zoom()).toBeCloseTo(0.75, 9);
    expect(rig.now).toEqual(cameraAround(START, undefined, rig.zoom()));

    for (let tick = 0; tick < 120; tick++) rig.step(START, null);
    expect(rig.zoom()).toBe(0.5);
  });

  it('stands between two ticks of a zoom too', () => {
    const rig = createCameraRig(AT_ONCE, START);
    rig.zoomTo(0.5);
    rig.step(START, null);

    expect(rig.between(0, view())).toEqual(cameraAround(START));
    expect(rig.between(0.5, view())).toEqual(cameraAround(START, undefined, 0.75));
    expect(rig.between(1, view())).toEqual(rig.now);
  });

  // So that the picture only grows, and the slopes of what it hides stay as they are.
  it('looks as much less far ahead as it is nearer', () => {
    const rig = createCameraRig(AT_ONCE, START, 0.5);

    rig.step(START, RIGHT_EDGE);

    expect(Math.hypot(rig.now.target.x, rig.now.target.z)).toBeCloseTo(1.25, 9);
  });

  it('keeps the zoom in a new fight, and takes none beyond what content allows', () => {
    const { zoom } = entry(CAMERAS, 'standard');
    const rig = createCameraRig(NUMBERS, START, 0);
    expect(rig.zoom()).toBe(zoom.nearest);

    rig.zoomTo(9);
    rig.reset(START);

    expect(rig.zoom()).toBe(zoom.farthest);
    expect(rig.now).toEqual(cameraAround(START, undefined, zoom.farthest));
  });

  it('starts a new fight on the character, with nothing left of the one before', () => {
    const rig = createCameraRig(NUMBERS, START);
    for (let tick = 0; tick < 30; tick++) rig.step(START, RIGHT_EDGE);

    rig.reset({ x: 1, y: 0, z: 1 });

    expect(rig.now).toEqual(cameraAround({ x: 1, y: 0, z: 1 }));
    expect(rig.between(0, view())).toEqual(rig.now);
  });
});

/** A fight in the duel room with the keys and the mouse, and the rig as the game wires it. */
function played() {
  const rig = createCameraRig(entry(CAMERAS, 'standard'), { x: 7, y: 0, z: 0 });
  const aimAt = createAim(ASPECT, rig.now);
  // It walks and looks, and asks for no skill.
  const input = createInput({ character: 0, bindings: KEYS, skillAt: () => undefined, aimAt });
  const duel = createDuel({ room, seed: 1, world, input });
  followWithRig(rig, duel, 0, input.cursor);
  return { rig, input, duel };
}

describe('the camera in a fight', () => {
  it('the same ticks give the same camera', () => {
    /** Walks with the cursor to one side, and asks for pictures in between or not. */
    const run = (draws: boolean) => {
      const { rig, input, duel } = played();
      const out = view();
      input.point(0.9, 0.2);
      input.press('KeyA');
      for (let tick = 0; tick < 90; tick++) {
        duel.tick();
        if (draws) for (const part of [0.3, 1, 0]) rig.between(part, out);
        if (tick === 40) input.point(0.1, 0.8);
      }
      return { drawn: rig.between(0.5, view()), hash: hashSim(duel.sim) };
    };

    expect(run(true)).toEqual(run(false));
  });

  it('follows the character, and starts over on it at a restart', () => {
    const { rig, input, duel } = played();
    input.press('KeyW');
    for (let tick = 0; tick < 60; tick++) duel.tick();
    const walked = duel.sim.characters[0]?.position;
    // Behind him by less than a metre, which is its easing.
    expect(rig.now.target.z).toBeCloseTo(walked?.z ?? NaN, 0);
    expect(rig.now.target.z).not.toBeCloseTo(0, 0);

    duel.restart();

    expect(rig.now).toEqual(cameraAround({ x: 7, y: 0, z: 0 }));
  });

  // The camera goes by where the cursor is on the screen. Were it to go by the point of the floor
  // under it, moving the camera would move that point, which would move the camera again.
  it('looking ahead never moves the aim on the floor', () => {
    const { rig, input, duel } = played();
    const spot = { u: 0.6, v: 0.5 };
    input.point(spot.u, spot.v);
    const aims: { x: number; z: number }[] = [];
    let far = 0;

    for (let tick = 0; tick < 200; tick++) {
      for (const command of input.commands(duel.sim)) {
        if (command.kind !== 'aim') continue;
        aims.push({ x: command.x, z: command.z });
        // Whatever the camera does, the aim is the point that is seen under the cursor.
        const seen = { u: 0, v: 0 };
        spotOf(rig.now, CAMERA_FOV, ASPECT, { x: command.x, y: 0, z: command.z }, seen);
        expect(seen.u).toBeCloseTo(spot.u, 9);
        expect(seen.v).toBeCloseTo(spot.v, 9);
      }
      // The commands are read above, so the fight is stepped without the input's own.
      rig.step({ x: 7, y: 0, z: 0 }, input.cursor());
      const ahead = Math.hypot(rig.now.target.x - 7, rig.now.target.z);
      expect(ahead).toBeGreaterThanOrEqual(far);
      far = ahead;
    }

    // A fifth of the way to the side of the picture is a fifth of the most.
    expect(far).toBeCloseTo(0.5, 9);
    // The aim has come to rest, half a metre further than it began.
    expect(input.commands(duel.sim)).toEqual([]);
    const [first, last] = [aims[0], aims.at(-1)];
    expect(
      Math.hypot((last?.x ?? 0) - (first?.x ?? 0), (last?.z ?? 0) - (first?.z ?? 0)),
    ).toBeCloseTo(0.5, 9);
  });

  it('records nothing but commands, so that the fight replays without a camera', () => {
    const { input, duel } = played();
    const commands: Command[][] = [];
    input.point(0.9, 0.3);
    input.press('KeyA');
    const replayed = createDuel({ room, seed: 1, world });
    for (let tick = 0; tick < 60; tick++) {
      commands.push(input.commands(duel.sim).map((command) => ({ ...command })));
      replayed.play(commands[tick] ?? []);
      replayed.tick();
      duel.play(commands[tick] ?? []);
      duel.tick();
    }

    expect(hashSim(replayed.sim)).toBe(hashSim(duel.sim));
  });
});
