// The lights of a room and what is drawn at each. They follow the simulated lights.
import type { Atmosphere, Room, RoomBox } from '@mastema/contracts';
import {
  type Box,
  burnableOf,
  type BurnableState,
  doorOf,
  type DoorState,
  flaskOf,
  type FlaskState,
  inHandOf,
  type Sim,
  type SimLight,
  TICKS_PER_SECOND,
} from '@mastema/sim';
import * as pc from 'playcanvas';

import { entry, FEEL } from '../content';
import type { Switch } from '../debug/picture';
import { type Duel, playerOf, type Place } from '../duel';
import { type Thrown, thrownOf } from '../flight';
import type { Buildable } from '../render/built';
import type { Loose } from '../render/loose';
import { cameraPlace } from '../render/camera';
import type { ArrowFire } from '../render/arrow-fire';
import type { BodyFires } from '../render/characters/body-fire';
import { markAsCoal } from '../render/fire-mark';
import { createFlameView, type FlameView } from '../render/flame-view';
import {
  copyLight,
  type DrawnLight,
  engineType,
  flameStretch,
  shareOfPlain,
} from '../render/lights';
import type { Hands } from '../render/characters/torch';
import { glowMaterial } from '../render/glow';
import { dithered, plainMaterial, type Surface } from '../render/materials';
import { createShadowBudget } from '../render/shadow-budget';
import { addEmbers, createSpeckView, type SpeckView } from '../render/speck-view';
import { dustAt, type DustSpace, type SpeckShown } from '../render/specks';
import type { Fadeable } from '../render/wall-fade';
import type { Blaze } from './blaze';
import type { BurnableView } from './burnables';
import { drawnBounds } from './bounds';
import { capGeometry } from './cap';
import { type Rise, TORCH_LIES } from './drawn-stone';
import {
  type LightLook,
  type LightPiece,
  lookOf,
  LYING,
  PLAIN,
  SPARE_FIRE,
  SPARE_FLAME,
  type Stuff,
} from './light-looks';
import { createFlintSparks } from './flint-sparks';
import { fadeParts, type Skipping } from './pieces';
import { CARRIED_LAYERS, LIT_LAYERS } from './shadow-proxies';
import { createFlamePose, type FlamePose, flamePoseOf, tongueAt, tumbled } from './torch-pose';

type Materials = Readonly<Record<Stuff, pc.StandardMaterial>>;

/** A shape at a light: what it is made of while it burns, and while its light is out. */
interface Shape {
  readonly mesh: pc.MeshInstance;
  readonly glow: number;
  readonly burning: Surface;
  readonly dead: Surface;
  /** The one of the two that it wears now. */
  surface: Surface;
}

/** A material with its twin that is drawn in part, made once for all that wear it. */
type Surfaces = (whole: pc.StandardMaterial) => Surface;

function createSurfaces(): Surfaces {
  const made = new Map<pc.StandardMaterial, Surface>();
  return (whole) => {
    const found = made.get(whole);
    if (found) return found;
    const surface = { whole, dithered: dithered(whole) };
    made.set(whole, surface);
    return surface;
  };
}

function createMaterials(): Materials {
  return {
    iron: plainMaterial(new pc.Color(0.16, 0.14, 0.13), 0.7, 0.4),
    wood: plainMaterial(new pc.Color(0.3, 0.18, 0.09), 0, 0.2),
    rag: plainMaterial(new pc.Color(0.22, 0.13, 0.07), 0, 0.1),
    charred: plainMaterial(new pc.Color(0.13, 0.09, 0.07), 0, 0.15),
    coal: plainMaterial(new pc.Color(0.05, 0.04, 0.04), 0, 0.2),
    ash: plainMaterial(new pc.Color(0.27, 0.26, 0.25), 0, 0.05),
    // As dark as the stones of a wall, which have a texture.
    slate: plainMaterial(new pc.Color(0.14, 0.133, 0.13), 0, 0.15),
    stone: plainMaterial(new pc.Color(0.5, 0.48, 0.47), 0, 0.2),
    stalk: plainMaterial(new pc.Color(0.5, 0.52, 0.42), 0, 0.2),
    cap: plainMaterial(new pc.Color(0.3, 0.38, 0.34), 0, 0.45),
  };
}

