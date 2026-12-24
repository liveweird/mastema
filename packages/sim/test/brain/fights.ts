// Simple players for the brain to fight, and what a fight tells about the brain.
import type { Command, Option, Sim, SimEvent } from '../../src';
import { decisionOf, distanceOf, givenTo, meeting, ordersOf, runFor, type Setting } from './scenes';

export type Player = (sim: Sim, self: number, foe: number) => readonly Command[];

/** Where one stands, as seen by another. */
function seen(sim: Sim, self: number, foe: number) {
  const a = sim.characters[self]?.position;
  const b = sim.characters[foe]?.position;
  if (!a || !b) throw new Error('There are not two');
  return { x: b.x - a.x, z: b.z - a.z, at: { x: b.x, z: b.z } };
}

/** Looks at the goblin and does nothing else. */
export const watch: Player = (sim, self, foe) =>
  givenTo(self, [{ kind: 'aim', ...seen(sim, self, foe).at }]);

/** Holds the guard up and does nothing else. */
export const hide: Player = (sim, self, foe) =>
  givenTo(self, [
    { kind: 'aim', ...seen(sim, self, foe).at },
    { kind: 'guard', up: true },
  ]);

/** Hides, and Cleaves out from behind the guard every so often: that cuts many a feint short. */
export const poke: Player = (sim, self, foe) => [
  ...hide(sim, self, foe),
  ...(sim.tick % 50 === 0 ? givenTo(self, [{ kind: 'use', skill: 'cleave' }]) : []),
];

/** Runs at the goblin and Cleaves whenever it is near. */
export const rush: Player = (sim, self, foe) => {
  const { x, z, at } = seen(sim, self, foe);
  const near = Math.hypot(x, z) < 2.5;
  return givenTo(self, [
    { kind: 'aim', ...at },
    { kind: 'move', x, z, pace: 'run' },
    ...(near ? [{ kind: 'use' as const, skill: 'cleave' }] : []),
  ]);
};

export interface Record {
  readonly events: (SimEvent & { readonly tick: number })[];
  readonly orders: (Command & { readonly tick: number })[];
  /** For how many ticks it did each thing. */
  readonly spent: Partial<globalThis.Record<Option | 'none', number>>;
  /** The options chosen, in order, each with the reason and with how it was scored. */
  readonly choices: { tick: number; option: string; why: string; score: number; best: number }[];
  /** What it had chosen on each tick, from tick 1 on. */
  readonly optionAt: (Option | 'none')[];
  /** On each tick, how far apart they were. */
  readonly distances: number[];
}

/** One fight of so many ticks, or until someone dies, and all that the goblin did in it. */
export function spar(player: Player, ticks: number, setting: Setting = {}): Record {
  const { sim, goblin, warrior } = meeting(setting);
  const record: Record = {
    events: [],
    orders: [],
    spent: {},
    choices: [],
    optionAt: [],
    distances: [],
  };
  let chosenAt = 0;
  let over = false;
  for (let tick = 0; tick < ticks && !over; tick += 1) {
    runFor(sim, 1, () => player(sim, warrior, goblin));
    for (const event of sim.events) {
      record.events.push({ ...event, tick: sim.tick });
      over ||= event.kind === 'ended';
    }
    for (const order of ordersOf(sim)) record.orders.push({ ...order, tick: sim.tick });
    record.distances.push(distanceOf(sim));
    const { option, why, scores, chosenAt: at } = decisionOf(sim, goblin);
    record.optionAt.push(option);
    record.spent[option] = (record.spent[option] ?? 0) + 1;
    if (option === 'none' || at === chosenAt) continue;
    chosenAt = at;
    const best = Math.max(...Object.values(scores).map(({ score }) => score));
    record.choices.push({ tick: at, option, why, score: scores[option].score, best });
  }
  return record;
}

/** The records of fights with the seeds 1 to `count`. */
export const spars = (
  count: number,
  player: Player,
  ticks: number,
  setting: Setting = {},
): Record[] =>
  Array.from({ length: count }, (_, index) => spar(player, ticks, { ...setting, seed: index + 1 }));

/** Each skill that the goblin started, with the option by which it did. */
export const startsOf = ({ events, optionAt }: Record) =>
  events.flatMap((event) =>
    event.kind === 'skillStarted' && event.character === 1
      ? [{ tick: event.tick, option: optionAt[event.tick - 1] }]
      : [],
  );
