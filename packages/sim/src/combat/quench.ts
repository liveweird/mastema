// A skill that quenches: as it becomes active it puts out the nearest flame in its area that nobody
// holds. docs/design/combat.md says the same in words.
import { ofCharacter, type RunningCharacter } from '../characters';
import { putOutOf, setLit } from '../fires';
import type { RunningLight, RunningSim, SimRules } from '../sim';
import { skillAt } from './actions';
import { type Area, areaOf, emptyArea, overlaps } from './areas';
import { isOpen } from './hand';
import { atHandHeight } from './reach';

/** A flame that is to go out, and who puts it out. */
interface Quench {
  readonly character: RunningCharacter;
  readonly light: RunningLight;
}

// Scratch, made once so that a tick in which nothing is quenched allocates nothing.
const quenches: Quench[] = [];
const scratch = emptyArea();

/** Whether a light is out of the question: it is dark, or in a hand, or in the air. */
const isPassedBy = ({ lit, carriedBy, thrown }: RunningLight): boolean =>
  !lit || carriedBy !== null || thrown !== null;

/**
 * The flame that goes out for one whose skill lands there: in the area, as high as a hand on its
 * floor gets, and open to his eyes. The nearest to the middle, and of two as near the one listed
 * first.
 */
function flameIn(
  sim: RunningSim,
  { position, stats }: RunningCharacter,
  rules: SimRules,
  area: Area,
): RunningLight | null {
  let found: RunningLight | null = null;
  let nearest = Infinity;
  for (const light of sim.lights) {
    const flame = light.position;
    if (isPassedBy(light) || putOutOf(light, rules) === null) continue;
    if (!overlaps(area, flame.x, flame.z, 0)) continue;
    if (!atHandHeight(area.y, flame.y, rules.combat.hand)) continue;
    const x = flame.x - area.x;
    const z = flame.z - area.z;
    const far = x * x + z * z;
    if (far >= nearest || !isOpen(sim, position, stats, flame)) continue;
    found = light;
    nearest = far;
  }
  return found;
}

/**
 * Puts out the flames of the skills that become active on this tick. All are judged before any goes
 * out, so two who choose the same one both put it out, and who is listed first decides nothing.
 */
export function stepQuenching(sim: RunningSim): void {
  const { rules, tick } = sim;
  if (!rules) return;
  // Empty already, unless the world threw while an earlier tick was judged.
  quenches.length = 0;
  for (const character of sim.characters) {
    const fighter = ofCharacter(sim.combat, character.id);
    const { action, activeAt } = fighter;
    if (tick !== activeAt || (action !== 'attack' && action !== 'channel')) continue;
    const skill = skillAt(character, fighter.skill);
    if (!skill.quenches) continue;
    const area = fighter.area ?? areaOf(character, skill, scratch);
    const light = flameIn(sim, character, rules, area);
    if (light) quenches.push({ character, light });
  }
  // So far his noise of this tick is that of what he does: that of the skill, and none of his steps.
  for (const { character, light } of quenches) {
    setLit(sim, character, light, false, character.noise);
  }
  quenches.length = 0;
}
