import { areaOf } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { entry, PIECES, ROOMS, SKILLS } from '../src/content';
import { createDuel } from '../src/duel';
import { createLook, placingLook } from '../src/render/markings/look';
import { createPlacingArea, isPlaced } from '../src/render/markings/placing';
import { boxesOf } from '../src/world/pieces';

const room = entry(ROOMS, 'practice');
const newDuel = () => createDuel({ room, seed: 1, world: new FakeWorld(boxesOf(room, PIECES)) });
const CLEAVE = entry(SKILLS, 'cleave');
const SMASH = entry(SKILLS, 'overhead-smash');
const empty = () =>
  ({ kind: 'cone', x: 0, y: 0, z: 0, dirX: 1, dirZ: 0, radius: 0, arc: 0 }) as const;

it('the Cleave and the Smash are placed, and nothing else that the Warrior can do', () => {
  const skills = newDuel().sim.characters[0]?.skills ?? [];

  expect(skills.filter(isPlaced).map(({ id }) => id)).toEqual(['cleave', 'overhead-smash']);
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
