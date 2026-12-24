// The lights of a room and what is drawn at each. They follow the simulated lights.
import type { Room, RoomBox } from '@mastema/contracts';
import type { SimLight } from '@mastema/sim';
import * as pc from 'playcanvas';

import type { Duel, Place } from '../duel';
import {
  copyLight,
  type DrawnLight,
  engineType,
  flameStretch,
  shareOfPlain,
} from '../render/lights';
import { glowMaterial } from '../render/glow';
import { plainMaterial } from '../render/materials';
import { type LightPiece, lookOf, type Stuff } from './light-looks';
import { LIT_LAYERS } from './shadow-proxies';

type Materials = Readonly<Record<Stuff, pc.StandardMaterial>>;

function createMaterials(): Materials {
  return {
    iron: plainMaterial(new pc.Color(0.16, 0.14, 0.13), 0.7, 0.4),
    wood: plainMaterial(new pc.Color(0.3, 0.18, 0.09), 0, 0.2),
    rag: plainMaterial(new pc.Color(0.22, 0.13, 0.07), 0, 0.1),
    charred: plainMaterial(new pc.Color(0.13, 0.09, 0.07), 0, 0.15),
    stone: plainMaterial(new pc.Color(0.5, 0.48, 0.47), 0, 0.2),
    stalk: plainMaterial(new pc.Color(0.5, 0.52, 0.42), 0, 0.2),
  };
}

/** Adds a shape that is only drawn, so it casts no shadow. */
function addShape(
  parent: pc.Entity,
  type: LightPiece['shape'],
  material: pc.Material,
): { readonly entity: pc.Entity; readonly mesh: pc.MeshInstance } {
  const entity = new pc.Entity();
  entity.addComponent('render', { type, material, castShadows: false });
  parent.addChild(entity);
  const mesh = entity.render?.meshInstances[0];
  if (!mesh) throw new Error(`The engine made no ${type}`);
  return { entity, mesh };
}

/** Draws the pieces, and returns a function that dims those that glow with their light. */
function addPieces(
  parent: pc.Entity,
  pieces: readonly LightPiece[],
  colour: pc.Color,
  materials: Materials,
): (share: number) => void {
  const glowing: { readonly mesh: pc.MeshInstance; readonly glow: number }[] = [];
  for (const { shape, stuff, at, size, turn, glow } of pieces) {
    const material = glow > 0 ? glowMaterial(colour, glow) : materials[stuff];
    const { entity, mesh } = addShape(parent, shape, material);
    entity.setLocalPosition(at.x, at.y, at.z);
    entity.setLocalEulerAngles(turn.x, turn.y, turn.z);
    entity.setLocalScale(size.x, size.y, size.z);
    if (glow > 0) glowing.push({ mesh, glow });
  }
  return (share) => {
    for (const { mesh, glow } of glowing) {
      mesh.setParameter('material_emissiveIntensity', glow * share);
    }
  };
}

/** A light and what is drawn at it. Returns a function that brings both up to the simulation. */
function addLight(
  app: pc.AppBase,
  light: SimLight,
  { yaw, pieces, tongues }: ReturnType<typeof lookOf>,
  materials: Materials,
): (now: SimLight, at: Place) => void {
  const place = new pc.Entity();
  place.addComponent('light', {
    type: engineType(light),
    layers: LIT_LAYERS,
    shadowBias: 0.2,
    normalOffsetBias: 0.05,
  });
  const component = place.light;
  if (!component) throw new Error('The light component was not created');
  const drawn: DrawnLight = { place, light: component };

  const colour = new pc.Color(...light.source.colour);
  const body = new pc.Entity();
  body.setLocalEulerAngles(0, yaw, 0);
  place.addChild(body);
  const glow = addPieces(body, pieces, colour, materials);
  const flames = tongues.map((tongue) => ({
    ...addShape(body, 'cone', glowMaterial(colour, tongue.glow)),
    tongue,
  }));
  app.root.addChild(place);

  return (now, at) => {
    copyLight(now, at, drawn);
    glow(shareOfPlain(now));
    const stretch = flameStretch(now);
    for (const { entity, tongue } of flames) {
      entity.enabled = now.brightness > 0;
      const height = tongue.height * stretch;
      entity.setLocalScale(tongue.width, height, tongue.width);
      // The foot of the flame stays on what burns.
      entity.setLocalPosition(tongue.at.x, tongue.at.y + (height - tongue.height) / 2, tongue.at.z);
    }
  };
}

/**
 * Builds the lights of the room, whose solid boxes are `boxes`. Returns a function that brings them
 * up to the simulated ones, `part` of the way through the last tick. It runs every frame and
 * allocates nothing.
 */
export function buildLights(
  app: pc.AppBase,
  room: Room,
  boxes: readonly RoomBox[],
  duel: Duel,
): (part: number) => void {
  const materials = createMaterials();
  // The simulated lights are those of the room, in its order.
  const followers = room.lights.map((light, index) => {
    const simulated = duel.sim.lights[index];
    if (!simulated) throw new Error(`The simulation has no light ${String(index)}`);
    return addLight(app, simulated, lookOf(light, simulated.source, boxes), materials);
  });
  const at: Place = { x: 0, y: 0, z: 0 };
  return (part) => {
    // Read each time, for a restart brings new lights.
    const { lights } = duel.sim;
    for (let index = 0; index < followers.length; index++) {
      const light = lights[index];
      if (light) followers[index]?.(light, duel.lightBetween(index, part, at));
    }
  };
}
