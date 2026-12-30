// Draws the pieces of a room with their models. No model casts a shadow: the proxies of its boxes do.
import type { Room, RoomPiece } from '@mastema/contracts';
import * as pc from 'playcanvas';

import type { Assets } from '../assets';
import { entry, MATERIALS, PIECES } from '../content';
import { loadSurface, type Surface } from '../render/materials';
import type { Fadeable } from '../render/wall-fade';
import { boxesOf } from '../world/pieces';
import { drawnBounds } from './bounds';
import type { Instance, Repeatable } from './instances';

/** A piece as it stands in the room. */
export interface DrawnPiece {
  readonly standing: RoomPiece;
  /** Where it stands: what is drawn of it hangs from this. */
  readonly place: pc.Entity;
  /** How much of it is drawn, from 0 (nothing) to 1 (all). */
  readonly setOpacity: (share: number) => void;
  /** What is drawn of it, part by part. */
  readonly parts: readonly Repeatable[];
}

/** How the id of a piece begins that hangs on stone: it goes with what holds it (render/cut.ts). */
const HANGS = 'cobweb-';

/**
 * Each piece as a thing that can be drawn in part, with the boxes that it stands for, or with what
 * is drawn of it where it has none. One that content says so of may fade for hiding somebody.
 */
export function thingsOfPieces(
  room: Room,
  pieces: readonly Pick<DrawnPiece, 'standing' | 'place' | 'setOpacity'>[],
): Fadeable[] {
  return pieces.map(({ standing, place, setOpacity }) => {
    const boxes = boxesOf({ ...room, boxes: [], pieces: [standing] }, PIECES);
    return {
      boxes: boxes.length > 0 ? boxes : [drawnBounds(place)],
      mayHide: entry(PIECES, standing.piece).fades,
      hung: standing.piece.startsWith(HANGS),
      setOpacity,
    };
  });
}

/** The materials that a model names. */
const materialsOf = ({ materials }: pc.ContainerResource): string[] =>
  materials.map((asset) => (asset.resource as pc.Material).name);

/** Puts the parent of a model where the piece stands: the model's own node has a scale and an offset. */
export function placeAt(parent: pc.GraphNode, { position, turn }: RoomPiece): void {
  parent.setLocalPosition(position.x, position.y, position.z);
  // The engine counts the other way round.
  parent.setLocalEulerAngles(0, -turn, 0);
}

/** A part of a drawn piece, with the material that it is drawn with now. */
export interface Part {
  readonly mesh: Pick<pc.MeshInstance, 'material' | 'setParameter' | 'visible' | 'castShadows'>;
  readonly surface: Surface;
  /** Set on a part that a group can draw with others like it (instances.ts). */
  readonly instance?: Instance;
}

/** The switch `skipped`, asked each time a share is drawn. */
export type Skipping = () => boolean;

/**
 * Draws a share of the parts, from 0 (nothing) to 1 (all). While `skipping`, a part of which nothing
 * is drawn and which casts no shadow is left out of the frame. One that casts is drawn still, with
 * none of its pixels: the engine takes its shadow from what is drawn. A part that its group draws is
 * left out as well.
 */
export function fadeParts(parts: readonly Part[], share: number, skipping: boolean): void {
  for (const { mesh, surface, instance } of parts) {
    const material = share < 1 ? surface.dithered : surface.whole;
    // Even the same one makes the engine look for its shaders again.
    if (mesh.material !== material) mesh.material = material;
    mesh.setParameter('material_opacity', share);
    const grouped = instance?.draws(share === 1) === true;
    mesh.visible = !grouped && (share > 0 || mesh.castShadows || !skipping);
  }
}

function addPiece(
  app: pc.AppBase,
  standing: RoomPiece,
  model: pc.ContainerResource,
  surfaces: ReadonlyMap<string, Surface>,
  skipping: Skipping,
): DrawnPiece {
  const place = new pc.Entity(standing.piece);
  placeAt(place, standing);
  const body = model.instantiateRenderEntity({ castShadows: false });
  place.addChild(body);
  app.root.addChild(place);

  const parts: Repeatable[] = body
    .findComponents('render')
    .flatMap(({ meshInstances }) => meshInstances)
    .map((mesh) => {
      const surface = surfaces.get(mesh.material?.name ?? '');
      if (!surface)
        throw new Error(`The model of '${standing.piece}' has a part without a material`);
      mesh.material = surface.whole;
      return { mesh, surface };
    });
  return {
    standing,
    place,
    setOpacity: (share) => {
      fadeParts(parts, share, skipping());
    },
    parts,
  };
}

/** Loads what the pieces of the room are drawn with, and draws them, in the order of the room. */
export async function buildPieces(
  app: pc.AppBase,
  assets: Assets,
  { pieces }: Pick<Room, 'pieces'>,
  skipping: Skipping,
): Promise<DrawnPiece[]> {
  const models = new Map(
    await Promise.all(
      [...new Set(pieces.map(({ piece }) => piece))].map(
        async (id) => [id, await assets.model(entry(PIECES, id).model)] as const,
      ),
    ),
  );
  const names = new Set([...models.values()].flatMap(materialsOf));
  const surfaces = new Map(
    await Promise.all(
      [...names].map(async (id) => [id, await loadSurface(assets, entry(MATERIALS, id))] as const),
    ),
  );
  return pieces.map((standing) => {
    const model = models.get(standing.piece);
    if (!model) throw new Error(`The piece '${standing.piece}' was not loaded`);
    return addPiece(app, standing, model, surfaces, skipping);
  });
}
