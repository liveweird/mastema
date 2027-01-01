// The flames of arrows (docs/design/look.md, "Arrows"): at each that burns, in the air and where it
// has come to rest, and at the hand of the player while his next is lit. Which arrows burn is tested
// in packages/sim/test/projectiles/burning-arrows.test.ts.
import { arrowFlame, arrowsIn, type Point, secondsToTicks, type Sim } from '@mastema/sim';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { COMBAT_RULES, entry } from '../src/content';
import { setupOfShot } from '../src/debug/shots';
import { createDuel, type Duel } from '../src/duel';
import { type ArrowFire, createArrowFire, MOST_ARROW_FLAMES } from '../src/render/arrow-fire';
import { arrowLies, createArrowReader, type DrawnArrow } from '../src/render/arrows';
import type { FlameView } from '../src/render/flame-view';
import { catchUp } from '../src/save/catch-up';
import { HUNTERS, huntersWorld, litArrow, shotNamed } from './lit';
import { NO_RISE } from './rooms';

const HUNTER = 0;
const HAND = new pc.Vec3(1, 1.2, 1);
const BURNS = secondsToTicks(entry(COMBAT_RULES, 'rules').fire.arrow.burns);

interface Options {
  readonly player?: number | undefined;
  readonly fire?: boolean;
  readonly share?: (place: number) => number;
}

/** The flames of the arrows of a duel, and a function that gives where they are in a frame. */
function flamesOf(duel: Duel, { fire = true, share = () => 1, ...options }: Options = {}) {
  const view: ArrowFire = createArrowFire(duel, {
    player: 'player' in options ? options.player : HUNTER,
    fire,
    hand: () => HAND,
    rise: NO_RISE,
    share,
  });
  const added: Point[] = [];
  const flames: FlameView = {
    begin: () => undefined,
    add: (_, { x, y, z }) => {
      added.push({ x, y, z });
    },
    end: () => undefined,
  };
  const frame = (part = 1): readonly Point[] => {
    added.length = 0;
    view.add(flames, part);
    return [...added];
  };
  return { view, frame };
}

/** How far the flames of arrows are from one of them, at most. */
const NEAR = 0.2;
const apart = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** The place of the arrow that burns, if one does. */
const burning = (sim: Sim): number =>
  arrowsIn(sim).findIndex((_, place) => arrowFlame(sim, place) > 0);

describe('the flame at his hand', () => {
  it('is there while his arrow is lit, and not before', () => {
    const { duel, to } = litArrow('fire-arrow-lit');
    const { frame } = flamesOf(duel);
    to(30);
    expect(frame()).toEqual([]);

    to(shotNamed('fire-arrow-lit').tick);

    expect(frame()).toEqual([{ x: HAND.x, y: HAND.y, z: HAND.z }]);
  });

  it('is not there while that hand holds a torch', () => {
    const { duel, to } = litArrow('fire-arrow-lit');
    const { frame } = flamesOf(duel);
    to(shotNamed('fire-arrow-lit').tick);

    Object.assign(duel.sim.lights[0] ?? {}, { carriedBy: HUNTER });

    expect(frame()).toEqual([]);

    // Put away, it is his and is in no hand.
    Object.assign(duel.sim.lights[0] ?? {}, { stowed: true });

    expect(frame()).toHaveLength(1);
  });
});

describe('the flame of a burning arrow', () => {
  it('is at it in the air and for as long as it burns where it lies, as the arrow is drawn', () => {
    const { duel, next } = litArrow('fire-arrow-struck');
    const { frame } = flamesOf(duel);
    const read = createArrowReader(duel, HUNTER, NO_RISE);
    const out: DrawnArrow = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0 };
    const under = { x: 0, y: 0, z: 0 };
    const states = new Set<string>();
    let place = -1;
    let ticks = 0;
    for (let i = 0; i < 1200; i++) {
      next();
      if (place < 0) place = burning(duel.sim);
      if (place < 0) continue;
      const arrow = arrowsIn(duel.sim)[place];
      if (!arrow || arrowFlame(duel.sim, place) === 0) break;
      ticks += 1;
      states.add(arrow.state);
      const flames = frame();
      // Compared first: an expect on every tick is slow.
      const drawn = read(place, 1, out);
      const at = flames[0];
      if (!drawn || flames.length !== 1 || !at || apart(at, out) > NEAR) {
        expect({ tick: duel.sim.tick, drawn, flames, out }).toBe('one flame at a drawn arrow');
      }
      const lies = arrowLies(duel.sim, place, under);
      if (lies !== (arrow.state === 'flight' ? 'free' : 'lies')) {
        expect({ tick: duel.sim.tick, state: arrow.state, lies }).toBe('lies when at rest');
      }
    }

    expect([...states]).toEqual(['flight', 'broken']);
    expect(ticks).toBeGreaterThan(BURNS);
    expect(frame()).toEqual([]);
    expect(read(place, 1, out)).toBe(false);
    expect(arrowLies(duel.sim, place, under)).toBe('free');
  });

  it('is not drawn where the arrow is cut', () => {
    const { duel, to } = litArrow('fire-arrow-struck');
    const { frame } = flamesOf(duel, { share: () => 0 });

    to(shotNamed('fire-arrow-struck').tick);

    expect(burning(duel.sim)).toBeGreaterThanOrEqual(0);
    expect(frame()).toEqual([]);
  });

  it('is one of no more than it says', () => {
    const { duel, to } = litArrow('fire-arrow-struck');
    const { view, frame } = flamesOf(duel, { player: undefined });
    to(shotNamed('fire-arrow-struck').tick);
    const { until } = (duel.sim as unknown as { flames: { arrows: { until: number[] } } }).flames
      .arrows;
    arrowsIn(duel.sim).forEach((arrow, place) => {
      Object.assign(arrow, { state: 'broken' });
      until[place] = duel.sim.tick + 60;
    });

    expect(arrowsIn(duel.sim).length).toBeGreaterThan(MOST_ARROW_FLAMES);
    expect(frame()).toHaveLength(MOST_ARROW_FLAMES);
    expect(view.most).toBeGreaterThanOrEqual(MOST_ARROW_FLAMES + 1);
  });

  it('is none in a room without the rules of fire', () => {
    const { duel } = litArrow('fire-arrow-struck');

    expect(flamesOf(duel, { fire: false }).view.most).toBe(0);
  });

  it('is drawn the same in a run that is taken up', async () => {
    const shot = shotNamed('fire-arrow-struck');
    const saved = litArrow('fire-arrow-struck');
    const first = flamesOf(saved.duel);
    saved.to(shot.tick);
    const again = createDuel({
      room: HUNTERS,
      seed: shot.seed,
      world: huntersWorld(),
      adapt: setupOfShot(shot),
    });
    const second = flamesOf(again);

    const wrong = await catchUp({
      duel: again,
      recording: saved.duel.recording(),
      now: () => 0,
      breathe: () => Promise.resolve(),
      progress: () => undefined,
    });

    expect(wrong).toBeNull();
    expect(first.frame()).toHaveLength(1);
    expect(second.frame()).toEqual(first.frame());
  });
});
