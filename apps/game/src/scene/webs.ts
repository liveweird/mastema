// The webs across doorways as they are drawn: two halves from the jambs that meet in the middle, and
// the shadow proxy of the doorway's box while the web is whole. Cut, the halves tear apart and stay
// as tatters at the jambs for good; burnt, they blaze and leave short stubs at the head. As a door, a
// web is drawn as it is, not as the player's character last saw it (docs/design/look.md).
import type { Feel, RoomDoorway, RoomPiece } from '@mastema/contracts';
import { type Box, doorOf, type DoorState, secondsToTicks } from '@mastema/sim';
import * as pc from 'playcanvas';

import type { Assets } from '../assets';
import type { ShownWeb } from '../debug/reports';
import type { Duel } from '../duel';
import type { Fadeable } from '../render/wall-fade';
import { type Fire, NEVER } from './blaze';
import { alongOf, doorwayFadeable, doorwayProxy, type Leaf, turnTowardsMiddle } from './doors';
import type { Tongue } from './light-looks';
import { buildPieces, type Skipping } from './pieces';
import { proxyMaterial } from './shadow-proxies';

export interface WebView {
  /** Brings the webs up to the simulated ones, `part` of the way through the last tick. */
  readonly follow: (part: number) => void;
  /** Each web, which may fade as a wall does, and is read from before it. */
  readonly walls: readonly Fadeable[];
  /** What fire can take of them (blaze.ts). */
  readonly fires: readonly Fire[];
  /** Each web as it was last drawn, in the order of the doorways. */
  readonly shown: () => readonly ShownWeb[];
}

const HALF = 'web-half';
/**
 * What the model of a half is built for, in metres: half of a doorway 2.1 m wide, from its jamb at
 * -x to its middle, whose box is 3.3 m high and has its middle that far over the floor.
 */
const MODEL = { width: 1.05, height: 3.3, middle: 1.35, top: 3 } as const;
/** How much of its width is left of a half that is torn: the tatters at its jamb. */
export const TATTER = 0.17;
/**
 * What the two tatters are like, that at the lower end of a doorway first: how much of its height is
 * left of one, hanging from the top, and by how many degrees it hangs into the opening. They differ,
 * or the two would read as posts of the doorway and not as what is left of a web.
 */
const HANGS = [
  { height: 0.7, lean: 4 },
  { height: 0.86, lean: 2.5 },
] as const;
/** What is left of each half of a web that was burnt: a stub at the head of its jamb. */
const CHARRED = [
  { width: 0.1, height: 0.1, lean: 8 },
  { width: 0.08, height: 0.14, lean: 5 },
] as const;
/** How much thicker a tatter is than the web was, for the silk is bunched up. It stays in the wall. */
const BUNCHED = 1.35;

const hasWeb = ({ door }: RoomDoorway): boolean => door === 'web';

/** The halves to be drawn: two for each doorway with a web, in the order of the doorways. */
export const webStandings = (doorways: readonly RoomDoorway[]): RoomPiece[] =>
  doorways
    .filter(hasWeb)
    .flatMap(({ centre }) => [0, 1].map(() => ({ piece: HALF, position: centre, turn: 0 })));

interface Web {
  /** Its place among the doorways. */
  readonly doorway: number;
  readonly box: Box;
  /** The long axis of its box. */
  readonly along: 'x' | 'z';
  /** The half at the lower end, and then that at the upper. */
  readonly halves: readonly Leaf[];
  readonly proxy: pc.Entity;
  readonly fire: Fire;
  /** How far it is torn, from 0 (whole) to 1 (to tatters), as last drawn, and whether by fire. */
  torn: number;
  burned: boolean;
  whole: boolean;
}

/** Room for `tear` to work in. */
const AXIS = new pc.Quat();
const TURN = new pc.Quat();
const CORNER = new pc.Vec3();

/**
 * Puts both halves where they belong once the web is `torn` so far. Each keeps its upper outer
 * corner at the head of its jamb, shrinks towards it and hangs from it.
 */
function tear({ box, along, halves }: Web, torn: number, burned: boolean): void {
  // It snaps back at once and settles slowly.
  const gone = 1 - (1 - torn) * (1 - torn);
  const height = box.size.y / MODEL.height;
  const foot = box.centre.y - MODEL.middle * height;
  for (let i = 0; i < halves.length; i++) {
    const half = halves[i];
    const hang = (burned ? CHARRED : HANGS)[i];
    if (!half || !hang) continue;
    const side = i === 0 ? -1 : 1;
    const width = 1 - (1 - (burned ? CHARRED[i === 0 ? 0 : 1].width : TATTER)) * gone;
    const sx = (box.size[along] / 2 / MODEL.width) * width;
    const sy = height * (1 - (1 - hang.height) * gone);
    half.place.setLocalScale(sx, sy, 1 + (BUNCHED - 1) * gone);
    // The model's +x looks to the middle, so what hangs below its corner swings that way.
    TURN.setFromEulerAngles(0, turnTowardsMiddle(along, side), 0);
    TURN.mul(AXIS.setFromAxisAngle(pc.Vec3.BACK, hang.lean * gone));
    half.place.setLocalRotation(TURN);
    TURN.transformVector(CORNER.set((-MODEL.width / 2) * sx, MODEL.top * sy, 0), CORNER);
    const end = box.centre[along] + side * (box.size[along] / 2);
    half.place.setLocalPosition(
      (along === 'x' ? end : box.centre.x) - CORNER.x,
      foot + MODEL.top * height - CORNER.y,
      (along === 'z' ? end : box.centre.z) - CORNER.z,
    );
  }
}

