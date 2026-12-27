// The figures with models, built from the real files into a scene that draws nothing.
import { readFile } from 'node:fs/promises';

import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { afterAll, describe, expect, it, vi } from 'vitest';

import { entry, FEEL, LOOKS, PIECES, ROOMS } from '../src/content';
import { createDuel, playerOf } from '../src/duel';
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

describe('the figure of a character with a model', () => {
  it('hangs its shield on its back and takes it on its arm again, if its look says where', async () => {
    vi.stubGlobal('fetch', async (url: URL) => new Response(await readFile(url)));
    const app = headlessApp();
    app.loader.addHandler('container', new pc.ContainerHandler(app));
    addShadowProxies(app, [], []);
    const room = entry(ROOMS, 'catacomb');
    const duel = createDuel({ room, seed: 1, world: new FakeWorld(boxesOf(room, PIECES)) });
    const view = createPlayerView(duel, playerOf(room), entry(FEEL, 'standard').view);
    const { shield, torch } = entry(LOOKS, 'warrior');

    const figures = await buildModels({
      app,
      duel,
      view,
      glow: 0.1,
      casts: true,
      hands: new Hands(),
    });

    const figure = figures[WARRIOR];
    const node = figure?.root.findByName(shield?.node ?? '') as pc.GraphNode;
    const arm = node.parent?.name;
    figure?.sling?.(true);
    expect(node.parent?.name).toBe(torch?.shield?.bone);
    figure?.sling?.(false);
    expect(node.parent?.name).toBe(arm);
    expect(figure?.carry).toBeDefined();
  });
});
