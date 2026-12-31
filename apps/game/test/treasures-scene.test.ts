// The reliquaries as they are drawn (scene/treasures.ts): one at each treasure of a room, gone once
// it is taken, and part of what the camera can leave out.
import type { Room } from '@mastema/contracts';
import type { Command } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS } from '../src/content';
import { createDuel } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { createPlacing } from '../src/render/cut';
import { thingsOfPieces } from '../src/scene/pieces';
import { createTreasureView, treasureStandings } from '../src/scene/treasures';
import { boxesOf } from '../src/world/pieces';
import { headlessApp } from './headless';
import { withTreasure } from './rooms';

const WARRIOR = 0;
const room = withTreasure(entry(ROOMS, 'practice'), 1);
const interact: Command = { kind: 'interact', character: WARRIOR };

/** The view of the treasures of a room, with an entity of nothing for each. */
function built(of: Room = room) {
  const duel = createDuel({
    room: of,
    seed: 1,
    world: new FakeWorld(boxesOf(of, PIECES, BURNABLES)),
  });
  const app = headlessApp();
  const places = treasureStandings(of.treasures).map(() => {
    const place = new pc.Entity();
    app.root.addChild(place);
    return place;
  });
  const view = createTreasureView(
    duel,
    places.map((place) => ({ place })),
  );
  view.follow();
  return { duel, places, view };
}

describe('the treasure as it is drawn', () => {
  it('is a reliquary where each treasure stands', () => {
    expect(treasureStandings(room.treasures)).toEqual(
      room.treasures.map(({ position }) => ({ piece: 'reliquary', position, turn: 0 })),
    );
  });

  it('is gone once it is taken, and there again after a restart', () => {
    const { duel, places, view } = built();
    const drawn = () => places.map((place) => place.enabled);
    expect([drawn(), view.shown()]).toEqual([
      [true, true],
      [true, true],
    ]);

    duel.play([interact]);
    for (let tick = 0; tick < 40; tick++) duel.tick();
    view.follow();

    expect([drawn(), view.shown()]).toEqual([
      [false, true],
      [false, true],
    ]);

    duel.restart();
    view.follow();

    expect(drawn()).toEqual([true, true]);
  });

  // What is solid of a room is its boxes, and it casts by them: the reliquary is in neither.
  it('is nothing to bump into, and casts no shadow', () => {
    const { room: dungeon } = dungeonOf(1);
    const bare = { ...dungeon, treasures: [] };

    expect(entry(PIECES, 'reliquary').boxes).toEqual([]);
    expect(entry(PIECES, 'reliquary').fades).toBe(false);
    expect(boxesOf(dungeon, PIECES, BURNABLES)).toEqual(boxesOf(bare, PIECES, BURNABLES));
    expect(dungeon.pieces.map(({ piece }) => piece)).not.toContain('reliquary');
  });

  // With a floor and an area of its own, as every thing of a room, so that the cut takes it.
  it('stands on its floor, in the area of its side room', () => {
    const { room: dungeon, plan } = dungeonOf(1);
    // Entities are made for an app.
    headlessApp();
    const pieces = treasureStandings(dungeon.treasures).map((standing) => {
      const place = new pc.Entity();
      // As much of a model as its bounds are taken from.
      place.findComponents = () =>
        [
          {
            meshInstances: [
              {
                aabb: new pc.BoundingBox(
                  new pc.Vec3(standing.position.x, standing.position.y + 0.3, standing.position.z),
                  new pc.Vec3(0.3, 0.3, 0.2),
                ),
              },
            ],
          },
        ] as never;
      return { standing, place, setOpacity: () => undefined };
    });
    const placing = createPlacing(dungeon.areas, boxesOf(dungeon, PIECES, BURNABLES));
    const marks = plan.marks.filter(({ mark }) => mark === 'treasure');

    const things = thingsOfPieces(pieces).map((thing) => ({
      mayHide: thing.mayHide,
      ...placing(thing.boxes),
    }));

    expect(things).toEqual(
      marks.map(({ placed, position }) => ({ mayHide: false, floor: position.y, area: placed })),
    );
  });
});
