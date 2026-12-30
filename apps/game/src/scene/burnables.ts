// The things of a room that burn, as they are drawn (docs/design/look.md, "Things that burn"). Each is
// a piece of the room from the load on. While it burns it stands in flames and throws up embers, and
// it turns black; black it stays. Nothing is made as it catches or as it is burnt: the flames are
// cards of the views that the lights have, and the black is a colour of its meshes.
import type { Feel, Room, RoomBox } from '@mastema/contracts';
import { type BurnableState, burnableOf, secondsToTicks, TICKS_PER_SECOND } from '@mastema/sim';
import * as pc from 'playcanvas';

import { BURNABLES, entry, LIGHT_SOURCES, PIECES } from '../content';
import type { ShownBurnable } from '../debug/reports';
import type { Duel } from '../duel';
import type { FlameView } from '../render/flame-view';
import { flameStretch, shareOfPlain } from '../render/lights';
import { addEmbers, type EmbersShown, type SpeckView } from '../render/speck-view';
import type { Fadeable } from '../render/wall-fade';
import { boxesOfPiece, burnablePiecesOf } from '../world/pieces';
import { fireOn, type Tongue } from './light-looks';
import type { DrawnPiece } from './pieces';

/** How long its flames take to stand up, and how long before its end they sink, in seconds. */
const RISES = 0.4;
const SINKS = 1.5;
/** How high they still are on its last tick, as a share. */
const LOW = 0.35;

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
}

interface Drawn {
  readonly meshes: readonly Charring[];
  readonly tongues: readonly Tongue[];
  readonly embers: EmbersShown & { share: number };
  /** The colour of its fire, linear. */
  readonly colour: pc.Color;
  /** The share of it that is drawn. */
  share: number;
  stage: ShownBurnable['stage'];
  charred: number;
  flames: number;
}

/** A part turns so far to this colour, from 0 (as whole) to 1: a number, never a new material. */
function blacken(
  { mesh, whole, colour }: Charring,
  charred: number,
  black: Feel['burnable']['charred'],
): void {
  colour[0] = whole.r * (1 + (black[0] - 1) * charred);
  colour[1] = whole.g * (1 + (black[1] - 1) * charred);
  colour[2] = whole.b * (1 + (black[2] - 1) * charred);
  mesh.setParameter('material_diffuse', colour);
}

/**
 * Draws the things that burn with these pieces, one for each in their order. `numbers` are read
 * where they are used: the debug panel changes them while the game runs.
 */
export function createBurnableView(
  duel: Pick<Duel, 'sim'>,
  room: Room,
  boxes: readonly RoomBox[],
  pieces: readonly DrawnPiece[],
  numbers: Feel['burnable'],
): BurnableView {
  const walls: Fadeable[] = [];
  const state: BurnableState = {
    kind: '',
    flame: { x: 0, y: 0, z: 0 },
    stage: 'whole',
    since: 0,
    fuel: 0,
    light: -1,
  };
  const all = burnablePiecesOf(room, BURNABLES).map((standing, thing): Drawn => {
    const piece = pieces[thing];
    if (!piece || !burnableOf(duel.sim, thing, state)) {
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
      })),
      tongues: fire.tongues,
      embers: { ...fire.embers, seed: duel.sim.lights.length + thing, at: flame, colour, share: 0 },
      colour,
      share: 1,
      stage: 'whole',
      // Nothing is as it is drawn yet.
      charred: Number.NaN,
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
    specks: all.reduce((sum, { embers }) => sum + embers.count, 0),
    add: (flames, specks, tick, part) => {
      const { sim } = duel;
      const now = tick - 1 + part;
      const seconds = Math.max(0, now) / TICKS_PER_SECOND;
      let seed = 0;
      for (let thing = 0; thing < all.length; thing++) {
        const drawn = all[thing];
        if (!drawn || !burnableOf(sim, thing, state)) continue;
        const burning = state.stage === 'burning';
        const passed = now - state.since;
        let charred = state.stage === 'burnt' ? 1 : 0;
        if (burning) {
          charred = Math.min(1, Math.max(0, passed / Math.max(1, secondsToTicks(numbers.chars))));
        }
        drawn.stage = state.stage;
        if (charred !== drawn.charred) {
          drawn.charred = charred;
          for (let i = 0; i < drawn.meshes.length; i++) {
            const mesh = drawn.meshes[i];
            if (mesh) blacken(mesh, charred, numbers.charred);
          }
        }
        drawn.flames = 0;
        // Each tongue of the room has a seed of its own, whether it burns or not.
        const first = seed;
        seed += drawn.tongues.length;
        if (!burning || drawn.share === 0) continue;
        const stands = Math.min(1, Math.max(0, passed / secondsToTicks(RISES)));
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
      all.map(({ stage, charred, flames }) => ({ stage, charred: charred || 0, flames })),
  };
}
