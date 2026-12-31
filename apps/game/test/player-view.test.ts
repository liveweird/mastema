import { type Command, describeSenses, hasNoticed, secondsToTicks } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import type { Room } from '@mastema/contracts';

import { BURNABLES, entry, FEEL, PIECES, ROOMS } from '../src/content';
import { createDuel, type Duel, type DuelListener, playerOf, type Pose } from '../src/duel';
import { createPosedReader } from '../src/render/characters/posed';
import { createAttackReader } from '../src/render/markings/attacks';
import { createPlayerView } from '../src/render/view';
import { boxesOf } from '../src/world/pieces';
import { withExit, withoutBrains } from './rooms';

const WARRIOR = 0;
const GOBLIN = 1;
const NUMBERS = entry(FEEL, 'standard').view;
const duelRoom = entry(ROOMS, 'duel');

function rig(room: Room = duelRoom) {
  const duel = createDuel({
    room,
    seed: 1,
    world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)),
  });
  return { duel, view: createPlayerView(duel, playerOf(room), NUMBERS) };
}

function run(duel: Duel, ticks: number, ...commands: Command[]): void {
  duel.play(commands);
  for (let tick = 0; tick < ticks; tick++) duel.tick();
}

const pose = (): Pose => ({ x: 0, y: 0, z: 0, facingX: 0, facingZ: 0 });
const floorMark = () => ({ x: 0, y: 0, z: 0, age: 0, strength: 0 });

/** Runs at the goblin, and looks at it or away from it. */
function chase({ sim }: Duel, away: boolean): Command[] {
  const [him, it] = sim.characters;
  if (!him || !it) throw new Error('The duel needs two');
  const x = it.position.x - him.position.x;
  const z = it.position.z - him.position.z;
  const far = Math.hypot(x, z);
  const turn = away ? -1 : 1;
  return [
    { kind: 'aim', character: WARRIOR, x: him.position.x + 9 * turn * x, z: him.position.z + z },
    { kind: 'move', character: WARRIOR, x: far > 3 ? x : 0, z: far > 3 ? z : 0, pace: 'walk' },
  ];
}