/** The tongues of the blaze of a web across this doorway, from the middle of its box. */
function tonguesOf({ size }: Box, along: 'x' | 'z'): Tongue[] {
  const long = size[along];
  // Just off the web on the side that the camera sees, or the web hides half of each card.
  const tongue = (across: number, up: number, height: number): Tongue => ({
    at: {
      x: along === 'x' ? across * long : 0.14,
      y: up * size.y,
      z: along === 'z' ? across * long : 0.14,
    },
    width: height * size.y * 0.42,
    height: height * size.y,
    glow: 6,
  });
  return [
    tongue(-0.3, -0.22, 0.3),
    tongue(0.02, -0.28, 0.34),
    tongue(0.3, -0.2, 0.28),
    tongue(-0.15, 0, 0.36),
    tongue(0.2, 0.05, 0.34),
    tongue(-0.33, 0.18, 0.24),
    tongue(0.33, 0.2, 0.24),
    tongue(0, 0.22, 0.34),
  ];
}

/**
 * Draws the webs of these doorways with these halves, two for each web in the order of
 * `webStandings`. Call it after the layers of the shadow proxies are there. `numbers` are read where
 * they are used: the debug panel changes them while the game runs. `read` says how each is.
 */
export function createWebView(
  app: pc.AppBase,
  duel: Pick<Duel, 'sim'>,
  doorways: readonly RoomDoorway[],
  halves: readonly Leaf[],
  numbers: Feel['web'],
  read: typeof doorOf = doorOf,
): WebView {
  const material = proxyMaterial();
  const webs: Web[] = [];
  const walls: Fadeable[] = [];
  doorways.forEach((box, doorway) => {
    if (!hasWeb(box)) return;
    const along = alongOf(box);
    const pair = halves.slice(webs.length * 2, webs.length * 2 + 2);
    const proxy = doorwayProxy(app.graphicsDevice, material, box);
    app.root.addChild(proxy);
    const fire: Fire = { since: NEVER, drawn: 1, at: box.centre, tongues: tonguesOf(box, along) };
    // Nothing is as it is drawn yet.
    webs.push({
      doorway,
      box,
      along,
      halves: pair,
      proxy,
      fire,
      torn: Number.NaN,
      burned: false,
      whole: true,
    });
    const fadeable = doorwayFadeable(box, pair);
    walls.push({
      ...fadeable,
      setOpacity: (share) => {
        fire.drawn = share;
        fadeable.setOpacity(share);
      },
    });
  });

  /** Room for the simulation to write into. */
  const state: DoorState = { shut: false, since: 0, web: false, burned: false, thing: -1 };
  return {
    follow: (part) => {
      const { sim } = duel;
      for (let i = 0; i < webs.length; i++) {
        const web = webs[i];
        if (!web || !read(sim, web.doorway, state)) continue;
        const ticks = Math.max(1, secondsToTicks(state.burned ? numbers.burns : numbers.falls));
        web.fire.since = state.burned && !state.shut ? state.since : NEVER;
        // One that was cut long ago, as in a run that is taken up, is in tatters at once.
        const since = (sim.tick - 1 + part - state.since) / ticks;
        const torn = state.shut ? 0 : Math.min(1, Math.max(0, since));
        // The shadow goes by the truth at once, as the light level does.
        if (web.whole !== state.shut) {
          web.whole = state.shut;
          web.proxy.enabled = state.shut;
        }
        if (torn === web.torn && state.burned === web.burned) continue;
        web.torn = torn;
        web.burned = state.burned;
        tear(web, torn, state.burned);
      }
    },
    walls,
    fires: webs.map(({ fire }) => fire),
    shown: () => webs.map(({ whole, torn }) => ({ whole, torn })),
  };
}

/** Loads the halves of the webs of these doorways, and draws the webs. */
export async function buildWebs(
  app: pc.AppBase,
  assets: Assets,
  duel: Pick<Duel, 'sim'>,
  doorways: readonly RoomDoorway[],
  numbers: Feel['web'],
  skipping: Skipping,
  read?: typeof doorOf,
): Promise<WebView> {
  const halves = await buildPieces(app, assets, { pieces: webStandings(doorways) }, skipping);
  return createWebView(app, duel, doorways, halves, numbers, read);
}
