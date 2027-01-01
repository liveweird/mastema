// A flask of oil as it is drawn (docs/design/look.md, "The flask of oil"): in the air it tumbles,
// where it breaks a pool lies, dark and wet, which is drawn by the lights and never gives light of
// its own; its fire is drawn as a barrel's is (thing-fire.ts), and a burnt one leaves a scorch mark.
// All of it is there from the load on, one of each for each pool of the run, and read from the
// simulation on every frame. The outline of a pool is worked out only as it comes to lie elsewhere,
// and as a door or a thing that leaves remains goes.
import type { Feel, Room, RoomBox } from '@mastema/contracts';
import {
  burnableOf,
  type BurnableState,
  doorOf,
  type DoorState,
  flaskOf,
  type FlaskState,
  type Point,
  type Sim,
} from '@mastema/sim';
import * as pc from 'playcanvas';

import { BURNABLES, entry, PIECES } from '../content';
import type { Duel } from '../duel';
import { burnRadiusOf, poolsOf } from '../oil';
import type { FlameView } from '../render/flame-view';
import type { Loose } from '../render/loose';
import { dithered, plainMaterial, type Surface } from '../render/materials';
import type { SpeckView } from '../render/speck-view';
import { boxesOfPiece, burnablePiecesOf, worldBoxesOf } from '../world/pieces';
import type { Rise } from './drawn-stone';
import { fireOn, type Tongue } from './light-looks';
import { type DrawnPiece, fadeParts, type Part, type Skipping } from './pieces';
import { POOL_RAYS, reachesOf } from './pool-shape';
import { createThingFire, type ThingFire } from './thing-fire';
import { ceilingAt } from './wall';

/** How far over what it lies on a pool is drawn, and the heart of a scorch mark over that. */
const LIFT = 0.012;
const HEART_LIFT = 0.018;
/** How much higher each further pool lies than the one before it. */
const STACK = 0.001;
/** How far over its flame its embers fly, and from how far over a pool a ceiling is looked for. */
const RISE = 0.6;
const OVER = 0.1;
/** How the flask is drawn in the air: larger than where it lies, so that it is seen. */
const FLYING = 1.5;
/** Half the height of the model of the flask, about whose middle it tumbles. */
const MIDDLE = 0.16;
/** How far it turns in a tick, in degrees. */
const TUMBLES = 17;

/**
 * Where tongues of flame stand in a pool, as shares of how wide it is, and how high each is beside
 * those of a barrel: low and spread, over the whole of it.
 */
const FLAMES_AT = [
  { x: 0, z: 0, high: 0.9 },
  { x: 0.72, z: 0.18, high: 0.5 },
  { x: -0.66, z: 0.42, high: 0.45 },
  { x: 0.08, z: -0.74, high: 0.55 },
  { x: -0.48, z: -0.3, high: 0.65 },
  { x: 0.28, z: 0.72, high: 0.45 },
] as const;

/** What is drawn of the pool of one flask, and whether the flask is. */
export interface ShownPool {
  readonly flask: boolean;
  readonly pool: 'none' | 'dark' | 'burning' | 'burnt';
}

export interface PoolView {
  /** The most tongues of flame and the most embers that it ever adds. */
  readonly most: number;
  readonly specks: number;
  /**
   * Places each flask and its pool as they are, `part` of the way through this tick, and adds the
   * flames and embers of those that burn or warm to these views. A view that is `null` is switched
   * off. It allocates nothing but as a pool comes to lie.
   */
  readonly add: (
    flames: FlameView | null,
    specks: SpeckView | null,
    tick: number,
    part: number,
  ) => void;
  /** The flasks and pools, as loose things that the cut takes. */
  readonly loose: readonly Loose[];
  /** Whether anything of the pool that is this thing of the run is drawn. */
  readonly drawnThing: (thing: number) => boolean;
  /** Each as it was last drawn, in the order in which the flasks are thrown. */
  readonly shown: () => readonly ShownPool[];
}

/** One flat shape about the middle of a pool, whose corners are moved as it comes to lie. */
interface Shape {
  readonly entity: pc.Entity;
  readonly part: Part;
  readonly mesh: pc.Mesh;
  readonly corners: Float32Array;
}

