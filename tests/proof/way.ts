// The whole way through a dungeon with everyone in it awake (slice 22 of docs/milestones/m4.md): a
// Warrior who cannot die goes by commands alone from the start through every room, takes every
// treasure and every find, and what those have dropped who are dead when he comes to leave, and
// leaves by the grate (`apps/game/test/whole-way.ts`). In some he goes with every pile burnt out before
// he sets off, and nothing solid where its things stood. What is wrong with a way is said in lines that
// name the seed and its URL.
import {
  actionOf,
  arrowsOf,
  awareness,
  type Box,
  burnableOf,
  describeBrain,
  CLEARANCE,
  createAreaAt,
  findOf,
  type PathQuery,
  type Sim,
  STEP,
  TICKS_PER_SECOND,
  treasureOf,
  type Waypoint,
} from '@mastema/sim';

import { BURNABLES, PIECES } from '../../apps/game/src/content';
import { boxesOf } from '../../apps/game/src/world/pieces';
import { burnOutPiles } from '../../apps/game/test/alight';
import type { RunningSim } from '../../packages/sim/src/sim';
import {
  everyRoomAndFinds,
  type Journey,
  playDungeon,
  type Seen,
} from '../../apps/game/test/whole-way';

/** So long on one spot, with all else that `hangs` asks, and a guard hangs, in ticks. */
const HANGS = 5 * TICKS_PER_SECOND;
/** How far from a spot is on it, in metres. */
const SPOT = 0.5;
/** Nearer than this to him it has come to him. */
const AT_HIM = 3;
/** Nearer than this to another one that lives, that one may be in its way, as on a stair. */
const HELD = 2;
/** What a brain chooses that means to come to him. */
const COMES: readonly string[] = ['approach', 'attack', 'heavyAttack', 'interrupt', 'feint'];

interface Watched {
  /** Where it has been since `since`, within `SPOT`. */
  x: number;
  z: number;
  since: number;
}

/**
 * A guard hangs when for `HANGS` ticks on end it stands on one spot and does all of this: it is
 * alerted to him, so it has lately seen or heard him; it has chosen to come to him, and has no arrow
 * to shoot from where it is; it is free and further from him than `AT_HIM`; and then, asked once,
 * nobody is near enough to be in its way and the paths know a way from it to him. One that keeps off,
 * waits its turn or backs away is not held to this.
 */
function watchGuards(report: (line: string) => void): Seen {
  const watched = new Map<number, Watched>();
  const way: Waypoint[] = [];
  return (sim) => {
    const [him] = sim.characters;
    if (!him) return;
    for (const { id, dead, position, stats } of sim.characters) {
      if (id === 0) continue;
      const { x, z } = position;
      const free =
        !dead &&
        awareness(sim, id, 0).stage === 'alerted' &&
        actionOf(sim, id).kind === 'free' &&
        COMES.includes(describeBrain(sim, id).decision?.option ?? 'none') &&
        arrowsOf(sim, id) === 0 &&
        Math.hypot(x - him.position.x, z - him.position.z) > AT_HIM;
      const at = watched.get(id);
      if (!free || !at || Math.hypot(x - at.x, z - at.z) > SPOT) {
        watched.set(id, { x, z, since: sim.tick });
        continue;
      }
      if (sim.tick - at.since !== HANGS) continue;
      const atAnother = sim.characters.some(
        (other) =>
          other.id !== id &&
          !other.dead &&
          Math.hypot(x - other.position.x, z - other.position.z) < HELD,
      );
      const { paths } = sim as Sim & { readonly paths: PathQuery };
      if (atAnother || paths.route(stats.radius, position, him.position, way) === 0) continue;
      report(
        `the ${stats.id} ${String(id)} hangs at ${x.toFixed(1)}, ${z.toFixed(1)} from tick ` +
          `${String(at.since)}, the player at ${him.position.x.toFixed(1)}, ${him.position.z.toFixed(1)}`,
      );
    }
  };
}

/** Whether the middle of a body, above what it may step on, is in a box. */
function isInside(
  { position: { x, y, z }, stats: { radius, height } }: Sim['characters'][number],
  boxes: readonly Box[],
): boolean {
  const within = radius - CLEARANCE;
  return boxes.some(({ centre, size }) => {
    const dx = Math.max(0, Math.abs(x - centre.x) - size.x / 2);
    const dz = Math.max(0, Math.abs(z - centre.z) - size.z / 2);
    return (
      dx * dx + dz * dz < within * within &&
      centre.y - size.y / 2 < y + height - CLEARANCE &&
      centre.y + size.y / 2 > y + STEP + CLEARANCE
    );
  });
}

