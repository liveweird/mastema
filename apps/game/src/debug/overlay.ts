// The overlay of the debug panel: lines and text over the canvas, on a canvas of its own. It draws
// what `reading.ts` read and decides nothing. It may allocate, for it draws only while it shows.
import type { Point } from '@mastema/sim';

import type { Duel, Pose } from '../duel';
import { type Spot, spotOf } from '../input/aim';
import { CAMERA_FOV, type CameraView } from '../render/camera';
import {
  createNoises,
  decisionOf,
  type DecisionShown,
  groupOf,
  LINGER,
  memoryOf,
  type Phases,
  phasesOf,
  sightOf,
} from './reading';

export interface OverlayOptions {
  readonly duel: Duel;
  /** The camera's view, which follows the player. */
  readonly view: CameraView;
  /** The shape of the picture: its width by its height. */
  readonly aspect: number;
}

export interface Overlay {
  readonly show: (shown: boolean) => void;
  /** Draws the fight, `part` of the way through its last tick. Nothing while it does not show. */
  readonly draw: (part: number) => void;
}

const INK = '#e8ddc4';
/** Behind the text, so that it can be read over a lit floor. */
const BACKDROP = 'rgb(8 6 5 / 72%)';
const FAINT = '#a99d84';
const CHOSEN = '#ffb347';
const NOISE = '#d8b25a';
const COMMIT = '#ff5a3c';
/** By side, for what belongs to one character. */
const SIDES = { adventurers: '#8fb0ee', greenskins: '#7fd056' };
const PHASES: Readonly<Record<string, string>> = {
  windup: '#a48c60',
  active: '#e07b34',
  move: '#5f95c4',
  recovery: '#7d766c',
  stagger: '#b04a40',
  feint: '#8a72aa',
};
/** A circle and an arc are drawn in straight pieces of no more than this many degrees. */
const PIECE = 6;
/** How high above the floor the lines lie, in metres. */
const LIFT = 0.05;

/** Covers the picture, not the bars beside it, and takes no click. */
function createCanvas(aspect: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.id = 'overlay';
  Object.assign(canvas.style, {
    position: 'fixed',
    top: '50%',
    left: '50%',
    translate: '-50% -50%',
    width: `min(100vw, calc(100vh * ${String(aspect)}))`,
    height: `min(100vh, calc(100vw / ${String(aspect)}))`,
    pointerEvents: 'none',
  });
  document.body.append(canvas);
  return canvas;
}

/** A dashed or a solid line through points of the world. */
interface Stroke {
  readonly colour: string;
  readonly dash?: readonly number[];
  readonly alpha?: number;
}

