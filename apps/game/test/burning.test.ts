// Creatures that burn, as the game has them: the setup of a room with a fire, what the shots show,
// their flames and the light that goes with them (docs/design/light.md#creatures-that-burn, look.md).
// Their rules are tested in packages/sim/test/combat/burning.test.ts and burning-light.test.ts.
import type { Room } from '@mastema/contracts';
import { effectsOf, hashSim, isAlight, TICKS_PER_SECOND, vitalsOf } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it, vi } from 'vitest';

import { ATMOSPHERES, BURNABLES, entry, FEEL, LIGHT_SOURCES, PIECES, ROOMS } from '../src/content';
import { scripted, setupOfShot, SHOTS } from '../src/debug/shots';
import { createDuel, hasFire, playerOf, setupOf } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { createHudReader } from '../src/hud/state';
import { BodyFires } from '../src/render/characters/body-fire';
import { type Figure, followFigures } from '../src/render/characters/figures';
import { Hands } from '../src/render/characters/torch';
import type { FlameView } from '../src/render/flame-view';
import type { SpeckView } from '../src/render/speck-view';
import { createPlayerView } from '../src/render/view';
import { catchUp } from '../src/save/catch-up';
import { createRise } from '../src/scene/drawn-stone';
import { buildLights } from '../src/scene/lights';
import { CARRIED_LAYERS, LIT_LAYERS } from '../src/scene/shadow-proxies';
import { boxesOf, worldBoxesOf } from '../src/world/pieces';
import { headlessApp } from './headless';

const ROOM = entry(ROOMS, 'fire');
const VIEW = entry(FEEL, 'standard').view;
const boxes = boxesOf(ROOM, PIECES, BURNABLES);
const WARRIOR = 0;
/** The one that catches in the shot of the goblin. */
const GOBLIN = 2;

/** The run of a shot, and what plays it on to a tick. */
function play(name: 'burning-goblin' | 'burning-warrior') {
  const shot = entry(SHOTS, name);
  const duel = createDuel({
    room: ROOM,
    seed: shot.seed,
    world: new FakeWorld(worldBoxesOf(ROOM, PIECES, BURNABLES)),
    adapt: setupOfShot(shot),
  });
  const next = scripted(duel, shot);
  const to = (tick = shot.tick): void => {
    while (duel.sim.tick < tick) next();
  };
  const until = (done: () => boolean): void => {
    while (!done()) {
      if (duel.sim.tick >= shot.tick + 600) throw new Error('It never comes to that');
      next();
    }
  };
  return { duel, shot, to, until, burns: (id: number) => isAlight(duel.sim, id) };
}

/** The light that burns on a character, by its place, or -1. */
const lightOn = ({ sim }: ReturnType<typeof play>['duel'], id: number): number =>
  sim.lights.findIndex(({ burnsOn }) => burnsOn === id);

describe('the setup of a room with a fire', () => {
  it('has the rules of fire and what one who burns shines with, for a pyre or for things', () => {
    for (const id of ['catacomb', 'light-kinds', 'fire', 'doors', 'cut']) {
      const room = entry(ROOMS, id);
      const { rules } = setupOf(room, 1);

      expect(hasFire(room), id).toBe(true);
      expect(rules.combat.fire, id).toBeDefined();
      expect(rules.bodyFire, id).toEqual(entry(LIGHT_SOURCES, 'body-fire'));
    }
  });

  it('makes a thing of each wooden door, after those of the room, and of no web', () => {
    const doors = setupOf(entry(ROOMS, 'doors'), 1).burnables ?? [];

    expect(doors.map(({ kind, doorway }) => [kind.id, doorway])).toEqual([['door', 0]]);
    expect(doors[0]?.position.y).toBeCloseTo(-0.3, 9);
    expect(doors[0]?.height).toBeCloseTo(1.65, 9);
  });

  it('is as it was in a room without: none of their keys', () => {
    // Its brazier and its torches burn nobody.
    for (const id of ['duel', 'watch', 'web']) {
      const room = entry(ROOMS, id);
      const { rules } = setupOf(room, 1);

      expect(hasFire(room), id).toBe(false);
      expect(Object.keys(rules), id).not.toContain('bodyFire');
      expect(Object.keys(rules.combat), id).not.toContain('fire');
    }
  });

  it('has them in a dungeon for the pyre in it, and not without', () => {
    // Without its piles, which burn too, its doors and its flasks of oil.
    const room = { ...dungeonOf(1).room, burnables: [], areas: [], doorways: [], finds: [] };
    const out = { ...room, lights: room.lights.filter(({ source }) => source !== 'pyre') };

    expect(out.lights.length).toBeLessThan(room.lights.length);
    expect(setupOf(room, 1).rules.bodyFire).toBeDefined();
    expect(setupOf(out, 1).rules.bodyFire).toBeUndefined();
  });
});

