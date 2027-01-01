import type { Feel, Room } from '@mastema/contracts';
import * as pc from 'playcanvas';

import { createAssets } from '../assets';
import { BURNABLES, entry, ITEMS, LIGHT_SOURCES, OIL, PIECES } from '../content';
import type { Duel } from '../duel';
import type { Buildable } from '../render/built';
import { createPlacing, type Thing, withWalls } from '../render/cut';
import type { Loose } from '../render/loose';
import { stoneMaterial } from '../render/stone';
import { poolsOf } from '../oil';
import { boxesOf, worldBoxesOf } from '../world/pieces';
import { createBlaze } from './blaze';
import { addBoxes } from './boxes';
import { buildBurnablePieces, type BurnableView, createBurnableView } from './burnables';
import { buildDoors, type DoorView } from './doors';
import { createRise, type Rise } from './drawn-stone';
import { createFindView, findStandings, type FindView, withoutDrops } from './finds';
import { createInstances, type Instances } from './instances';
import { createPoolView, type PoolView } from './pools';
import { buildLights, type LightOptions } from './lights';
import { buildPieces, thingsOfPieces } from './pieces';
import type { Reads } from './reads';
import { addShadowProxies } from './shadow-proxies';
import { createThingWebView, type ThingWebView, thingWebStandings } from './thing-webs';
import { createTreasureView, treasureStandings, type TreasureView } from './treasures';
import { buildWebs, type WebView } from './webs';

export interface BuiltRoom {
  /**
   * Brings the lights up to the simulated ones, `part` of the way through the last tick. Call it
   * before a frame is drawn.
   */
  readonly followLights: (part: number) => void;
  /** Whether anything of what is at the light in this place is drawn: not while all of it is cut. */
  readonly lightDrawn: (light: number) => boolean;
  /** The same of the thing that burns in this place. */
  readonly thingDrawn: (thing: number) => boolean;
  /**
   * All of the room that can be drawn in part: every stone box, piece, reliquary, door, web and
   * flask, but no flask that a guard held, and what is at every light that stays where it is. Each
   * with its floor and its area, for the cut.
   */
  readonly things: readonly Thing[];
  /** Says where a thing of these boxes belongs: its floor and its area. */
  readonly place: ReturnType<typeof createPlacing>;
  /** What is no thing of the room and can lie on its floors: torches that a hand can carry, drops. */
  readonly loose: readonly Loose[];
  /** The doors. Call `follow` as `followLights`. */
  readonly doors: DoorView;
  /**
   * The webs, across ways and, told by `over`, over things. Call `follow` as `followLights` and
   * before it, for the lights draw the flames of one that burns.
   */
  readonly webs: WebView & { readonly over: ThingWebView['shown'] };
  /** The treasure. Call `follow` as `followLights`. */
  readonly treasures: TreasureView;
  /** The finds. Call `follow` as `followLights`. */
  readonly finds: FindView;
  /** The flasks of oil and their pools, as they were last drawn: `followLights` draws them. */
  readonly pools: PoolView['shown'];
  /** The things that burn, as they were last drawn: `followLights` draws them. */
  readonly burnables: BurnableView['shown'];
  /** How much higher a thing is drawn that rests in stone that is only drawn. */
  readonly rise: Rise;
  /** What the build before the run has the lights be. */
  readonly warmLights: Buildable['lights'];
  /** The switch `merged`: whether the still boxes cast from one mesh for each area. */
  readonly mergeShadows: (merged: boolean) => void;
  /** The parts of the pieces that are drawn together. Call `follow` as `followLights`. */
  readonly instances: Instances;
}

