// The figures with models, built from the real files into a scene that draws nothing.
import { readFile } from 'node:fs/promises';

import type { Room } from '@mastema/contracts';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { afterAll, describe, expect, it, vi } from 'vitest';

import { CLASSES } from '../src/classes';
import { BURNABLES, entry, FEEL, LOOKS, PIECES, ROOMS } from '../src/content';
import { createDuel, playerOf, withClass } from '../src/duel';
import { BodyFires } from '../src/render/characters/body-fire';
import type { Gait } from '../src/render/characters/gait';
import type { Fight } from '../src/render/characters';
import { buildModels } from '../src/render/characters/models';
import { createStance, type Posed } from '../src/render/characters/stance';
import { BREATH } from '../src/render/characters/tired';
import { Hands } from '../src/render/characters/torch';
import { FIGURE_MARK } from '../src/render/fire-mark';
import type { FlameView } from '../src/render/flame-view';
import { createPlayerView } from '../src/render/view';
import { addShadowProxies } from '../src/scene/shadow-proxies';
import { boxesOf } from '../src/world/pieces';
import { headlessApp } from './headless';

const WARRIOR = 0;
const GOBLIN = 1;
const STANDING: Posed = {
  kind: 'free',
  skill: null,
  elapsed: 0,
  left: 0,
  windup: 0,
  active: 0,
  recovery: 0,
  every: 0,
  fallen: 0,
  part: 1,
  own: false,
  sneaking: false,
  parrying: false,
  invulnerable: false,
  poisoned: false,
  alight: false,
  alongX: 0,
  alongZ: 0,
  tick: 0,
  jarred: null,
  torch: false,
  atDoor: false,
  drinking: false,
  wields: null,
  spent: 0,
};

/** The height of the lowest point of what is drawn under a node, read from its meshes. */
function lowestOf(node: pc.GraphNode): number {
  const meshes =
    node instanceof pc.Entity
      ? node.findComponents('render').flatMap((each) => each.meshInstances)
      : [];
  const at = new pc.Vec3();
  let low = Infinity;
  for (const { mesh, node: part } of meshes) {
    const positions: number[] = [];
    mesh?.getPositions(positions);
    for (let i = 0; i < positions.length; i += 3) {
      part.getWorldTransform().transformPoint(at.fromArray(positions, i), at);
      low = Math.min(low, at.y);
    }
  }
  return low;
}

afterAll(() => {
  vi.unstubAllGlobals();
});

/** The figure of one character of a room, the player unless told, built as the game builds it. */
async function figureIn(room: Room, id = WARRIOR, more: Partial<Fight> = {}) {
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
  const duel = createDuel({
    room,
    seed: 1,
    world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)),
  });
  const view = createPlayerView(duel, playerOf(room), entry(FEEL, 'standard').view);
  const fires = new BodyFires(duel, true);
  // What follows the fight from here on does so for the figures.
  const listen = vi.spyOn(duel, 'listen');

  const figures = await buildModels({
    app,
    duel,
    view,
    glow: 0.1,
    casts: true,
    hands: new Hands(),
    fires,
    isOn: () => true,
    ...more,
  });

  const figure = figures[id];
  if (!figure) throw new Error(`Character ${String(id)} has no figure`);
  /** What a node of the figure hangs on. */
  const on = (name: string) => (figure.root.findByName(name) as pc.GraphNode).parent?.name;
  const node = (name: string) => figure.root.findByName(name) as pc.GraphNode;
  return { figure, on, node, app, duel, fires, listen };
}

/** The materials that a node of a figure is drawn in. */
const materialsOf = (node: pc.GraphNode): pc.StandardMaterial[] =>
  node instanceof pc.Entity
    ? node
        .findComponents('render')
        .flatMap((each) => each.meshInstances.map((mesh) => mesh.material as pc.StandardMaterial))
    : [];

