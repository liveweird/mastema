import type { SimEvent } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { CAMERAS, CHARACTERS, entry, FEEL, PIECES, ROOMS } from '../src/content';
import { scripted, type Shot, SHOTS } from '../src/debug/shots';
import { createDuel, playerOf } from '../src/duel';
import { spotOf } from '../src/input/aim';
import { stepTo } from '../src/loop';
import { CAMERA_FOV, cameraPlace } from '../src/render/camera';
import { createCameraRig, followWithRig } from '../src/render/camera-rig';
import { type Figure, followFigures } from '../src/render/characters/figures';
import { createPlayerView } from '../src/render/view';
import { boxesOf } from '../src/world/pieces';

/** A shot played to its tick, with what the simulation refused and what the game would draw. */
function play(shot: Shot) {
  const room = entry(ROOMS, shot.room);
  const world = new FakeWorld(boxesOf(room, PIECES));
  const duel = createDuel({ room, seed: shot.seed, world });
  // What the hook's `shown()` is made of, with a figure of nothing for each character.
  const view = createPlayerView(duel, playerOf(room), entry(FEEL, 'standard').view);
  // A shot has no cursor, so the camera only follows him. Without a player it stands still.
  const player = playerOf(room);
  const spawn = player === undefined ? undefined : room.spawns[player];
  const rig = spawn && createCameraRig(entry(CAMERAS, 'standard'), spawn.position);
  if (rig && player !== undefined) followWithRig(rig, duel, player, () => null);
  const app = new pc.EventHandler();
  const characters = followFigures(app, duel, view, duel.sim.characters.map(emptyFigure));
  const refused: SimEvent[] = [];
  duel.listen({
    ticked: (sim) => refused.push(...sim.events.filter(({ kind }) => kind === 'refused')),
  });
  stepTo(duel.sim, shot.tick, scripted(duel, shot));
  // The first frame draws everyone once; what counts is what the next has.
  app.fire('postrender');
  characters.draw(1);
  return { duel, refused, characters, camera: rig?.now ?? cameraPlace(room) };
}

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

const emptyFigure = (): Figure => ({
  root: new Root(),
  materials: [new pc.StandardMaterial()],
  glowing: [],
  eyes: null,
  hold: () => undefined,
});

/** A place with one of these names reads the body of that character. */
const BODIES: Readonly<Record<string, string>> = {
  'the Warrior': 'warrior',
  'the goblin': 'goblin-skirmisher',
};

describe.each(Object.entries(SHOTS))('the shot %s', (_name, shot) => {
  it('names a room that exists', () => {
    expect(Object.keys(ROOMS)).toContain(shot.room);
  });

  it('gives each line of its script before its tick, in the order of the ticks', () => {
    const at = shot.script.map((line) => line.at);

    expect(at).toEqual([...at].sort((a, b) => a - b));
    for (const tick of at) expect(tick).toBeLessThan(shot.tick);
  });

  // A brain would overwrite what it is told, so only the player is told anything.
  it('tells the player of its room what he can do', () => {
    const room = entry(ROOMS, shot.room);

    for (const { command } of shot.script) {
      expect(command.character).toBe(playerOf(room));
      if (command.kind !== 'use') continue;
      const spawn = room.spawns[command.character];
      expect(entry(CHARACTERS, spawn?.character ?? '').skills).toContain(command.skill);
    }
  });

  it('plays to its tick, and the simulation accepts its commands', () => {
    const { duel, refused } = play(shot);

    expect(duel.sim.tick).toBe(shot.tick);
    expect(refused).toEqual([]);
  });

  it('names places that its picture shows', () => {
    const { camera } = play(shot);

    for (const place of shot.places) {
      const spot = { u: -1, v: -1 };
      expect(spotOf(camera, CAMERA_FOV, 16 / 9, place, spot), place.name).toBe(true);
      expect(Math.min(spot.u, spot.v), place.name).toBeGreaterThan(0);
      expect(Math.max(spot.u, spot.v), place.name).toBeLessThan(1);
    }
  });
});

describe('a place of a shot that is named after a character', () => {
  const named = Object.entries(SHOTS).flatMap(([name, shot]) =>
    shot.places
      .filter((place) => place.name.startsWith('the '))
      .map((place) => [name, place.name, place, shot] as const),
  );

  // Else its numbers are those of the floor or the wall behind.
  it.each(named)('in %s, %s, reads a body that is drawn there', (_shot, name, place, shot) => {
    const { duel, characters } = play(shot);
    const body = duel.sim.characters.find(({ stats }) => stats.id === BODIES[name]);
    if (!body) throw new Error(`No character is called '${name}'`);

    expect(characters.drawn(body.id)).toBe(1);
    const at = characters.placeOf(body.id);
    if (!at) throw new Error(`Nothing of ${name} is drawn`);
    expect(Math.hypot(place.x - at.x, place.z - at.z)).toBeLessThan(body.stats.radius);
    expect(place.y - at.y).toBeGreaterThan(0);
    expect(place.y - at.y).toBeLessThan(body.stats.height);
  });

  it('shows a lit goblin in one of the shots', () => {
    expect(named.filter(([, name]) => name === 'the goblin')).not.toEqual([]);
  });

  it('says of the goblin at the start of the duel that he is not seen, and he is not', () => {
    const shot = SHOTS['duel-start'];
    const place = shot?.places.find(({ name }) => name === 'where the unseen goblin stands');
    if (!shot || !place) throw new Error('The shot of the start of the duel names the place');
    const { duel, characters } = play(shot);

    expect(duel.sim.characters[1]?.position).toMatchObject({ x: place.x, z: place.z });
    expect(characters.drawn(1)).toBe(0);
  });
});

describe('the script of a shot', () => {
  const shot: Shot = {
    room: 'practice',
    seed: 1,
    tick: 40,
    places: [],
    script: [
      { at: 0, command: { kind: 'move', character: 0, x: 0, z: 1, pace: 'walk' } },
      { at: 30, command: { kind: 'move', character: 0, x: 0, z: 0, pace: 'walk' } },
    ],
  };

  it('is given line by line, each on its tick', () => {
    const { duel } = play(shot);

    // He walks 3 m a second for the 30 ticks before he is told to stand.
    expect(duel.sim.characters[0]?.position.z).toBeCloseTo(1.5, 9);
  });
});

describe('the shots', () => {
  it('show each of the rooms that are there to be judged', () => {
    const rooms = Object.values(SHOTS).map(({ room }) => room);

    expect(rooms).toEqual(expect.arrayContaining(['bay', 'duel', 'light-kinds', 'practice']));
  });
});