describe('the shots of those who burn', () => {
  it('have a goblin that has caught and is out of the flames, and nobody else', () => {
    const { duel, to, burns } = play('burning-goblin');

    to();

    expect(effectsOf(duel.sim, GOBLIN).map(({ effect }) => effect)).toEqual(['burning']);
    expect([WARRIOR, 1].map(burns)).toEqual([false, false]);
    expect(vitalsOf(duel.sim, GOBLIN).health).toBeGreaterThan(20);
  });

  it('have the Warrior who burns by a light of his own, and tell him so', () => {
    const { duel, to } = play('burning-warrior');
    const read = createHudReader(duel, WARRIOR, createPlayerView(duel, WARRIOR, VIEW));

    to();

    const place = lightOn(duel, WARRIOR);
    expect(duel.sim.lights[place]).toMatchObject({ lit: true, source: { id: 'body-fire' } });
    expect(read().effects).toEqual([
      { effect: 'burning', name: 'Burning', seconds: expect.any(Number) as number },
    ]);
  });

  it('have his light drawn on its way with him, however fast he goes', () => {
    const { duel, to } = play('burning-warrior');
    to();
    const place = lightOn(duel, WARRIOR);
    const { position } = duel.sim.lights[place] ?? expect.fail();
    const before = { ...position };

    Object.assign(duel.sim.characters[WARRIOR]?.position ?? {}, {
      x: (duel.sim.characters[WARRIOR]?.position.x ?? 0) + 0.4,
    });
    duel.tick();

    expect(Math.abs(position.x - before.x)).toBeGreaterThan(0.3);
    const half = duel.lightBetween(place, 0.5, { x: 0, y: 0, z: 0 });
    expect(half.x).toBeCloseTo((before.x + position.x) / 2, 9);
  });

  it('are taken up as they were when they are saved in the middle of it', async () => {
    const saved = play('burning-warrior');
    saved.to();
    const again = createDuel({
      room: ROOM,
      seed: saved.shot.seed,
      world: new FakeWorld(worldBoxesOf(ROOM, PIECES, BURNABLES)),
      adapt: setupOfShot(saved.shot),
    });

    const wrong = await catchUp({
      duel: again,
      recording: saved.duel.recording(),
      now: () => 0,
      breathe: () => Promise.resolve(),
      progress: () => undefined,
    });

    expect(wrong).toBeNull();
    for (let tick = 0; tick < 5 * TICKS_PER_SECOND; tick += 1) {
      saved.duel.tick();
      again.tick();
    }
    expect(hashSim(again.sim)).toBe(hashSim(saved.duel.sim));
  });
});

/** It is in no scene, so it keeps for itself whether it is on. */
class Root extends pc.GraphNode {
  private shows = true;
  override get enabled(): boolean {
    return this.shows;
  }
  override set enabled(shows: boolean) {
    this.shows = shows;
  }
}

/** The fire on the figures of a shot, which are figures of nothing, as the game draws them. */
function drawn(name: Parameters<typeof play>[0]) {
  const made = play(name);
  const { duel } = made;
  const view = createPlayerView(duel, playerOf(ROOM), VIEW);
  const fires = new BodyFires(duel, true);
  const carried = duel.sim.characters.map(() => false);
  const figures = duel.sim.characters.map(({ id, stats }): Figure => {
    const root = new Root();
    fires.give(id, root, stats.height);
    return {
      root,
      materials: [],
      glowing: [],
      eyes: null,
      hold: () => undefined,
      carry: (is) => {
        carried[id] = is;
      },
    };
  });
  const characters = followFigures(duel, view, figures, undefined, undefined, fires);
  /** Draws a frame, and says what flames and embers it had. */
  const frame = () => {
    const tongues = vi.fn<FlameView['add']>();
    const embers = vi.fn<SpeckView['add']>();
    characters.draw(1);
    fires.add(
      { add: tongues } as unknown as FlameView,
      { add: embers } as unknown as SpeckView,
      duel.sim.tick / TICKS_PER_SECOND,
      1,
    );
    return { tongues: tongues.mock.calls, embers: embers.mock.calls };
  };
  return { ...made, view, fires, characters, carried, frame };
}