export function createOverlay({ duel, view, aspect }: OverlayOptions): Overlay {
  const canvas = createCanvas(aspect);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas is not available');
  let shown = false;
  const noises = createNoises(duel, () => shown);
  const pose: Pose = { x: 0, y: 0, z: 0, facingX: 0, facingZ: 1 };
  const spot: Spot = { u: 0, v: 0 };
  /** The height of a line of text, in pixels of the canvas. */
  let line = 12;

  const pixel = ({ x, y, z }: Point): readonly [number, number] | null =>
    spotOf(view, CAMERA_FOV, aspect, { x, y: y + LIFT, z }, spot)
      ? [spot.u * canvas.width, spot.v * canvas.height]
      : null;

  const path = (points: readonly Point[], { colour, dash = [], alpha = 1 }: Stroke): void => {
    context.beginPath();
    let started = false;
    for (const point of points) {
      const at = pixel(point);
      if (!at) started = false;
      else if (started) context.lineTo(...at);
      else {
        context.moveTo(...at);
        started = true;
      }
    }
    context.strokeStyle = colour;
    context.globalAlpha = alpha;
    context.setLineDash([...dash]);
    context.stroke();
    context.globalAlpha = 1;
    context.setLineDash([]);
  };

  const write = (text: string, x: number, y: number, colour = INK): void => {
    context.fillStyle = colour;
    context.fillText(text, x, y);
  };

  const label = (text: string, at: Point, colour: string): void => {
    const found = pixel(at);
    if (found) write(text, found[0] + line / 3, found[1], colour);
  };

  /** Points at `radius` from `centre`, `degrees` wide about the way `facing`. */
  const arc = (
    centre: Point,
    radius: number,
    degrees: number,
    facingX = 1,
    facingZ = 0,
  ): Point[] => {
    const pieces = Math.max(1, Math.ceil(degrees / PIECE));
    return Array.from({ length: pieces + 1 }, (_, piece) => {
      const turn = (((piece / pieces - 0.5) * degrees) / 180) * Math.PI;
      const x = facingX * Math.cos(turn) - facingZ * Math.sin(turn);
      const z = facingX * Math.sin(turn) + facingZ * Math.cos(turn);
      return { x: centre.x + x * radius, y: centre.y, z: centre.z + z * radius };
    });
  };

  /** How a character is named where there are several of a kind: its id in content and in the run. */
  const nameOf = (id: number): string =>
    `${duel.sim.characters[id]?.stats.id ?? ''} #${String(id)}`;

  /** The number of each living one over its head, by which the lines of text speak of it. */
  const numbers = (part: number): void => {
    for (const { id, stats, dead } of duel.sim.characters) {
      if (dead) continue;
      const { x, y, z } = duel.poseBetween(id, part, pose);
      label(`#${String(id)}`, { x, y: y + stats.height + 0.2, z }, SIDES[stats.side]);
    }
  };

  /** The way round the walls that one has yet to go: from where it stands through each waypoint. */
  const way = (id: number, part: number, colour: string): void => {
    const waypoints = groupOf(duel.sim, id)?.waypoints ?? [];
    if (waypoints.length === 0) return;
    path([duel.poseBetween(id, part, pose), ...waypoints], { colour, dash: [8, 4] });
    for (const point of waypoints) path(arc(point, 0.12, 360), { colour });
  };

  /**
   * For each that a brain moves: whom it attends to, its part and why, its fear against its courage,
   * its way and the call it heeds. Returns where the next line goes.
   */
  const group = (x: number, top: number): number => {
    let y = top;
    const next = (text: string, colour: string, indent = line): void => {
      write(text, x + indent, y, colour);
      y += line * 1.2;
    };
    for (const { id, stats } of duel.sim.characters) {
      const shown = groupOf(duel.sim, id);
      if (!shown) continue;
      const { foe, role, roleWhy, fear, courage, flees, waypoints, heeds } = shown;
      const whom = foe === null ? 'nobody' : nameOf(foe);
      next(`${nameOf(id)} attends to ${whom}`, SIDES[stats.side], 0);
      next(role === null ? 'no part' : `${role}: ${roleWhy}`, INK);
      const fled = flees ? ', flees' : '';
      next(
        `fear ${fear.toFixed(2)}, courage ${courage.toFixed(2)}${fled} · waypoints: ${String(waypoints.length)}`,
        fear > courage ? COMMIT : INK,
      );
      if (heeds) next(`heeds a call for ${String(heeds.left)} ticks more`, NOISE);
    }
    return y === top ? y : y + line;
  };

  /** The sight cone of one that a brain moves, and where it last noticed its enemies. */
  const senses = (id: number, part: number, colour: string): void => {
    const sight = sightOf(duel.sim, id);
    if (sight) {
      duel.poseBetween(id, part, pose);
      const rim = arc(pose, sight.range, sight.arc, pose.facingX, pose.facingZ);
      path(sight.arc < 360 ? [pose, ...rim, pose] : rim, { colour });
      path(arc(pose, sight.around, 360), { colour, dash: [4, 4] });
      label(`sees ${sight.range.toFixed(1)} m`, rim[Math.floor(rim.length / 2)] ?? pose, colour);
    }
    for (const { place, sense, ago } of memoryOf(duel.sim, id)) {
      if (!place) continue;
      const { x, y, z } = place;
      path(
        [
          { x: x - 0.3, y, z: z - 0.3 },
          { x: x + 0.3, y, z: z + 0.3 },
        ],
        { colour },
      );
      path(
        [
          { x: x - 0.3, y, z: z + 0.3 },
          { x: x + 0.3, y, z: z - 0.3 },
        ],
        { colour },
      );
      label(`last: ${sense}, ${String(ago)} ticks ago`, place, colour);
    }
  };

  const rings = (): void => {
    for (const noise of noises(duel.sim)) {
      const alpha = 1 - noise.age / LINGER;
      const ring = arc(noise, noise.reach, 360);
      path(ring, { colour: NOISE, dash: [2, 6], alpha });
      context.globalAlpha = alpha;
      const listener = duel.sim.characters[noise.listener]?.stats.id ?? '';
      label(`${listener} hears ${noise.reach.toFixed(1)} m`, ring[0] ?? noise, NOISE);
      context.globalAlpha = 1;
    }
  };

  /** A bar over the parts of an action. Returns the height it took. */
  const phases = ({ name, parts, commit, committed, at }: Phases, x: number, y: number): number => {
    write(committed ? `${name}, committed` : name, x, y, committed ? COMMIT : INK);
    if (parts.length === 0) return line;
    const width = line * 20;
    const top = y + line * 0.4;
    // The names stand in a row, each in the colour of its part: a short part has no room for one.
    let named = x;
    for (const { phase, from, to } of parts) {
      const colour = PHASES[phase] ?? FAINT;
      context.fillStyle = colour;
      context.fillRect(x + from * width, top, (to - from) * width, line * 0.7);
      write(phase, named, top + line * 1.6, colour);
      named += context.measureText(`${phase}  `).width;
    }
    if (commit !== null) {
      context.fillStyle = COMMIT;
      context.fillRect(x + commit * width - 1, top - line * 0.2, 3, line * 1.1);
    }
    context.fillStyle = INK;
    context.fillRect(x + at * width - 1, top - line * 0.2, 2, line * 1.1);
    return line * 3.3;
  };

  /** The scores as bars, with the choice marked. Returns the height they took. */
  const scores = ({ option, why, rows, notes }: DecisionShown, x: number, y: number): number => {
    write(`chooses ${option}: ${why}`, x, y, CHOSEN);
    let down = y;
    for (const row of rows) {
      down += line * 1.15;
      const colour = row.chosen ? CHOSEN : FAINT;
      write(`${row.chosen ? '▶ ' : ''}${row.option}`, x, down, colour);
      context.fillStyle = colour;
      context.fillRect(x + line * 7, down - line * 0.7, row.share * line * 6, line * 0.8);
      write(`${row.score.toFixed(2)} ${row.why}`, x + line * 13.5, down, colour);
    }
    if (notes.length > 0) {
      down += line * 1.15;
      write(notes.join(' · '), x, down, FAINT);
    }
    return down - y + line;
  };

  const tale = (): void => {
    const x = line;
    // Below the tick and the frame time, which stand in the corner.
    const first = line * 3.5;
    // What they do together stands first: under all the rest it would be off the canvas.
    let y = group(x, first);
    for (const { id, stats, control } of duel.sim.characters) {
      const decision = control === 'brain' ? decisionOf(duel.sim, id) : null;
      const stages = memoryOf(duel.sim, id).map(({ stage }) => stage);
      const knows = decision ? ` (its brain: ${decision.stage})` : '';
      write(`${nameOf(id)}: ${stages.join(', ')}${knows}`, x, y, SIDES[stats.side]);
      y += line * 1.3;
      y += phases(phasesOf(duel.sim, id), x, y);
      if (decision) y += scores(decision, x, y);
      y += line;
    }
    // Drawn last and put behind, for only now is its height known.
    context.globalCompositeOperation = 'destination-over';
    context.fillStyle = BACKDROP;
    context.fillRect(x / 2, first - line * 1.5, line * 35, y - first + line);
    context.globalCompositeOperation = 'source-over';
  };

  /** Matches the canvas to the pixels of the screen, and clears it. */
  const clear = (): void => {
    const width = Math.round(canvas.clientWidth * window.devicePixelRatio);
    const height = Math.round(canvas.clientHeight * window.devicePixelRatio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    } else {
      context.clearRect(0, 0, width, height);
    }
    line = Math.max(10, Math.round(height / 65));
    context.font = `${String(line)}px monospace`;
    context.lineWidth = Math.max(1, line / 8);
    context.shadowColor = '#000';
    context.shadowBlur = line / 3;
  };

  return {
    show: (next) => {
      shown = next;
      canvas.hidden = !next;
    },
    draw: (part) => {
      if (!shown) return;
      clear();
      rings();
      for (const { id, stats, control } of duel.sim.characters) {
        if (control !== 'brain') continue;
        senses(id, part, SIDES[stats.side]);
        way(id, part, SIDES[stats.side]);
      }
      numbers(part);
      tale();
    },
  };
}
