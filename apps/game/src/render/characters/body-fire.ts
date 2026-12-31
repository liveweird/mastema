// The fire on whoever burns, as it is drawn (docs/design/look.md, "Creatures that burn"): tongues of
// flame that stand on parts of his body and go with them, whatever he does, and a few embers. They are
// cards of the views that the lights have, with room for everyone from the load on, so nothing is made
// as somebody catches fire.
import * as pc from 'playcanvas';

import { COMBAT_RULES, entry, LIGHT_SOURCES } from '../../content';
import type { ShownBodyFire } from '../../debug/reports';
import type { Duel, Place } from '../../duel';
import type { Tongue } from '../../scene/light-looks';
import type { FlameView } from '../flame-view';
import { flameStretch, shareOfPlain } from '../lights';
import { addEmbers, type EmbersShown, type SpeckView } from '../speck-view';

/** The body that the sizes below are for, in metres. A larger one burns larger. */
const PLAIN_HEIGHT = 1.8;

/** A tongue that stands on a part of a body. */
interface On {
  /** The bone that it stands on, which all models have. */
  readonly bone: string;
  /** How high that is, as a share of the body, for a figure of plain shapes. */
  readonly up: number;
  /**
   * How far out of the bone it stands, in metres: to his left, and ahead of him. In the middle of the
   * body the body itself would hide it.
   */
  readonly out: readonly [left: number, ahead: number];
  readonly tongue: Tongue;
}

const on = (
  bone: string,
  up: number,
  out: On['out'],
  width: number,
  height: number,
  glow: number,
): On => ({
  bone,
  up,
  out,
  // Its foot lies a little under the bone.
  tongue: { at: { x: 0, y: height * 0.36, z: 0 }, width, height, glow },
});

/**
 * All round him, so that some lick up before him from wherever one looks. None stands before his
 * face, and each is weaker than that of a torch: one has to see who burns and what he is about to do.
 */
const TONGUES: readonly On[] = [
  on('chest', 0.62, [0, 0.28], 0.34, 0.6, 3.4),
  on('chest', 0.62, [0.24, -0.16], 0.36, 0.84, 4),
  on('chest', 0.62, [-0.24, -0.16], 0.36, 0.84, 4),
  on('hips', 0.45, [0, -0.3], 0.34, 0.7, 3.4),
  on('hips', 0.45, [0.28, 0.17], 0.32, 0.62, 3.4),
  on('hips', 0.45, [-0.28, 0.17], 0.32, 0.62, 3.4),
  on('upperarm.l', 0.66, [0.1, 0], 0.24, 0.56, 3.6),
  on('upperarm.r', 0.66, [-0.1, 0], 0.24, 0.56, 3.6),
  on('lowerleg.l', 0.22, [0.12, 0.08], 0.22, 0.46, 3),
  on('lowerleg.r', 0.22, [-0.12, 0.08], 0.22, 0.46, 3),
];

/** What shows of one who burns and is not seen, but for his light: a flame alone, at that. */
const ALONE: Tongue = { at: { x: 0, y: 0, z: 0 }, width: 0.34, height: 0.6, glow: 3 };

/** The embers of one body, thrown up from its middle. */
const EMBERS = { count: 8, space: { radius: 0.35, from: -0.4, to: 1.2 } } as const;

/** The seeds of the tongues begin here: clear of those of the lights and the things of any room. */
const SEEDS = 10_000;

// Scratch, made once, for every frame goes through here.
const out = new pc.Vec3();

/** The fire of one body. */
interface Body {
  /** The bones that its tongues stand on, or `null` for a figure of plain shapes. */
  readonly bones: readonly pc.GraphNode[] | null;
  readonly root: pc.GraphNode;
  readonly height: number;
  readonly tongues: readonly Tongue[];
  /** Where each tongue stands. */
  readonly at: readonly pc.Vec3[];
  readonly embers: EmbersShown & { share: number; readonly at: Place };
  /** How much of it is drawn: 0 while it does not burn or is not seen. */
  share: number;
  /** How many tongues the last frame drew of it. */
  flames: number;
}

export class BodyFires {
  readonly #duel: Pick<Duel, 'sim' | 'lightBetween'>;
  readonly #colour: pc.Color;
  readonly #bodies: (Body | undefined)[] = [];
  readonly #place: Place = { x: 0, y: 0, z: 0 };
  /** The most tongues and embers that it ever adds: none in a room without a fire. */
  readonly most: number;
  readonly specks: number;