/** What is wrong with how a way ended. `gone` are the things that were burnt out as he set off. */
function faultsOfTheEnd(
  { dungeon, sim, way }: Journey,
  entered: ReadonlySet<number>,
  gone: ReadonlySet<number>,
): string[] {
  const { burnables } = sim as RunningSim;
  // A thing that has burnt out has fallen apart, and a body may stand where it did.
  const standing = dungeon.room.burnables.filter((_, thing) => burnables?.stage[thing] !== 'burnt');
  const boxes = boxesOf({ ...dungeon.room, burnables: standing }, PIECES, BURNABLES);
  const misplaced = sim.characters.flatMap((character) => {
    const { id, stats, position, dead } = character;
    const who =
      `the ${dead ? 'dead ' : ''}${stats.id} ${String(id)} at ` +
      `${position.x.toFixed(2)}, ${position.y.toFixed(2)}, ${position.z.toFixed(2)}`;
    if (position.y < sim.bottom - CLEARANCE) return [`${who} is under the lowest floor`];
    return isInside(character, boxes) ? [`${who} is inside a box`] : [];
  });
  const left = dungeon.room.treasures.flatMap((_, place) =>
    treasureOf(sim, place) === 0 ? [] : [`treasure ${String(place)} is not taken`],
  );
  // One that a guard holds is his to take only once the guard is dead.
  const lying = dungeon.room.finds.flatMap(({ heldBy }, place) =>
    findOf(sim, place) === 0 || (heldBy !== null && sim.characters[heldBy]?.dead === false)
      ? []
      : [`find ${String(place)} is not taken`],
  );
  // Nothing of a dungeon catches by itself, and no enemy's hand sets anything alight: what is not
  // whole was set alight by the player or by one who began with a torch, and `ignited` names the
  // player alone, which `faultsOfTheWay` asks of every tick. Nobody throws a flask: one that lies or
  // is carried sets nothing alight, and its pool is nowhere.
  const began = new Set(dungeon.room.lights.map(({ carriedBy }) => carriedBy));
  const set = (burnables?.stage ?? []).flatMap((_, thing) => {
    if (gone.has(thing)) return [];
    const stage = burnableOf(sim, thing)?.stage;
    const by = burnables?.by[thing];
    if (burnables?.loose.includes(thing)) {
      return stage === 'away' ? [] : [`the pool ${String(thing)} is ${String(stage)}`];
    }
    return stage === 'whole' || (by !== undefined && began.has(by))
      ? []
      : [`thing ${String(thing)} was set alight by ${String(by)}`];
  });
  const unseen = dungeon.plan.templates.flatMap(({ template }, placed) =>
    entered.has(placed) ? [] : [`he was never in the ${template} ${String(placed)}`],
  );
  return [
    ...(way.end === 'left' ? [] : [`he did not get out: ${way.end}`]),
    ...way.missed.map((what) => `he did not come to ${what}`),
    ...left,
    ...lying,
    ...set,
    ...unseen,
    ...misplaced,
  ];
}

/**
 * All that is wrong with the way through the dungeon of a seed: nothing, if it is sound. With `burnt`,
 * every pile has burnt out before he sets off.
 */
export async function faultsOfTheWay(seed: number, burnt = false): Promise<string[]> {
  const faults: string[] = [];
  const entered = new Set<number>();
  const told = new Set<string>();
  let tick = 0;
  const named = (what: string): string =>
    `seed ${String(seed)} (?dungeon=${String(seed)}${burnt ? ', its piles burnt out' : ''}): ${what}`;
  const gone = new Set<number>();
  try {
    const journey = await playDungeon(seed, {
      errands: everyRoomAndFinds,
      undying: true,
      ...(burnt && {
        begun: (sim: Sim) => {
          for (const thing of burnOutPiles(sim)) gone.add(thing);
        },
      }),
      seen: ({ room }) => {
        const areaAt = createAreaAt(room.areas);
        const guards = watchGuards((line) => faults.push(line));
        return (sim, hunters, brain) => {
          tick = sim.tick;
          guards(sim, hunters, brain);
          for (const event of sim.events) {
            told.add(event.kind);
            if (event.kind === 'ignited' && event.character !== 0) {
              faults.push(
                `the hand of ${String(event.character)} set thing ${String(event.thing)} alight`,
              );
            }
          }
          const at = sim.characters[0]?.position;
          if (at) entered.add(areaAt(at));
        };
      },
    });
    faults.push(...faultsOfTheEnd(journey, entered, gone));
    if (!told.has('ended')) faults.push('the run never ended');
  } catch (error) {
    faults.push(`it threw after tick ${String(tick)}: ${String(error)}`);
  }
  return faults.map(named);
}