function createCapMesh(device: pc.GraphicsDevice): pc.Mesh {
  const { positions, normals, glows, indices } = capGeometry();
  const mesh = new pc.Mesh(device);
  mesh.setPositions(positions);
  mesh.setNormals(normals);
  mesh.setColors32(
    new Uint8Array(
      glows.flatMap((glow) => {
        const bits = Math.round(glow * 255);
        return [bits, bits, bits, 255];
      }),
    ),
  );
  mesh.setIndices(indices);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  return mesh;
}

/** The surface of a cap: lit as any other, and it glows where its mesh says so. */
function capMaterial(body: pc.StandardMaterial, colour: pc.Color): pc.StandardMaterial {
  const material = body.clone();
  material.emissive = colour;
  material.emissiveVertexColor = true;
  material.update();
  return material;
}

/** What burns without a flame glows in a deeper colour than its light, as an ember does. */
const emberColour = ({ r, g, b }: pc.Color): pc.Color => new pc.Color(r, g * 0.6, b * 0.05);

/** The surface of what burns: lit as any other, with a glow from inside. */
function emberMaterial(
  device: pc.GraphicsDevice,
  body: pc.StandardMaterial,
  colour: pc.Color,
): pc.StandardMaterial {
  const material = body.clone();
  material.emissive = emberColour(colour);
  markAsCoal(device, material);
  material.update();
  return material;
}

/** Adds a shape that is only drawn, so it casts no shadow. */
function addShape(
  parent: pc.Entity,
  shape: LightPiece['shape'],
  material: pc.Material,
  cap: pc.Mesh,
): { readonly entity: pc.Entity; readonly mesh: pc.MeshInstance } {
  const entity = new pc.Entity();
  entity.addComponent(
    'render',
    shape === 'cap'
      ? { meshInstances: [new pc.MeshInstance(cap, material)], castShadows: false }
      : { type: shape, material, castShadows: false },
  );
  parent.addChild(entity);
  const mesh = entity.render?.meshInstances[0];
  if (!mesh) throw new Error(`The engine made no ${shape}`);
  return { entity, mesh };
}

/** The shapes of a light as they are drawn. */
interface Shapes {
  /**
   * Dims those that glow with their light, and turns what burns to what is left of it when the
   * light is out.
   */
  readonly glow: (share: number, lit: boolean) => void;
  /** Draws so much of them all, from 0 (nothing) to 1 (all). */
  readonly fade: (opacity: number) => void;
}

/** Draws the pieces of a look under `parent`. */
function addPieces(
  parent: pc.Entity,
  pieces: readonly LightPiece[],
  colour: pc.Color,
  materials: Materials,
  cap: pc.Mesh,
  surfaces: Surfaces,
  skipping: Skipping,
): Shapes {
  const all: Shape[] = [];
  const glowing: Shape[] = [];
  for (const { shape, stuff, out = stuff, at, size, turn, glow } of pieces) {
    let burning = materials[stuff];
    if (glow > 0) {
      if (shape === 'cap') burning = capMaterial(materials[stuff], colour);
      else
        burning =
          out === stuff
            ? glowMaterial(colour, glow)
            : emberMaterial(cap.device, materials[stuff], colour);
    }
    const { entity, mesh } = addShape(parent, shape, burning, cap);
    entity.setLocalPosition(at.x, at.y, at.z);
    entity.setLocalEulerAngles(turn.x, turn.y, turn.z);
    entity.setLocalScale(size.x, size.y, size.z);
    const surface = surfaces(burning);
    const one = { mesh, glow, burning: surface, dead: surfaces(materials[out]), surface };
    all.push(one);
    if (glow > 0 || out !== stuff) glowing.push(one);
  }
  let opacity = 1;
  return {
    glow: (share, lit) => {
      for (let i = 0; i < glowing.length; i++) {
        const piece = glowing[i];
        if (!piece) continue;
        piece.surface = lit ? piece.burning : piece.dead;
        const material = opacity < 1 ? piece.surface.dithered : piece.surface.whole;
        // Even the same one makes the engine look for its shaders again.
        if (piece.mesh.material !== material) piece.mesh.material = material;
        if (lit && piece.glow > 0) {
          piece.mesh.setParameter('material_emissiveIntensity', piece.glow * share);
        }
      }
    },
    fade: (next) => {
      opacity = next;
      fadeParts(all, next, skipping());
    },
  };
}