describe('the flames of one who burns', () => {
  it('are none before he catches, and none once it is over', () => {
    const { until, frame, burns, fires } = drawn('burning-warrior');
    expect(frame()).toEqual({ tongues: [], embers: [] });

    until(() => burns(WARRIOR));
    expect(frame().tongues.length).toBeGreaterThan(0);
    expect(fires.shown()[WARRIOR]?.flames).toBe(frame().tongues.length);
    until(() => !burns(WARRIOR));

    expect(frame()).toEqual({ tongues: [], embers: [] });
    expect(fires.shown().map(({ flames }) => flames)).toEqual([0, 0, 0]);
  });

  it('stand about him wherever he goes, and never before his face', () => {
    const { duel, to, frame, characters } = drawn('burning-warrior');
    to();

    const { tongues, embers } = frame();

    const at = characters.placeOf(WARRIOR) ?? expect.fail();
    const { height } = duel.sim.characters[WARRIOR]?.stats ?? expect.fail();
    for (const [tongue, bone] of tongues) {
      expect(Math.hypot(bone.x - at.x, bone.z - at.z)).toBeLessThan(0.5);
      expect(bone.y + tongue.at.y - tongue.height / 2 - at.y).toBeGreaterThan(0);
      expect(bone.y - at.y).toBeLessThan(0.75 * height);
    }
    expect(embers.length).toBeGreaterThan(0);
  });

  it('are as many as there is room for from the load on, with everyone alight', () => {
    const { duel, fires, frame } = drawn('burning-warrior');
    for (const { id } of duel.sim.characters) fires.follow(id, 1);
    const add = vi.fn<FlameView['add']>();

    fires.add({ add } as unknown as FlameView, null, 0, 1);

    expect(add).toHaveBeenCalledTimes(fires.most);
    // A frame says anew who burns.
    expect(frame().tongues).toEqual([]);
    expect(new BodyFires(duel, false)).toMatchObject({ most: 0, specks: 0 });
  });

  it('are drawn as faint as he is, and are one flame at his light when he is not seen', () => {
    const { duel, to, view, fires, frame } = drawn('burning-warrior');
    to();
    vi.spyOn(view, 'share').mockReturnValue(0.5);
    for (const [, , , , , , , share] of frame().tongues) expect(share).toBe(0.5);

    vi.spyOn(view, 'share').mockReturnValue(0);
    const { tongues } = frame();

    expect(tongues).toHaveLength(1);
    const { x, y, z } = duel.sim.lights[lightOn(duel, WARRIOR)]?.position ?? expect.fail();
    expect(tongues[0]?.[1]).toEqual({ x, y, z });
    expect(fires.shown()[WARRIOR]?.flames).toBe(0);
  });

  it('go with a body that casts no shadow from the light on it', () => {
    const { until, carried, frame, burns } = drawn('burning-goblin');
    until(() => burns(GOBLIN));

    frame();

    expect(carried).toEqual([false, false, true]);
  });
});

describe('the light on one who burns', () => {
  it('goes with him, and is one that is carried for as long: it leaves his shadow out', () => {
    const { duel, to, until, burns } = play('burning-warrior');
    const app = headlessApp();
    const { shadows } = entry(ATMOSPHERES, 'catacomb');
    const room: Room = ROOM;
    const { follow, loose } = buildLights(app, room, boxes, duel, {
      shadows,
      hands: new Hands(),
      isOn: () => true,
      rise: createRise(room, duel),
    });
    const lights = app.root.findComponents('light');
    const layers = (): (readonly number[])[] => {
      follow(1);
      return lights.map((light) => light.layers);
    };
    until(() => lightOn(duel, WARRIOR) >= 0);
    to();
    const place = lightOn(duel, WARRIOR);

    expect(layers()[place]).toBe(CARRIED_LAYERS);
    const { x, z } = duel.sim.characters[WARRIOR]?.position ?? expect.fail();
    const at = lights[place]?.entity.getPosition() ?? expect.fail();
    expect(Math.hypot(at.x - x, at.z - z)).toBeLessThan(0.6);
    // The cut never takes it: the living stay.
    const spare = loose[loose.length - duel.sim.lights.length + place];
    expect(spare?.where(duel.sim, { x: 0, y: 0, z: 0 })).toBe('free');

    until(() => !burns(WARRIOR));

    expect(duel.sim.lights[place]).toMatchObject({ lit: false, burnsOn: null });
    expect(layers()[place]).toBe(LIT_LAYERS);
    expect(lights[place]?.castShadows).toBe(false);
  });
});
