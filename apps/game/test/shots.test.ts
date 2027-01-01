import {
  attackOf,
  awareness,
  burnableOf,
  doorOf,
  handOf,
  lightLevelAt,
  type Point,
  secondsToTicks,
  type SimEvent,
  vitalsOf,
} from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { CLASSES, DEFAULT_CLASS } from '../src/classes';
import { BURNABLES, CAMERAS, CHARACTERS, entry, FEEL, FIGHTS, PIECES, ROOMS } from '../src/content';
import { scripted, setupOfShot, type Shot, SHOTS } from '../src/debug/shots';
import { createDuel, playerOf, roomOf, withClass } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { spotOf } from '../src/input/aim';
import { stepTo } from '../src/loop';
import { CAMERA_FOV, cameraPlace } from '../src/render/camera';
import { createCameraRig, followWithRig } from '../src/render/camera-rig';
import { type Figure, followFigures } from '../src/render/characters/figures';
import { eyeGlint } from '../src/render/characters/glow';
import { createPlayerView } from '../src/render/view';
import { worldBoxesOf } from '../src/world/pieces';

/** The room that a shot is taken in. */
const roomOfShot = (shot: Shot) => {
  const played = entry(CLASSES, shot.playerClass ?? DEFAULT_CLASS);
  if (shot.dungeon !== undefined) return dungeonOf(shot.dungeon, played).room;
  const room =
    shot.fight === undefined ? entry(ROOMS, shot.room) : roomOf(entry(FIGHTS, shot.fight));
  return withClass(room, played);
};

/** A shot played to its tick, with what the simulation refused and what the game would draw. */
function play(shot: Shot) {
  const room = roomOfShot(shot);
  const world = new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES));
  const duel = createDuel({ room, seed: shot.seed, world, adapt: setupOfShot(shot) });
  // What the hook's `shown()` is made of, with a figure of nothing for each character.
  const view = createPlayerView(duel, playerOf(room), entry(FEEL, 'standard').view);
  // A shot has no cursor, so the camera only follows him. Without a player it stands still.
  const player = playerOf(room);
  const spawn = player === undefined ? undefined : room.spawns[player];
  const rig = spawn && createCameraRig(entry(CAMERAS, 'standard'), spawn.position);
  if (rig && player !== undefined) followWithRig(rig, duel, player, () => null);
  const characters = followFigures(duel, view, duel.sim.characters.map(emptyFigure));
  const refused: SimEvent[] = [];
  duel.listen({
    ticked: (sim) => refused.push(...sim.events.filter(({ kind }) => kind === 'refused')),
  });
  stepTo(duel.sim, shot.tick, scripted(duel, shot));
  characters.draw(1);
  return { duel, refused, characters, view, camera: rig?.now ?? cameraPlace(room) };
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
  'the Rogue': 'rogue',
  'the Hunter': 'hunter',
  'the goblin': 'goblin-skirmisher',
};

/**
 * The shots in which the Warrior holds the guard key to a door with his torch in hand. He has no
 * guard then, and the key has his free hand set the door alight (combat.md, "Doors").
 */
const HOLD_THE_KEY = ['doors-catching', 'doors-burning', 'doors-burnt'];

/** The refusal of the guard to this one, whose torch fills the hand of the shield. */
const isGuardWithTorch = (event: SimEvent, character: number | undefined): boolean =>
  event.kind === 'refused' &&
  event.character === character &&
  event.skill === 'guard' &&
  event.reason === 'hands';

// A shot in a dungeon names only its seed.
describe.each(Object.entries(SHOTS).filter(([, shot]) => shot.dungeon === undefined))(
  'where the shot %s is taken',
  (_, shot) => {
    it('is a room or a fight that exists', () => {
      const named = shot.fight === undefined ? ROOMS : FIGHTS;
      expect(Object.keys(named)).toContain(shot.fight ?? shot.room);
    });
  },
);