/** How strongly a mote of dust glows in the light of its shaft. */
const DUST_GLOW = 0.28;

/** How many motes float in a shaft, for each metre that it is long. */
const DUST_PER_METRE = 24;

/** The space of the dust in a light, or `null` for a light that is no shaft. */
function dustOf({ source, cone, position }: SimLight, { lands }: LightLook): DustSpace | null {
  if (!lands || !cone) return null;
  const toFloor = cone.axis.y < 0 ? lands.y / cone.axis.y : source.reach;
  const { cosOuter } = cone;
  return {
    from: position,
    axis: cone.axis,
    length: Math.min(source.reach, toFloor),
    slope: Math.sqrt(1 - cosOuter * cosOuter) / cosOuter,
  };
}

/** What is drawn at a light: its pieces, its flame and its specks. */
interface DrawnAt {
  readonly look: LightLook;
  /**
   * All of it as a thing that can be drawn in part, or `null` for what a hand can carry: that goes
   * with its character, and its place is not known when the room is built. Its flame and specks give
   * as much of their light as is drawn of it, and its light scatters as much into the fog; its own
   * light burns on.
   */
  readonly thing: Fadeable | null;
  /** For what a hand can carry, itself as a loose thing: it is cut where it lies (loose.ts). */
  readonly loose: Loose | null;
  /** Whether anything of it is drawn: not while all of it is cut. */
  readonly drawn: () => boolean;
  /** The specks of a shaft. */
  readonly dust: number;
  /**
   * Brings it up to the light, which shines from `at` at a moment of the fight. `hand` is where a
   * hand holds what is drawn of it.
   */
  readonly follow: (
    now: SimLight,
    at: Place,
    hand: Place | null,
    moment: Moment,
    shadow: number,
    views: Views,
    forced: Forced,
  ) => void;
}

/** What the build before the run has a light be, whatever the fight says (render/built.ts). */
interface Forced {
  /** How what is at it looks: as while it burns, or as while it is out; `null` for as it is. */
  lit: boolean | null;
  /** The light that casts whether the budget gives it a shadow or not, or `null`. */
  cast: number | null;
}

/** When a frame is drawn: `part` of the way through a tick, `seconds` into the fight. */
interface Moment {
  tick: number;
  part: number;
  seconds: number;
}

// Scratch, made once, for every frame goes through here.
const turn = new pc.Quat();
const axis = new pc.Vec3();
const toRag = new pc.Vec3();
const spot: Place = { x: 0, y: 0, z: 0 };

/** How far below its light the rag of a thrown torch turns over, in metres. */
const SPINS = 0.1;

/**
 * Turns what is drawn of a torch about its rag, `pivot` metres below its light: upright in a hand,
 * flat where it lies, over and over in the air.
 */
function placeTorch(
  body: pc.Entity,
  pivot: number,
  at: Place,
  lies: boolean,
  thrown: Thrown | null,
  { tick, part }: Moment,
): void {
  if (thrown) {
    // It turns the way it goes, its top first.
    const x = thrown.to.x - thrown.from.x;
    const z = thrown.to.z - thrown.from.z;
    axis.set(z, 0, -x);
    if (axis.lengthSq() === 0) axis.set(0, 0, 1);
    turn.setFromAxisAngle(axis.normalize(), tumbled(thrown, tick, part));
    turn.transformVector(toRag.set(0, pivot, 0), toRag);
    body.setLocalRotation(turn);
    body.setPosition(at.x - toRag.x, at.y - SPINS - toRag.y, at.z - toRag.z);
    return;
  }
  // Turned about the rag, which stays below the flame: to the side, and up by as much.
  body.setLocalEulerAngles(0, 0, lies ? LYING : 0);
  const aside = lies ? pivot : 0;
  body.setPosition(at.x + aside, at.y + aside, at.z);
}

