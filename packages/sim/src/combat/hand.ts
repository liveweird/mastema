// What a character does with its hand: it picks up an arrow that lies or sticks within its reach.
// docs/design/combat.md says the same in words.
import { ofCharacter, placeOf, type RunningCharacter, type SimCharacter } from '../characters';
import { atRest, isNearer } from '../projectiles';
import type { RunningSim, SimRules } from '../sim';
import { secondsToTicks } from '../time';
import type { Point } from '../world-query';
import type { Fighter } from './actions';
import { inHand } from './reach';

const eyes = { x: 0, y: 0, z: 0 };

/** Whether its hand can get at a thing, with nothing solid between. */
function reaches(
  sim: RunningSim,
  { position, facing, stats }: SimCharacter,
  rules: SimRules,
  thing: Point,
): boolean {
  if (!inHand(position, facing, thing, rules.combat.hand)) return false;
  eyes.x = position.x;
  eyes.y = position.y + stats.eyeHeight;
  eyes.z = position.z;
  return sim.world.lineOfSight(eyes, thing);
}

/**
 * The arrow nearest to it that it can pick up, as its place in the run; -1 when there is none. Of two
 * as near it is the one that comes first by where it is.
 */
export function withinReach(sim: RunningSim, character: SimCharacter, rules: SimRules): number {
  let found = -1;
  for (const [place, arrow] of sim.arrows.entries()) {
    if (!atRest(arrow)) continue;
    const best = sim.arrows[found];
    if (best && !isNearer(character.position, arrow.position, best.position)) continue;
    if (reaches(sim, character, rules, arrow.position)) found = place;
  }
  return found;
}

/** Bends down for the arrow at `place`. */
export function bend(sim: RunningSim, rules: SimRules, fighter: Fighter, place: number): void {
  fighter.action = 'interact';
  fighter.since = sim.tick;
  fighter.until = sim.tick + secondsToTicks(rules.combat.hand.pickUp);
  fighter.taking = place;
}

/** Whether its hand closes round something on this tick. */
const closes = ({ action, until }: Fighter, tick: number): boolean =>
  action === 'interact' && tick >= until;

/**
 * Whether another, whose hand closes round the same arrow on this tick, is nearer to it. Two as near
 * go by their places, for the list decides nothing.
 */
function isBeaten(sim: RunningSim, character: SimCharacter, taking: number, arrow: Point): boolean {
  const from = ({ position }: SimCharacter): number =>
    (position.x - arrow.x) * (position.x - arrow.x) +
    (position.z - arrow.z) * (position.z - arrow.z);
  const { position } = character;
  for (const other of sim.characters) {
    const fighter = ofCharacter(sim.combat, other.id);
    if (other === character || other.dead) continue;
    if (fighter.taking !== taking || !closes(fighter, sim.tick)) continue;
    const by =
      from(other) - from(character) ||
      other.position.x - position.x ||
      other.position.z - position.z;
    if (by < 0) return true;
  }
  return false;
}

/** The arrows that are in a hand on this tick go into its quiver. Before anyone is let go. */
export function takeUp(sim: RunningSim): void {
  for (const character of sim.characters) {
    const fighter = ofCharacter(sim.combat, character.id);
    if (character.dead || !closes(fighter, sim.tick)) continue;
    const arrow = sim.arrows[fighter.taking];
    // Another may have been quicker.
    if (!arrow || !atRest(arrow)) continue;
    if (isBeaten(sim, character, fighter.taking, arrow.position)) continue;
    taken.push([character, fighter.taking]);
  }
  for (const [character, place] of taken) {
    const arrow = sim.arrows[place];
    if (!arrow) continue;
    arrow.state = 'quiver';
    arrow.owner = character.id;
    sim.events.push({
      kind: 'took',
      character: character.id,
      item: 'arrow',
      at: placeOf(character),
    });
  }
  taken.length = 0;
}

// Scratch, made once so that a tick in which nothing is taken allocates nothing.
const taken: [RunningCharacter, number][] = [];
