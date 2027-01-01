// The torch in the hand. Its light stays where the simulation has it, for others see by that light.
// What is drawn of the torch, its stick, its flame and its embers, stands where the hand holds it.
import type { Grip } from '@mastema/contracts';
import * as pc from 'playcanvas';

/** Where the hands hold what is drawn of a light, by the character that carries it. */
export class Hands {
  readonly #holding: (
    { readonly at: pc.Vec3; readonly fist: pc.Vec3; held: boolean } | undefined
  )[] = [];

  /** Where the hand of a character has the flame of its torch, or `null` when it holds none. */
  of(character: number): Readonly<pc.Vec3> | null {
    const hand = this.#holding[character];
    return hand?.held ? hand.at : null;
  }

  /** The same for the hand itself, which the flame of a torch stands above. */
  bare(character: number): Readonly<pc.Vec3> | null {
    const hand = this.#holding[character];
    return hand?.held ? hand.fist : null;
  }

  /**
   * Puts a torch into the hand of a figure. Returns a function that brings it to where the hand is
   * now, or lets it go. Call that before the lights are drawn, or the flame trails behind. Without
   * a grip, the torch stays at its light.
   */
  give(character: number, body: pc.Entity, grip: Grip | null): (held: boolean) => void {
    if (!grip) return () => undefined;
    const bone = body.findByName(grip.bone);
    if (!bone) throw new Error(`There is no bone '${grip.bone}' to hold a torch`);
    const { x, y, z } = grip.at;
    const hand = { at: new pc.Vec3(), fist: new pc.Vec3(), held: false };
    this.#holding[character] = hand;
    return (held) => {
      hand.held = held;
      if (!held) return;
      bone.getWorldTransform().transformPoint(hand.fist.set(x, y, z), hand.fist);
      hand.at.copy(hand.fist);
      hand.at.y += grip.above;
    };
  }
}