/** What draws them, or `null` while that is switched off. */
interface Views {
  flames: FlameView | null;
  specks: SpeckView | null;
}

/**
 * The box about what is drawn at a light that stays where it is: its pieces, its flame, and the
 * light itself. Of a shaft it is the place on the floor that it falls on.
 */
function boundsOfLook(place: pc.Entity, look: LightLook, { x, y, z }: Place): Box {
  const flames = look.tongues.map(
    ({ at, height }) => new pc.Vec3(x + at.x, y + at.y + height / 2, z + at.z),
  );
  const { x: across, y: up, z: along } = look.lands ?? { x: 0, y: 0, z: 0 };
  return drawnBounds(place, [new pc.Vec3(x + across, y + up, z + along), ...flames]);
}

/**
 * How the carried light at this place among them is, for the cut: it lies where no hand holds it and
 * it is not in the air, by the underside of its torch.
 */
function torchLies(index: number): Loose['where'] {
  return (sim, under) => {
    const light = sim.lights[index];
    if (!light || light.carriedBy !== null || thrownOf(light)) return 'free';
    under.x = light.position.x;
    under.y = light.position.y - TORCH_LIES;
    under.z = light.position.z;
    return 'lies';
  };
}

/** The box about a spare fire that burns, from the floor up, in metres. */
const SPARE_BOX = { x: 1, y: 2, z: 1 };

/**
 * How a spare fire is, for the cut: it moves from where the room has it, so it is placed where it
 * burns, and there is nothing of it while it is out.
 */
function spareStands(index: number): Loose['where'] {
  return (sim, under) => {
    const light = sim.lights[index];
    if (!light?.lit) return 'gone';
    under.x = light.position.x;
    under.y = light.position.y - SPARE_FLAME;
    under.z = light.position.z;
    return 'lies';
  };
}

/** The box about a torch that lies. */
const LYING_TORCH = { x: TORCH_LIES, y: TORCH_LIES, z: TORCH_LIES };

/** Whether a light goes with somebody, in his hand or on him: it casts no shadow of his. */
const goesWith = ({ carriedBy, burnsOn }: SimLight): boolean =>
  carriedBy !== null || burnsOn !== null;

/**
 * How a light that is lent to what burns is, for the cut: it is over the floor on which one of its
 * things stands, where it now is, for it may be on its way from one to the next. One of a door is
 * over the floor of its doorway. One that burns on somebody goes where he does, and there is nothing
 * of one that is dark.
 */
export function lentStands(
  index: number,
  { burnables, doorways }: Pick<Room, 'burnables' | 'doorways'>,
): Loose['where'] {
  const state: BurnableState = {
    kind: '',
    flame: { x: 0, y: 0, z: 0 },
    stage: 'whole',
    since: 0,
    fuel: 0,
    burned: 0,
    light: -1,
    scattered: false,
    warmth: 0,
    from: null,
  };
  const door: DoorState = { shut: false, since: 0, web: false, burned: false, thing: -1 };
  const flask: FlaskState = { item: '', position: { x: 0, y: 0, z: 0 }, flying: false, thing: -1 };
  /** The height of what a thing stands on: of a door, the foot of its box. */
  const footOf = (sim: Sim, thing: number): number | undefined => {
    const standing = burnables[thing];
    if (standing) return standing.position.y;
    for (let i = 0; i < doorways.length; i++) {
      const box = doorways[i];
      if (box && doorOf(sim, i, door)?.thing === thing) return box.centre.y - box.size.y / 2;
    }
    // And a pool, which is where its flask broke.
    for (let place = 0; flaskOf(sim, place, flask); place++) {
      if (flask.thing === thing) return flask.position.y;
    }
    return undefined;
  };
  return (sim, under) => {
    const light = sim.lights[index];
    if (light && light.burnsOn !== null) return 'free';
    const at = light?.position;
    for (let thing = 0; at && burnableOf(sim, thing, state); thing++) {
      if (state.light !== index) continue;
      const foot = footOf(sim, thing);
      if (foot === undefined) continue;
      under.x = at.x;
      under.y = foot;
      under.z = at.z;
      return 'lies';
    }
    return 'gone';
  };
}

