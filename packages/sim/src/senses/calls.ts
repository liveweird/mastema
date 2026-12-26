// What tells a character of a foe that it does not notice itself: a call of an ally, an ally whom it
// sees fight, and a light that it does not expect. Each makes it suspicious at the place of the sign,
// and never tells it where the foe is. docs/design/senses.md says the same in words.
import { ofCharacter, type SimCharacter } from '../characters';
import { isFromAFall } from '../combat/actions';
import { isNearer } from '../projectiles/ammunition';
import type { RunningSim, SimRules } from '../sim';
import { secondsToTicks } from '../time';
import type { Point } from '../world-query';
import { remember, type RunningAwareness } from './awareness';
import type { NotedLight } from './lights';

/** By id; `null` for the observer itself. */
type Records = readonly (RunningAwareness | null)[];

/**
 * Whether an ally is seen to fight: it uses a skill that harms, or staggers, though not from a fall.
 * Unseen it does nothing.
 */
function fights(
  sim: RunningSim,
  { id, skills }: SimCharacter,
  { action }: RunningAwareness,
): boolean {
  // A fall shows as a stagger, so that a foe can be caught in it.
  if (action === 'stagger') return !isFromAFall(sim, id);
  // A loop, for a tick allocates nothing.
  for (const { id, harm } of skills) if (id === action) return harm !== 'none';
  return false;
}

/** Whether a character has called on this tick. */
function called(sim: RunningSim, id: number): boolean {
  for (const event of sim.events)
    if (event.kind === 'called' && event.character === id) return true;
  return false;
}

/** The nearer to `from` of two places; the first may be missing. */
const nearer = (from: Point, best: Point | null, place: Point): Point =>
  best && !isNearer(from, place, best) ? best : place;

/** Whether what it knows of a foe itself leaves room for a sign. */
function isOpenTo({ stage, seen, heard, sense }: RunningAwareness): boolean {
  if (seen || heard || stage === 'alerted') return false;
  return stage !== 'suspicious' || sense === 'sign';
}

/**
 * Makes an observer suspicious, at the place of the sign, of every living foe that it knows nothing
 * better of. A call goes before a fight and a fight before a light, and of two alike the nearer. It
 * comes after what the observer notices itself on this tick and before its stages move on. `tell` is
 * called for each foe of which it was not suspicious before.
 */
export function readSigns(
  sim: RunningSim,
  observer: SimCharacter,
  now: Records,
  lights: readonly NotedLight[],
  { groups }: SimRules,
  tell: (sim: RunningSim, observer: number, other: number, known: RunningAwareness) => void,
): void {
  const { position, stats } = observer;
  let call: Point | null = null;
  let fight: Point | null = null;
  for (const ally of sim.characters) {
    const known = now[ally.id];
    if (!known || ally.stats.side !== stats.side) continue;
    if (known.heard && called(sim, ally.id)) call = nearer(position, call, known.place);
    if (fights(sim, ally, known)) fight = nearer(position, fight, known.place);
  }
  let light: Point | null = null;
  if (!call && !fight) {
    for (const noted of lights) if (noted.tick === sim.tick) light = nearer(position, light, noted);
  }
  const place = call ?? fight ?? light;
  if (!place) return;
  for (const known of now) {
    if (!known) continue;
    const other = ofCharacter(sim.characters, now.indexOf(known));
    if (other.dead || other.stats.side === stats.side || !isOpenTo(known)) continue;
    remember(known, place, sim.tick, 'sign');
    if (call) known.heeds = sim.tick + secondsToTicks(groups.call.heeded);
    if (known.stage === 'suspicious') continue;
    known.stage = 'suspicious';
    known.seenFor = 0;
    tell(sim, observer.id, other.id, known);
  }
}
