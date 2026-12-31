import { areaOf } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { BURNABLES, CHARACTERS, entry, FEEL, PIECES, ROOMS, SKILLS } from '../src/content';
import { createDuel } from '../src/duel';
import { buildMarkings } from '../src/render/markings';
import { createLook, placingLook } from '../src/render/markings/look';
import { createPlacingArea, isPlaced } from '../src/render/markings/placing';
import { createPlayerView } from '../src/render/view';
import { boxesOf } from '../src/world/pieces';
import { headlessApp } from './headless';
import { withExit } from './rooms';

const room = entry(ROOMS, 'practice');
const newDuel = () =>
  createDuel({ room, seed: 1, world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)) });
const CLEAVE = entry(SKILLS, 'cleave');
const SMASH = entry(SKILLS, 'overhead-smash');
const empty = () =>
  ({ kind: 'cone', x: 0, y: 0, z: 0, dirX: 1, dirZ: 0, radius: 0, arc: 0 }) as const;

const SHOT = entry(SKILLS, 'goblin-shot');

/** The practice room where the player has the goblin's shot and its arrows. */
const bowman = () =>
  createDuel({
    room,
    seed: 1,
    world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)),
    adapt: (setup) => ({
      ...setup,
      characters: setup.characters.map((spawn, id) => {
        if (id !== 0) return spawn;
        const { supplies } = entry(CHARACTERS, 'goblin-archer');
        return { ...spawn, character: { ...spawn.character, supplies }, skills: [SHOT] };
      }),
    }),
  });

it('a shot is placed, as every line is', () => {
  expect(isPlaced(SHOT)).toBe(true);
});

it('a shot that is placed shows its line, which turns with the cursor and goes as he lets go', () => {
  const duel = bowman();
  const he = duel.sim.characters[0];
  if (!he) throw new Error('Nobody is there');
  const app = headlessApp();
  const view = createPlayerView(duel, 0, entry(FEEL, 'standard').view);
  const aim = { x: he.position.x + 3, z: he.position.z };
  let held: string | null = null;
  const off = new Set<string>();
  const draw = buildMarkings(app, duel, view, (name) => !off.has(name), {
    skill: () => held,
    at: (_from, out) => {
      Object.assign(out, aim);
      return true;
    },
  });
  /** The yaw of each piece of the line that shows. */
  const line = (): number[] =>
    app.root.children.flatMap((child) =>
      child instanceof pc.Entity && child.name === 'aim line' && child.enabled
        ? [child.getLocalEulerAngles().y]
        : [],
    );
  duel.tick();
  draw(1);
  expect(line()).toEqual([]);

  held = SHOT.id;
  draw(1);
  expect(line().length).toBeGreaterThan(3);
  expect(line()[0]).toBeCloseTo(90, 4);

  Object.assign(aim, { x: he.position.x, z: he.position.z + 3 });
  draw(1);
  expect(line()[0]).toBeCloseTo(0, 4);

  off.add('aim');
  draw(1);
  expect(line()).toEqual([]);

  off.clear();
  held = null;
  draw(1);
  expect(line()).toEqual([]);
});

it('the Cleave and the Smash are placed, and nothing else that the Warrior can do', () => {
  const skills = newDuel().sim.characters[0]?.skills ?? [];

  expect(skills.filter(isPlaced).map(({ id }) => id)).toEqual(['cleave', 'overhead-smash']);
});

/** A circle set down far off that only puts out a flame, as Snuff of the Rogue is to be. */
const QUENCH = {
  ...SMASH,
  timing: 'instant',
  aim: { kind: 'circle', radius: 0.6, range: 8 },
  damage: 0,
  harm: 'none',
  quenches: true,
} as const;

it('a circle that quenches is placed as any other, and drawn where the cursor puts it', () => {
  const duel = newDuel();
  const he = duel.sim.characters[0];
  if (!he) throw new Error('Nobody is there');
  const area = createPlacingArea(duel, (from, out) => {
    Object.assign(out, { x: from.x + 20, z: from.z });
    return true;
  });

  expect(isPlaced(QUENCH)).toBe(true);
  expect(area(0, QUENCH, 1, { ...empty() })).toMatchObject({
    kind: 'circle',
    x: he.position.x + 8,
    z: he.position.z,
    radius: 0.6,
  });
});

describe('the area that is placed', () => {
  it('is where the blow lands once he has turned to the cursor', () => {
    const duel = newDuel();
    const he = duel.sim.characters[0];
    if (!he) throw new Error('Nobody is there');
    const aim = { x: he.position.x + 1, z: he.position.z + 1.5 };
    const area = createPlacingArea(duel, (_from, out) => {
      Object.assign(out, aim);
      return true;
    });
    const shown = [CLEAVE, SMASH].map((skill) => area(0, skill, 1, { ...empty() }));

    duel.play([{ kind: 'aim', character: 0, ...aim }]);
    for (let tick = 0; tick < 60; tick++) duel.tick();

    for (const [index, skill] of [CLEAVE, SMASH].entries()) {
      const lands = areaOf(he, skill);
      for (const key of ['x', 'y', 'z', 'dirX', 'dirZ', 'radius', 'arc'] as const) {
        expect(shown[index]?.[key], `${skill.id} ${key}`).toBeCloseTo(lands[key], 6);
      }
    }
  });

  it('lies the way he faces while there is no cursor', () => {
    const duel = newDuel();
    const he = duel.sim.characters[0];
    if (!he) throw new Error('Nobody is there');

    const shown = createPlacingArea(duel, () => false)(0, CLEAVE, 1, { ...empty() });

    expect(shown.dirX).toBeCloseTo(he.facing.x, 9);
    expect(shown.dirZ).toBeCloseTo(he.facing.z, 9);
  });
});

it('its look is an outline alone, for nothing strikes yet', () => {
  const look = placingLook(createLook());

  expect(look.rim).toBeGreaterThan(0);
  expect([look.fill, look.teeth, look.progress]).toEqual([0, 0, 0]);
});

it('its outline is gone once he has left the run, though he still holds the key', () => {
  const out = withExit(room);
  const duel = createDuel({
    room: out,
    seed: 1,
    world: new FakeWorld(boxesOf(out, PIECES, BURNABLES)),
  });
  const app = headlessApp();
  const view = createPlayerView(duel, 0, entry(FEEL, 'standard').view);
  const held = { skill: () => 'cleave', at: () => false };
  const draw = buildMarkings(app, duel, view, () => true, held);
  const outline = () => app.root.findByName('cleave')?.enabled;
  duel.tick();
  draw(1);
  expect(outline()).toBe(true);

  duel.play([{ kind: 'interact', character: 0 }]);
  for (let tick = 0; tick < 121; tick++) duel.tick();
  draw(1);

  expect(duel.ending?.escaped).toBe(true);
  expect(outline()).toBe(false);
});
