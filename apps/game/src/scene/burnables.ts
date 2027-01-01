// The things of a room that burn, as they are drawn (docs/design/look.md, "Things that burn"). Each is
// a piece of the room from the load on. While it warms it smoulders: a patch of it chars and glows,
// from the side of the flame that warms it, and it gives off a few embers. While it burns it stands
// in flames and throws up embers, and it turns black by the time that it has burnt; black it stays,
// also when it is put out. One that a blow scatters has its flames gone at once, is black and bursts
// into embers that fly as far as it sets others alight. Nothing is made as it warms, catches or is
// burnt: the flames are cards of
// the views that the lights have, and the patch and the black are numbers of its meshes
// (render/char-patch.ts).
import type { Feel, Room, RoomBox } from '@mastema/contracts';
import {
  type BurnableState,
  burnableOf,
  type Point,
  secondsToTicks,
  TICKS_PER_SECOND,
} from '@mastema/sim';
import * as pc from 'playcanvas';

import { BURNABLES, entry, LIGHT_SOURCES, PIECES } from '../content';
import type { ShownBurnable } from '../debug/reports';
import type { Duel } from '../duel';
import type { Assets } from '../assets';
import { markToChar } from '../render/char-patch';
import { markAsFigure } from '../render/fire-mark';
import type { FlameView } from '../render/flame-view';
import { flameStretch, shareOfPlain } from '../render/lights';
import {
  addBurst,
  addEmbers,
  type BurstShown,
  type EmbersShown,
  type SpeckView,
} from '../render/speck-view';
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
/** How far the patch of one that warms spreads, in metres: as its heat begins, and more by its end. */
const PATCH = 0.2;
const SPREADS = 0.45;

export interface BurnableView {
  /** Each thing, as a thing of the room that the cut takes. */
  readonly walls: readonly Fadeable[];
  /** The most tongues of flame and the most embers that it ever adds. */
  readonly most: number;
  readonly specks: number;
  /**
   * Chars them, and adds the flames and embers of those that burn to these views, `part` of the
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
  /** Whether anything of the thing in this place is drawn: not while all of it is cut. */
  readonly drawn: (thing: number) => boolean;
}

/** One mesh of a thing, with the colour that it has whole and the one that its material gets. */
interface Charring {
  readonly mesh: DrawnPiece['parts'][number]['mesh'];
  readonly whole: pc.Color;
  readonly colour: Float32Array;
}

/** The numbers of its patch, the same for all its meshes: see render/char-patch.ts. */
interface Patch {
  readonly at: Float32Array;
  readonly wood: Float32Array;
  readonly glow: Float32Array;
}

interface Drawn {
  readonly meshes: readonly Charring[];
  /** Its boxes, on which its patch begins. */
  readonly boxes: readonly RoomBox[];
  readonly patch: Patch;
  /** The heat in it, as last drawn. */
  warmth: number;
  /** Whether its patch could spread, as last drawn. */
  spread: boolean;
  readonly tongues: readonly Tongue[];
  readonly embers: EmbersShown & { share: number };
  /** Those of it while it smoulders. */
  readonly smoulder: EmbersShown & { share: number };
  /** What bursts out of it as a blow scatters it: none of one that no blow scatters. */
  readonly burst: BurstShown & { share: number };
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

/** Writes into `out` the place on these boxes that is nearest to `to`. */
function nearestOn(boxes: readonly RoomBox[], to: Point, out: Float32Array): void {
  let nearest = Infinity;
  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i];
    if (!box) continue;
    const { centre, size } = box;
    const x = Math.min(centre.x + size.x / 2, Math.max(centre.x - size.x / 2, to.x));
    const y = Math.min(centre.y + size.y / 2, Math.max(centre.y - size.y / 2, to.y));
    const z = Math.min(centre.z + size.z / 2, Math.max(centre.z - size.z / 2, to.z));
    const apart = (x - to.x) ** 2 + (y - to.y) ** 2 + (z - to.z) ** 2;
    if (apart >= nearest) continue;
    nearest = apart;
    out[0] = x;
    out[1] = y;
    out[2] = z;
  }
}

/**
 * The patch of one with so much heat in it, from 0 to 1, its flames' side at `from`. It spreads and
 * chars with the heat, and its embers give off the colour of its fire, deeper than a flame, for an
 * ember is redder: `glows` is how much of that, and `charred` how black the thing is all over.
 */
function spread(
  { at, wood, glow }: Patch,
  boxes: readonly RoomBox[],
  from: Point | null,
  warmth: number,
  glows: number,
  charred: number,
  black: Feel['burnable']['charred'],
  fire: pc.Color,
): void {
  if (from) nearestOn(boxes, from, at);
  // Charred all over and with its embers out it shows nothing: its pixels are spared the noise.
  const shows = charred < 1 || glows > 0;
  at[3] = from && warmth > 0 && shows ? PATCH + SPREADS * warmth : 0;
  wood[0] = black[0];
  wood[1] = black[1];
  wood[2] = black[2];
  // Charred well before it catches, for its embers to lie on something dark.
  wood[3] = Math.min(1, 2 * warmth);
  glow[0] = fire.r * glows;
  glow[1] = (fire.g / 2) * glows;
  glow[2] = fire.b * fire.b * glows;
  glow[3] = charred;
}

/**
 * A part turns so far to the black, from 0 (as whole) to 1, and takes the numbers of the patch of its
 * thing. All are numbers of its material, never a new one.
 */
