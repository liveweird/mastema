// Draws the parts of the pieces that repeat with one call for each mesh and material in one area or
// square of the floor, as instances. A thing fades by itself, so only a part that is drawn whole is
// among them: one that is drawn in part is drawn by itself, and so is every part while the switch
// `instanced` is off.
import type { RoomArea } from '@mastema/contracts';
import * as pc from 'playcanvas';

import type { Surface } from '../render/materials';
import { createPlaceName } from './grouping';

/** What a part that a group may draw is told. */
export interface Instance {
  /** Takes whether the part is drawn whole. Gives whether its group draws it, so that it must not. */
  readonly draws: (whole: boolean) => boolean;
}

/** A part of a piece that stands still for as long as the room does. */
export interface Repeatable {
  readonly mesh: pc.MeshInstance;
  readonly surface: Surface;
  /** Set on a part that has others like it: what `fadeParts` tells of its share. */
  instance?: Instance;
}

export interface Instances {
  /** Writes anew the groups that a part has joined or left. Call it before a frame is drawn. */
  readonly follow: () => void;
  /** The switch `instanced`. */
  readonly set: (on: boolean) => void;
}

interface Member {
  readonly own: pc.MeshInstance;
  whole: boolean;
}

interface Group {
  readonly members: readonly Member[];
  readonly drawn: pc.MeshInstance;
  readonly buffer: pc.VertexBuffer;
  /** What the buffer holds: the world transform of each that is whole, in the order of the room. */
  readonly matrices: Float32Array;
  readonly bounds: pc.BoundingBox;
  changed: boolean;
}

/** The numbers of a transform. */
const MATRIX = 16;

function meshOf({ mesh }: Repeatable): pc.Mesh {
  if (!mesh.mesh) throw new Error('A part of a piece has no mesh');
  return mesh.mesh;
}

/** A group of these parts, which draws them all, hung under `under`. */
function createGroup(
  device: pc.GraphicsDevice,
  under: pc.Entity,
  [first, ...rest]: readonly [Repeatable, ...Repeatable[]],
): Group {
  const parts = [first, ...rest];
  const mesh = meshOf(first);
  const matrices = new Float32Array(parts.length * MATRIX);
  const format = pc.VertexFormat.getDefaultInstancingFormat(device);
  const buffer = new pc.VertexBuffer(device, format, parts.length, {
    usage: pc.BUFFER_DYNAMIC,
    data: matrices.buffer,
  });
  const drawn = new pc.MeshInstance(mesh, first.surface.whole);
  // The engine leaves it out by the box that it is given.
  drawn.setInstancing(buffer, true);
  const entity = new pc.Entity('instances');
  entity.addComponent('render', { meshInstances: [drawn], castShadows: false });
  under.addChild(entity);
  const members = parts.map(({ mesh: own }) => ({ own, whole: true }));
  return { members, drawn, buffer, matrices, bounds: new pc.BoundingBox(), changed: true };
}

/** Puts the whole ones of a group into its buffer, and about them its box. It allocates nothing. */
function write({ members, drawn, buffer, matrices, bounds }: Group): void {
  let count = 0;
  for (let i = 0; i < members.length; i++) {
    const member = members[i];
    if (!member?.whole) continue;
    const { own } = member;
    // The same numbers that the part itself is drawn at, or the picture moves by a bit.
    matrices.set(own.node.getWorldTransform().data, count * MATRIX);
    if (count === 0) bounds.copy(own.aabb);
    else bounds.add(own.aabb);
    count++;
  }
  drawn.instancingCount = count;
  if (count === 0) return;
  buffer.unlock();
  drawn.setCustomAabb(bounds);
}

/**
 * Makes a group of the parts of one mesh and whole material in one area or square, wherever there are
 * several, and gives each of them its `instance`. All of them are drawn whole until told otherwise.
 */
export function createInstances(
  app: pc.AppBase,
  parts: readonly Repeatable[],
  areas: readonly RoomArea[],
): Instances {
  const placeOf = createPlaceName(areas);
  const alike = new Map<string, [Repeatable, ...Repeatable[]]>();
  for (const part of parts) {
    const { id } = meshOf(part);
    const place = placeOf(part.mesh.aabb.center);
    const key = `${String(id)} ${String(part.surface.whole.id)} ${place}`;
    const others = alike.get(key);
    if (others) others.push(part);
    else alike.set(key, [part]);
  }

  const under = new pc.Entity('instances');
  app.root.addChild(under);
  let on = true;
  /** Which of the two draws the whole ones of a group. */
  const show = ({ members, drawn }: Group): void => {
    for (let i = 0; i < members.length; i++) {
      const member = members[i];
      if (member?.whole) member.own.visible = !on;
    }
    drawn.visible = on && drawn.instancingCount > 0;
  };

  const groups = [...alike.values()]
    .filter((like) => like.length > 1)
    .map((like) => {
      const group = createGroup(app.graphicsDevice, under, like);
      for (const [i, member] of group.members.entries()) {
        const part = like[i];
        if (!part) continue;
        part.instance = {
          draws: (whole) => {
            if (member.whole !== whole) {
              member.whole = whole;
              group.changed = true;
            }
            return whole && on;
          },
        };
      }
      return group;
    });

  const follow = (): void => {
    for (let i = 0; i < groups.length; i++) {
      const group = groups[i];
      if (!group?.changed) continue;
      group.changed = false;
      write(group);
      show(group);
    }
  };
  follow();

  return {
    follow,
    set: (next) => {
      on = next;
      for (const group of groups) show(group);
    },
  };
}