/** Loads and builds the room with its lights. */
export async function buildRoom(
  app: pc.AppBase,
  room: Room,
  duel: Duel,
  options: Omit<LightOptions, 'rise' | 'blaze' | 'burnables'> & {
    readonly door: Feel['door'];
    readonly web: Feel['web'];
    readonly burnable: Feel['burnable'];
    readonly player: number | undefined;
    readonly reads?: Reads;
  },
): Promise<BuiltRoom> {
  const boxes = boxesOf(room, PIECES, BURNABLES);
  const skipping = (): boolean => options.isOn('skipped');
  const stone = addBoxes(app, boxes, stoneMaterial, skipping);
  const assets = createAssets(app);
  // The reliquaries and the flasks are drawn as pieces are, and with the same materials.
  const reliquaries = treasureStandings(room.treasures);
  // The finds come last: `withoutDrops` goes by that.
  const standings = [...room.pieces, ...reliquaries, ...findStandings(room.finds)];
  const pieces = await buildPieces(app, assets, { pieces: standings }, skipping);
  const afterReliquaries = room.pieces.length + reliquaries.length;
  // Those of the room alone: a reliquary and a flask go when they are taken.
  const parts = pieces.slice(0, room.pieces.length).flatMap((piece) => piece.parts);
  const instances = createInstances(app, parts, room.areas);
  instances.set(options.isOn('instanced'));
  const treasures = createTreasureView(duel, pieces.slice(room.pieces.length, afterReliquaries));
  const found = pieces.slice(afterReliquaries);
  const rise = createRise(room, duel);
  const finds = createFindView(duel, options.player, room.finds, found, rise);
  // What leaves remains casts by a shadow of its own, which goes with it (burnables.ts).
  const mergeShadows = addShadowProxies(app, worldBoxesOf(room, PIECES, BURNABLES), room.areas);
  mergeShadows(options.isOn('merged'));
  // After the layers of the proxies, one of which a shut door or a whole web casts from.
  const reads = options.reads ?? {};
  const spreads = (): boolean => options.isOn('char');
  const doors = await buildDoors(app, assets, duel, room.doorways, options.door, skipping, {
    numbers: options.burnable,
    boxes,
    reads,
    spreads,
  });
  const webs = await buildWebs(
    app,
    assets,
    duel,
    room.doorways,
    options.web,
    skipping,
    reads.doorOf,
  );
  const over = { pieces: thingWebStandings(room, boxes) };
  const halves = await buildPieces(app, assets, over, skipping);
  const thingWebs = createThingWebView(duel, room, boxes, halves, options.web, reads.webOf);
  // What burns has the colour of the torch that set it alight.
  const fire = new pc.Color().linear(new pc.Color(...entry(LIGHT_SOURCES, 'torch').colour));
  const blaze = createBlaze([...webs.fires, ...thingWebs.fires], () => options.web.burns, fire);
  const burnables = createBurnableView(
    duel,
    room,
    boxes,
    await buildBurnablePieces(app, assets, room, skipping),
    options.burnable,
    reads.burnableOf,
    spreads,
  );
  // A flask in the air for each pool, which is nowhere yet.
  const flask = {
    piece: entry(ITEMS, OIL).piece,
    position: { x: 0, y: 0, z: 0 },
    turn: 0 as const,
  };
  const thrown = await buildPieces(
    app,
    assets,
    { pieces: poolsOf(duel.sim).map(() => flask) },
    skipping,
  );
  const pools = createPoolView(app, duel, boxes, room.doorways, thrown, options.burnable, rise, {
    spreads,
    skipping,
    reads,
  });
  const lights = buildLights(app, room, boxes, duel, {
    ...options,
    rise,
    blaze,
    // The doors burn as the things do, by the lights that are lent to them.
    burnables: {
      most: burnables.most + doors.most + pools.most,
      specks: burnables.specks + doors.specks + pools.specks,
      add: (flames, specks, tick, part) => {
        burnables.add(flames, specks, tick, part);
        doors.add(flames, specks, tick, part);
        pools.add(flames, specks, tick, part);
      },
    },
  });
  const place = createPlacing(room.areas, boxes);
  const standing = withoutDrops(pieces, room.finds);
  const fixed = [...stone, ...thingsOfPieces(standing), ...burnables.walls, ...lights.looks];
  return {
    followLights: lights.follow,
    lightDrawn: lights.drawn,
    // After the things of the room come its doors, and after those the pools.
    thingDrawn: (thing) =>
      thing < room.burnables.length
        ? burnables.drawn(thing)
        : pools.drawnThing(thing) || doors.drawnThing(thing),
    warmLights: lights.warm,
    things: withWalls([
      ...[...fixed, ...thingWebs.walls].map((part) => ({
        ...part,
        ...place(part.boxes),
        door: false,
      })),
      // A web fades, is cut and is left out as a door is.
      ...[...doors.walls, ...webs.walls].map((part) => ({
        ...part,
        ...place(part.boxes),
        door: true,
      })),
    ]),
    place,
    loose: [...lights.loose, ...finds.loose, ...pools.loose],
    doors,
    webs: {
      ...webs,
      over: thingWebs.shown,
      follow: (part) => {
        webs.follow(part);
        thingWebs.follow(part);
      },
    },
    treasures,
    finds,
    burnables: burnables.shown,
    pools: pools.shown,
    rise,
    mergeShadows,
    instances,
  };
}
