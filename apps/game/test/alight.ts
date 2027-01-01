// Sets alight before its first tick every thing that burns of a run but its doors, or every shut door,
// for the player: the fire of a hand, whose doer a guard who sees it takes for his foe. And has him
// throw flasks of oil, though a bot is the player, whose own would be refused. And puts out the
// lights that stand, so that a bearer of a torch has dark ones to know.
import type { Point, Sim } from '@mastema/sim';

import { canCatch, ignite } from '../../../packages/sim/src/burnables';
import { throwFlask } from '../../../packages/sim/src/flasks';
import type { RunningSim } from '../../../packages/sim/src/sim';

function setAlight(sim: Sim, doors: boolean): void {
  const running = sim as RunningSim;
  const { burnables } = running;
  if (!burnables || sim.tick !== 0)
    throw new Error('Set alight at the start, where there is a thing');
  for (let thing = 0; thing < burnables.stage.length; thing += 1) {
    if ((burnables.doors[thing] ?? -1) >= 0 !== doors || !canCatch(running, thing)) continue;
    ignite(running, thing, 0);
    // As caught on the first tick, at whose end it is lent its light: a thing that caught between
    // two ticks would burn without one.
    burnables.since[thing] = 1;
  }
}

/**
 * Burns out, before the first tick, every thing that leaves remains, with no flame and no sound: on the
 * first tick they fall apart. Returns their places among the things that burn.
 */
export function burnOutPiles(sim: Sim): number[] {
  const { burnables, remains } = sim as RunningSim;
  if (!burnables || !remains || sim.tick !== 0)
    throw new Error('Burn out at the start, where piles are');
  const gone = remains.of.flatMap((boxes, thing) => (boxes.length > 0 ? [thing] : []));
  for (const thing of gone) burnables.stage[thing] = 'burnt';
  return gone;
}

/** Every thing that burns, but the doors. */
export function setAllAlight(sim: Sim): void {
  setAlight(sim, false);
}

/** Every wooden door that is shut. */
export function setDoorsAlight(sim: Sim): void {
  setAlight(sim, true);
}

/**
 * Has the player throw one of the flasks that lie in the run to each of these places, before its first
 * tick: they break on the same tick, and burn where he held a lit torch. He takes them with no hand.
 */
export function throwFlasks(sim: Sim, places: readonly Point[]): void {
  const running = sim as RunningSim;
  const { finds, rules, characters } = running;
  const [him] = characters;
  const carried = finds?.carried[0];
  if (!finds || !rules || !him || !carried || sim.tick !== 0) {
    throw new Error('Throw at the start, where a flask lies');
  }
  for (const { x, z } of places) {
    const place = finds.places.findIndex(
      ({ item }, i) => rules.items?.[item]?.throw && finds.takenBy[i] === -1,
    );
    const item = finds.places[place]?.item;
    if (item === undefined) throw new Error('No flask is left to throw');
    finds.takenBy[place] = 0;
    carried.push(item);
    him.intent.aiming = true;
    him.intent.aim.x = x;
    him.intent.aim.z = z;
    throwFlask(running, him, rules, item);
  }
}

/**
 * Puts out, before the first tick, every light that stands and that a flame can light again. A bearer
 * counts those that stood lit as the run was built, so he comes to know each that he sees.
 */
export function putOutStanding(sim: Sim): void {
  if (sim.tick !== 0) throw new Error('Put out at the start');
  for (const light of (sim as RunningSim).lights) {
    if (!light.lit || light.carriedBy !== null || !light.source.kindle) continue;
    light.lit = false;
    light.brightness = 0;
  }
}
