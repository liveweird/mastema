// The fire of one thing that burns, as it is drawn (docs/design/look.md, "Things that burn"), for a
// barrel, a crate or a door. While it warms it smoulders: a patch of it chars and glows, from the
// side of the flame that warms it, and it gives off a few embers. While it burns it stands in flames
// and throws up embers, and it turns black by the time that it has burnt; black it stays, also when
// it is put out. One that a blow scatters has its flames gone at once, is black and bursts into
// embers that fly as far as it sets others alight. Nothing is made as it warms, catches or is burnt:
// the flames are cards of the views that the lights have, and the patch and the black are numbers of
// its meshes (render/char-patch.ts).
import type { Feel } from '@mastema/contracts';
import {
  type Box,
  type BurnableState,
  type Point,
  secondsToTicks,
  type Sim,
  TICKS_PER_SECOND,
} from '@mastema/sim';
import * as pc from 'playcanvas';

import { entry, LIGHT_SOURCES } from '../content';
import type { ShownBurnable } from '../debug/reports';
import type { FlameView } from '../render/flame-view';
import { flameStretch, shareOfPlain } from '../render/lights';
import {
  addBurst,
  addEmbers,
  type BurstShown,
  type EmbersShown,
  type SpeckView,
} from '../render/speck-view';
import type { EmberSpace } from '../render/specks';
import type { Embers, Tongue } from './light-looks';
import type { DrawnPiece } from './pieces';

/** How long its flames take to stand up, and how long before its end they sink, in seconds. */
const RISES = 0.4;
const SINKS = 1.5;
/** How high they still are on its last tick, as a share. */
const LOW = 0.35;
/** How often its glow swells a second, and by how much of itself. */
const BREATHES = 1.1;
const BREATH = 0.25;
/** How far the patch of one that warms spreads, in metres: as its heat begins, and more by its end. */
const PATCH = 0.2;
const SPREADS = 0.45;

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

