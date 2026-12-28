// The characters drawn with models. The picture follows the simulation: nothing about a character is
// decided here. docs/design/look.md says what the models are and what each look may change.
import type { Held, Look } from '@mastema/contracts';
import * as pc from 'playcanvas';

import { startDecoder } from '../../assets';
import { entry, LOOKS } from '../../content';
import { figureTag } from '../../feel/view';
import { createArms, type Taken } from './arms';
import { shapesEntity } from './attach';
import { castShadows } from './casting';
import { createShown, shownOf } from './clips';
import type { Figure } from './figures';
import { createGaits } from './gait';
import { addEyes, type Glowing } from './glow';
import type { Fight } from './index';
import { clipsOf, createRig } from './rig';
import { createDirt, createPaints, type Dirt, type Paints, wornMaterial } from './surfaces';
import { liftable, liftBy } from './lift';
import { createSling } from './sling';

/** Served by the game itself. */
const FILES: Record<Look['model'], URL> = {
  knight: new URL('../../../../../assets/characters/knight.glb', import.meta.url),
  'rogue-hooded': new URL('../../../../../assets/characters/rogue-hooded.glb', import.meta.url),
  barbarian: new URL('../../../../../assets/characters/barbarian.glb', import.meta.url),
};

/** How much of its colours each part of the player's own figure gives off. */
const GLOW = { body: 0.36, weapon: 0.3, shield: 0.3 } as const;
/** How much more it takes to look pale: the plates are darker than the steel of the weapons. */
const DARK = { body: 9, weapon: 2.5, shield: 2.5 } as const;

/** The parts of a glTF file that are changed before the engine builds it. */
interface Gltf {
  animations: { readonly name: string }[];
  readonly nodes: { readonly name?: string; mesh?: number; readonly skin?: number }[];
}

interface Model {
  readonly containers: ReadonlyMap<Look['model'], pc.ContainerResource>;
  readonly tracks: ReadonlyMap<string, pc.AnimTrack>;
  readonly paints: Paints;
  readonly dirt: Dirt;
}

type File = Look['model'];
type Bytes = (file: File) => Promise<ArrayBuffer>;

/** Fetches each file once, however many figures take something from it. */
function createFetcher(): Bytes {
  const files = new Map<File, Promise<ArrayBuffer>>();
  const load = async (file: File): Promise<ArrayBuffer> => {
    const response = await fetch(FILES[file]);
    if (!response.ok) throw new Error(`${file}.glb: ${String(response.status)}`);
    const contents = await response.arrayBuffer();
    // The engine reads the header in a timer, where nobody could catch what it throws.
    if (new TextDecoder().decode(contents.slice(0, 4)) !== 'glTF' || contents.byteLength < 12) {
      throw new Error(`${file}.glb is no model`);
    }
    return contents;
  };
  return (file) => {
    const found = files.get(file) ?? load(file);
    files.set(file, found);
    return found;
  };
}

/**
 * Lets the engine build what a look takes from one file: in the look's own colours, and only the
 * clips and the gear that it uses. The files carry far more.
 */
async function build(
  app: pc.AppBase,
  look: Look,
  file: File,
  contents: ArrayBuffer,
  palette: pc.Asset,
): Promise<pc.ContainerResource> {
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
      processAsync: (_image: unknown, done: (error: null, texture: pc.Asset) => void) => {
        done(null, palette);
      },
    },
  };
  // The engine keeps what it built by address, and each look has a file built its own way. Nothing
  // is asked for at this one: the contents are here.
  const source = { url: `${FILES[file].href}?for=${look.id}`, contents };
  const asset = new pc.Asset(`${file} of ${look.id}`, 'container', source, undefined, hooks);
  await new Promise<void>((resolve, reject) => {
    asset.once('load', () => {
      resolve();
    });
    asset.once('error', reject);
    app.assets.add(asset);
    app.assets.load(asset);
  });
  return asset.resource as pc.ContainerResource;
}

