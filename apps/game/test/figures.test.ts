import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { entry, FEEL, PIECES, ROOMS } from '../src/content';
import { createDuel, playerOf, type Pose } from '../src/duel';
import { type Figure, followFigures } from '../src/render/characters/figures';
import { glint } from '../src/render/characters/glow';
import { setStrength } from '../src/render/flat';
import { createPlayerView } from '../src/render/view';
import { boxesOf } from '../src/world/pieces';

const WARRIOR = 0;
const GOBLIN = 1;

/** Stands for the entity of a figure, which is on by its own word alone: it is in no scene. */
class Root extends pc.GraphNode {
  private shows = true;
  override get enabled(): boolean {
    return this.shows;
  }
  override set enabled(shows: boolean) {
    this.shows = shows;
  }
}

/** The fight of a room with a figure of nothing for each of the two. */
function rig(name: 'duel' | 'practice') {
  const room = entry(ROOMS, name);
  const duel = createDuel({ room, seed: 1, world: new FakeWorld(boxesOf(room, PIECES)) });
  const view = createPlayerView(duel, playerOf(room), entry(FEEL, 'standard').view);
  const figures = duel.sim.characters.map((): Figure => ({
    root: new Root(),
    materials: [new pc.StandardMaterial()],
    glowing: [],
    eyes: null,
    hold: () => undefined,
  }));
  const app = new pc.EventHandler();
  const characters = followFigures(app, duel, view, figures);
  return { duel, view, figures, characters, rendered: () => app.fire('postrender') };
}

describe('the figures', () => {
  // The game draws once before it starts and again before the first frame is rendered.
  it('are all handed to the engine until a frame is rendered, with nothing of the unseen', () => {
    const { duel, figures, characters, rendered } = rig('duel');
    const unseen = figures[GOBLIN];

    characters.draw(1);
    duel.tick();
    characters.draw(0.5);
    expect(unseen?.root.enabled).toBe(true);
    expect(unseen?.materials[0]?.opacityDither).toBe(pc.DITHER_BAYER8);
    expect(unseen?.materials[0]?.alphaDither).toBe(0);
    // Where the camera looks, or the engine would leave it out.
    const { x, z } = duel.poseBetween(WARRIOR, 0.5, newPose());
    expect(unseen?.root.getLocalPosition()).toMatchObject({ x, z });
    expect(characters.drawn(GOBLIN)).toBe(0);
    expect(characters.placeOf(GOBLIN)).toBeNull();

    rendered();
    characters.draw(1);
    expect(unseen?.root.enabled).toBe(false);
    expect(characters.placeOf(GOBLIN)).toBeNull();
  });

  it('are drawn where they are seen, by the share that is seen', () => {
    const { duel, characters, rendered } = rig('practice');
    rendered();
    for (let i = 0; i < 3; i++) duel.tick();

    characters.draw(1);

    expect(characters.drawn(GOBLIN)).toBeCloseTo(1 / 3, 9);
    expect(characters.placeOf(GOBLIN)).toEqual({ ...duel.sim.characters[GOBLIN]?.position });
    expect(characters.drawn(WARRIOR)).toBe(1);
  });
});

const newPose = (): Pose => ({ x: 0, y: 0, z: 0, facingX: 0, facingZ: 0 });

describe('what a frame gives a material', () => {
  it('is the same whatever the frame before it gave', () => {
    const eyes = { entity: new pc.GraphNode(), material: new pc.StandardMaterial() };
    glint(eyes, 0.5);
    glint(eyes, 0.501);
    const again = { entity: new pc.GraphNode(), material: new pc.StandardMaterial() };
    glint(again, 0.501);
    expect(eyes.material.emissiveIntensity).toBe(again.material.emissiveIntensity);

    const flat = new pc.StandardMaterial();
    setStrength(flat, 0.5);
    setStrength(flat, 0.501);
    expect(flat.opacity).toBe(0.501);
  });
});
