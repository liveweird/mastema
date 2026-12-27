// The opening of the Hunter as a script (docs/milestones/m5.md, section 4). He looks from his dark
// first, and sneaks along the paths towards the nearest foe no nearer than it takes. At the nearest
// that he has seen for a while without a break, has in the shot's reach and has a clear line to, he
// asks for Aimed Shot as a player does, and keeps his aim on it while he draws. Once the arrow is
// off, or he is noticed before that, the bot has him (`handOver`). He knows where the foes stood as
// he began; else he reads what his character knows, one reaction late. He gives commands alone. In a
// fight he begins with it; in a dungeon with each foe that he sees unaware (`openings.ts`).
import { actionOf, type Command, type Point, recall, type Sim, type Waypoint } from '@mastema/sim';

import { entry, SKILLS } from '../../src/content';
import type { Script } from './batch';
import {
  far,
  GIVES_UP,
  hasLine,
  type Opening,
  openingScript,
  type Post,
  surroundingsOf,
} from './scripted';

export const SHOT = 'aimed-shot';
/** For how long he only looks before he sneaks nearer, in ticks. */
const LOOKS = 120;
/**
 * For how long he must have seen a foe without a break, in ticks, before he draws on it. One at the
 * edge of his sight comes and goes with the flames, and an arrow that is loosed while he does not see
 * it flies level, over a goblin.
 */
const STEADY = 90;
/** So near to a waypoint, in metres, he is there. */
const THERE = 0.1;

/** The place where he sees one of them, if he does. */
function seen(sim: Sim, { id }: Post): Point | null {
  const known = recall(sim, 0, id);
  return known.seen ? known.place : null;
}

/** The nearest of these that he sees, in the reach of his shot and in a clear line, or none. */
function markOf(sim: Sim, posts: readonly Post[]): { post: Post; place: Point } | undefined {
  const he = sim.characters[0];
  const { aim } = entry(SKILLS, SHOT);
  const reach = aim.kind === 'line' ? aim.length : 0;
  if (!he) return undefined;
  return posts
    .flatMap((post) => {
      const place = seen(sim, post);
      const open = place && far(he.position, place) <= reach && hasLine(sim, post.height, place);
      return open ? [{ post, place }] : [];
    })
    .sort(
      (a, b) => far(he.position, a.place) - far(he.position, b.place) || a.place.z - b.place.z,
    )[0];
}

const move = (x: number, z: number): Command => ({
  kind: 'move',
  character: 0,
  x,
  z,
  pace: 'sneak',
});

const aimAt = ({ x, z }: Point): Command => ({ kind: 'aim', character: 0, x, z });

export function snipe(sim: Sim, posts: readonly Post[], noticed: (sim: Sim) => boolean): Opening {
  let mark: Post | undefined;
  const way: Waypoint[] = [];
  /** By character id: the tick from which he has seen it without a break. */
  const since = new Map<number, number>();
  const began = sim.tick;
  /** The place among the arrows of the run of the one that he has loosed, once he has. */
  let arrow: number | null = null;
  /** Whether that shot has struck, or is not going to. */
  let over = false;
  let cameOff = false;

  /** Sneaks towards where the first of them stood, along the paths. */
  const sneak = (now: Sim): readonly Command[] => {
    const he = now.characters[0];
    const to = posts[0]?.position;
    if (!he || !to) return [];
    const count = surroundingsOf(now).paths.route(he.stats.radius, he.position, to, way);
    const next = way.slice(0, count).find((point) => far(he.position, point) > THERE) ?? to;
    return [move(next.x - he.position.x, next.z - he.position.z)];
  };

  /** Those that he has seen long enough to draw on. */
  const steady = (now: Sim): readonly Post[] =>
    posts.filter((post) => {
      if (!seen(now, post)) since.delete(post.id);
      else if (!since.has(post.id)) since.set(post.id, now.tick);
      return now.tick - (since.get(post.id) ?? now.tick) >= STEADY;
    });

  /** Draws on the nearest that he can, once; else comes nearer. */
  const open = (now: Sim): readonly Command[] => {
    const found = markOf(now, steady(now));
    if (!found) return now.tick - began < LOOKS ? [] : sneak(now);
    mark = found.post;
    return [move(0, 0), aimAt(found.place), { kind: 'use', character: 0, skill: SHOT }];
  };

  return {
    barred: false,
    give: (now) => {
      const { kind, phase } = actionOf(now, 0);
      const flown = kind !== 'attack' || phase === 'recovery';
      // Noticed, or the arrow is off.
      if (noticed(now) || (mark && flown) || now.tick - began >= GIVES_UP) return null;
      if (!mark) return open(now);
      // His aim stays on it, as a cursor on its figure does.
      const place = seen(now, mark);
      return place ? [aimAt(place)] : [];
    },
    seen: (now) => {
      if (!mark || over) return;
      for (const event of now.events) {
        if (event.kind === 'loosed' && event.character === 0) arrow ??= event.arrow;
        else if (event.kind === 'struck' && event.arrow === arrow) over = true;
        // The skill cools down long after the arrow has landed: the first of it that meets one is it.
        else if (
          (event.kind === 'hit' ||
            event.kind === 'blocked' ||
            event.kind === 'parried' ||
            event.kind === 'guardBroken') &&
          event.by === 0 &&
          event.skill === SHOT
        ) {
          cameOff = event.kind === 'hit' && event.ambush;
          over = true;
        }
      }
      // A draw that is broken off looses nothing.
      const { kind, skill } = actionOf(now, 0);
      if (arrow === null && !(kind === 'attack' && skill === SHOT)) over = true;
    },
    cameOff: () => cameOff,
  };
}

export const createSniper = (): Script => openingScript(snipe);