/** A light and what is drawn at it. `firstTongue` counts the tongues of the lights before it. */
function addLight(
  app: pc.AppBase,
  light: SimLight,
  index: number,
  look: LightLook,
  materials: Materials,
  cap: pc.Mesh,
  surfaces: Surfaces,
  firstTongue: number,
  skipping: Skipping,
  rise: Rise,
  /** For a light that is moved to where it burns, how it is for the cut; else `null`. */
  stands: Loose['where'] | null = null,
): DrawnAt {
  const place = new pc.Entity();
  place.addComponent('light', {
    type: engineType(light),
    layers: goesWith(light) ? CARRIED_LAYERS : LIT_LAYERS,
    shadowBias: 0.2,
    normalOffsetBias: 0.05,
  });
  const component = place.light;
  if (!component) throw new Error('The light component was not created');
  const drawn: DrawnLight = { place, light: component };

  const colour = new pc.Color(...light.source.colour);
  const linear = new pc.Color().linear(colour);
  const body = new pc.Entity();
  body.setLocalEulerAngles(0, look.yaw, 0);
  place.addChild(body);
  const shapes = addPieces(body, look.pieces, colour, materials, cap, surfaces, skipping);
  app.root.addChild(place);
  place.setLocalPosition(light.position.x, light.position.y, light.position.z);
  /** The share of it that is drawn. */
  let drawnShare = 1;
  const setOpacity = (share: number): void => {
    drawnShare = share;
    shapes.fade(share);
  };
  const thing: Fadeable | null =
    look.pivot === null && !stands
      ? {
          boxes: [boundsOfLook(place, look, light.position)],
          mayHide: false,
          hung: look.hung === true,
          setOpacity,
        }
      : null;
  let loose: Loose | null = null;
  if (stands) loose = { size: SPARE_BOX, where: stands, setOpacity };
  else if (look.pivot !== null) {
    loose = { size: LYING_TORCH, where: torchLies(index), setOpacity };
  }

  const space = dustOf(light, look);
  const dust = space ? Math.round(space.length * DUST_PER_METRE) : 0;
  const speck: SpeckShown = { x: 0, y: 0, z: 0, size: 0, strength: 0, age: 0 };

  const flame: FlamePose = createFlamePose();
  /** Whether it is carried. */
  let carried = light.carriedBy !== null;
  /** The layers that it shines on. */
  let shines = goesWith(light) ? CARRIED_LAYERS : LIT_LAYERS;

  /** The embers that it throws up, as they are written for each frame. */
  const embers = look.embers && {
    ...look.embers,
    seed: index,
    at: { x: 0, y: 0, z: 0 },
    colour: linear,
    share: 0,
    along: { x: 0, z: 0 },
    trail: 0,
  };

  const addSpecks = (view: SpeckView, at: Place, seconds: number, share: number): void => {
    if (embers) {
      Object.assign(embers.at, at);
      embers.share = share;
      // A thrown torch leaves its embers behind, the older the farther.
      Object.assign(embers.along, flame.along);
      embers.trail = flame.trail;
      addEmbers(view, embers, seconds);
    }
    if (!space) return;
    for (let i = 0; i < dust; i++) {
      const { strength, size, x, y, z } = dustAt(space, index, i, seconds, speck);
      if (strength <= 0) continue;
      const light = strength * share * DUST_GLOW;
      view.add(x, y, z, size, linear.r * light, linear.g * light, linear.b * light);
    }
  };

  return {
    look,
    dust,
    thing,
    loose,
    drawn: () => drawnShare > 0,
    follow: (now, light, hand, moment, shadow, views, forced) => {
      const cast = forced.cast === index;
      copyLight(now, light, drawn, cast ? 1 : shadow, drawnShare);
      carried = now.carriedBy !== null;
      // A torch that is put away is not drawn: it is out, and so has no flame and no embers either.
      if (look.pivot !== null && body.enabled === now.stowed) body.enabled = !now.stowed;
      // One that is made to cast shines on all, or the shadow of who carries it would be left out.
      const layers = goesWith(now) && !cast ? CARRIED_LAYERS : LIT_LAYERS;
      // Only when they change, for the engine sorts its casters anew.
      if (shines !== layers) {
        shines = layers;
        component.layers = layers;
      }
      const at = hand ?? light;
      const share = shareOfPlain(now);
      const lit = now.brightness > 0;
      shapes.glow(share, forced.lit ?? lit);
      const thrown = look.pivot === null ? null : thrownOf(now);
      const lies = look.pivot !== null && !carried && !thrown;
      flamePoseOf(lies, thrown, flame);
      // In stone that is only drawn it lies on top of it, and shines from where it is.
      if (lies) at.y += rise(at, TORCH_LIES);
      if (look.pivot !== null) placeTorch(body, look.pivot, at, lies, thrown, moment);
      if (!lit || drawnShare === 0) return;
      const flames = views.flames;
      if (flames) {
        const stretch = flameStretch(now) * flame.stretch;
        for (let i = 0; i < look.tongues.length; i++) {
          const tongue = look.tongues[i];
          if (!tongue) continue;
          const from = tongueAt(at, flame, i, spot);
          const seed = firstTongue + i;
          flames.add(tongue, from, linear, stretch, share, seed, flame.blown, drawnShare);
        }
      }
      const specks = views.specks;
      if (specks) addSpecks(specks, at, moment.seconds, share * drawnShare);
    },
  };
}