  constructor(duel: Pick<Duel, 'sim' | 'lightBetween'>, hasFire: boolean) {
    this.#duel = duel;
    const { light } = entry(COMBAT_RULES, 'rules').fire.catches;
    this.#colour = new pc.Color().linear(new pc.Color(...entry(LIGHT_SOURCES, light).colour));
    const count = hasFire ? duel.sim.characters.length : 0;
    this.most = count * TONGUES.length;
    this.specks = count * EMBERS.count;
  }

  /** Tells it the figure of a character. Without a `skeleton` it burns by its height alone. */
  give(character: number, root: pc.GraphNode, height: number, skeleton?: pc.GraphNode): void {
    const size = height / PLAIN_HEIGHT;
    const bones = skeleton
      ? TONGUES.map(({ bone }) => {
          const found = skeleton.findByName(bone);
          if (!found) throw new Error(`There is no bone '${bone}' to burn`);
          return found;
        })
      : null;
    this.#bodies[character] = {
      bones,
      root,
      height,
      tongues: TONGUES.map(({ tongue: { at, width, height: high, glow } }) => ({
        at: { x: at.x, y: at.y * size, z: at.z },
        width: width * size,
        height: high * size,
        glow,
      })),
      at: TONGUES.map(() => new pc.Vec3()),
      embers: {
        ...EMBERS,
        seed: SEEDS + character,
        at: { x: 0, y: 0, z: 0 },
        colour: this.#colour,
        share: 0,
      },
      share: 0,
      flames: 0,
    };
  }

  /**
   * Follows a figure once it holds itself for this frame: `share` is how much of its fire is drawn, 0
   * for one that does not burn. Call it before the lights are drawn, or the flames trail behind.
   */
  follow(character: number, share: number): void {
    const body = this.#bodies[character];
    if (!body) return;
    body.share = share;
    if (share === 0) return;
    const { x, y, z } = body.root.getPosition();
    const turned = body.root.getWorldTransform();
    for (let i = 0; i < TONGUES.length; i++) {
      const at = body.at[i];
      const stands = TONGUES[i];
      if (!at || !stands) continue;
      const bone = body.bones?.[i];
      if (bone) at.copy(bone.getPosition());
      else at.set(x, y + stands.up * body.height, z);
      const size = body.height / PLAIN_HEIGHT;
      // As the figure is turned: its left is +x and its front +z.
      out.set(stands.out[0] * size, 0, stands.out[1] * size);
      at.add(turned.transformVector(out, out));
    }
    body.embers.at.x = x;
    body.embers.at.y = y + body.height / 2;
    body.embers.at.z = z;
  }

  /** The light that burns on a character, by its place, or -1. */
  #lightOn(character: number): number {
    const { lights } = this.#duel.sim;
    for (let i = 0; i < lights.length; i++) if (lights[i]?.burnsOn === character) return i;
    return -1;
  }

  /**
   * Adds the flames and embers of all who burn to these views, `part` of the way through this tick. A
   * view that is `null` is switched off. It allocates nothing.
   */
  add(flames: FlameView | null, specks: SpeckView | null, seconds: number, part: number): void {
    if (this.most === 0) return;
    const { lights } = this.#duel.sim;
    for (let id = 0; id < this.#bodies.length; id++) {
      const body = this.#bodies[id];
      if (!body) continue;
      body.flames = 0;
      const place = this.#lightOn(id);
      const light = lights[place];
      // It flickers as its light does; one that has none burns evenly.
      const stretch = light ? flameStretch(light) : 1;
      const strength = light ? shareOfPlain(light) : 1;
      const seed = SEEDS + id * TONGUES.length;
      if (body.share === 0) {
        // As the torch in a hand that is not seen: whoever sees by its light sees the flame.
        if (!light?.lit) continue;
        this.#duel.lightBetween(place, part, this.#place);
        flames?.add(ALONE, this.#place, this.#colour, stretch, strength, seed);
        continue;
      }
      for (let i = 0; flames && i < body.tongues.length; i++) {
        const tongue = body.tongues[i];
        const at = body.at[i];
        if (!tongue || !at) continue;
        flames.add(tongue, at, this.#colour, stretch, strength, seed + i, 0, body.share);
        body.flames += 1;
      }
      if (specks) {
        body.embers.share = strength * body.share;
        addEmbers(specks, body.embers, seconds);
      }
    }
  }

  /** The fire of each character as the last frame drew it, by id. */
  shown(): readonly ShownBodyFire[] {
    return this.#duel.sim.characters.map((_, id) => ({
      flames: this.#bodies[id]?.flames ?? 0,
      light: this.#lightOn(id),
    }));
  }
}
