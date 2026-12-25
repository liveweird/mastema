// What figures drawn with models and with shapes have in common: how much of each is drawn, where it
// stands and what it gives off. The two kinds differ in what they are built of and how they hold
// themselves.
import { lightLevelAt } from '@mastema/sim';
import type * as pc from 'playcanvas';

import type { Duel, Place, Pose } from '../../duel';
import type { PlayerView } from '../view';
import { ditherable, drawShare } from './fade';
import { type Eyes, eyeGlint, glint, type Glowing, light } from './glow';
import { yawDegrees } from './layout';
import { createPosedReader } from './posed';
import { createStance, type Posed, type Stance, stanceOf } from './stance';

/** One figure, as it is built. */
export interface Figure {
  readonly root: pc.GraphNode;
  /** Everything it is made of. No other figure has any of it. */
  readonly materials: readonly pc.StandardMaterial[];
  /** The parts whose glow changes: none but in the player's own figure. */
  readonly glowing: readonly Glowing[];
  /** Eyes that glint in the dark. */
  readonly eyes: Eyes | null;
  /** Lifts it off the floor behind it by the light level where it stands. Shapes need none. */
  readonly lift?: (level: number) => void;
  /** Keeps the torch in its hand, or leaves it at its light. */
  readonly holdTorch?: ((held: boolean) => void) | undefined;
  /** Hangs its shield on its back, or puts it on its arm again. */
  readonly sling?: ((slung: boolean) => void) | undefined;
  /** Follows whether it carries a light, which decides what shadow it casts. */
  readonly carry?: ((carries: boolean) => void) | undefined;
  /** Follows the exposure of the room, when that has changed. */
  readonly retune?: () => void;
  /** Holds itself as its character does, `part` of the way through the last tick. */
  readonly hold: (doing: Posed, stance: Stance, part: number) => void;
}

/** The characters in the picture. */
export interface CharacterView {
  /** Brings the figures up to the fight, `part` of the way through its last tick. */
  readonly draw: (part: number) => void;
  /** Call it when the exposure of the room has changed. */
  readonly retune: () => void;
  /** How much of a figure is drawn, from 0 to 1, as the engine has it. */
  readonly drawn: (id: number) => number;
  /** Where a figure is drawn, as the engine has it, or `null` for one of which nothing is. */
  readonly placeOf: (id: number) => Place | null;
}

/**
 * Keeps the figures where their characters are to be drawn, by id. It runs every frame and allocates
 * nothing that it can avoid. `app` tells when a frame has been rendered.
 */
export function followFigures(
  app: Pick<pc.AppBase, 'once'>,
  duel: Duel,
  view: PlayerView,
  figures: readonly Figure[],
): CharacterView {
  const read = createPosedReader(duel, view.live);
  const pose: Pose = { x: 0, y: 0, z: 0, facingX: 0, facingZ: 1 };
  const middle = { x: 0, y: 0, z: 0 };
  const stance = createStance();
  // His own is always whole.
  figures.forEach(({ materials }, id) => {
    if (id !== view.player) materials.forEach(ditherable);
  });

  /** Lights a figure as the simulation counts the light on it. */
  const drawLight = ({ eyes, lift }: Figure, height: number, dead: boolean): void => {
    if (!eyes && !lift) return;
    middle.x = pose.x;
    middle.y = pose.y + height / 2;
    middle.z = pose.z;
    const level = lightLevelAt(duel.sim, middle);
    lift?.(level);
    if (eyes) glint(eyes, dead ? 0 : eyeGlint(level));
  };

  // The engine builds what it needs to draw a figure when it first does, which takes a few frames'
  // time. So the first frame draws everyone at the player's place, with none of their pixels, and not
  // the frame in which one comes into sight. It ends with that frame and not with a call of `draw`,
  // for there may be more than one before anything is rendered.
  let warm = view.player !== undefined;
  app.once('postrender', () => {
    warm = false;
  });

  return {
    draw: (part) => {
      for (let id = 0; id < figures.length; id++) {
        const figure = figures[id];
        const stats = duel.sim.characters[id]?.stats;
        if (!figure || !stats) continue;
        const share = view.share(id, part);
        figure.root.enabled = share > 0 || warm;
        if (!figure.root.enabled) {
          figure.holdTorch?.(false);
          continue;
        }
        if (id !== view.player) {
          for (let i = 0; i < figure.materials.length; i++) {
            const material = figure.materials[i];
            if (material) drawShare(material, share);
          }
        }
        // One who is seen no more stays as he was on the tick he was seen last.
        const at = view.live(id) ? part : 1;
        view.poseOf(share > 0 ? id : (view.player ?? id), part, pose);
        figure.root.setLocalPosition(pose.x, pose.y, pose.z);
        figure.root.setLocalEulerAngles(0, yawDegrees(pose.facingX, pose.facingZ), 0);
        const doing = read(id, at);
        stanceOf(stats, doing, stance);
        figure.hold(doing, stance, at);
        figure.sling?.(doing.torch);
        figure.carry?.(doing.torch);
        // The light of one who is seen no more goes on without the hand.
        figure.holdTorch?.(share > 0 && view.live(id) && doing.kind !== 'dead');
        light(figure.glowing, stance);
        drawLight(figure, stats.height, doing.kind === 'dead');
      }
    },
    retune: () => {
      for (const figure of figures) figure.retune?.();
    },
    drawn: (id) => {
      const figure = figures[id];
      if (!figure?.root.enabled) return 0;
      return figure.materials[0]?.alphaDither ?? 0;
    },
    placeOf: (id) => {
      const figure = figures[id];
      if (!figure?.root.enabled || figure.materials[0]?.alphaDither === 0) return null;
      const { x, y, z } = figure.root.getLocalPosition();
      return { x, y, z };
    },
  };
}