export interface LightOptions {
  readonly shadows: Atmosphere['shadows'];
  /** Asked every frame, for the debug panel switches effects while the game runs. */
  readonly isOn: (name: Switch) => boolean;
  /** Where the characters hold their torches. */
  readonly hands: Hands;
  /** How much higher a torch is drawn that lies in stone that is only drawn. */
  readonly rise: Rise;
  /** The flames of what burns and is no light; left out, there are none. */
  readonly blaze?: Blaze;
  /** The things of the room that burn: their flames and embers are drawn with those of the lights. */
  readonly burnables?: Pick<BurnableView, 'add' | 'most' | 'specks'>;
  /** And the fire on the characters that burn. */
  readonly bodyFires?: Pick<BodyFires, 'most' | 'specks' | 'add'>;
  /** The flames of the arrows that burn, and of one that is lit. */
  readonly arrowFire?: ArrowFire;
  /** How many lights at the end of the list are spare fires (`debug/trial-fires.ts`). */
  readonly spares?: number;
}

const sum = (numbers: readonly number[]): number => numbers.reduce((all, one) => all + one, 0);

export interface BuiltLights {
  /**
   * Brings the lights up to the simulated ones, `part` of the way through the last tick. It runs
   * every frame and allocates nothing.
   */
  readonly follow: (part: number) => void;
  /** What is drawn at each light that stays where it is, as things that can be drawn in part. */
  readonly looks: readonly Fadeable[];
  /** What a hand can carry, as loose things. */
  readonly loose: readonly Loose[];
  /** Whether anything of what is at the light in this place is drawn: not while all of it is cut. */
  readonly drawn: (index: number) => boolean;
  /** What the build before the run has the lights be. */
  readonly warm: Buildable['lights'];
}