describe.each(Object.entries(SHOTS))('the shot %s', (name, shot) => {
  it('gives each line of its script before its tick, in the order of the ticks', () => {
    const at = shot.script.map((line) => line.at);

    expect(at).toEqual([...at].sort((a, b) => a - b));
    for (const tick of at) expect(tick).toBeLessThan(shot.tick);
  });

  // A brain would overwrite what it is told, so only the player is told anything.
  it('tells the player of its room what he can do', () => {
    const room = roomOfShot(shot);

    for (const { command } of shot.script) {
      expect(command.character).toBe(playerOf(room));
      if (command.kind !== 'use') continue;
      const spawn = room.spawns[command.character];
      // Or he throws a flask that the room has for him.
      const flasks = room.finds.map(({ item }) => item);
      const has = [...entry(CHARACTERS, spawn?.character ?? '').skills, ...flasks];
      expect(has).toContain(command.skill);
    }
  });

  it('plays to its tick, and the simulation accepts its commands', () => {
    const { duel, refused } = play(shot);

    expect(duel.sim.tick).toBe(shot.tick);
    const meant = HOLD_THE_KEY.includes(name) ? playerOf(roomOfShot(shot)) : undefined;
    expect(refused.filter((event) => !isGuardWithTorch(event, meant))).toEqual([]);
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

describe('the script of a shot', () => {
  it('begins again after a restart, which the panel can ask for while the benchmark runs', () => {
    const shot = SHOTS['dungeon-stair'] ?? expect.fail();
    const { room } = dungeonOf(shot.dungeon ?? expect.fail());
    const world = new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES));
    const duel = createDuel({ room, seed: shot.seed, world, adapt: setupOfShot(shot) });
    const tick = scripted(duel, shot);
    const walked = (): Point => {
      for (let i = 0; i < 90; i++) tick();
      return { ...(duel.sim.characters[0]?.position ?? expect.fail()) };
    };

    const first = walked();
    duel.restart();

    expect(first).not.toMatchObject({ x: room.spawns[0]?.position.x });
    expect(walked()).toEqual(first);
  });
});

describe('a place of a shot that is named after a character', () => {
  const named = Object.entries(SHOTS).flatMap(([name, shot]) =>
    shot.places
      .filter((place) => Object.hasOwn(BODIES, place.name))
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

    // He walks 3.3 m a second for the 30 ticks before he is told to stand.
    expect(duel.sim.characters[0]?.position.z).toBeCloseTo(1.65, 9);
  });
});

describe('the shots', () => {
  it('show each of the rooms that are there to be judged', () => {
    const rooms = Object.values(SHOTS).map(({ room }) => room);

    expect(rooms).toEqual(
      expect.arrayContaining([
        'bay',
        'catacomb',
        'cut',
        'doors',
        'duel',
        'heights',
        'light-kinds',
        'practice',
        'storey',
        'web',
      ]),
    );
  });
});

describe('a shot of the torch bearer', () => {
  /** The goblin of the fight, whose torch is the last of its lights. */
  const GOBLIN = 1;
  const bearer = (name: 'torch' | 'let-fall') => {
    const shot = entry(SHOTS, `bearer-${name}`);
    const played = play(shot);
    const { lights } = played.duel.sim;
    return { ...played, shot, torch: lights.at(-1) ?? expect.fail() };
  };

  it('shows him in sight, his lit torch in his hand', () => {
    const { torch, view } = bearer('torch');

    expect(torch).toMatchObject({ lit: true, carriedBy: GOBLIN });
    expect(view.share(GOBLIN, 1)).toBe(1);
  });

  it('shows him in sight just after he has let it fall, still lit', () => {
    const { shot, torch, view } = bearer('let-fall');
    const earlier = play({ ...shot, tick: shot.tick - 30 });

    expect(torch).toMatchObject({ lit: true, carriedBy: null, lastCarrier: GOBLIN });
    expect(view.share(GOBLIN, 1)).toBe(1);
    expect(earlier.duel.sim.lights.at(-1)).toMatchObject({ carriedBy: GOBLIN });
  });
});

describe('a shot of the web', () => {
  const web = (name: 'whole' | 'cut') => {
    const { duel } = play(entry(SHOTS, `web-${name}`));
    return { state: doorOf(duel.sim, 0), hand: handOf(duel.sim, 0) };
  };

  it('has the web whole and in his hand', () => {
    const { state, hand } = web('whole');

    expect(state).toMatchObject({ shut: true, web: true });
    // His torch burns, so the hand would burn it.
    expect(hand.work).toBe('burn');
  });

  it('has the web cut and long since torn', () => {
    const { state, hand } = web('cut');

    expect(state).toMatchObject({ shut: false, web: true, burned: false });
    // What is left at his hand is the torch that he let fall.
    expect(hand.work).toBe('torch');
  });
});

describe('a shot of the doors', () => {
  const door = (name: 'shut' | 'open') => {
    const { duel } = play(entry(SHOTS, `doors-${name}`));
    return { duel, state: doorOf(duel.sim, 0), hand: handOf(duel.sim, 0) };
  };

  it('has the door shut and in his hand, with the bars on the screen', () => {
    const { state, hand } = door('shut');

    expect(entry(SHOTS, 'doors-shut').hud).toBe(true);
    expect(state?.shut).toBe(true);
    expect(hand.work).toBe('open');
  });

  it('has the door open, and its leaves at rest', () => {
    const { duel, state } = door('open');

    expect(state?.shut).toBe(false);
    expect(
      (state?.since ?? Infinity) + secondsToTicks(entry(FEEL, 'standard').door.slide),
    ).toBeLessThan(duel.sim.tick);
  });
});

/** The simulation numbers the characters of the catacomb in the order of its spawns. */
const [WARRIOR, GOBLIN] = [0, 1];

describe('a shot of the catacomb', () => {
  const shotOf = (name: string): Shot => entry(SHOTS, `catacomb-${name}`);
  const bodyOf = (duel: ReturnType<typeof play>['duel'], id: number) => {
    const body = duel.sim.characters[id];
    if (!body) throw new Error(`There is no character ${String(id)}`);
    return body;
  };
  const apart = (a: Pick<Point, 'x' | 'z'>, b: Pick<Point, 'x' | 'z'>): number =>
    Math.hypot(a.x - b.x, a.z - b.z);
  /** The light level at the height of a chest, without the torch in his hand. */
  const levelWithoutHisTorch = (
    { sim }: ReturnType<typeof play>['duel'],
    { x, z }: Pick<Point, 'x' | 'z'>,
  ): number => {
    const lights = sim.lights.filter((_, i) => i !== 0);
    return lightLevelAt({ ...sim, lights }, { x, y: 1, z });
  };

  it('is there for all that the look is judged by', () => {
    const names = Object.keys(SHOTS).filter((name) => name.startsWith('catacomb-'));

    expect(names.map((name) => name.slice('catacomb-'.length)).sort()).toEqual([
      'behind-wall',
      'brazier',
      'dark-end',
      'effects-off',
      'fungus',
      'goblin-eyes',
      'goblin-lit',
      'heard',
      'marking',
      'pyre',
      'rune',
      'shaft',
      'start',
      'unlit',
    ]);
  });

  it('has him alive and whole when it is taken', () => {
    for (const [name, shot] of Object.entries(SHOTS)) {
      if (shot.room !== 'catacomb') continue;
      const { duel } = play(shot);
      const { dead, stats } = bodyOf(duel, WARRIOR);
      expect(dead, name).toBe(false);
      expect(vitalsOf(duel.sim, WARRIOR).health, name).toBe(stats.health);
    }
  });

  it('shows him in the dark end, where only his torch gives light', () => {
    const { duel } = play(shotOf('dark-end'));
    const { position } = bodyOf(duel, WARRIOR);

    expect(levelWithoutHisTorch(duel, position)).toBeLessThan(0.15);
    expect(lightLevelAt(duel.sim, { ...position, y: 1 })).toBeGreaterThan(0.8);
  });

  it.each([
    ['brazier', 'brazier', 2],
    ['pyre', 'pyre', 2.5],
    ['fungus', 'fungus', 2.5],
    ['rune', 'rune', 2],
  ])('shows him by the light it is named after: %s', (name, source, near) => {
    const { duel } = play(shotOf(name));
    const { position } = bodyOf(duel, WARRIOR);
    const lights = duel.sim.lights.filter(
      (light) => light.source.id === source && light.brightness,
    );

    expect(Math.min(...lights.map((light) => apart(light.position, position)))).toBeLessThan(near);
  });

  it('shows him in the shaft', () => {
    const { duel } = play(shotOf('shaft'));
    const { position } = bodyOf(duel, WARRIOR);
    const lights = duel.sim.lights.filter(({ source }) => source.id === 'shaft');

    expect(lightLevelAt({ ...duel.sim, lights }, { ...position, y: 1.5 })).toBeGreaterThan(0.3);
  });

  it('shows the goblin in the light and unaware of him', () => {
    const { duel, characters } = play(shotOf('goblin-lit'));

    expect(characters.drawn(GOBLIN)).toBe(1);
    expect(levelWithoutHisTorch(duel, bodyOf(duel, GOBLIN).position)).toBeGreaterThan(0.8);
    expect(awareness(duel.sim, GOBLIN, WARRIOR).seen).toBe(false);
  });

  it('shows the goblin whole where it is dark, with its face to the camera', () => {
    const { duel, characters, camera } = play(shotOf('goblin-eyes'));
    const { position, facing, stats } = bodyOf(duel, GOBLIN);
    const [x, z] = [camera.eye.x - position.x, camera.eye.z - position.z];
    const world = new FakeWorld(worldBoxesOf(entry(ROOMS, 'catacomb'), PIECES, BURNABLES));

    expect(awareness(duel.sim, WARRIOR, GOBLIN).seen).toBe(true);
    expect(characters.drawn(GOBLIN)).toBe(1);
    // Where its eyes glint (`glow.ts`), as the picture reads the level.
    const level = lightLevelAt(duel.sim, { ...position, y: position.y + stats.height / 2 });
    expect(eyeGlint(level)).toBeGreaterThan(0.7);
    expect((facing.x * x + facing.z * z) / Math.hypot(x, z)).toBeGreaterThan(0.6);
    expect(world.lineOfSight(camera.eye, { ...position, y: position.y + stats.eyeHeight })).toBe(
      true,
    );
  });

  it('shows a ring where he hears the goblin, and nothing of its body', () => {
    const { duel, characters, view } = play(shotOf('heard'));
    const known = awareness(duel.sim, WARRIOR, GOBLIN);
    const mark = { x: 0, y: 0, z: 0, age: 0, strength: 0 };
    const rings = Array.from({ length: view.ringSlots }, (_, slot) =>
      view.ring(GOBLIN, slot, 1, mark) ? mark.strength * (1 - mark.age) : 0,
    );

    expect(known).toMatchObject({ seen: false, heard: true });
    expect(characters.drawn(GOBLIN)).toBe(0);
    // Plainly to be seen: not one that has nearly gone.
    expect(Math.max(...rings)).toBeGreaterThan(0.5);
  });

  it('has a pier between the camera and him', () => {
    const { duel, camera } = play(shotOf('behind-wall'));
    const { x, z } = bodyOf(duel, WARRIOR).position;
    const world = new FakeWorld(worldBoxesOf(entry(ROOMS, 'catacomb'), PIECES, BURNABLES));

    for (const y of [0.3, 0.9, 1.6]) {
      expect(world.lineOfSight(camera.eye, { x, y, z }), String(y)).toBe(false);
    }
  });

  it('shows the marking of an attack that both stand in the light for', () => {
    const { duel, characters } = play(shotOf('marking'));
    const [warrior, goblin] = [bodyOf(duel, WARRIOR), bodyOf(duel, GOBLIN)];

    expect(attackOf(duel.sim, GOBLIN)).not.toBeNull();
    expect(characters.drawn(GOBLIN)).toBe(1);
    expect(apart(warrior.position, goblin.position)).toBeLessThan(3.5);
    for (const { position } of [warrior, goblin]) {
      expect(lightLevelAt(duel.sim, { ...position, y: 1 })).toBeGreaterThan(0.6);
    }
  });

  it('names a torch and a brazier that are out', () => {
    // The lights of the room, and not those that are there to be lent.
    const { lights } = roomOfShot(shotOf('unlit'));
    const out = play(shotOf('unlit'))
      .duel.sim.lights.slice(0, lights.length)
      .filter(({ brightness }) => brightness === 0);
    const at = shotOf('unlit').places.filter(({ name }) => name.startsWith('the dead '));

    expect(out.map(({ source }) => source.id).sort()).toEqual(['brazier', 'torch']);
    for (const place of at) {
      expect(Math.min(...out.map(({ position }) => apart(position, place)))).toBeLessThan(0.1);
    }
  });
});

describe('a way of a shot', () => {
  // The paces are written down in `shots.ts`, which may not read content.
  it('ends where its last leg says', () => {
    for (const [name, shot] of Object.entries(SHOTS)) {
      const him = shot.places.find((place) => place.name === 'the Warrior');
      if (shot.room !== 'catacomb' || !him) continue;
      const { x, z } = play(shot).duel.sim.characters[0]?.position ?? { x: NaN, z: NaN };
      expect(Math.hypot(x - him.x, z - him.z), name).toBeLessThan(0.05);
    }
  });
});

describe('the shot of the stair', () => {
  const shot = entry(SHOTS, 'heights-stair');

  it('shows him high on the stair, whole, and the goblin unaware of him', () => {
    const { duel, characters } = play(shot);
    const [warrior, goblin] = duel.sim.characters;
    if (!warrior || !goblin) throw new Error('The room has two');

    // On the nineteenth of the 24 treads.
    expect(warrior.position.y).toBe(19 * 0.125);
    expect(characters.drawn(warrior.id)).toBe(1);
    expect(characters.placeOf(warrior.id)?.y).toBeCloseTo(warrior.position.y, 9);
    expect(awareness(duel.sim, goblin.id, warrior.id).seen).toBe(false);
  });
});

describe('the shot of the barrel that is put out', () => {
  const shot = entry(SHOTS, 'fire-snuffed');

  it('shows it whole and half charred, and the crate beside it in flames', () => {
    const { duel } = play(shot);
    const { burnables } = entry(ROOMS, 'fire');
    const at = (x: number, z: number) => {
      const thing = burnables.findIndex(({ position }) => position.x === x && position.z === z);
      return burnableOf(duel.sim, thing) ?? expect.fail();
    };
    const chars = secondsToTicks(entry(FEEL, 'standard').burnable.chars);

    const barrel = at(5.2, 1.9);
    expect(barrel.stage).toBe('whole');
    expect(barrel.burned / chars).toBeGreaterThan(0.4);
    expect(barrel.burned / chars).toBeLessThan(0.6);
    expect(at(4.2, 1.2).stage).toBe('burning');
    expect(vitalsOf(duel.sim, 0).health).toBe(entry(CHARACTERS, 'rogue').health);
  });
});

describe('the shots of the dungeon', () => {
  it('start at the mark start of their dungeon', () => {
    const { duel } = play(entry(SHOTS, 'dungeon-start'));
    const start = dungeonOf(1).plan.marks.find(({ mark }) => mark === 'start');

    expect(duel.sim.characters[0]?.position).toEqual(start?.position);
  });

  it('show him before the shut door of an ossuary', () => {
    const { duel } = play(entry(SHOTS, 'dungeon-door'));
    const { room, plan } = dungeonOf(12);
    const door = room.doorways.findIndex(({ centre }) => centre.x === -25.9 && centre.z === 16);
    const behind = room.doorways[door]?.between.map((i) => plan.templates[i]?.template);

    expect(behind).toContain('ossuary');

    expect(doorOf(duel.sim, door)?.shut).toBe(true);
  });

  it.each([
    ['chapel', 'chapel', 47],
    ['nave', 'nave', 1],
    ['pyre', 'nave', 25],
    ['under-gallery', 'gallery-hall', 1],
    ['rim', 'charnel-pit', 1],
    ['pit', 'charnel-pit', 1],
    ['pile', 'nave', 322],
    ['pile-burning', 'nave', 322],
    ['webs', 'nave', 153],
  ])('take their %s shot in the %s', (shot, name, seed) => {
    const { duel, characters } = play(entry(SHOTS, `dungeon-${shot}`));
    const [warrior] = duel.sim.characters;
    if (!warrior) throw new Error('The dungeon has the Warrior');
    const { room, plan } = dungeonOf(seed);
    const area = room.areas[plan.templates.findIndex(({ template }) => template === name)];
    if (!area) throw new Error(`The dungeon of seed ${String(seed)} has no ${name}`);

    const { x, z } = warrior.position;
    expect(Math.abs(x - area.centre.x)).toBeLessThan(area.size.x / 2);
    expect(Math.abs(z - area.centre.z)).toBeLessThan(area.size.z / 2);
    expect(characters.drawn(warrior.id)).toBe(1);
  });

  it.each([
    ['pile', ['whole', 'whole']],
    ['pile-burning', ['burning', 'burning']],
  ])('show a pile by him in the %s shot, its things %s', (name, stages) => {
    const shot = entry(SHOTS, `dungeon-${name}`);
    const { duel } = play(shot);
    const [warrior] = duel.sim.characters;
    if (!warrior) throw new Error('The dungeon has the Warrior');
    const { burnables } = dungeonOf(shot.dungeon ?? expect.fail()).room;
    const near = burnables.flatMap(({ position }, thing) =>
      Math.hypot(position.x - warrior.position.x, position.z - warrior.position.z) < 4
        ? [burnableOf(duel.sim, thing)?.stage]
        : [],
    );

    expect(near).toEqual(stages);
    expect(vitalsOf(duel.sim, warrior.id).health).toBe(warrior.stats.health);
  });

  it('show a pyre that burns, near him', () => {
    const { duel } = play(entry(SHOTS, 'dungeon-pyre'));
    const [warrior] = duel.sim.characters;
    const [pyre] = dungeonOf(25).room.lights.filter(({ source }) => source === 'pyre');
    if (!warrior || !pyre) throw new Error('The dungeon has the Warrior and a pyre');
    const named = entry(SHOTS, 'dungeon-pyre').places.find(({ name }) => name === 'the pyre');

    expect([named?.x, named?.z]).toEqual([pyre.position.x, pyre.position.z]);
    expect(
      Math.hypot(warrior.position.x - pyre.position.x, warrior.position.z - pyre.position.z),
    ).toBeLessThan(4);
  });

  it('show the webs overhead that hang where the picture is read', () => {
    const shot = entry(SHOTS, 'dungeon-webs');
    const hung = dungeonOf(153).room.pieces.filter(({ piece }) =>
      ['cobweb-span', 'cobweb-piers'].includes(piece),
    );
    const named = shot.places.filter(({ name }) => name.startsWith('the web'));

    // All three of its nave, which is what the seed was chosen for.
    expect(hung.map(({ piece }) => piece).sort()).toEqual([
      'cobweb-piers',
      'cobweb-span',
      'cobweb-span',
    ]);
    expect(named).toHaveLength(2);
    for (const { name, x, z } of named) {
      expect(
        hung.some(({ position }) => Math.hypot(position.x - x, position.z - z) < 1.5),
        name,
      ).toBe(true);
    }
  });

  it('show him half way up a stair', () => {
    const { duel, characters } = play(entry(SHOTS, 'dungeon-stair'));
    const [warrior] = duel.sim.characters;
    if (!warrior) throw new Error('The dungeon has the Warrior');

    const { x, y, z } = warrior.position;
    expect(Math.hypot(x - 28, z + 10)).toBeLessThan(0.1);
    // Between the storeys at 0 m and at 3 m.
    expect(y).toBeGreaterThan(0.5);
    expect(y).toBeLessThan(2.5);
    expect(characters.drawn(warrior.id)).toBe(1);
  });
});
