// The things of a room that burn, as they are drawn (docs/design/look.md, "Things that burn"). Each is
// a piece of the room from the load on. While it warms it smoulders: it glows and gives off a few
// embers. While it burns it stands in flames and throws up embers, and it turns black; black it stays.
// Nothing is made as it warms, catches or is burnt: the flames are cards of the views that the lights
// have, and the glow and the black are colours of its meshes.
import type { Feel, Room, RoomBox } from '@mastema/contracts';
import { type BurnableState, burnableOf, secondsToTicks, TICKS_PER_SECOND } from '@mastema/sim';
import * as pc from 'playcanvas';

import { BURNABLES, entry, LIGHT_SOURCES, PIECES } from '../content';
import type { ShownBurnable } from '../debug/reports';
import type { Duel } from '../duel';
import type { Assets } from '../assets';
import { markAsFigure } from '../render/fire-mark';
import type { FlameView } from '../render/flame-view';
import { flameStretch, shareOfPlain } from '../render/lights';
import { addEmbers, type EmbersShown, type SpeckView } from '../render/speck-view';
import type { Fadeable } from '../render/wall-fade';
import { boxesOfPiece, burnablePiecesOf } from '../world/pieces';
import { fireOn, type Tongue } from './light-looks';
import { buildPieces, type DrawnPiece, type Skipping } from './pieces';

/** How long its flames take to stand up, and how long before its end they sink, in seconds. */
const RISES = 0.4;
const SINKS = 1.5;
/** How high they still are on its last tick, as a share. */
const LOW = 0.35;
/** How high over its top the embers of one that smoulders rise, in metres. */
const SMOULDERS_TO = 0.5;
/** How often its glow swells a second, and by how much of itself. */
const BREATHES = 1.1;
const BREATH = 0.25;
/** How much of its red one loses as it warms to catching, and of its green and blue. */
const DARKENS = 0.4;
const REDDENS = 0.85;

export interface BurnableView {
  /** Each thing, as a thing of the room that the cut takes. */
  readonly walls: readonly Fadeable[];
  /** The most tongues of flame and the most embers that it ever adds. */
  readonly most: number;
  readonly specks: number;
  /**
   * Blackens them, and adds the flames and embers of those that burn to these views, `part` of the
   * way through this tick. A view that is `null` is switched off. It allocates nothing.
   */
  readonly add: (
    flames: FlameView | null,
    specks: SpeckView | null,
    tick: number,
    part: number,
  ) => void;
  /** Each as it was last drawn, in their order. */
  readonly shown: () => readonly ShownBurnable[];
}

/** One mesh of a thing, with the colour that it has whole and the numbers that its material gets. */
interface Charring {
  readonly mesh: DrawnPiece['parts'][number]['mesh'];
  readonly whole: pc.Color;
  readonly colour: Float32Array;
  readonly glow: Float32Array;
}

interface Drawn {
  readonly meshes: readonly Charring[];
  readonly tongues: readonly Tongue[];
  readonly embers: EmbersShown & { share: number };
  /** Those of it while it smoulders. */
  readonly smoulder: EmbersShown & { share: number };
  /** The colour of its fire, linear. */
  readonly colour: pc.Color;
  /** The share of it that is drawn. */
  share: number;
  stage: ShownBurnable['stage'];
  charred: number;
  /** How much it glows, from 0 to 1. */
  glow: number;
  flames: number;
}

/**
 * A part turns so far to the black, from 0 (as whole) to 1, and is so hot, from 0 to 1: it reddens and
 * gives off the colour of its fire, deeper than a flame, for an ember is redder. Both are numbers of
 * its material, never a new one.
 */
function paint(
  { mesh, whole, colour, glow }: Charring,
  charred: number,
  black: Feel['burnable']['charred'],
  hot: number,
  shine: number,
  fire: pc.Color,
): void {
  const left = 1 - REDDENS * hot;
  colour[0] = whole.r * (1 + (black[0] - 1) * charred) * (1 - DARKENS * hot);
  colour[1] = whole.g * (1 + (black[1] - 1) * charred) * left;
  colour[2] = whole.b * (1 + (black[2] - 1) * charred) * left;
  mesh.setParameter('material_diffuse', colour);
  glow[0] = fire.r * hot * shine;
  glow[1] = fire.g * fire.g * hot * shine;
  glow[2] = fire.b * fire.b * hot * shine;
  mesh.setParameter('material_emissive', glow);
}

/**
 * Loads and draws the pieces of the things that burn, one for each in their order. Their materials are
 * their own, and marked as a figure's are: in a pale room what glows there would turn pink.
 */
export async function buildBurnablePieces(
  app: pc.AppBase,
  assets: Assets,
  room: Pick<Room, 'burnables'>,
  skipping: Skipping,
): Promise<DrawnPiece[]> {
  const standings = burnablePiecesOf(room, BURNABLES);
  const pieces = await buildPieces(app, assets, { pieces: standings }, skipping);
  const surfaces = new Set(pieces.flatMap(({ parts }) => parts.map(({ surface }) => surface)));
  for (const { whole, dithered } of surfaces) {
    markAsFigure(app.graphicsDevice, whole);
    markAsFigure(app.graphicsDevice, dithered);
  }
  return pieces;
}

/**
 * Draws the things that burn with these pieces, one for each in their order. `numbers` are read
 * where they are used: the debug panel changes them while the game runs. `read` says how each is.
 */
