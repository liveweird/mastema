// A player for what the bot never lets happen. He makes a noise in the dark and sneaks into a corner,
// so that the goblin searches where he was and looks about. Once it finds him or gives up he comes to
// it, and waits behind his guard until that breaks. He walks off with his back to it until it strikes
// him there. Then he Cleaves until one of them falls.
import { actionOf, type Command, type Sim } from '@mastema/sim';

/** From this near he stands to guard or to Cleave, in metres. */
const NEAR = 2.5;
/** The corner of the duel room that he hides in. */
const CORNER = { x: 8, z: -6 };
/** How often he turns and changes his way, in ticks. It keeps the recording short. */
const EVERY = 10;

type Plan = 'run' | 'hide' | 'guard' | 'leave' | 'strike';

/** One such player for one fight. He is character 0 and the goblin is character 1. */
export function createFugitive(): (sim: Sim) => readonly Command[] {
  let plan: Plan = 'run';
  let guards = false;
  return (sim) => {
    for (const event of sim.events) {
      if (event.kind === 'guardBroken' && event.character === 0 && plan === 'guard') plan = 'leave';
      if (event.kind === 'hit' && event.by === 1 && event.rear) plan = 'strike';
      if (event.kind !== 'noticed' || event.character !== 1) continue;
      if (plan === 'leave' || plan === 'strike') continue;
      if (event.stage === 'suspicious' && plan === 'run') plan = 'hide';
      if (event.stage === 'alerted' || event.stage === 'gaveUp') plan = 'guard';
    }
    const [him, it] = sim.characters;
    if (!him || !it) throw new Error('A duel needs two');
    const x = it.position.x - him.position.x;
    const z = it.position.z - him.position.z;
    const go = (alongX: number, alongZ: number, pace: 'sneak' | 'walk' | 'run'): Command => ({
      kind: 'move',
      character: 0,
      x: alongX,
      z: alongZ,
      pace,
    });
    const given: Command[] = [];
    if (sim.tick % EVERY === 0 && plan === 'leave') {
      given.push({ kind: 'aim', character: 0, x: him.position.x - x, z: him.position.z - z });
      given.push(go(-x, -z, 'walk'));
    } else if (sim.tick % EVERY === 0) {
      given.push({ kind: 'aim', character: 0, x: it.position.x, z: it.position.z });
      if (plan === 'run') given.push(go(x, z, 'run'));
      else if (plan === 'hide') {
        const left = { x: CORNER.x - him.position.x, z: CORNER.z - him.position.z };
        const there = Math.hypot(left.x, left.z) < 0.3;
        given.push(there ? go(0, 0, 'sneak') : go(left.x, left.z, 'sneak'));
      } else if (Math.hypot(x, z) < NEAR) given.push(go(0, 0, 'walk'));
      else given.push(go(x, z, 'walk'));
    }
    if (guards !== (plan === 'guard')) {
      guards = !guards;
      given.push({ kind: 'guard', character: 0, up: guards });
    }
    if (plan === 'strike' && actionOf(sim, 0).kind === 'free') {
      given.push({ kind: 'use', character: 0, skill: 'cleave' });
    }
    return given;
  };
}
