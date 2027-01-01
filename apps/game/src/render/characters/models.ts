// The characters drawn with models. The picture follows the simulation: nothing about a character is
// decided here. docs/design/look.md says what the models are and what each look may change.
import type { Held, Look } from '@mastema/contracts';
import { inHandOf } from '@mastema/sim';
import * as pc from 'playcanvas';

import { startDecoder } from '../../assets';
import { entry, LOOKS } from '../../content';
import { figureTag } from '../../feel/view';
import { markAsFigure } from '../fire-mark';
import { createArcherBow } from './archer-bow';
import archer from './archer-url';
import { createArms, type Swapped, type Taken } from './arms';
import { shapesEntity } from './attach';
import brute from './brute-url';
import { castShadows } from './casting';
import { createShown, shownOf } from './clips';
import type { Figure } from './figures';
import { createGaits } from './gait';
import { addEyes, type Glowing } from './glow';
import { createHunterBow } from './hunter-bow';
import hunter from './hunter-url';
import type { Fight } from './index';
import orcWarrior from './orc-warrior-url';
import { paintedLook } from './painted-look';
import { clipsOf, createRig, type Winded } from './rig';
import rogue from './rogue-url';
import {
  createDirt,
  createPaints,
  type Dirt,
  ownMaterial,
  type Paints,
  wornMaterial,
} from './surfaces';
import { liftable, liftBy } from './lift';
import { createSling } from './sling';
import skirmisher from './skirmisher-url';
import warrior from './warrior-url';
import { breathOf } from './tired';

/** Served by the game itself. Of the models that are not here only sculpts are drawn. */
const FILES: Partial<Record<Look['model'], URL>> = {
  'rogue-hooded': new URL('../../../../../assets/characters/rogue-hooded.glb', import.meta.url),
  'goblin-skirmisher': new URL(skirmisher, import.meta.url),
};
/** The bodies of the classes, the archer and both orcs, in place of the model that a look names. */
const SCULPTS: ReadonlyMap<string, URL> = new Map([
  ['warrior', new URL(warrior, import.meta.url)],
  ['rogue', new URL(rogue, import.meta.url)],
  ['hunter', new URL(hunter, import.meta.url)],
  ['goblin-archer', new URL(archer, import.meta.url)],
  ['orc-warrior', new URL(orcWarrior, import.meta.url)],
  ['orc-brute', new URL(brute, import.meta.url)],
]);

/** How much of its colours each part of the player's own figure gives off. */
const GLOW = { body: 0.36, weapon: 0.3, shield: 0.3 } as const;
/** How much more it takes to look pale: the plates are darker than the steel of the weapons. */
const DARK = { body: 9, weapon: 2.5, shield: 2.5 } as const;

/** The parts of a glTF file that are changed before the engine builds it. */
interface Gltf {
  animations: { readonly name: string }[];
  readonly nodes: { readonly name?: string; mesh?: number; readonly skin?: number }[];
  readonly materials?: readonly {
    readonly pbrMetallicRoughness?: { readonly metallicRoughnessTexture?: unknown };
  }[];
}

/**
 * Whether a file has textures of its own to be drawn in. One that says nothing of its surfaces has
 * a palette, and takes the colours of the look.
 */
const bringsTextures = ({ materials = [] }: Gltf): boolean =>
  materials.some(({ pbrMetallicRoughness: of }) => of?.metallicRoughnessTexture !== undefined);

interface Model {
  readonly containers: ReadonlyMap<Look['model'], pc.ContainerResource>;
  readonly tracks: ReadonlyMap<string, pc.AnimTrack>;
  readonly paints: Paints;
  readonly dirt: Dirt;
  /** The materials of the files that bring textures, as the engine built them. */
  readonly brought: ReadonlySet<pc.Material | null>;
}

interface Built {
  readonly container: pc.ContainerResource;
  readonly brought: readonly pc.Material[];
}

type File = Look['model'];

/** A file as it was fetched. */
interface Fetched {
  readonly url: URL;
  readonly contents: ArrayBuffer;
  /** Whether it has textures of its own to be drawn in. */
  readonly brings: boolean;
}

type Fetcher = (url: URL) => Promise<Fetched>;

/** What a `.glb` says of itself: JSON, whose length stands at byte 12 and which begins at 20. */
function gltfOf(contents: ArrayBuffer): Gltf {
  const length = new DataView(contents).getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(new Uint8Array(contents, 20, length))) as Gltf;
}

