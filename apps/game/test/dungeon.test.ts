// The dungeon as the game plays it (`?dungeon=<seed>`, slice 14 of docs/milestones/m4.md).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { Room } from '@mastema/contracts';
import { generate } from '@mastema/dungeon-gen';
import { FakeWorld } from '@mastema/sim/testing';
import { Ajv } from 'ajv';
import { describe, expect, it } from 'vitest';

import { BURNABLES, DUNGEONS, entry, PIECES, TEMPLATES } from '../src/content';
import { createDuel, playerOf } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { worldBoxesOf } from '../src/world/pieces';

const isRoom = new Ajv({ strict: true }).compile<Room>(
  JSON.parse(
    readFileSync(
      resolve(import.meta.dirname, '../../../contracts/schemas/room.schema.json'),
      'utf8',
    ),
  ) as object,
);

const startOf = (seed: number) => {
  const start = dungeonOf(seed).plan.marks.find(({ mark }) => mark === 'start');
  if (!start) throw new Error('A dungeon has a start');
  return start.position;
};

describe('the dungeon of a seed', () => {
  it.each([0, 1, 2, 3, 4_294_967_295])('is a room by the schema, for seed %d', (seed) => {
    const { room } = dungeonOf(seed);

    expect(isRoom(room), JSON.stringify(isRoom.errors)).toBe(true);
  });

  it('has the catacombs’ picture', () => {
    expect(dungeonOf(1).room.atmosphere).toBe('catacomb');
  });

  it('has the Warrior first, at the mark start, with a lit torch in his hand', () => {
    const { room } = dungeonOf(1);
    const start = startOf(1);

    expect(room.spawns[0]).toEqual(
      expect.objectContaining({ character: 'warrior', control: 'player', position: start }),
    );
    expect(room.lights[0]).toMatchObject({
      source: 'torch',
      lit: true,
      mount: 'hand',
      carriedBy: 0,
      position: { x: start.x, z: start.z },
    });
    expect(playerOf(room)).toBe(0);
  });

  it('has those of the generator after him, each moved by a brain', () => {
    const { room } = dungeonOf(1);
    const made = generate(1, entry(DUNGEONS, 'catacombs'), Object.values(TEMPLATES)).room;

    expect(made.spawns.length).toBeGreaterThan(0);
    expect(room.spawns.slice(1)).toEqual(made.spawns);
    expect(room.spawns.slice(1).every(({ control }) => control === 'brain')).toBe(true);
  });

  it('names the holder of a drop by his place after the player, one more than the generator', () => {
    const kind = entry(DUNGEONS, 'catacombs');
    let held = 0;
    for (let seed = 0; seed < 20; seed += 1) {
      const made = generate(seed, kind, Object.values(TEMPLATES)).room.finds;
      const { finds } = dungeonOf(seed).room;

      expect(finds).toEqual(
        made.map((find) => (find.heldBy === null ? find : { ...find, heldBy: find.heldBy + 1 })),
      );
      held += made.filter(({ heldBy }) => heldBy !== null).length;
    }
    expect(held).toBeGreaterThan(0);
  });

  it('puts the torch of a bearer into his hand, by his place after the player', () => {
    const kind = entry(DUNGEONS, 'catacombs');
    for (let seed = 0; seed < 20; seed += 1) {
      const made = generate(seed, kind, Object.values(TEMPLATES)).room;
      const { room } = dungeonOf(seed);
      const held = made.lights.filter(({ carriedBy }) => carriedBy !== null);

      expect(held.length).toBeGreaterThan(0);
      expect(room.lights.slice(1)).toEqual(
        made.lights.map((light) =>
          light.carriedBy === null ? light : { ...light, carriedBy: light.carriedBy + 1 },
        ),
      );
      for (const { carriedBy, position } of room.lights.slice(1)) {
        if (carriedBy === null) continue;
        const bearer = room.spawns[carriedBy]?.position ?? expect.fail();
        expect([position.x, position.z]).toEqual([bearer.x, bearer.z]);
      }
    }
  });

  // The torch is the first of the lights, so those of the generator move one place on.
  it('keeps each web over the thing that the generator hung it over', () => {
    let [lights, treasures] = [0, 0];
    for (let seed = 0; seed < 30; seed++) {
      const made = generate(seed, entry(DUNGEONS, 'catacombs'), Object.values(TEMPLATES)).room;
      const { room } = dungeonOf(seed);
      const under = (of: typeof made) =>
        of.webs.map(({ over, thing }) =>
          over === 'light' ? of.lights[thing] : of.treasures[thing],
        );

      expect(under(room), `seed ${String(seed)}`).toEqual(under(made));
      lights += room.webs.filter(({ over }) => over === 'light').length;
      treasures += room.webs.filter(({ over }) => over === 'treasure').length;
      // And the run takes them: it throws for a web over a thing that cannot have one.
      expect(() => createDuel({ room, seed, world: new FakeWorld([]) })).not.toThrow();
    }
    expect(Math.min(lights, treasures)).toBeGreaterThan(10);
  });

  // The box of the grate is read from its piece alone, not from all that is solid in the room.
  it('states the way out of a dungeon with things that burn in it', () => {
    const { room } = dungeonOf(1);

    expect(room.burnables.length).toBeGreaterThan(0);
    expect(room.exits).toHaveLength(1);
  });

  it('lets the Warrior out by the grate before the mark exit, stated by its box', () => {
    const { room, plan } = dungeonOf(1);
    const mark = plan.marks.find(({ mark }) => mark === 'exit')?.position ?? expect.fail();
    const [exit, ...others] = room.exits;

    expect([exit?.side, others]).toEqual(['adventurers', []]);
    // content/pieces/well-grate.json: as wide as its rails, as deep as its lock, as high as its bars.
    expect(exit?.size.x).toBeCloseTo(1.54);
    expect(exit?.size.y).toBeCloseTo(2.25);
    expect(exit?.size.z).toBeCloseTo(0.14);
    expect(exit?.centre.x).toBeCloseTo(mark.x);
    expect(exit?.centre.y).toBeCloseTo(mark.y + 1.075);
    expect(exit?.centre.z).toBeCloseTo(mark.z - 0.87);
  });

  it('is the same for the same seed and another for another', () => {
    expect(dungeonOf(7)).toEqual(dungeonOf(7));
    expect(dungeonOf(8).room.boxes).not.toEqual(dungeonOf(7).room.boxes);
  });

  it('keeps the areas and the doorways of the generator, which the run takes', () => {
    const { room } = dungeonOf(1);
    const duel = createDuel({
      room,
      seed: 1,
      world: new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES)),
    });
    const { setup } = duel.recording();

    expect(room.doorways.length).toBeGreaterThan(0);
    expect(setup.areas).toEqual(room.areas);
    expect(setup.doorways).toEqual(room.doorways);
  });

  it('is the same again after a restart, with the Warrior back at the start', () => {
    const { room } = dungeonOf(1);
    const duel = createDuel({
      room,
      seed: 1,
      world: new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES)),
    });
    const before = structuredClone(duel.recording().setup);
    duel.play([{ kind: 'move', character: 0, x: 1, z: 0, pace: 'walk' }]);
    for (let tick = 0; tick < 30; tick++) duel.tick();
    expect(duel.sim.characters[0]?.position).not.toEqual(startOf(1));

    expect(duel.restart()).toBeNull();

    expect(duel.recording().setup).toEqual(before);
    expect(duel.sim.characters[0]?.position).toEqual(startOf(1));
  });
});
