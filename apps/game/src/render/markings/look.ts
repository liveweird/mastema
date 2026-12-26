// How a marking looks: what it says and how strongly. No engine here, so that tests run it in Node.
import { type Area, type Attack, lightLevelAt, type Sim } from '@mastema/sim';

/** Red, green and blue, from 0 to 1. */
export type Colour = [number, number, number];

export interface MarkingLook {
  stage: 'windup' | 'committed' | 'active' | 'recovery';
  /** How much of the area is filled, from its point or its middle, from 0 to 1. */
  progress: number;
  /** The opacity of each part, from 0 to 1. A part at 0 is not drawn. */
  fill: number;
  rim: number;
  teeth: number;
  /** In metres. */
  rimWidth: number;
  readonly colour: Colour;
}

/** The two widths of an outline, in metres: a thin one, and a heavy one once committed. */
export const RIM = { thin: 0.08, heavy: 0.14 };

interface Stroke {
  readonly colour: Readonly<Colour>;
  readonly fill: number;
  readonly rim: number;
  readonly teeth: number;
  readonly rimWidth: number;
}

// Old bone, then hot iron, then the flash of the blow. No clean, bright colours.
const OWN: Record<'windup' | 'committed' | 'active', Stroke> = {
  windup: { colour: [0.85, 0.72, 0.5], fill: 0.36, rim: 0.9, teeth: 0, rimWidth: RIM.thin },
  committed: { colour: [0.85, 0.28, 0.05], fill: 0.55, rim: 0.95, teeth: 1, rimWidth: RIM.heavy },
  active: { colour: [0.95, 0.56, 0.24], fill: 0.8, rim: 1, teeth: 1, rimWidth: RIM.heavy },
};

/**
 * Dried blood, darker than a lit floor. It is scaled by the light, and says nothing of commitment.
 */
const ENEMY: Record<'windup' | 'active', Stroke> = {
  windup: { colour: [0.5, 0, 0.01], fill: 0.8, rim: 0.88, teeth: 0, rimWidth: RIM.thin },
  active: { colour: [0.75, 0.03, 0.01], fill: 0.95, rim: 0.89, teeth: 0, rimWidth: RIM.thin },
};

/** The colours of a windup, which the line of a draw takes too. */
export const OWN_WINDUP: Readonly<Colour> = OWN.windup.colour;
export const ENEMY_WINDUP: Readonly<Colour> = ENEMY.windup.colour;

export function createLook(): MarkingLook {
  return {
    stage: 'windup',
    progress: 0,
    fill: 0,
    rim: 0,
    teeth: 0,
    rimWidth: RIM.thin,
    colour: [0, 0, 0],
  };
}

function stageOf({ phase, committed }: Attack): MarkingLook['stage'] {
  if (phase !== 'windup') return phase;
  return committed ? 'committed' : 'windup';
}

/**
 * The look of the marking of an attack, written into `out`. `own` is the player's; `level` is how
 * brightly an enemy's is to be seen, from 0 to 1; `part` is how far the frame is into the next tick.
 */
export function lookAt(
  attack: Attack,
  own: boolean,
  level: number,
  part: number,
  out: MarkingLook,
): MarkingLook {
  const stage = stageOf(attack);
  // An enemy's marking never changes at commitment.
  out.stage = own || stage !== 'committed' ? stage : 'windup';
  out.progress = Math.min(1, Math.max(0, attack.elapsed - 1 + part) / attack.ticks.windup);
  // Nothing can be hit in the recovery, so nothing is drawn.
  if (out.stage === 'recovery') {
    out.fill = 0;
    out.rim = 0;
    out.teeth = 0;
    return out;
  }
  let stroke: Stroke;
  if (own) stroke = OWN[out.stage];
  else stroke = out.stage === 'active' ? ENEMY.active : ENEMY.windup;
  const strength = own ? 1 : level;
  out.fill = stroke.fill * strength;
  out.rim = stroke.rim * strength;
  out.teeth = stroke.teeth * strength;
  out.rimWidth = stroke.rimWidth;
  out.colour[0] = stroke.colour[0];
  out.colour[1] = stroke.colour[1];
  out.colour[2] = stroke.colour[2];
  return out;
}

/**
 * The look of the area that the player is still placing, written into `out`: its outline alone, in
 * the colours of his windup, for no blow has begun.
 */
export function placingLook(out: MarkingLook): MarkingLook {
  const { colour, rim, rimWidth } = OWN.windup;
  out.stage = 'windup';
  out.progress = 0;
  out.fill = 0;
  out.rim = rim;
  out.teeth = 0;
  out.rimWidth = rimWidth;
  out.colour[0] = colour[0];
  out.colour[1] = colour[1];
  out.colour[2] = colour[2];
  return out;
}

/** How high above the floor the light of an area is taken, in metres. */
const ABOVE_THE_FLOOR = 0.05;

/** The point whose light level stands for the area: the middle of a circle, half along a cone. */
export function middleOf(
  { kind, x, y, z, dirX, dirZ, radius }: Area,
  out: { x: number; y: number; z: number },
): { x: number; y: number; z: number } {
  const along = kind === 'cone' ? radius / 2 : 0;
  out.x = x + dirX * along;
  out.y = y + ABOVE_THE_FLOOR;
  out.z = z + dirZ * along;
  return out;
}

const middle = { x: 0, y: 0, z: 0 };

/**
 * How brightly a marking is to be seen, from 0 to 1: the player's own is always clear, an enemy's
 * as light as the floor where it lies, as the simulation computes it.
 */
export function levelOf(sim: Sim, area: Area, own: boolean): number {
  return own ? 1 : lightLevelAt(sim, middleOf(area, middle));
}

/**
 * The look of the marking of an attack that runs in this fight, written into `out`. `own` is the
 * player's; `share` is how much of the attacker is drawn; `part` is how far the frame is into the
 * next tick.
 */
export function lookOf(
  sim: Sim,
  attack: Attack,
  own: boolean,
  share: number,
  part: number,
  out: MarkingLook,
): MarkingLook {
  const level = share > 0 ? share * levelOf(sim, attack.area, own) : 0;
  return lookAt(attack, own, level, part, out);
}