/** Fetches each file once, however many figures take something from it. */
function createFetcher(): Fetcher {
  const files = new Map<string, Promise<Fetched>>();
  const load = async (url: URL): Promise<Fetched> => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url.pathname}: ${String(response.status)}`);
    const contents = await response.arrayBuffer();
    // The engine reads the header in a timer, where nobody could catch what it throws.
    if (new TextDecoder().decode(contents.slice(0, 4)) !== 'glTF' || contents.byteLength < 20) {
      throw new Error(`${url.pathname} is no model`);
    }
    return { url, contents, brings: bringsTextures(gltfOf(contents)) };
  };
  return (url) => {
    const found = files.get(url.href) ?? load(url);
    files.set(url.href, found);
    return found;
  };
}

/**
 * Lets the engine build what a look takes from one file: in the look's own colours, unless the file
 * brings textures, and only the clips and the gear that it uses. The files carry more.
 */
async function build(
  app: pc.AppBase,
  look: Look,
  file: File,
  { url, contents, brings }: Fetched,
  palette: pc.Asset,
): Promise<Built> {
  // The body and the clips come from the look's own model alone.
  const own = file === look.model;
  const clips = clipsOf(look);
  const held = [look.weapon, look.second, look.shield].filter(
    (item) => item?.model === file && item.shapes.length === 0,
  );
  const drawn = (node: Gltf['nodes'][number]): boolean =>
    own && node.skin !== undefined ? !look.without.includes(node.name ?? '') : shown.has(node.name);
  const shown = new Set([...(own ? look.gear : []), ...held.map((item) => item?.node)]);
  // The engine's hooks for a glTF file. Its types name only `crossOrigin`.
  const hooks = {
    crossOrigin: null,
    global: {
      preprocess: (gltf: Gltf) => {
        gltf.animations = gltf.animations.filter(({ name }) => own && clips.has(name));
        for (const node of gltf.nodes) {
          if (!drawn(node)) delete node.mesh;
        }
      },
    },
    image: {
      // Given nothing, the engine reads the image of the file.
      processAsync: (_image: unknown, done: (error: null, texture: pc.Asset | null) => void) => {
        done(null, brings ? null : palette);
      },
    },
  };
  // The engine keeps what it built by address, and each look has a file built its own way. Nothing
  // is asked for at this one: the contents are here.
  const address = new URL(url);
  address.searchParams.set('for', look.id);
  const source = { url: address.href, contents };
  const asset = new pc.Asset(`${file} of ${look.id}`, 'container', source, undefined, hooks);
  await new Promise<void>((resolve, reject) => {
    asset.once('load', () => {
      resolve();
    });
    asset.once('error', reject);
    app.assets.add(asset);
    app.assets.load(asset);
  });
  const container = asset.resource as pc.ContainerResource;
  const materials = brings ? container.materials : [];
  return { container, brought: materials.map(({ resource }) => resource as pc.Material) };
}

/** Loads what a look names, from its own model and from those that its hands take something from. */
async function loadModel(
  app: pc.AppBase,
  look: Look,
  fetched: Fetcher,
  dirt: Dirt,
): Promise<Model> {
  const paints = createPaints(app.graphicsDevice, look.id, look.palette);
  const palette = new pc.Asset(`palette of ${look.id}`, 'texture');
  palette.resource = paints.colour;
  const held = [look.weapon, look.second, look.shield].flatMap((item) => item?.model ?? []);
  const files = new Set([look.model, ...held]);
  const sculpt = SCULPTS.get(look.id);
  const built = new Map(
    await Promise.all(
      Array.from(files, async (file) => {
        const url = sculpt && file === look.model ? sculpt : FILES[file];
        if (!url) throw new Error(`The look of ${look.id} needs ${file}, which is not in assets/`);
        return [file, await build(app, look, file, await fetched(url), palette)] as const;
      }),
    ),
  );
  const tracks = built
    .get(look.model)
    ?.container.animations.map((each) => each.resource as pc.AnimTrack);
  const all = Array.from(built);
  return {
    containers: new Map(all.map(([file, { container }]) => [file, container])),
    brought: new Set(all.flatMap(([, { brought }]) => brought)),
    tracks: new Map(tracks?.map((track) => [track.name, track])),
    paints,
    dirt,
  };
}

/** Loads each look that the room needs. */
async function loadModels(
  app: pc.AppBase,
  looks: ReadonlySet<Look>,
): Promise<ReadonlyMap<Look, Model>> {
  try {
    await startDecoder();
    const fetched = createFetcher();
    const dirt = createDirt(app.graphicsDevice);
    return new Map(
      await Promise.all(
        Array.from(
          looks,
          async (look) => [look, await loadModel(app, look, fetched, dirt)] as const,
        ),
      ),
    );
  } catch (cause) {
    throw new Error('Mastema could not load its characters', { cause });
  }
}

/** Adds a figure to the scene. */
function addFigure(
  { app, duel, glow, casts, hands, fires }: Fight,
  look: Look,
  model: Model,
  id: number,
  own: boolean,
) {
  const root = new pc.Entity(look.id);
  root.tags.add(figureTag(id));
  // The size is on a holder: a model brings a scale of its own.
  const holder = new pc.Entity('holder');
  holder.setLocalScale(look.scale, look.scale, look.scale);
  root.addChild(holder);
  const instance = (file: File): pc.Entity => {
    const container = model.containers.get(file);
    if (!container) throw new Error(`The look of '${look.id}' did not load '${file}'`);
    return container.instantiateRenderEntity({ castShadows: false });
  };
  const body = instance(look.model);
  holder.addChild(body);
  app.root.addChild(root);

  for (const { bone, shapes } of look.attached) {
    const on = body.findByName(bone);
    if (!on) throw new Error(`The model of '${look.id}' has no bone '${bone}'`);
    on.addChild(shapesEntity(app.graphicsDevice, `shapes on ${bone}`, shapes, look.palette));
  }

  /** What each part gives off in a room of exposure 1. */
  const glows: {
    readonly material: pc.StandardMaterial;
    readonly glow: number;
    readonly skin: pc.Color | null;
  }[] = [];
  // The exposure of a room is for its lights: who glows is as faint in every room.
  const retune = (): void => {
    const { exposure } = app.scene;
    for (const { material, glow, skin } of glows) {
      // The engine takes `diffuse` from sRGB to linear, so a square root here roughly cancels the
      // exposure, before the painted colours wash out.
      if (skin) material.diffuse.copy(skin).mulScalar(1 / Math.sqrt(Math.max(1, exposure)));
      material.emissiveIntensity = glow / exposure;
      material.update();
      const part = glowing.find((each) => each.material === material);
      if (part) part.glow = glow / exposure;
    }
  };
  /** The `shield` of a look whose character has none is a weapon too: a second blade or a bow. */
  const isWeapon = (name: keyof typeof GLOW): boolean =>
    name === 'weapon' || (name === 'shield' && duel.sim.characters[id]?.stats.shield === false);
  const materials: pc.StandardMaterial[] = [];
  const glowing: Glowing[] = [];
  const lifted: pc.StandardMaterial[] = [];
  const paint = (name: keyof typeof GLOW, meshes: readonly pc.MeshInstance[], bright: number) => {
    if (meshes.length === 0) throw new Error(`The model of '${look.id}' has no ${name}`);
    // What the file has textures for, and what takes the colours of the look, as shapes always do.
    const parts = new Map<pc.StandardMaterial | null, pc.MeshInstance[]>();
    for (const mesh of meshes) {
      const from = model.brought.has(mesh.material) ? (mesh.material as pc.StandardMaterial) : null;
      parts.set(from, [...(parts.get(from) ?? []), mesh]);
    }
    for (const [from, those] of parts) {
      const material = from
        ? ownMaterial(from, bright)
        : wornMaterial(model.paints, model.dirt, bright);
      const colour = new pc.Color(1, 1, 1);
      // The colour that the file has, kept for a change of the room. A weapon keeps its glint.
      const skin = from && !isWeapon(name) ? material.diffuse.clone() : null;
      material.emissive = colour.clone();
      if (own) glowing.push({ name, material, colour, glow: GLOW[name], dark: DARK[name] });
      glows.push({ material, glow: own ? GLOW[name] : glow * bright, skin });
      liftable(app.graphicsDevice, material);
      markAsFigure(app.graphicsDevice, material);
      materials.push(material);
      lifted.push(material);
      for (const mesh of those) mesh.material = material;
    }
  };
  const meshesOf = (entity: pc.GraphNode | null): pc.MeshInstance[] =>
    entity instanceof pc.Entity
      ? entity.findComponents('render').flatMap((each) => each.meshInstances)
      : [];

  /** Takes a thing out of the hand of another model. All of them have the same bones. */
  const borrow = ({ model: file, node: name }: Held): pc.GraphNode | null => {
    const other = instance(file);
    const node = other.findByName(name);
    const hand = body.findByName(node?.parent?.name ?? '');
    if (node && hand) node.reparent(hand);
    other.destroy();
    return node;
  };

  const held: pc.MeshInstance[] = [];
  /** What is in the hand for some skills alone. */
  const taken: Taken[] = [];
  /** His own weapon and those that he may change to, where his look has more than his own. */
  const swapped: Swapped[] = [];
  /** Where the left hand's thing hangs while that hand is not free for it. */
  let sling: ((slung: boolean) => void) | undefined;
  const boneOf = (name: string): pc.GraphNode => {
    const bone = body.findByName(name);
    if (!bone) throw new Error(`The model of '${look.id}' has no bone '${name}'`);
    return bone;
  };
  for (const [name, item] of [
    ['weapon', look.weapon],
    ['weapon', look.second],
    ['shield', look.shield],
  ] as const) {
    if (!item) continue;
    const node = item.model === look.model ? body.findByName(item.node) : borrow(item);
    node?.setLocalScale(item.size, item.size, item.size);
    if (item.shapes.length > 0) {
      node?.addChild(shapesEntity(app.graphicsDevice, name, item.shapes, look.palette));
    }
    const meshes = meshesOf(node);
    paint(name, meshes, item.brightness);
    held.push(...meshes);
    // Who has no other weapon never puts his own away. What is not drawn casts no shadow either, for
    // the copy that casts it hangs on the part (casting.ts).
    if (node && name === 'weapon' && look.second?.wielded) {
      swapped.push({
        wielded: item.wielded,
        show: (shown) => {
          node.enabled = shown;
        },
      });
    }
    const back = name === 'shield' ? look.torch?.shield : null;
    if (back && node) sling = createSling(node, boneOf(back.bone), back);
    const { only } = item;
    if (only && node) {
      const sheathed =
        item === look.weapon && look.id === 'hunter' ? body.findByName('Hunter_Sheathed') : null;
      taken.push({
        only,
        stow: createSling(node, boneOf(only.stowed.bone), only.stowed, sheathed),
      });
    }
  }
  paint(
    'body',
    meshesOf(body).filter((mesh) => !held.includes(mesh)),
    1,
  );
  // Who carries one now. He may let it go, or take one up; and nobody burns from the start.
  const carries = duel.sim.lights.some((light) => inHandOf(light) === id);
  const carry = casts ? castShadows(meshesOf(body), carries) : undefined;
  fires.give(id, root, duel.sim.characters[id]?.stats.height ?? 1, body);
  const holdTorch = look.torch ? hands.give(id, body, look.torch) : undefined;
  retune();
  /** The points of what a node of a file is drawn from, as they lie from that node. */
  const pointsOf = (node: pc.GraphNode): number[] => {
    const back = node.getWorldTransform().clone().invert();
    const at = new pc.Vec3();
    return meshesOf(node).flatMap(({ mesh, node: part }) => {
      const positions: number[] = [];
      mesh?.getPositions(positions);
      // A mesh may hang on a child of the node, which places it its own way.
      const placed = new pc.Mat4().mul2(back, part.getWorldTransform());
      for (let i = 0; i < positions.length; i += 3) {
        placed.transformPoint(at.fromArray(positions, i), at).toArray(positions, i);
      }
      return positions;
    });
  };
  const rig = createRig(body, look, model.tracks, pointsOf);
  const head = body.findByName('head');
  const eyes =
    look.eyes && head
      ? addEyes(
          head,
          { x: look.eyes.apart / 2, y: look.eyes.up, z: look.eyes.ahead },
          look.eyes.size,
          look.eyes.colour,
        )
      : null;
  if (eyes) materials.push(eyes.material);
  const lift = (level: number): void => {
    liftBy(lifted, level);
  };
  // After the shadows, so that the copies hang on what is put away too.
  const arm = createArms(taken, sling, swapped);
  const painted = SCULPTS.has(look.id);
  const bow =
    painted && look.id === 'hunter'
      ? createHunterBow(body, look)
      : painted && look.id === 'goblin-archer'
        ? createArcherBow(body, look)
        : undefined;
  return { root, rig, holdTorch, arm, bow, carry, materials, glowing, eyes, lift, retune };
}

/** Loads the models and builds a figure for each character of the fight. */
export async function buildModels(fight: Fight): Promise<Figure[]> {
  const { app, duel, view } = fight;
  // Those of one kind share one look, and so its model.
  const byKind = new Map<string, Look>();
  const looks = duel.sim.characters.map(({ stats: { id } }) => {
    const found = byKind.get(id);
    if (found) return found;
    const look = paintedLook(entry(LOOKS, id), SCULPTS.has(id));
    byKind.set(id, look);
    return look;
  });
  if (looks.length === 0) return [];
  const models = await loadModels(app, new Set(looks));
  const gaitOf = fight.gaitOf ?? createGaits(duel, looks, view.live);
  const winded: Winded = { spent: 0, breath: 0, guard: false };
  return duel.sim.characters.map(({ id }) => {
    const look = looks[id];
    const model = look && models.get(look);
    if (!model) throw new Error(`Character ${String(id)} has no model`);
    const shown = createShown();
    const { rig, bow, arm, ...figure } = addFigure(fight, look, model, id, id === view.player);
    return {
      ...figure,
      arm: bow
        ? (doing) => {
            arm(doing);
            bow(doing.skill, shown.time);
          }
        : arm,
      hold: (doing, _stance, part, start) => {
        const gait = gaitOf(id, part);
        winded.spent = doing.spent;
        winded.breath = breathOf(doing.tick, part);
        winded.guard = doing.kind === 'guard';
        rig.pose(shownOf(look, doing, gait, shown), gait, doing.sneaking, start, winded);
      },
    };
  });
}