function paint(
  { mesh, whole, colour }: Charring,
  charred: number,
  black: Feel['burnable']['charred'],
  patch: Patch,
): void {
  colour[0] = whole.r * (1 + (black[0] - 1) * charred);
  colour[1] = whole.g * (1 + (black[1] - 1) * charred);
  colour[2] = whole.b * (1 + (black[2] - 1) * charred);
  mesh.setParameter('material_diffuse', colour);
  mesh.setParameter('charAt', patch.at);
  mesh.setParameter('charWood', patch.wood);
  mesh.setParameter('charGlow', patch.glow);
}

/**
 * Loads and draws the pieces of the things that burn, one for each in their order. Their materials are
 * their own, and marked as a figure's are: in a pale room what glows there would turn pink. And each
 * can char from one side.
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
    for (const material of [whole, dithered]) {
      markAsFigure(app.graphicsDevice, material);
      markToChar(app.graphicsDevice, material);
    }
  }
  return pieces;
}

/**
 * Draws the things that burn with these pieces, one for each in their order. `numbers` are read
 * where they are used: the debug panel changes them while the game runs. `read` says how each is,
 * and `spreads` whether a patch does: the switch `char`.
 */
export function createBurnableView(
  duel: Pick<Duel, 'sim'>,
  room: Room,
  boxes: readonly RoomBox[],
  pieces: readonly DrawnPiece[],
  numbers: Feel['burnable'],
  read: typeof burnableOf = burnableOf,
  spreads: () => boolean = () => true,
): BurnableView {
  const walls: Fadeable[] = [];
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
  const all = burnablePiecesOf(room, BURNABLES).map((standing, thing): Drawn => {
    const piece = pieces[thing];
    if (!piece || !read(duel.sim, thing, state)) {
      throw new Error(`The thing ${String(thing)} that burns is not there to be drawn`);
    }
    const { light, scatter } = entry(BURNABLES, state.kind);
    const colour = new pc.Color().linear(
      new pc.Color(...entry(LIGHT_SOURCES, light.source).colour),
    );
    const flame = { ...state.flame };
    const fire = fireOn(light.above, flame, boxes);
    const own = boxesOfPiece(standing, PIECES);
    const drawn: Drawn = {
      meshes: piece.parts.map(({ mesh, surface }) => ({
        mesh,
        whole: new pc.Color().linear(surface.whole.diffuse),
        colour: new Float32Array(3),
      })),
      boxes: own,
      patch: { at: new Float32Array(4), wood: new Float32Array(4), glow: new Float32Array(4) },
      warmth: 0,
      spread: true,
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
      burst: {
        count: scatter ? numbers.burst.embers : 0,
        reach: scatter?.radius ?? 0,
        seed: duel.sim.lights.length + thing,
        at: flame,
        top: fire.embers.space.to,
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
      boxes: own,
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
    // One smoulders, burns or bursts, and all are counted, for the views are as large from the load
    // on.
    specks: all.reduce(
      (sum, { embers, smoulder, burst }) => sum + embers.count + smoulder.count + burst.count,
      0,
    ),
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
        // By all that it has burnt, between two ticks while it burns, but on the tick on which it
        // catches, which takes none of its fuel.
        const ran = burning && state.since < tick ? state.burned - 1 + part : state.burned;
        const chars = Math.max(1, secondsToTicks(numbers.chars));
        const charred = state.stage === 'burnt' ? 1 : Math.min(1, ran / chars);
        drawn.stage = state.stage;
        // What warmed it goes on glowing until its flames stand.
        const stands = burning ? Math.min(1, Math.max(0, passed / secondsToTicks(RISES))) : 0;
        const heat = state.warmth * (burning ? 1 - stands : 1);
        const breath =
          1 - BREATH * (0.5 + 0.5 * Math.sin(seconds * BREATHES * 2 * Math.PI + thing));
        // The square, so that the first of the heat hardly shows and the last of it is plain.
        const glow = heat * heat * breath;
        const { warmth } = state;
        const on = spreads();
        const stays = charred === drawn.charred && glow === drawn.glow;
        if (!stays || warmth !== drawn.warmth || on !== drawn.spread) {
          drawn.charred = charred;
          drawn.glow = glow;
          drawn.warmth = warmth;
          drawn.spread = on;
          // Without a side there is no patch.
          const from = on ? state.from : null;
          const embers = heat * breath * numbers.smoulder.glow;
          const { patch, colour } = drawn;
          spread(patch, drawn.boxes, from, warmth, embers, charred, numbers.charred, colour);
          for (let i = 0; i < drawn.meshes.length; i++) {
            const mesh = drawn.meshes[i];
            if (mesh) paint(mesh, charred, numbers.charred, patch);
          }
        }
        if (specks && heat > 0 && drawn.share > 0) {
          drawn.smoulder.share = heat * drawn.share;
          addEmbers(specks, drawn.smoulder, seconds);
        }
        if (specks && state.scattered && drawn.share > 0) {
          const past = Math.max(0, passed) / secondsToTicks(numbers.burst.seconds);
          if (past < 1) {
            drawn.burst.share = drawn.share;
            addBurst(specks, drawn.burst, past);
          }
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
    drawn: (thing) => (all[thing]?.share ?? 0) > 0,
    shown: () =>
      all.map(({ stage, charred, glow, flames }) => ({
        stage,
        charred: charred || 0,
        glow: glow || 0,
        flames,
      })),
  };
}
