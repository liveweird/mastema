// What figures drawn with models and with shapes have in common: how much of each is drawn, where it
// stands and what it gives off. The two kinds differ in what they are built of and how they hold
// themselves.
import { isFromAFall, lightLevelAt, type Point } from '@mastema/sim';
import type * as pc from 'playcanvas';

import type { Duel, Place, Pose } from '../../duel';
import type { Loose } from '../loose';
import type { PlayerView } from '../view';
import type { BodyFires } from './body-fire';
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
  /** Puts into its hands and onto its body what belongs there for what its character is doing. */
  readonly arm?: ((doing: Pick<Posed, 'skill' | 'torch' | 'wields'>) => void) | undefined;
  /** Follows whether a light goes with it, in its hand or on it: that decides what shadow it casts. */
  readonly carry?: ((carries: boolean) => void) | undefined;
  /** Follows the exposure of the room, when that has changed. */
  readonly retune?: () => void;
  /**
   * Holds itself as its character does, `part` of the way through the last tick. `start` is how far
   * it starts at having noticed the player, from 0 to 1.
   */
  readonly hold: (doing: Posed, stance: Stance, part: number, start: number) => void;
}

/** The characters in the picture. */
export interface CharacterView {
  /** Brings the figures up to the fight, `part` of the way through its last tick. */
  readonly draw: (part: number) => void;
  /** Call it when the exposure of the room has changed. */
  readonly retune: () => void;
  /**
   * Has `draw` stand everyone at this place, seen or not, until the function that it gives is
   * called: for the build before the run (render/built.ts).
   */
  readonly warm: (at: Point) => () => void;
  /** How much of a figure is drawn, from 0 to 1, as the engine has it. */
  readonly drawn: (id: number) => number;
  /** Where a figure is drawn, as the engine has it, or `null` for one of which nothing is. */
  readonly placeOf: (id: number) => Place | null;
  /**
   * Everyone but the player, as loose things: the dead are cut where they lie (loose.ts). The living
   * stay, for he has to see a danger that his character sees.
   */
  readonly loose: readonly Loose[];
}

/**
 * A start as the whole figure shows it: a hop off the floor, taller and thinner. No blow, stagger or
 * windup moves a body so: those tip it and move its arms.
 */
const START = { lift: 0.22, stretch: 0.13, thin: 0.05 } as const;

function startle(root: pc.GraphNode, start: number): void {
  const wide = 1 - START.thin * start;
  root.setLocalScale(wide, 1 + START.stretch * start, wide);
}

/**
 * Keeps the figures where their characters are to be drawn, by id. It runs every frame and allocates
 * nothing that it can avoid.
 */
export function followFigures(
  duel: Duel,
  view: PlayerView,
  figures: readonly Figure[],
  /** Whether a figure starts at having noticed the player. */
  startles: () => boolean = () => true,
  /** Whether an enemy that is low on energy shows it. */
  pants: () => boolean = () => true,
  /** The fire on those who burn. */
  fires?: Pick<BodyFires, 'follow'>,
  /** What each is doing, where another than the fight says it. */
  posed?: (id: number, part: number) => Posed,
): CharacterView {
  // Only one that is used listens to the fight.
  const read = posed ?? createPosedReader(duel, view.live);
  const pose: Pose = { x: 0, y: 0, z: 0, facingX: 0, facingZ: 1 };
  const middle = { x: 0, y: 0, z: 0 };
  const stance = createStance();
  // His own is always whole.
  figures.forEach(({ materials }, id) => {
    if (id !== view.player) materials.forEach(ditherable);
  });

  /** Lights a figure as the simulation counts the light on it. */
  const drawLight = ({ eyes, lift }: Figure, height: number, doing: Posed): void => {
    if (!eyes && !lift) return;
    middle.x = pose.x;
    middle.y = pose.y + height / 2;
    middle.z = pose.z;
    const level = doing.alight ? 1 : lightLevelAt(duel.sim, middle);
    lift?.(level);
    if (eyes) glint(eyes, doing.kind === 'dead' ? 0 : eyeGlint(level));
  };

  /** Where everyone stands for the build, or `null`. */
  let warm: Point | null = null;

  /** What the cut leaves of each, by id: below 1 for the dead alone. */
  const left = figures.map(() => 1);
  const loose = figures.flatMap((_, id): Loose[] => {
    const radius = duel.sim.characters[id]?.stats.radius;
    if (id === view.player || radius === undefined) return [];
    return [
      {
        size: { x: 2 * radius, y: 2 * radius, z: 2 * radius },
        where: (sim, under) => {
          const character = sim.characters[id];
          // One who dies in the air falls on, and is drawn until he lies.
          if (!character?.dead || isFromAFall(sim, id)) return 'free';
          under.x = character.position.x;
          under.y = character.position.y;
          under.z = character.position.z;
          return 'lies';
        },
        setOpacity: (share) => {
          left[id] = share;
        },
      },
    ];
  });

  return {
    loose,
    warm: (at) => {
      warm = at;
      return () => {
        warm = null;
      };
    },
    draw: (part) => {
      for (let id = 0; id < figures.length; id++) {
        const figure = figures[id];
        const stats = duel.sim.characters[id]?.stats;
        if (!figure || !stats) continue;
        const share = view.share(id, part) * (left[id] ?? 1);
        figure.root.enabled = share > 0 || warm !== null;
        if (!figure.root.enabled) {
          figure.holdTorch?.(false);
          fires?.follow(id, 0);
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
        view.poseOf(id, part, pose);
        const stands = warm ?? pose;
        const start = startles() ? view.threats.start(id, part) : 0;
        figure.root.setLocalPosition(stands.x, stands.y + START.lift * start, stands.z);
        startle(figure.root, start);
        figure.root.setLocalEulerAngles(0, yawDegrees(pose.facingX, pose.facingZ), 0);
        const doing = read(id, at);
        // A start is a sign that he has to read, so nothing weighs it down.
        doing.spent = pants() ? doing.spent * (1 - start) : 0;
        stanceOf(stats, doing, stance);
        figure.hold(doing, stance, at, start);
        figure.arm?.(doing);
        figure.carry?.(doing.torch || doing.alight);
        // The light of one who is seen no more goes on without the hand.
        figure.holdTorch?.(share > 0 && view.live(id) && doing.kind !== 'dead');
        fires?.follow(id, doing.alight && view.live(id) ? share : 0);
        light(figure.glowing, stance);
        drawLight(figure, stats.height, doing);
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