function createShape(app: pc.AppBase, surface: Surface): Shape {
  const count = POOL_RAYS + 1;
  const corners = new Float32Array(3 * count);
  const normals = new Float32Array(3 * count);
  for (let corner = 0; corner < count; corner++) normals[3 * corner + 1] = 1;
  const indices: number[] = [];
  // Wound so that it faces up: the angle turns from +x towards +z.
  for (let ray = 0; ray < POOL_RAYS; ray++) indices.push(0, 1 + ((ray + 1) % POOL_RAYS), 1 + ray);
  const mesh = new pc.Mesh(app.graphicsDevice);
  mesh.setPositions(corners);
  mesh.setNormals(normals);
  mesh.setIndices(indices);
  mesh.update();
  const instance = new pc.MeshInstance(mesh, surface.whole);
  instance.castShadows = false;
  const entity = new pc.Entity('pool');
  entity.addComponent('render', { meshInstances: [instance], castShadows: false });
  entity.enabled = false;
  app.root.addChild(entity);
  return { entity, part: { mesh: instance, surface }, mesh, corners };
}

/** Moves the corners of a shape out to `reaches`, each way so far as `share` of it. */
function shapeTo({ mesh, corners }: Shape, reaches: Float32Array, share: number): void {
  for (let ray = 0; ray < POOL_RAYS; ray++) {
    const angle = (ray * 2 * Math.PI) / POOL_RAYS;
    const reach = (reaches[ray] ?? 0) * share;
    corners[3 * ray + 3] = Math.cos(angle) * reach;
    corners[3 * ray + 5] = Math.sin(angle) * reach;
  }
  mesh.setPositions(corners);
  mesh.update();
}

/** A tongue of the fire of a pool, which is drawn in to where the pool ends. */
interface PoolTongue {
  readonly tongue: Tongue & { readonly at: { x: number; y: number; z: number } };
  readonly x: number;
  readonly z: number;
}

/**
 * The tongues of the fire of a pool so wide, measured from its flame, which is `above` its foot:
 * those of a barrel at several places, as low as each place says.
 */
function tonguesOf(above: number, radius: number): PoolTongue[] {
  const one = fireOn(above, { x: 0, y: 0, z: 0 }, []);
  return FLAMES_AT.flatMap(({ x, z, high }) =>
    one.tongues.map((tongue) => ({
      tongue: {
        ...tongue,
        at: { x: 0, y: -above + (tongue.at.y + above) * high, z: 0 },
        height: tongue.height * high,
      },
      x: tongue.at.x + x * radius,
      z: tongue.at.z + z * radius,
    })),
  );
}

/** The one of the `POOL_RAYS` ways that is nearest to the way to `x`, `z`. */
const rayTo = (x: number, z: number): number =>
  (Math.round((Math.atan2(z, x) / (2 * Math.PI)) * POOL_RAYS) + POOL_RAYS) % POOL_RAYS;

/** A number from 0 to 1 that looks like chance, the same for the same `seed`. */
const jitter = (seed: number): number => {
  const far = Math.sin((seed + 1) * 12.9898) * 43_758.5453;
  return far - Math.floor(far);
};

/** Chance that goes softly around an outline: `knots` numbers of it, each eased into the next. */
const around = (ray: number, knots: number, seed: number): number => {
  const at = (ray * knots) / POOL_RAYS;
  const from = Math.floor(at);
  const ease = (1 - Math.cos((at - from) * Math.PI)) / 2;
  return jitter(seed + from) * (1 - ease) + jitter(seed + ((from + 1) % knots)) * ease;
};

/** What asks the run. The model browser gives its own. */
export interface PoolReads {
  readonly flaskOf: typeof flaskOf;
  readonly burnableOf: typeof burnableOf;
}

interface Pool {
  /** Brings what is drawn up to the run. */
  readonly follow: (
    flames: FlameView | null,
    specks: SpeckView | null,
    tick: number,
    part: number,
  ) => void;
  readonly most: number;
  readonly specks: number;
  readonly loose: Loose;
  /** The place of its thing among those of the run. */
  readonly thing: number;
  readonly drawn: () => boolean;
  readonly shown: () => ShownPool;
}

