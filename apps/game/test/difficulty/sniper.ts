// The opening of the Hunter as a script (docs/milestones/m5.md, section 4). He looks from his dark
// first, and sneaks along the paths towards the nearest foe no nearer than it takes. At the nearest
// that he has seen for a while without a break, has in the shot's reach and has a clear line to, he
// asks for Aimed Shot as a player does, and keeps his aim on it while he draws. Once the arrow is
// off, or he is noticed before that, the bot has him (`handOver`). He knows where the foes stood as
// the fight began; else he reads what his character knows, one reaction late. He gives commands alone.
import {
  actionOf,
  type Command,
  describeCombat,
  type Point,
  recall,
  type Sim,
  type Waypoint,
} from '@mastema/sim';

import { entry, SKILLS } from '../../src/content';
import type { Script } from './batch';
import {
  far,
  GIVES_UP,
  handToBot,
  isNoticed,
  type Post,
  postsOf,
  surroundingsOf,
} from './scripted';

const SHOT = 'aimed-shot';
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

/** Whether nothing stands between his eyes and the middle of one at a place. */
function hasLine(sim: Sim, { height }: Post, place: Point): boolean {
  const he = sim.characters[0];
  if (!he) return false;
  const { position, stats } = he;
  return surroundingsOf(sim).world.lineOfSight(
    { x: position.x, y: position.y + stats.eyeHeight, z: position.z },
    { x: place.x, y: place.y + height / 2, z: place.z },
  );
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
      const open = place && far(he.position, place) <= reach && hasLine(sim, post, place);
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

export function createSniper(): Script {
  let posts: readonly Post[] = [];
  let mark: Post | undefined;
  const way: Waypoint[] = [];
  /** By character id: the tick from which he has seen it without a break. */
  const since = new Map<number, number>();
  let health = 0;
  let handed = false;
  /** The place among the arrows of the run of the one that he has loosed, once he has. */
  let arrow: number | null = null;
  /** Whether that shot has struck, or is not going to. */
  let over = false;
  let cameOff = false;

  const begin = (sim: Sim): void => {
    posts = postsOf(sim);
    health = describeCombat(sim, 0).health;
  };

  const leave = (sim: Sim): readonly Command[] => {
    handed = true;
    return handToBot(sim);
  };

  /** Sneaks towards where the nearest stood, along the paths. */
  const sneak = (sim: Sim): readonly Command[] => {
    const he = sim.characters[0];
    const to = posts[0]?.position;
    if (!he || !to) return [];
    const count = surroundingsOf(sim).paths.route(he.stats.radius, he.position, to, way);
    const next = way.slice(0, count).find((point) => far(he.position, point) > THERE) ?? to;
    return [move(next.x - he.position.x, next.z - he.position.z)];
  };

  /** Those that he has seen long enough to draw on. */
  const steady = (sim: Sim): readonly Post[] =>
    posts.filter((post) => {
      if (!seen(sim, post)) since.delete(post.id);
      else if (!since.has(post.id)) since.set(post.id, sim.tick);
      return sim.tick - (since.get(post.id) ?? sim.tick) >= STEADY;
    });

  /** Draws on the nearest that he can, once; else comes nearer. */
  const open = (sim: Sim): readonly Command[] => {
    const found = markOf(sim, steady(sim));
    if (!found) return sim.tick < LOOKS ? [] : sneak(sim);
    mark = found.post;
    return [move(0, 0), aimAt(found.place), { kind: 'use', character: 0, skill: SHOT }];
  };

  return {
    player: (sim) => {
      if (handed) return [];
      if (sim.tick === 0) begin(sim);
      const { kind, phase } = actionOf(sim, 0);
      const flown = kind !== 'attack' || phase === 'recovery';
      // Noticed, or the arrow is off.
      if (isNoticed(sim, posts, health) || (mark && flown) || sim.tick >= GIVES_UP) {
        return leave(sim);
      }
      if (!mark) return open(sim);
      // His aim stays on it, as a cursor on its figure does.
      const place = seen(sim, mark);
      return place ? [aimAt(place)] : [];
    },
    seen: (sim) => {
      if (!mark || over) return;
      for (const event of sim.events) {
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
      const { kind, skill } = actionOf(sim, 0);
      if (arrow === null && !(kind === 'attack' && skill === SHOT)) over = true;
    },
    cameOff: () => cameOff,
  };
}
