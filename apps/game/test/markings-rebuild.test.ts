// The meshes of the markings are made from the reach and the arc of each skill, so a restart has to
// make them anew when the panel has changed those.
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { entry, FEEL, PIECES, ROOMS, SKILLS } from '../src/content';
import { createDuel } from '../src/duel';
import { buildMarkings } from '../src/render/markings';
import { createPlayerView } from '../src/render/view';
import { boxesOf } from '../src/world/pieces';
import { headlessApp } from './headless';

const room = entry(ROOMS, 'practice');

/** How far ahead of its origin the fill of a skill's marking reaches, in metres. */
function reachOf(app: pc.AppBase, skill: string): number {
  const fill = app.root.findByName(skill)?.children[0];
  const box = fill instanceof pc.Entity ? fill.render?.meshInstances[0]?.mesh?.aabb : undefined;
  if (!box) throw new Error(`There is no marking of ${skill}`);
  return box.center.z + box.halfExtents.z;
}

describe('the markings at a restart', () => {
  it('are built anew for a skill whose reach or arc has changed, and only for that', () => {
    const app = headlessApp();
    const duel = createDuel({ room, seed: 1, world: new FakeWorld(boxesOf(room, PIECES)) });
    buildMarkings(app, duel, createPlayerView(duel, 0, entry(FEEL, 'standard').view));
    const { aim } = entry(SKILLS, 'cleave');
    const smash = app.root.findByName('overhead-smash');
    const children = app.root.children.length;
    expect(reachOf(app, 'cleave')).toBeCloseTo(2.2, 1);
    Object.assign(aim, { reach: 3 });
    try {
      // The fight that runs keeps its numbers, and so does its picture.
      duel.tick();
      expect(reachOf(app, 'cleave')).toBeCloseTo(2.2, 1);

      duel.restart();

      expect(reachOf(app, 'cleave')).toBeCloseTo(3, 1);
      expect(app.root.findByName('overhead-smash')).toBe(smash);
      expect(app.root.children).toHaveLength(children);
    } finally {
      Object.assign(aim, { reach: 2.2 });
    }
  });
});