/** Builds the lights of the room, whose solid boxes are `boxes`. */
export function buildLights(
  app: pc.AppBase,
  room: Room,
  boxes: readonly RoomBox[],
  duel: Duel,
  { shadows, isOn, hands, rise, blaze, burnables, bodyFires, arrowFire, spares = 0 }: LightOptions,
): BuiltLights {
  const materials = createMaterials();
  const cap = createCapMesh(app.graphicsDevice);
  const surfaces = createSurfaces();
  const skipping = (): boolean => isOn('skipped');
  // The simulated lights are those of the room, in its order, and then the dark ones that are there
  // for what burns.
  let tongues = 0;
  const all = room.lights.map((light, index) => {
    const simulated = duel.sim.lights[index];
    if (!simulated) throw new Error(`The simulation has no light ${String(index)}`);
    const spare = index >= room.lights.length - spares;
    const look = spare ? SPARE_FIRE : lookOf(light, simulated.source, boxes);
    const first = tongues;
    // Counted whether they burn or not, so that a flame stays the same when another goes out.
    tongues += look.tongues.length;
    const stands = spare ? spareStands(index) : null;
    return addLight(
      app,
      simulated,
      index,
      look,
      materials,
      cap,
      surfaces,
      first,
      skipping,
      rise,
      stands,
    );
  });
  // Those have nothing but their light: what burns by one draws its own flames.
  for (let index = room.lights.length; index < duel.sim.lights.length; index++) {
    const simulated = duel.sim.lights[index];
    if (!simulated) continue;
    const stands = lentStands(index, room);
    all.push(
      addLight(app, simulated, index, PLAIN, materials, cap, surfaces, 0, skipping, rise, stands),
    );
  }
  const flames = createFlameView(
    app,
    tongues +
      (blaze?.most ?? 0) +
      (burnables?.most ?? 0) +
      (bodyFires?.most ?? 0) +
      (arrowFire?.most ?? 0),
  );
  const flint = createFlintSparks(duel, entry(FEEL, 'standard').flint);
  const specks = createSpeckView(
    app,
    flint.specks +
      sum(all.map(({ look, dust }) => dust + (look.embers?.count ?? 0))) +
      (burnables?.specks ?? 0) +
      (bodyFires?.specks ?? 0),
  );

  const budget = createShadowBudget(shadows);
  const player = playerOf(room);
  const watched = cameraPlace(room).target;
  // By the tick and not by the frame, so that the same tick always has the same shadows.
  const choose = (): void => {
    const { lights, characters } = duel.sim;
    const from = player === undefined ? watched : characters[player]?.position;
    budget.step(lights, from ?? watched, player ?? null);
  };
  duel.listen({
    ticked: choose,
    restarted: () => {
      budget.restart();
      choose();
    },
  });
  choose();

  const at: Place = { x: 0, y: 0, z: 0 };
  const views: Views = { flames, specks };
  const forced: Forced = { lit: null, cast: null };
  const moment: Moment = { tick: 0, part: 1, seconds: 0 };
  const follow = (part: number): void => {
    views.flames = isOn('flames') ? flames : null;
    views.specks = isOn('specks') ? specks : null;
    // Read each time, for a restart brings new lights.
    const { lights, tick } = duel.sim;
    const seconds = Math.max(0, tick - 1 + part) / TICKS_PER_SECOND;
    moment.tick = tick;
    moment.part = part;
    moment.seconds = seconds;
    flames.begin(seconds);
    specks.begin();
    for (let index = 0; index < all.length; index++) {
      const light = lights[index];
      if (!light) continue;
      duel.lightBetween(index, part, at);
      const by = inHandOf(light);
      const hand = by === null ? null : hands.of(by);
      all[index]?.follow(light, at, hand, moment, budget.strengthOf(index), views, forced);
      if (views.specks && all[index]?.drawn()) {
        flint.add(views.specks, index, hand ?? at, tick, part);
      }
    }
    if (views.flames && isOn('blaze')) blaze?.add(views.flames, tick, part);
    burnables?.add(views.flames, views.specks, tick, part);
    bodyFires?.add(views.flames, views.specks, seconds, part);
    if (views.flames) arrowFire?.add(views.flames, part);
    flames.end();
    specks.end();
  };
  const warm: Buildable['lights'] = {
    warmSurfaces: (lit) => {
      forced.lit = lit;
      return () => {
        forced.lit = null;
      };
    },
    warmCast: (index) => {
      forced.cast = index;
      return () => {
        forced.cast = null;
      };
    },
  };
  return {
    follow,
    looks: all.flatMap(({ thing }) => (thing ? [thing] : [])),
    loose: all.flatMap(({ loose }) => loose ?? []),
    drawn: (index) => all[index]?.drawn() ?? false,
    warm,
  };
}