/** Writes into `out` the place on these boxes that is nearest to `to`. */
function nearestOn(boxes: readonly Box[], to: Point, out: Float32Array): void {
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
 * The patch of one with so much heat in it, from 0 to 1, its flames' side at `from`. Its place is
 * found whether or not it `spreads`, for embers rise from there. It spreads and
 * chars with the heat, and its embers give off the colour of its fire, deeper than a flame, for an
 * ember is redder: `glows` is how much of that, and `charred` how black the thing is all over.
 */
function spread(
  { at, wood, glow }: Patch,
  boxes: readonly Box[],
  from: Point | null,
  spreads: boolean,
  warmth: number,
  glows: number,
  charred: number,
  black: Feel['burnable']['charred'],
  fire: pc.Color,
): void {
  if (from) nearestOn(boxes, from, at);
  // Charred all over and with its embers out it shows nothing: its pixels are spared the noise.
  const shows = charred < 1 || glows > 0;
  at[3] = spreads && from && warmth > 0 && shows ? PATCH + SPREADS * warmth : 0;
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

/** What the fire of one thing is drawn with. */
export interface Burns {
  /** Its place among the things of the run that burn. */
  readonly thing: number;
  /** The place of the first of its tongues among those of all, so that no two waver alike. */
  readonly first: number;
  /** What chars of it. */
  readonly parts: DrawnPiece['parts'];
  /** The boxes on which its patch begins. */
  readonly boxes: readonly Box[];
  /** The id of the light source of its fire. */
  readonly source: string;
  /** Where its flame is. */
  readonly flame: Point;
  /** Its flames and embers while it burns, measured from its flame. */
  readonly fire: { readonly tongues: readonly Tongue[]; readonly embers: Embers };
  /**
   * Where the embers of one that smoulders rise, from its flame. Or, with `atPatch`, from the place
   * where its patch begins.
   */
  readonly smoulder: EmberSpace;
  readonly atPatch?: boolean;
  /** How far its embers fly as a blow scatters it, in metres. Without it no blow does. */
  readonly scatters?: number | undefined;
}

export interface ThingFire {
  /** The most tongues of flame and the most embers that it ever adds. */
  readonly most: number;
  readonly specks: number;
  /**
   * Chars it, and adds its flames and embers to these views, as it is in `state`, `part` of the way
   * through this tick, with `share` of it drawn. A view that is `null` is switched off. `spreads` is
   * whether its patch does: the switch `char`. It allocates nothing.
   */
  readonly add: (
    sim: Sim,
    state: BurnableState,
    flames: FlameView | null,
    specks: SpeckView | null,
    tick: number,
    part: number,
    share: number,
    spreads: boolean,
  ) => void;
  /** It as it was last drawn. */
  readonly shown: () => ShownBurnable;
}

/** The fire of one thing. `numbers` are read where they are used. */
export function createThingFire(sim: Sim, burns: Burns, numbers: Feel['burnable']): ThingFire {
  const { thing, first, boxes, flame, fire, atPatch = false } = burns;
  const colour = new pc.Color().linear(new pc.Color(...entry(LIGHT_SOURCES, burns.source).colour));
  const meshes: Charring[] = burns.parts.map(({ mesh, surface }) => ({
    mesh,
    whole: new pc.Color().linear(surface.whole.diffuse),
    colour: new Float32Array(3),
  }));
  const patch: Patch = {
    at: new Float32Array(4),
    wood: new Float32Array(4),
    glow: new Float32Array(4),
  };
  const seed = sim.lights.length + thing;
  const embers: EmbersShown & { share: number } = {
    ...fire.embers,
    seed,
    at: flame,
    colour,
    share: 0,
  };
  const patchAt = { ...flame };
  const smoulder: EmbersShown & { share: number } = {
    count: numbers.smoulder.embers,
    space: burns.smoulder,
    seed,
    at: atPatch ? patchAt : flame,
    colour,
    share: 0,
  };
  /** What bursts out of it as a blow scatters it: none of one that no blow scatters. */
  const burst: BurstShown & { share: number } = {
    count: burns.scatters === undefined ? 0 : numbers.burst.embers,
    reach: burns.scatters ?? 0,
    seed,
    at: flame,
    top: fire.embers.space.to,
    colour,
    share: 0,
  };
  /** The heat in it, and whether its patch could spread, as last drawn. */
  let warmed = 0;
  let spreading = true;
  // Nothing is as it is drawn yet.
  let charred = Number.NaN;
  let glow = Number.NaN;
  let flameCount = 0;
  let stage: ShownBurnable['stage'] = 'whole';

  return {
    most: fire.tongues.length,
    // One smoulders, burns or bursts, and all are counted, for the views are as large from the load
    // on.
    specks: embers.count + smoulder.count + burst.count,
    add: (running, state, flames, specks, tick, part, share, spreads) => {
      const now = tick - 1 + part;
      const seconds = Math.max(0, now) / TICKS_PER_SECOND;
      const burning = state.stage === 'burning';
      const passed = now - state.since;
      // By all that it has burnt, between two ticks while it burns, but on the tick on which it
      // catches, which takes none of its fuel.
      const ran = burning && state.since < tick ? state.burned - 1 + part : state.burned;
      const chars = Math.max(1, secondsToTicks(numbers.chars));
      const black = state.stage === 'burnt' ? 1 : Math.min(1, ran / chars);
      stage = state.stage;
      // What warmed it goes on glowing until its flames stand.
      const stands = burning ? Math.min(1, Math.max(0, passed / secondsToTicks(RISES))) : 0;
      const heat = state.warmth * (burning ? 1 - stands : 1);
      const breath = 1 - BREATH * (0.5 + 0.5 * Math.sin(seconds * BREATHES * 2 * Math.PI + thing));
      // The square, so that the first of the heat hardly shows and the last of it is plain.
      const glows = heat * heat * breath;
      const { warmth } = state;
      const stays = black === charred && glows === glow;
      if (!stays || warmth !== warmed || spreads !== spreading) {
        charred = black;
        glow = glows;
        warmed = warmth;
        spreading = spreads;
        const gives = heat * breath * numbers.smoulder.glow;
        spread(patch, boxes, state.from, spreads, warmth, gives, black, numbers.charred, colour);
        for (let i = 0; i < meshes.length; i++) {
          const mesh = meshes[i];
          if (mesh) paint(mesh, black, numbers.charred, patch);
        }
        patchAt.x = patch.at[0] ?? 0;
        patchAt.y = patch.at[1] ?? 0;
        patchAt.z = patch.at[2] ?? 0;
      }
      // One whose patch has no place to begin has none of its embers either.
      if (specks && heat > 0 && share > 0 && (!atPatch || state.from)) {
        smoulder.share = heat * share;
        addEmbers(specks, smoulder, seconds);
      }
      if (specks && state.scattered && share > 0) {
        const past = Math.max(0, passed) / secondsToTicks(numbers.burst.seconds);
        if (past < 1) {
          burst.share = share;
          addBurst(specks, burst, past);
        }
      }
      flameCount = 0;
      if (!burning || share === 0) return;
      const left = Math.min(1, (state.fuel + 1 - part) / secondsToTicks(SINKS));
      const height = stands * (LOW + (1 - LOW) * left);
      // It flickers as its light does; one that has none burns evenly.
      const light = state.light < 0 ? undefined : running.lights[state.light];
      const stretch = height * (light ? flameStretch(light) : 1);
      const bright = light ? shareOfPlain(light) : 1;
      if (flames) {
        for (let i = 0; i < fire.tongues.length; i++) {
          const tongue = fire.tongues[i];
          if (!tongue) continue;
          flames.add(tongue, state.flame, colour, stretch, bright, first + i, 0, share);
          flameCount += 1;
        }
      }
      if (specks) {
        embers.share = bright * share * height;
        addEmbers(specks, embers, seconds);
      }
    },
    shown: () => ({
      stage,
      charred: charred || 0,
      glow: glow || 0,
      flames: flameCount,
    }),
  };
}