describe('what the player is shown', () => {
  it('goes by the senses of the Warrior on every tick of a fight, and by nothing else', () => {
    const { duel, view } = rig();
    const met = { seen: 0, heard: 0, neither: 0 };
    let before = 0;

    for (let tick = 0; tick < 1200; tick++) {
      run(duel, 1, ...chase(duel, tick % 240 > 160));
      const known = describeSenses(duel.sim, WARRIOR).others[GOBLIN];
      if (!known) throw new Error('He keeps nothing of the goblin');
      if (duel.ending) break;
      met[known.seen ? 'seen' : known.heard ? 'heard' : 'neither'] += 1;

      const live = view.live(GOBLIN);
      if (live !== known.seen) expect(live).toBe(known.seen);
      const shown = view.share(GOBLIN, 1);
      const right = known.seen ? shown >= before : shown <= before;
      if (!right) expect({ tick, seen: known.seen, shown }).toEqual({ before });
      const marked = view.remembered(GOBLIN, 1, floorMark());
      if (marked && hasNoticed(duel.sim, WARRIOR, GOBLIN)) expect(marked).toBe(false);
      before = shown;
    }

    for (const kind of ['seen', 'heard', 'neither'] as const) {
      expect(met[kind], kind).toBeGreaterThan(30);
    }
  });

  it('is the Warrior himself always, as he is now', () => {
    const { duel, view } = rig();
    expect(view.share(WARRIOR, 1)).toBe(1);
    run(duel, 30, { kind: 'move', character: WARRIOR, x: 0, z: 1, pace: 'walk' });

    expect(view.share(WARRIOR, 0)).toBe(1);
    expect(view.live(WARRIOR)).toBe(true);
    expect(view.poseOf(WARRIOR, 0.5, pose())).toEqual(duel.poseBetween(WARRIOR, 0.5, pose()));
    expect(view.remembered(WARRIOR, 1, floorMark())).toBe(false);
  });

  it('is nothing of the goblin before the first tick, or while he has not noticed it', () => {
    const { duel, view } = rig();
    expect(view.share(GOBLIN, 1)).toBe(0);
    run(duel, 1);

    expect(view.share(GOBLIN, 1)).toBe(0);
  });

  it('keeps the body where he last saw it, while it goes on', () => {
    const room = withoutBrains(entry(ROOMS, 'practice'));
    const { duel, view } = rig(room);
    run(duel, 10, { kind: 'move', character: GOBLIN, x: -1, z: 0, pace: 'walk' });
    const seen = view.poseOf(GOBLIN, 1, pose());
    expect(seen).toEqual(duel.poseBetween(GOBLIN, 1, pose()));

    // More than 2 m away by now, so that turning his back is enough.
    run(duel, 25, { kind: 'aim', character: WARRIOR, x: 900, z: 0 });
    expect(view.live(GOBLIN)).toBe(false);
    const lost = view.poseOf(GOBLIN, 1, pose());
    const there = duel.poseBetween(GOBLIN, 1, pose());
    expect(lost.x).toBeGreaterThan(there.x);
    run(duel, 5);
    expect(view.poseOf(GOBLIN, 0.3, pose())).toEqual(lost);
  });

  it('is forgotten by a restart', () => {
    const { duel, view } = rig(entry(ROOMS, 'practice'));
    run(duel, 20);
    expect(view.share(GOBLIN, 1)).toBe(1);

    duel.restart();
    expect(view.share(GOBLIN, 1)).toBe(0);
    run(duel, 1);
    expect(view.share(GOBLIN, 1)).toBeCloseTo(1 / 9, 9);
  });

  // docs/milestones/m2.md, decision 2: the blow that killed him has to be seen to land.
  it('is everyone as they are from the tick of his death on', () => {
    const { duel, view } = rig(entry(ROOMS, 'practice'));
    const read = createPosedReader(duel, view.live);
    const attackOf = createAttackReader(duel, view.live);
    for (let tick = 0; tick < 3000 && duel.diedAt(WARRIOR) === null; tick++) duel.tick();

    expect(duel.diedAt(WARRIOR)).toBe(duel.sim.tick);
    expect(describeSenses(duel.sim, WARRIOR).others[GOBLIN]?.seen).toBe(false);
    expect(view.live(GOBLIN)).toBe(true);
    // The blow at its contact, and its marking while it can hit.
    const { kind, elapsed, windup, active } = read(GOBLIN, 1);
    expect(kind).toBe('attack');
    expect(elapsed).toBeGreaterThanOrEqual(windup);
    expect(elapsed).toBeLessThan(windup + active);
    expect(attackOf(GOBLIN)?.elapsed).toBe(elapsed);

    run(duel, 100, { kind: 'move', character: GOBLIN, x: 1, z: 1, pace: 'walk' });
    expect(view.share(GOBLIN, 0)).toBe(1);
    expect(view.poseOf(GOBLIN, 0.5, pose())).toEqual(duel.poseBetween(GOBLIN, 0.5, pose()));
    expect(view.remembered(GOBLIN, 1, floorMark())).toBe(false);

    duel.restart();
    expect(view.live(GOBLIN)).toBe(false);
  });

  it('is no ring any more once he is dead, and the one he only heard comes in', () => {
    const { duel } = rig(withoutBrains(duelRoom));
    let { sim } = duel;
    const listeners: DuelListener[] = [];
    const view = createPlayerView(
      {
        ...duel,
        get sim() {
          return sim;
        },
        listen: (listener) => {
          listeners.push(listener);
        },
      },
      WARRIOR,
      NUMBERS,
    );
    const ringShows = () => [0, 1].some((slot) => view.ring(GOBLIN, slot, 1, floorMark()));
    const tell = () => {
      for (const listener of listeners) listener.ticked?.(sim, []);
    };
    run(duel, 1, { kind: 'aim', character: WARRIOR, x: 60, z: 0 });
    duel.play([
      { kind: 'aim', character: GOBLIN, x: 60, z: -3.5 },
      { kind: 'move', character: GOBLIN, x: 1, z: 0, pace: 'run' },
    ]);
    for (let tick = 0; tick < 60; tick++) {
      duel.tick();
      sim = duel.sim;
      tell();
    }
    expect(view.live(GOBLIN)).toBe(false);
    expect(ringShows()).toBe(true);

    sim = {
      ...sim,
      tick: sim.tick + 1,
      characters: sim.characters.map((who) => ({ ...who, dead: who.id === WARRIOR })),
    };
    tell();

    expect(ringShows()).toBe(false);
    expect(view.live(GOBLIN)).toBe(true);
    expect(view.share(GOBLIN, 1)).toBeCloseTo(1 / 9, 9);
  });

  // Nothing is sensed in a run that is over: what was heard on its last tick stays in the senses.
  it('has no new ring once he has left, and those that were open run out', () => {
    const { duel, view } = rig(withExit(withoutBrains(duelRoom)));
    const ringShows = () => [0, 1].some((slot) => view.ring(GOBLIN, slot, 1, floorMark()));
    /** The goblin walks to and fro behind him, where he only hears it, as he leaves. */
    const leave = () => {
      // His back to it, and long enough to have turned. It comes nearer, to be heard.
      run(
        duel,
        120,
        { kind: 'aim', character: WARRIOR, x: 60, z: 0 },
        { kind: 'aim', character: GOBLIN, x: 60, z: -3.5 },
        { kind: 'move', character: GOBLIN, x: 1, z: 0, pace: 'run' },
      );
      duel.play([{ kind: 'interact', character: WARRIOR }]);
      for (let tick = 0; tick < 300 && !duel.ending; tick++) {
        const x = tick % 60 < 30 ? 1 : -1;
        run(duel, 1, { kind: 'move', character: GOBLIN, x, z: 0, pace: 'walk' });
      }
    };
    leave();
    expect(duel.ending?.escaped).toBe(true);
    expect(describeSenses(duel.sim, WARRIOR).others[GOBLIN]).toMatchObject({
      seen: false,
      heard: true,
    });
    expect(ringShows()).toBe(true);

    run(duel, secondsToTicks(NUMBERS.ring.lasts) + 1);
    for (let tick = 0; tick < 3 * secondsToTicks(NUMBERS.ring.every); tick++) {
      run(duel, 1);
      expect(ringShows()).toBe(false);
    }

    duel.restart();
    leave();
    expect(ringShows()).toBe(true);
  });

  it('is everybody, as they are, in a room without a player', () => {
    const room = {
      ...duelRoom,
      spawns: duelRoom.spawns.map((spawn) => ({ ...spawn, control: 'brain' as const })),
    };
    const { duel, view } = rig(room);
    run(duel, 5);

    for (const id of [WARRIOR, GOBLIN]) {
      expect(view.share(id, 1)).toBe(1);
      expect(view.live(id)).toBe(true);
      expect(view.ring(id, 0, 1, floorMark())).toBe(false);
      expect(view.remembered(id, 1, floorMark())).toBe(false);
    }
  });
});
