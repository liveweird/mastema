// What part a brain takes in a fight that it shares: it goes at the foe, it goes round behind him, or
// it holds back. Nobody gives out the parts. Each works out its own from the allies that its senses
// show it near that foe, and waits its turn after those whom it sees strike. Alone it always goes at
// him. docs/design/ai.md says the same in words.
import { cosDegrees } from '../angles';
import type { Rng } from '../rng';
import { secondsToTicks } from '../time';
import type { Mind } from './mind';
import { isWary } from './morale';
import { flies, shotOf } from './shots';
import type { Other, View } from './view';

/** Within this angle of the far side of its foe a flanker is where it wants to be, in degrees. */
const FAR_SIDE = 25;
/** How long a flanker keeps from a side that was shut, in ticks. */
const SHUT_FOR = secondsToTicks(3);

interface OnFloor {
  readonly x: number;
  readonly z: number;
}

const apart = (a: OnFloor, b: OnFloor): number =>
  (a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z);

/** Whether it notices this ally near its foe. */
function isAtFight({ known: foe, lore }: View, { hostile, known }: Other): boolean {
  if (hostile || !(known.seen || known.heard)) return false;
  return apart(known.place, foe.place) <= lore.near * lore.near;
}

/** Whether another fights with a bow. That his quiver is empty nobody else can know. */
function shoots({ moves }: Other): boolean {
  // A loop, for a tick allocates nothing.
  for (const move of moves) if (flies(move)) return true;
  return false;
}

/** Whether an ally stands nearer to the foe than it does itself. Of two as near, by where they are. */
function isNearerThanSelf({ own, known: foe }: View, { known }: Other): boolean {
  const { place } = known;
  const by = apart(place, foe.place) - apart(own.position, foe.place);
  return (by || place.x - own.position.x || place.z - own.position.z) < 0;
}

/** The part that falls to it now. */
function partOf(view: View, mind: Mind, rng: Rng): void {
  let allies = 0;
  let nearer = 0;
  for (const other of view.others) {
    if (!isAtFight(view, other)) continue;
    allies += 1;
    if (!shoots(other) && isNearerThanSelf(view, other)) nearer += 1;
  }
  const afraid = isWary(view, mind);
  const wasSecond = mind.second;
  // Once it is afraid no more it draws its part anew.
  mind.second = nearer === 1 && !afraid;
  if (afraid) take(mind, 'hold', 'it is afraid');
  else if (allies === 0) take(mind, 'engage', 'it is alone');
  else if (shotOf(view)) take(mind, 'hold', 'it shoots from afar');
  else if (nearer === 0) take(mind, 'engage', 'nobody is nearer');
  else if (nearer > 1) take(mind, 'hold', 'two are nearer');
  // Drawn once for each time that it comes to be the second, so that it does not waver.
  else if (wasSecond && mind.role !== 'engage') return;
  else if (rng.next() < view.personality.flanks) take(mind, 'flank', 'one is nearer');
  else take(mind, 'hold', 'one is nearer');
}

function take(mind: Mind, role: Mind['role'], why: string): void {
  mind.role = role;
  mind.roleWhy = why;
}

/** Works out its part, and keeps to it for a while. */
export function takePart(view: View, mind: Mind, rng: Rng): void {
  const { tick, foe, lore } = view;
  if (!foe) return;
  const anew = mind.roleFoe !== foe.id;
  if (anew || tick - mind.roleSince >= lore.keepsRole) {
    if (anew) mind.second = false;
    mind.roleFoe = foe.id;
    mind.roleSince = tick;
    partOf(view, mind, rng);
  }
  view.role = mind.role;
}

/**
 * Whether it waits, for it has seen an ally begin an attack on its foe a short time ago. The more of
 * its side are there, the less it waits.
 */
export function waitsTurn(view: View, mind: Mind): boolean {
  const { personality, tick } = view;
  let allies = 0;
  let last = -Infinity;
  for (const other of view.others) {
    if (!isAtFight(view, other)) continue;
    allies += 1;
    last = Math.max(last, mind.marks[other.id]?.struckAt ?? -Infinity);
  }
  if (allies === 0) return false;
  const { waitsTurn: wait, emboldened } = personality;
  return tick - last < secondsToTicks(Math.max(0, wait - emboldened * (allies - 1)));
}

/** Whether an ally that begins a blow means its foe: it is turned to him. */
export function strikesAtFoe({ known: foe }: View, { known }: Other): boolean {
  const x = foe.place.x - known.place.x;
  const z = foe.place.z - known.place.z;
  return known.facing.x * x + known.facing.z * z >= Math.sqrt(x * x + z * z) * cosDegrees(45);
}

/** A flanker has found something in its way: for a while it does not try this side again. */
export function shutSide({ tick }: View, { side, shutUntil }: Mind): void {
  if (side < 0) shutUntil.left = tick + SHUT_FOR;
  else shutUntil.right = tick + SHUT_FOR;
}

/** The ally who is nearest to the foe, hand to hand: the far side is that which is away from it. */
function engager(view: View): Other | null {
  let best: Other | null = null;
  for (const other of view.others) {
    if (!isAtFight(view, other) || shoots(other)) continue;
    const { x, z } = other.known.place;
    if (best) {
      const than = best.known.place;
      const by = apart(other.known.place, view.known.place) - apart(than, view.known.place);
      if ((by || x - than.x || z - than.z) >= 0) continue;
    }
    best = other;
  }
  return best;
}

/**
 * Which way round its foe a flanker goes to come to his far side, as `Mind.side` counts it, or 0 when
 * it is there, does not flank, or has found both ways shut.
 */
export function sideToFlank(view: View, { shutUntil }: Mind): -1 | 0 | 1 {
  if (view.role !== 'flank') return 0;
  const ally = engager(view);
  if (!ally) return 0;
  const { towards, known } = view;
  const x = known.place.x - ally.known.place.x;
  const z = known.place.z - ally.known.place.z;
  // It stands on the far side when it looks at the foe against the way that the ally does.
  if (-(towards.x * x + towards.z * z) >= Math.sqrt(x * x + z * z) * cosDegrees(FAR_SIDE)) return 0;
  const { left, right } = shutUntil;
  if (view.tick < left && view.tick < right) return 0;
  if (view.tick < left) return 1;
  if (view.tick < right) return -1;
  return towards.z * x - towards.x * z > 0 ? -1 : 1;
}
