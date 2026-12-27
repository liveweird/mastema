// The openings of a class on his way through a dungeon: on the nearest foe that he sees or hears
// while nobody hunts him, he makes the opening of his script (`stalker.ts`, `sniper.ts`), with its
// skill ready. Its posts are where the foes stand as he begins. When he is noticed on the way the bot
// has him for a while. A foe whom he could not open on, or who noticed, he lets be until he has
// fought, so that he goes on by the way out and is never held up.
import {
  type Command,
  describeCombat,
  type Point,
  recall,
  refusalOf,
  type Sim,
  TICKS_PER_SECOND,
} from '@mastema/sim';

import type { Doing } from '../whole-way';
import { far, GIVES_UP, hasLine, isNoticed, type Opening, type Opens, type Post } from './scripted';

/** How long he turns to one whom he only hears, in ticks. */
const TURNS_TO = TICKS_PER_SECOND;
/** How long the bot has him once he is noticed, though nobody hunts him yet, in ticks. */
const GRACE = 2 * TICKS_PER_SECOND;
/** An opening that would take him on and takes him less than this far, in metres, in so long is off. */
const HEADWAY = 0.3;
const WITHOUT_HEADWAY = 3 * TICKS_PER_SECOND;

export interface OpeningTally {
  /** The openings that he set out on, and those whose blow struck one not alerted to him. */
  readonly tried: number;
  readonly cameOff: number;
  /** How many foes he could not open on: no way behind, no headway, never in sight or in line. */
  readonly passedBy: number;
}

export interface Openings {
  readonly breaksIn: () => Doing | null;
  readonly keeps: () => boolean;
  readonly seen: (sim: Sim, hunters: readonly number[]) => void;
  readonly tally: () => OpeningTally;
}

const stand: Command = { kind: 'move', character: 0, x: 0, z: 0, pace: 'sneak' };
const aimAt = ({ x, z }: Point): Command => ({ kind: 'aim', character: 0, x, z });

export function createOpenings(sim: Sim, skill: string, opens: Opens): Openings {
  const [he] = sim.characters;
  if (!he) throw new Error('Nobody is there to open');
  const { position, stats } = he;
  const made: Opening[] = [];
  const letBe = new Set<number>();
  const passedBy = new Set<number>();
  let keptUntil = 0;
  /** The health that effects have taken from him, which tells nothing of who sees him. */
  let ailed = 0;
  /** How often he has been committed to the blow that he opens with. */
  let blows = 0;

  const foes = () => sim.characters.filter((each) => each.stats.side !== stats.side);

  /** A foe as he sees it now. */
  const postOf = ({ id, stats: its }: Sim['characters'][number]): Post => {
    const { place, facing } = recall(sim, 0, id);
    return {
      id,
      radius: its.radius,
      height: its.height,
      position: { ...place },
      facing: { ...facing },
    };
  };

  /** The nearest that he sees, or hears in a clear line, and does not let be. */
  const nearest = (): number | undefined =>
    foes()
      .flatMap(({ id, stats: its }) => {
        if (letBe.has(id)) return [];
        const { seen, heard, place } = recall(sim, 0, id);
        const open = seen || (heard && hasLine(sim, its.height, place));
        return open ? [{ id, place }] : [];
      })
      .sort((a, b) => far(position, a.place) - far(position, b.place) || a.place.z - b.place.z)[0]
      ?.id;

  const passBy = (id: number): void => {
    letBe.add(id);
    passedBy.add(id);
  };

  function* open(id: number): Doing {
    const place = { ...recall(sim, 0, id).place };
    yield [stand, aimAt(place)];
    for (let i = 0; i < TURNS_TO && !recall(sim, 0, id).seen; i++) yield [];
    const inSight = foes().filter((foe) => recall(sim, 0, foe.id).seen);
    const mark = inSight.find((foe) => foe.id === id);
    if (!mark) {
      passBy(id);
      return;
    }
    const posts = [mark, ...inSight.filter((foe) => foe !== mark)].map(postOf);
    const health = describeCombat(sim, 0).health;
    const before = ailed;
    const watched = { noticed: false };
    const opening = opens(sim, posts, (now) => {
      // By a hair, for what is taken in parts does not add up to the last bit.
      watched.noticed ||= isNoticed(now, posts, health - (ailed - before) - 1e-6);
      return watched.noticed;
    });
    if (opening.barred) {
      passBy(id);
      return;
    }
    made.push(opening);
    const sofar = blows;
    const began = sim.tick;
    let from = { ...position };
    let since = sim.tick;
    let goes = false;
    for (let given = opening.give(sim); given; given = opening.give(sim)) {
      for (const command of given) {
        if (command.kind === 'move') goes = command.x !== 0 || command.z !== 0;
      }
      if (!goes || far(position, from) > HEADWAY) {
        from = { ...position };
        since = sim.tick;
      }
      if (sim.tick - since >= WITHOUT_HEADWAY) {
        passBy(id);
        return;
      }
      yield given;
    }
    if (watched.noticed) keptUntil = sim.tick + GRACE;
    if (blows > sofar) return;
    letBe.add(id);
    if (sim.tick - began >= GIVES_UP) passBy(id);
  }

  return {
    breaksIn: () => {
      // That nothing is in its reach yet is what the way to him is for.
      const refused = refusalOf(sim, 0, skill);
      if (refused !== null && refused !== 'target') return null;
      const id = nearest();
      return id === undefined ? null : open(id);
    },
    keeps: () => sim.tick < keptUntil,
    seen: (now, hunters) => {
      if (hunters.length > 0) letBe.clear();
      for (const event of now.events) {
        if (event.kind === 'hurt' && event.character === 0) ailed += event.damage;
        if (event.kind === 'committed' && event.character === 0 && event.skill === skill) {
          blows += 1;
        }
      }
      // Only the last can still have something coming: an arrow lands long before the next is drawn.
      made.at(-1)?.seen(now);
    },
    tally: () => ({
      tried: made.length,
      cameOff: made.filter((opening) => opening.cameOff()).length,
      passedBy: passedBy.size,
    }),
  };
}