describe('the figure of a character with a model', () => {
  // Else its painted colours wash out to white where the light of a room is turned up.
  it.each([
    ['warrior', 'warrior', WARRIOR],
    // His second blade is the `shield` of his look.
    ['rogue', 'rogue', WARRIOR],
    ['goblin-skirmisher', 'warrior', GOBLIN],
  ] as const)(
    'takes the exposure of the room off what the %s is painted in, but off no weapon',
    async (name, player, id) => {
      const room = withClass(entry(ROOMS, 'practice'), CLASSES[player]);
      const { figure, node, app } = await figureIn(room, id);
      const { weapon, second, shield } = entry(LOOKS, name);
      const weapons = [weapon, second, name === 'rogue' ? shield : null].flatMap((item) =>
        item ? materialsOf(node(item.node)) : [],
      );
      const body = figure.materials.filter((each) => !weapons.includes(each));
      const shown = () => {
        figure.retune?.();
        return [weapons, body].map((some) => some.map(({ diffuse }) => diffuse.r));
      };

      app.scene.exposure = 1;
      const [blades = [], skin = []] = shown();
      app.scene.exposure = 4;

      expect(blades.length).toBeGreaterThan(0);
      expect(skin.length).toBeGreaterThan(0);
      expect(shown()).toEqual([blades, skin.map((red) => red / 2)]);
      app.scene.exposure = 1;
      expect(shown()).toEqual([blades, skin]);
    },
  );

  // Else the grading of a pale room takes its colour as it takes the stone's.
  it('is marked as a figure in all that it is painted in', async () => {
    const { figure } = await figureIn(entry(ROOMS, 'practice'));
    const painted = figure.materials.filter(({ diffuseMap }) => diffuseMap);

    expect(painted.length).toBeGreaterThan(0);
    for (const material of painted) {
      expect(material.getShaderChunks(pc.SHADERLANGUAGE_WGSL).get('outputAlphaPS')).toContain(
        FIGURE_MARK.toFixed(2),
      );
    }
  });

  it('hangs its shield on its back and takes it on its arm again, if its look says where', async () => {
    const { shield, torch } = entry(LOOKS, 'warrior');
    const { figure, on } = await figureIn(entry(ROOMS, 'catacomb'));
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
    const { figure, node } = await figureIn(entry(ROOMS, 'practice'));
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
    const { figure, on } = await figureIn(withClass(entry(ROOMS, 'practice'), CLASSES.hunter));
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

  it('moves its legs as a given gait says, and nothing follows its walk for it', async () => {
    const { walk } = entry(LOOKS, 'warrior').clips;
    const gait: Gait = { stride: null, time: 0, twist: 0 };
    const gaitOf = vi.fn<(id: number, part: number) => Gait>(() => gait);
    const { figure, node, listen } = await figureIn(entry(ROOMS, 'practice'), WARRIOR, { gaitOf });
    const leg = () => {
      figure.hold(STANDING, createStance(), 0.5, 0);
      return node('upperleg.l').getLocalRotation().clone();
    };
    const still = leg();

    gait.stride = walk;
    gait.time = walk.seconds / 4;

    expect(leg().equals(still)).toBe(false);
    expect(gaitOf).toHaveBeenCalledWith(WARRIOR, 0.5);
    expect(listen).not.toHaveBeenCalled();
  });

  // The game reads the points of such a thing from the mesh of its file. Without them it would take
  // the arm for a free one, and let it down with the shield into the floor.
  it('keeps the shield of a tired goblin, which its file draws, off the floor', async () => {
    const { shield } = entry(LOOKS, 'goblin-skirmisher');
    expect(shield?.shapes).toEqual([]);
    const { figure, node } = await figureIn(entry(ROOMS, 'practice'), GOBLIN);
    const hold = (spent: number, tick: number): number => {
      figure.hold({ ...STANDING, spent, tick }, createStance(), 1, 0);
      return lowestOf(node(shield?.node ?? ''));
    };
    const floor = figure.root.getPosition().y;

    for (let tick = 0; tick < BREATH; tick += 4) {
      const fresh = hold(0, tick);
      expect(fresh).toBeLessThan(Infinity);
      expect(hold(1, tick), String(tick)).toBeGreaterThan(Math.min(floor, fresh) - 0.02);
    }
  });

  it.each([
    ['warrior', 'warrior', WARRIOR],
    ['rogue', 'rogue', WARRIOR],
    ['hunter', 'hunter', WARRIOR],
    ['goblin-skirmisher', 'warrior', GOBLIN],
  ] as const)(
    'burns, as %s, with flames about its body, from its shins up',
    async (_, player, id) => {
      const room = withClass(entry(ROOMS, 'practice'), CLASSES[player]);
      const { figure, duel, fires } = await figureIn(room, id);
      const height = duel.sim.characters[id]?.stats.height ?? expect.fail();
      figure.root.setPosition(3, 1, -2);
      figure.root.setEulerAngles(0, 120, 0);
      const add = vi.fn<FlameView['add']>();
      const feet = () => {
        add.mockClear();
        fires.add({ add } as unknown as FlameView, null, 1, 1);
        return add.mock.calls.map(([tongue, at]) => ({
          beside: Math.hypot(at.x - 3, at.z + 2),
          up: at.y + tongue.at.y - tongue.height / 2 - 1,
        }));
      };
      expect(feet()).toEqual([]);

      fires.follow(id, 1);
      const burning = feet();
      fires.follow(id, 0);

      expect(burning.length).toBeGreaterThan(0);
      expect(burning.length).toBeLessThanOrEqual(fires.most);
      for (const { beside, up } of burning) {
        expect(beside).toBeLessThan(0.7);
        expect(beside).toBeGreaterThan(0.05);
        expect(up).toBeGreaterThan(-0.1);
        expect(up).toBeLessThan(0.8 * height);
      }
      expect(feet()).toEqual([]);
    },
  );
});
