// The figures with models, built from the real files into a scene that draws nothing.
import { readFile } from 'node:fs/promises';

import type { Room } from '@mastema/contracts';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { afterAll, describe, expect, it, vi } from 'vitest';

import { CLASSES } from '../src/classes';
import { entry, FEEL, LOOKS, PIECES, ROOMS } from '../src/content';
import { createDuel, playerOf, withClass } from '../src/duel';
import { buildModels } from '../src/render/characters/models';
import { Hands } from '../src/render/characters/torch';
import { createPlayerView } from '../src/render/view';
import { addShadowProxies } from '../src/scene/shadow-proxies';
import { boxesOf } from '../src/world/pieces';
import { headlessApp } from './headless';

const WARRIOR = 0;

afterAll(() => {
  vi.unstubAllGlobals();
});

/** The figure of the player of a room, built as the game builds it. */
async function playerIn(room: Room) {
  vi.stubGlobal('fetch', async (url: URL) => new Response(await readFile(url)));
  const app = headlessApp();
  app.loader.addHandler('container', new pc.ContainerHandler(app));
  // The GLB parser still builds the real meshes and materials. The null device needs no image data.
  const textures = new pc.ResourceHandler(app, 'texture');
  textures.load = (_url, done) => {
    done(null, new pc.Texture(app.graphicsDevice, { width: 1, height: 1 }));
  };
  app.loader.addHandler('texture', textures);
  addShadowProxies(app, [], []);
  const duel = createDuel({ room, seed: 1, world: new FakeWorld(boxesOf(room, PIECES)) });
  const view = createPlayerView(duel, playerOf(room), entry(FEEL, 'standard').view);

  const figures = await buildModels({
    app,
    duel,
    view,
    glow: 0.1,
    casts: true,
    hands: new Hands(),
    isOn: () => true,
  });

  const figure = figures[WARRIOR];
  if (!figure) throw new Error('The player has no figure');
  /** What a node of the figure hangs on. */
  const on = (name: string) => (figure.root.findByName(name) as pc.GraphNode).parent?.name;
  const node = (name: string) => figure.root.findByName(name) as pc.GraphNode;
  return { figure, on, node };
}

describe('the figure of a character with a model', () => {
  it('hangs its shield on its back and takes it on its arm again, if its look says where', async () => {
    const { shield, torch } = entry(LOOKS, 'warrior');
    const { figure, on } = await playerIn(entry(ROOMS, 'catacomb'));
    const name = shield?.node ?? '';
    const arm = on(name);

    figure.arm?.({ skill: null, torch: true, wields: null });
    expect(on(name)).toBe(torch?.shield?.bone);
    figure.arm?.({ skill: null, torch: false, wields: null });
    expect(on(name)).toBe(arm);
    expect(figure.carry).toBeDefined();
  });

  it('draws the weapon in its hand alone, and casts no shadow of the other', async () => {
    const { weapon, second } = entry(LOOKS, 'warrior');
    const { figure, node } = await playerIn(entry(ROOMS, 'practice'));
    const [sword, axe] = [node(weapon.node), node(second?.node ?? '')];
    // The copies of its parts that cast its shadow (render/characters/casting.ts).
    const shadows = (of: pc.GraphNode) => of.find((each) => each.name === 'shadow of a figure');
    const cast = (of: pc.GraphNode) => shadows(of).filter((each) => each.enabled).length;
    expect(second?.wielded).toBe('axe');
    expect(shadows(sword).length).toBeGreaterThan(0);
    expect(shadows(axe).length).toBeGreaterThan(0);
    // As it is built, before the first frame.
    expect([sword.enabled, axe.enabled]).toEqual([true, false]);
    expect([cast(sword), cast(axe)]).toEqual([shadows(sword).length, 0]);

    figure.arm?.({ skill: null, torch: false, wields: 'axe' });

    expect([sword.enabled, axe.enabled]).toEqual([false, true]);
    expect([cast(sword), cast(axe)]).toEqual([0, shadows(axe).length]);
  });

  it('takes up what a skill needs, and puts away what is in its way', async () => {
    const { weapon, second, shield } = entry(LOOKS, 'hunter');
    const { figure, on } = await playerIn(withClass(entry(ROOMS, 'practice'), CLASSES.hunter));
    const hung = () => [weapon, second, shield].map((item) => on(item?.node ?? ''));
    const held = (skill: string | null) => {
      figure.arm?.({ skill, torch: false, wields: null });
      return hung();
    };
    const [knife, crossbow] = [weapon.only, second?.only].map((only) => only?.stowed.bone);
    const back = entry(LOOKS, 'hunter').torch?.shield?.bone;

    expect(held(null)).toEqual([knife, crossbow, 'handslot.l']);
    expect(held('quick-shot')).toEqual([knife, crossbow, 'handslot.l']);
    expect(held('knife')).toEqual(['handslot.r', crossbow, back]);
    expect(held('crippling-bolt')).toEqual([knife, 'handslot.r', back]);
    expect(held(null)).toEqual([knife, crossbow, 'handslot.l']);
  });
});