export function createBurnableView(
  duel: Pick<Duel, 'sim'>,
  room: Room,
  boxes: readonly RoomBox[],
  pieces: readonly DrawnPiece[],
  numbers: Feel['burnable'],
  read: typeof burnableOf = burnableOf,
): BurnableView {
  const walls: Fadeable[] = [];
  const state: BurnableState = {
    kind: '',
    flame: { x: 0, y: 0, z: 0 },
    stage: 'whole',
    since: 0,
    fuel: 0,
    light: -1,
    warmth: 0,
  };
  const all = burnablePiecesOf(room, BURNABLES).map((standing, thing): Drawn => {
    const piece = pieces[thing];
    if (!piece || !read(duel.sim, thing, state)) {
      throw new Error(`The thing ${String(thing)} that burns is not there to be drawn`);
    }
    const { light } = entry(BURNABLES, state.kind);
    const colour = new pc.Color().linear(
      new pc.Color(...entry(LIGHT_SOURCES, light.source).colour),
    );
    const flame = { ...state.flame };
    const fire = fireOn(light.above, flame, boxes);
    const drawn: Drawn = {
      meshes: piece.parts.map(({ mesh, surface }) => ({
        mesh,
        whole: new pc.Color().linear(surface.whole.diffuse),
        colour: new Float32Array(3),
        glow: new Float32Array(3),
      })),
      tongues: fire.tongues,
      embers: { ...fire.embers, seed: duel.sim.lights.length + thing, at: flame, colour, share: 0 },
      smoulder: {
        count: numbers.smoulder.embers,
        // From its top, a little way up: its flame is `above` over that.
        space: {
          radius: fire.embers.space.radius,
          from: -light.above,
          to: SMOULDERS_TO - light.above,
        },
        seed: duel.sim.lights.length + thing,
        at: flame,
        colour,
        share: 0,
      },
      colour,
      share: 1,
      stage: 'whole',
      // Nothing is as it is drawn yet.
      charred: Number.NaN,
      glow: Number.NaN,
      flames: 0,
    };
    walls.push({
      boxes: boxesOfPiece(standing, PIECES),
      mayHide: false,
      setOpacity: (share) => {
        drawn.share = share;
        piece.setOpacity(share);
      },
    });
    return drawn;
  });

  return {
    walls,
    most: all.reduce((sum, { tongues }) => sum + tongues.length, 0),
    // One smoulders or burns, and both are counted, for the views are as large from the load on.
    specks: all.reduce((sum, { embers, smoulder }) => sum + embers.count + smoulder.count, 0),
    add: (flames, specks, tick, part) => {
      const { sim } = duel;
      const now = tick - 1 + part;
      const seconds = Math.max(0, now) / TICKS_PER_SECOND;
      let seed = 0;
      for (let thing = 0; thing < all.length; thing++) {
        const drawn = all[thing];
        if (!drawn || !read(sim, thing, state)) continue;
        const burning = state.stage === 'burning';
        const passed = now - state.since;
        let charred = state.stage === 'burnt' ? 1 : 0;
        if (burning) {
          charred = Math.min(1, Math.max(0, passed / Math.max(1, secondsToTicks(numbers.chars))));
        }
        drawn.stage = state.stage;
        // What warmed it goes on glowing until its flames stand.
        const stands = burning ? Math.min(1, Math.max(0, passed / secondsToTicks(RISES))) : 0;
        const heat = state.warmth * (burning ? 1 - stands : 1);
        const breath =
          1 - BREATH * (0.5 + 0.5 * Math.sin(seconds * BREATHES * 2 * Math.PI + thing));
        // The square, so that the first of the heat hardly shows and the last of it is plain.
        const glow = heat * heat * breath;
        if (charred !== drawn.charred || glow !== drawn.glow) {
          drawn.charred = charred;
          drawn.glow = glow;
          for (let i = 0; i < drawn.meshes.length; i++) {
            const mesh = drawn.meshes[i];
            if (mesh) {
              paint(mesh, charred, numbers.charred, glow, numbers.smoulder.glow, drawn.colour);
            }
          }
        }
        if (specks && heat > 0 && drawn.share > 0) {
          drawn.smoulder.share = heat * drawn.share;
          addEmbers(specks, drawn.smoulder, seconds);
        }
        drawn.flames = 0;
        // Each tongue of the room has a seed of its own, whether it burns or not.
        const first = seed;
        seed += drawn.tongues.length;
        if (!burning || drawn.share === 0) continue;
        const left = Math.min(1, (state.fuel + 1 - part) / secondsToTicks(SINKS));
        const height = stands * (LOW + (1 - LOW) * left);
        // It flickers as its light does; one that has none burns evenly.
        const light = state.light < 0 ? undefined : sim.lights[state.light];
        const stretch = height * (light ? flameStretch(light) : 1);
        const share = light ? shareOfPlain(light) : 1;
        if (flames) {
          for (let i = 0; i < drawn.tongues.length; i++) {
            const tongue = drawn.tongues[i];
            if (!tongue) continue;
            flames.add(
              tongue,
              state.flame,
              drawn.colour,
              stretch,
              share,
              first + i,
              0,
              drawn.share,
            );
            drawn.flames += 1;
          }
        }
        if (specks) {
          drawn.embers.share = share * drawn.share * height;
          addEmbers(specks, drawn.embers, seconds);
        }
      }
    },
    shown: () =>
      all.map(({ stage, charred, glow, flames }) => ({
        stage,
        charred: charred || 0,
        glow: glow || 0,
        flames,
      })),
  };
}
