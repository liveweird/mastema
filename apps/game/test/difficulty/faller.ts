// A player for the room of the heights. No brain dodges over an edge, so the bot never falls: this one
// walks to the rim of the pit, dodges into it, waits there for the goblin to come down to him and
// Cleaves until one of them falls.
import { actionOf, type Command, type Sim } from '@mastema/sim';

/** Where he dodges from, a little back from the rim of the pit, and how near he has to come to it. */
const RIM = { x: -0.4, z: 3 };
const THERE = 0.3;
/** From this near he Cleaves, in metres. */
const NEAR = 2.5;
/** How often he turns and changes his way, in ticks. It keeps the recording short. */
const EVERY = 10;

/** One such player for one fight. He is character 0 and the goblin is character 1. */
export function createFaller(): (sim: Sim) => readonly Command[] {
  let over = false;
  return (sim) => {
    const [him, it] = sim.characters;
    if (!him || !it) throw new Error('A duel needs two');
    const move = (x: number, z: number): Command => ({
      kind: 'move',
      character: 0,
      x,
      z,
      pace: 'walk',
    });
    if (!over) {
      const x = RIM.x - him.position.x;
      const z = RIM.z - him.position.z;
      if (Math.hypot(x, z) >= THERE) return sim.tick % EVERY === 0 ? [move(x, z)] : [];
      over = true;
      // The pit is along -x of the rim.
      return [move(-1, 0), { kind: 'dodge', character: 0 }];
    }
    if (actionOf(sim, 0).kind !== 'free') return [];
    const x = it.position.x - him.position.x;
    const z = it.position.z - him.position.z;
    if (sim.tick % EVERY !== 0) return [];
    const given: Command[] = [
      { kind: 'aim', character: 0, x: it.position.x, z: it.position.z },
      move(0, 0),
    ];
    if (Math.hypot(x, z) < NEAR && Math.abs(it.position.y - him.position.y) < 1) {
      given.push({ kind: 'use', character: 0, skill: 'cleave' });
    }
    return given;
  };
}