/** Loads what a look names, from its own model and from those that its hands take something from. */
async function loadModel(app: pc.AppBase, look: Look, bytes: Bytes, dirt: Dirt): Promise<Model> {
  const paints = createPaints(app.graphicsDevice, look.id, look.palette);
  const palette = new pc.Asset(`palette of ${look.id}`, 'texture');
  palette.resource = paints.colour;
  const held = [look.weapon, look.second, look.shield].flatMap((item) => item?.model ?? []);
  const files = new Set([look.model, ...held]);
  const containers = new Map(
    await Promise.all(
      Array.from(files, async (file) => {
        return [file, await build(app, look, file, await bytes(file), palette)] as const;
      }),
    ),
  );
  const tracks = containers
    .get(look.model)
    ?.animations.map((each) => each.resource as pc.AnimTrack);
  return {
    containers,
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
    const bytes = createFetcher();
    const dirt = createDirt(app.graphicsDevice);
    return new Map(
      await Promise.all(
        Array.from(looks, async (look) => [look, await loadModel(app, look, bytes, dirt)] as const),
      ),
    );
  } catch (cause) {
    throw new Error('Mastema could not load its characters', { cause });
  }
}

/** Adds a figure to the scene. */
function addFigure(
  { app, duel, glow, casts, hands }: Fight,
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
  const glows: { readonly material: pc.StandardMaterial; readonly glow: number }[] = [];
  // The exposure of a room is for its lights: who glows is as faint in every room.
  const retune = (): void => {
    const { exposure } = app.scene;
    for (const { material, glow } of glows) {
      material.emissiveIntensity = glow / exposure;
      material.update();
      const part = glowing.find((each) => each.material === material);
      if (part) part.glow = glow / exposure;
    }
  };
  const materials: pc.StandardMaterial[] = [];
  const glowing: Glowing[] = [];
  const lifted: pc.StandardMaterial[] = [];
  const paint = (name: keyof typeof GLOW, meshes: readonly pc.MeshInstance[], bright: number) => {
    if (meshes.length === 0) throw new Error(`The model of '${look.id}' has no ${name}`);
    const material = wornMaterial(model.paints, model.dirt, bright);
    const colour = new pc.Color(1, 1, 1);
    material.emissive = colour.clone();
    if (own) glowing.push({ name, material, colour, glow: GLOW[name], dark: DARK[name] });
    glows.push({ material, glow: own ? GLOW[name] : glow * bright });
    liftable(app.graphicsDevice, material);
    materials.push(material);
    lifted.push(material);
    for (const mesh of meshes) mesh.material = material;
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
    const back = name === 'shield' ? look.torch?.shield : null;
    if (back && node) sling = createSling(node, boneOf(back.bone), back);
    const { only } = item;
    if (only && node) {
      taken.push({ only, stow: createSling(node, boneOf(only.stowed.bone), only.stowed) });
    }
  }
  paint(
    'body',
    meshesOf(body).filter((mesh) => !held.includes(mesh)),
    1,
  );
  // Who carries one now. He may let it go, or take one up.
  const carries = duel.sim.lights.some(({ carriedBy }) => carriedBy === id);
  const carry = casts ? castShadows(meshesOf(body), carries) : undefined;
  const holdTorch = look.torch ? hands.give(id, body, look.torch) : undefined;
  retune();
  const rig = createRig(body, look, model.tracks);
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
  const arm = createArms(taken, sling);
  return { root, rig, holdTorch, arm, carry, materials, glowing, eyes, lift, retune };
}

/** Loads the models and builds a figure for each character of the fight. */
export async function buildModels(fight: Fight): Promise<Figure[]> {
  const { app, duel, view } = fight;
  // Those of one kind share one look, and so its model.
  const looks = duel.sim.characters.map(({ stats }) => entry(LOOKS, stats.id));
  if (looks.length === 0) return [];
  const models = await loadModels(app, new Set(looks));
  const gaitOf = createGaits(duel, looks, view.live);
  const shown = createShown();
  return duel.sim.characters.map(({ id }) => {
    const look = looks[id];
    const model = look && models.get(look);
    if (!model) throw new Error(`Character ${String(id)} has no model`);
    const { rig, ...figure } = addFigure(fight, look, model, id, id === view.player);
    return {
      ...figure,
      hold: (doing, _stance, part, start) => {
        const gait = gaitOf(id, part);
        rig.pose(shownOf(look, doing, gait, shown), gait, doing.sneaking, start);
      },
    };
  });
}