const emptyFlask = (): FlaskState => ({
  item: '',
  position: { x: 0, y: 0, z: 0 },
  flying: false,
  thing: -1,
});

const emptyThing = (): BurnableState => ({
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
});

/** The box about a pool and its flask, in metres. */
const BOX = { x: 1.5, y: 0.35, z: 1.5 };

export interface PoolOptions {
  readonly spreads?: () => boolean;
  readonly skipping?: Skipping;
  readonly reads?: Partial<PoolReads>;
}

/**
 * Draws the flasks and pools of the run. A pool ends at what is solid in `room`: its boxes, a shut
 * door, and a thing that leaves remains until it is burnt. `pieces` are the flask, one for each pool
 * of the run. `numbers` are read where they are used.
 */
export function createPoolView(
  app: pc.AppBase,
  duel: Pick<Duel, 'sim'>,
  room: Room,
  pieces: readonly DrawnPiece[],
  numbers: Feel['burnable'],
  rise: Rise,
  { spreads = () => true, skipping = () => false, reads = {} }: PoolOptions = {},
): PoolView {
  const readFlask = reads.flaskOf ?? flaskOf;
  const readThing = reads.burnableOf ?? burnableOf;
  /**
   * A surface of one colour that gives back so much of a light as `sheen` says: very little, for a
   * torch nearby is bright, and what a plain material gives back of it would read as a light.
   */
  const surface = (
    colour: readonly [number, number, number],
    gloss: number,
    sheen: readonly [number, number, number],
  ): Surface => {
    const whole = plainMaterial(new pc.Color(...colour), 0, gloss);
    whole.useMetalness = false;
    whole.specular = new pc.Color(...sheen);
    whole.update();
    return { whole, dithered: dithered(whole) };
  };
  // Dark and glossy: it shows by what it does not give back, and by the amber sheen of a torch in it.
  const wet = surface([0.11, 0.068, 0.018], 0.8, [0.035, 0.022, 0.008]);
  // Matte, under its own flames too.
  const soot = surface([0.03, 0.026, 0.024], 0.05, [0, 0, 0]);
  // A scorch mark is black at its heart and brown around it, so that its edge is no hard line.
  const scorched = surface([0.16, 0.13, 0.11], 0.05, [0, 0, 0]);
  const heart = surface([0.05, 0.042, 0.038], 0.05, [0, 0, 0]);

  const door: DoorState = { shut: false, since: 0, web: false, burned: false, thing: -1 };
  /** Which doors are shut, as one number, and their boxes. It allocates only the boxes. */
  const shutDoors = (sim: Sim): number => {
    let shut = 0;
    for (let i = 0; i < doorways.length; i++) {
      const state = doorOf(sim, i, door);
      if (state?.shut && !state.web && !state.burned) shut = (shut * 31 + i + 1) % 1_000_000_007;
    }
    return shut;
  };
  const { doorways } = room;
  const boxes = worldBoxesOf(room, PIECES, BURNABLES);
  /** The things that leave remains, by their place in the run, each with the boxes that go with it. */
  const leaving = burnablePiecesOf(room, BURNABLES).flatMap((standing, thing) => {
    const kind = room.burnables[thing]?.kind ?? '';
    const goes = entry(BURNABLES, kind).remains !== null;
    return goes ? [{ thing, boxes: boxesOfPiece(standing, PIECES) }] : [];
  });
  const one = emptyThing();
  const isBurnt = (sim: Sim, thing: number): boolean =>
    readThing(sim, thing, one)?.stage === 'burnt';
  /** Which of those are burnt, as one number. */
  const goneThings = (sim: Sim): number => {
    let gone = 0;
    for (let i = 0; i < leaving.length; i++) {
      const thing = leaving[i]?.thing ?? -1;
      if (isBurnt(sim, thing)) gone = (gone * 31 + thing + 1) % 1_000_000_007;
    }
    return gone;
  };
  const solid = (sim: Sim): readonly RoomBox[] => [
    ...boxes,
    ...leaving.flatMap((left) => (isBurnt(sim, left.thing) ? [] : left.boxes)),
    ...doorways.flatMap(({ centre, size }, i): RoomBox[] => {
      const state = doorOf(sim, i, door);
      return state?.shut && !state.web && !state.burned ? [{ stone: 'wall', centre, size }] : [];
    }),
  ];

  const all = poolsOf(duel.sim).map((thing, place): Pool => {
    const piece = pieces[place];
    const kind = readThing(duel.sim, thing)?.kind;
    if (!piece || !kind) throw new Error(`The flask ${String(place)} is not there to be drawn`);
    const { light } = entry(BURNABLES, kind);
    const radius = burnRadiusOf(kind);
    const shapes = {
      wet: createShape(app, wet),
      // Under its own flames it is matte, or their light would turn the sheen white.
      hot: createShape(app, soot),
      soot: createShape(app, scorched),
      heart: createShape(app, heart),
    };
    const parts = [shapes.wet.part, shapes.hot.part, shapes.soot.part, shapes.heart.part];
    const flame = { x: 0, y: 0, z: 0 };
    const tongues = tonguesOf(light.above, radius);
    /** Where its embers fly, from its flame: how high goes by what lies over it (`lay`). */
    const space = { radius: radius * 0.8, from: -light.above, to: RISE };
    const fire: ThingFire = createThingFire(
      duel.sim,
      {
        thing,
        first: 7 * place,
        parts: [],
        boxes: [],
        source: light.source,
        flame,
        fire: {
          tongues: tongues.map(({ tongue }) => tongue),
          embers: { count: 14, space },
        },
        smoulder: { radius: radius * 0.7, from: -light.above, to: 0.4 - light.above },
      },
      numbers,
    );
    const flask = emptyFlask();
    const state = emptyThing();
    /** The outline that is wanted of a wet pool, and of a scorch mark, which is ragged. */
    const blob = new Float32Array(POOL_RAYS);
    const ragged = new Float32Array(POOL_RAYS);
    for (let ray = 0; ray < POOL_RAYS; ray++) {
      const angle = (ray * 2 * Math.PI) / POOL_RAYS;
      const turn = angle + 2.4 * place;
      blob[ray] = radius * (0.86 + 0.09 * Math.sin(3 * turn) + 0.05 * Math.sin(5 * turn));
      // It runs out here and there, by no count that the eye finds: points would read as a sign.
      const wide = around(ray, 7, 17 * place);
      const small = around(ray, 13, 101 + 17 * place);
      ragged[ray] = radius * (0.6 + 0.4 * wide + 0.22 * small);
    }
    const reach = { blob: new Float32Array(POOL_RAYS), ragged: new Float32Array(POOL_RAYS) };
    const over = { x: 0, y: 0, z: 0 };
    /** Where its outline was last worked out for, with which doors shut and which things gone. */
    const laid = { x: Number.NaN, y: Number.NaN, z: Number.NaN, shut: 0, gone: 0 };
    /** Where it was on the tick before and on the last one that was drawn, in the air. */
    const was = { x: 0, y: 0, z: 0 };
    const now = { x: 0, y: 0, z: 0, tick: -2 };
    let share = 1;
    let flying = false;
    let pool: ShownPool['pool'] = 'none';

    const lay = (sim: Sim, at: Point): void => {
      const shut = shutDoors(sim);
      const gone = goneThings(sim);
      const same = shut === laid.shut && gone === laid.gone;
      if (at.x === laid.x && at.y === laid.y && at.z === laid.z && same) return;
      laid.x = at.x;
      laid.y = at.y;
      laid.z = at.z;
      laid.shut = shut;
      laid.gone = gone;
      const stone = solid(sim);
      reachesOf(stone, at, blob, reach.blob);
      reachesOf(stone, at, ragged, reach.ragged);
      shapeTo(shapes.wet, reach.blob, 1);
      shapeTo(shapes.hot, reach.blob, 1);
      shapeTo(shapes.soot, reach.ragged, 1);
      shapeTo(shapes.heart, reach.blob, 0.55);
      over.x = at.x;
      over.y = at.y + OVER;
      over.z = at.z;
      space.to = Math.min(RISE, ceilingAt(boxes, over, space.radius) - at.y - light.above);
      // Two pools on one spot would lie in one plane.
      const up = rise(at, 0) + STACK * place;
      shapes.wet.entity.setLocalPosition(at.x, at.y + up + LIFT, at.z);
      shapes.hot.entity.setLocalPosition(at.x, at.y + up + LIFT, at.z);
      shapes.soot.entity.setLocalPosition(at.x, at.y + up + LIFT, at.z);
      shapes.heart.entity.setLocalPosition(at.x, at.y + up + HEART_LIFT, at.z);
      for (const { tongue, x, z } of tongues) {
        const far = Math.sqrt(x * x + z * z);
        const most = reach.blob[rayTo(x, z)] ?? 0;
        const drawnIn = far > most ? most / far : 1;
        tongue.at.x = x * drawnIn;
        tongue.at.z = z * drawnIn;
      }
    };

    const fly = (at: Point, tick: number, part: number): void => {
      if (tick !== now.tick) {
        // One that is first seen, or seen again after a jump, is drawn where it is.
        const next = tick === now.tick + 1;
        was.x = next ? now.x : at.x;
        was.y = next ? now.y : at.y;
        was.z = next ? now.z : at.z;
        now.x = at.x;
        now.y = at.y;
        now.z = at.z;
        now.tick = tick;
      }
      const turn = (tick + part) * TUMBLES;
      const angle = (turn * Math.PI) / 180;
      const middle = MIDDLE * FLYING;
      piece.place.setLocalScale(FLYING, FLYING, FLYING);
      piece.place.setLocalEulerAngles(turn % 360, 0, 0);
      piece.place.setLocalPosition(
        was.x + (now.x - was.x) * part,
        was.y + (now.y - was.y) * part - middle * Math.cos(angle),
        was.z + (now.z - was.z) * part - middle * Math.sin(angle),
      );
    };

    return {
      thing,
      most: fire.most,
      specks: fire.specks,
      follow: (flames, specks, tick, part) => {
        const { sim } = duel;
        const thrown = readFlask(sim, place, flask);
        flying = thrown?.flying === true;
        piece.place.enabled = flying && share > 0;
        if (flying) fly(flask.position, tick, part);
        const one = thrown && !flying && readThing(sim, flask.thing, state);
        pool = 'none';
        if (one) {
          if (state.stage === 'burning') pool = 'burning';
          else if (state.stage === 'whole') pool = 'dark';
          else if (state.stage === 'burnt') pool = 'burnt';
        }
        shapes.wet.entity.enabled = pool === 'dark';
        shapes.hot.entity.enabled = pool === 'burning';
        shapes.soot.entity.enabled = pool === 'burnt';
        shapes.heart.entity.enabled = pool === 'burnt';
        if (pool === 'none') return;
        lay(sim, flask.position);
        flame.x = state.flame.x;
        flame.y = state.flame.y;
        flame.z = state.flame.z;
        fire.add(sim, state, flames, specks, tick, part, share, spreads());
      },
      loose: {
        size: BOX,
        where: (sim, under) => {
          const thrown = readFlask(sim, place, flask);
          if (!thrown) return 'gone';
          if (thrown.flying) return 'free';
          under.x = flask.position.x;
          under.y = flask.position.y;
          under.z = flask.position.z;
          return 'lies';
        },
        setOpacity: (drawn) => {
          share = drawn;
          piece.setOpacity(drawn);
          fadeParts(parts, drawn, skipping());
        },
      },
      drawn: () => share > 0,
      shown: () => ({ flask: flying && share > 0, pool }),
    };
  });

  return {
    most: all.reduce((sum, { most }) => sum + most, 0),
    specks: all.reduce((sum, { specks }) => sum + specks, 0),
    add: (flames, specks, tick, part) => {
      for (let i = 0; i < all.length; i++) all[i]?.follow(flames, specks, tick, part);
    },
    loose: all.map(({ loose }) => loose),
    drawnThing: (thing) => {
      for (let i = 0; i < all.length; i++) {
        const one = all[i];
        if (one?.thing === thing) return one.drawn();
      }
      return false;
    },
    shown: () => all.map(({ shown }) => shown()),
  };
}
