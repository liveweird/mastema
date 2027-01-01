// Light as a tool in the real rooms, with the real numbers.
import { describe, expect, it } from 'vitest';

import {
  type Command,
  describeCombat,
  handOf,
  lightLevelAt,
  type Sim,
  step,
  TICKS_PER_SECOND,
} from '@mastema/sim';

import {
  BURNABLES,
  COMBAT_RULES,
  entry,
  LIGHT_SOURCES,
  PIECES,
  ROOMS,
} from '../apps/game/src/content';
import { createFight } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';
import { FakeWorld } from '../packages/sim/src/testing/fake-world';

const room = entry(ROOMS, 'catacomb');
const TORCH = room.lights.findIndex(({ carriedBy }) => carriedBy !== null);
const WARRIOR = room.lights[TORCH]?.carriedBy ?? -1;

/** The catacomb with nobody commanded but by the test. */
function catacomb(): Sim {
  const alone = {
    ...room,
    spawns: room.spawns.map((one) => ({ ...one, control: 'player' as const })),
  };
  return createFight(alone, 1, new FakeWorld(boxesOf(room, PIECES, BURNABLES)));
}
const hit = { fraction: 0, normalX: 0, normalZ: 0 };
const run = (sim: Sim, ticks: number, ...commands: Command[]): void => {
  for (let tick = 0; tick < ticks; tick += 1) step(sim, tick === 0 ? commands : []);
};
/** Puts the Warrior down somewhere, looking along +x. */
function stand(sim: Sim, x: number, z: number): void {
  const who = sim.characters[WARRIOR];
  if (!who) throw new Error('There is no Warrior');
  Object.assign(who.position, { x, z });
  Object.assign(who.facing, { x: 1, z: 0 });
}

describe('in the catacomb', () => {
  it('a dropped torch lights the floor as the carried one did, from its new height', () => {
    const sim = catacomb();
    const at = sim.characters[WARRIOR]?.position ?? { x: 0, y: 0, z: 0 };
    const floor = { x: at.x + 1, y: 0.1, z: at.z };
    const before = lightLevelAt(sim, floor);

    run(sim, 1, { kind: 'drop', character: WARRIOR });

    expect(sim.lights[TORCH]?.position.y).toBe(entry(COMBAT_RULES, 'rules').torch.lies);
    expect(before).toBeGreaterThan(0.5);
    expect(lightLevelAt(sim, floor)).toBeGreaterThan(0.5);
  });

  it('the Warrior strikes his torch, once it is dark, with his flint: 3 s, heard 6 m', () => {
    const sim = createFight(
      {
        ...room,
        boxes: [],
        pieces: [],
        lights: room.lights.map((light, place) =>
          place === TORCH ? { ...light, lit: false } : { ...light, lit: false, source: 'rune' },
        ),
        spawns: room.spawns.map((one) => ({ ...one, control: 'player' as const })),
      },
      1,
      new FakeWorld([]),
    );

    run(sim, 1, { kind: 'interact', character: WARRIOR });
    expect(sim.characters[WARRIOR]?.noise).toBe(6);
    run(sim, 3 * TICKS_PER_SECOND - 1);
    expect(sim.lights[TORCH]?.lit).toBe(false);
    run(sim, 1);

    expect(sim.lights[TORCH]?.lit).toBe(true);
  });

  it('every wall torch and brazier can be put out, and no pyre, shaft, rune or fungus', () => {
    const works = new Map<string, Set<string>>();
    for (const [place, { source, carriedBy, position, lit }] of room.lights.entries()) {
      if (carriedBy !== null) continue;
      const open = createFight(
        {
          ...room,
          boxes: [],
          pieces: [],
          spawns: room.spawns.map((one) => ({ ...one, control: 'player' as const })),
        },
        1,
        new FakeWorld([]),
      );
      stand(open, position.x - 1, position.z);
      const { work, thing } = handOf(open, WARRIOR);
      const found = work !== 'none' && thing === place ? work : 'none';
      expect(lit || found !== 'quench').toBe(true);
      works.set(source, (works.get(source) ?? new Set()).add(found));
    }

    for (const [source, found] of works) {
      const { putOut } = entry(LIGHT_SOURCES, source);
      expect(
        [...found].some((work) => work === 'quench'),
        source,
      ).toBe(putOut !== null);
    }
    expect(works.has('pyre')).toBe(true);
  });

  // The bowl of a brazier may hide its own flame from low eyes that stand close by.
  it('every wall torch and brazier is in reach of everyone from somewhere, past the real stones', () => {
    for (const [place, { source, carriedBy, position, lit }] of room.lights.entries()) {
      if (carriedBy !== null || entry(LIGHT_SOURCES, source).putOut === null) continue;
      for (const { id } of catacomb().characters) {
        // Only the Warrior has a torch to light one with.
        if (!lit && id !== WARRIOR) continue;
        const spots = Array.from({ length: 24 * 4 }, (_, index) => {
          const angle = (index % 24) * 15 * (Math.PI / 180);
          const far = 0.6 + 0.25 * Math.floor(index / 24);
          return {
            x: position.x - Math.cos(angle) * far,
            z: position.z - Math.sin(angle) * far,
            angle,
          };
        });
        const sim = catacomb();
        const who = sim.characters[id];
        const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));
        const works = spots.some(({ x, z, angle }) => {
          if (!who) return false;
          Object.assign(who.position, { x, z });
          Object.assign(who.facing, { x: Math.cos(angle), z: Math.sin(angle) });
          const body = { radius: who.stats.radius, height: who.stats.height };
          if (world.sweep(body, who.position, who.position, hit)) return false;
          const { work, thing } = handOf(sim, id);
          return work === (lit ? 'quench' : 'kindle') && thing === place;
        });
        expect(works, `${source} ${String(place)} by ${who?.stats.id ?? ''}`).toBe(true);
      }
    }
  });

  it('the pyre scorches who stands in it, and no other fire does', () => {
    for (const [place, { source, carriedBy, position }] of room.lights.entries()) {
      if (carriedBy !== null) continue;
      const sim = createFight(
        {
          ...room,
          boxes: [],
          pieces: [],
          spawns: room.spawns.map((one) => ({ ...one, control: 'player' as const })),
        },
        1,
        new FakeWorld([]),
      );
      stand(sim, position.x, position.z);
      run(sim, 60);
      const { health } = describeCombat(sim, WARRIOR);
      const most = sim.characters[WARRIOR]?.stats.health ?? NaN;
      if (source === 'pyre') expect(health, String(place)).toBeLessThan(most);
      else expect(health, `${source} ${String(place)}`).toBe(most);
    }
  });
});
