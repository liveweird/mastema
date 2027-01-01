// A skill that quenches: as it becomes active it puts out the nearest flame in its area that nobody
// holds, that of a light or of a thing that burns. docs/design/combat.md says the same in words.
import { apartSquared, type Burnables, putOut } from '../burnables';
import { ofCharacter, placeOf, type RunningCharacter } from '../characters';
import { putOutOf, setLit } from '../fires';
import type { RunningLight, RunningSim, Sim, SimRules } from '../sim';
import { skillAt } from './actions';
import { type Area, areaOf, emptyArea, overlaps } from './areas';
import { isOpen } from './hand';
import { atHandHeight } from './reach';

/** A flame that is to go out, and who puts it out. */
interface Quench {
  readonly character: RunningCharacter;
  /** The light that goes out, or `null` where it is a thing. */
  readonly light: RunningLight | null;
  /** The place of the thing among those that burn, where `light` is `null`. */
  readonly thing: number;
}

// Scratch, made once so that a tick in which nothing is quenched allocates nothing.
const quenches: Quench[] = [];
const scratch = emptyArea();

/** Whether a light is out of the question: it is dark, or in a hand, or in the air. */
const isPassedBy = ({ lit, carriedBy, thrown }: RunningLight): boolean =>
  !lit || carriedBy !== null || thrown !== null;

/** Whether a skill whose circle lies on a floor of this height can put a light out. */
const goesOut = (light: RunningLight, floor: number, rules: SimRules): boolean =>
  !isPassedBy(light) &&
  putOutOf(light, rules) !== null &&
  atHandHeight(floor, light.position.y, rules.combat.hand);

/**
 * Whether a skill that quenches could put out the light in this place on a floor of this height, for
 * the aim of the player. It says nothing of the way to it: neither how far it is nor what is between.
 */
export function canQuench(sim: Sim, light: number, floor: number): boolean {
  const { lights, rules } = sim as RunningSim;
  const found = lights[light];
  return found !== undefined && rules !== undefined && goesOut(found, floor, rules);
}

/** Whether a thing burns with its flame of a floor of this height. */
const isAflame = (
  { stage, flames }: Burnables,
  thing: number,
  floor: number,
  rules: SimRules,
): boolean =>
  stage[thing] === 'burning' && atHandHeight(floor, flames[thing]?.y ?? 0, rules.combat.hand);

/** The same as `canQuench` for the thing that burns in this place. */
export function canQuenchThing(sim: Sim, thing: number, floor: number): boolean {
  const { burnables, rules } = sim as RunningSim;
  return burnables !== null && rules !== undefined && isAflame(burnables, thing, floor, rules);
}

/**
 * The flame that goes out for one whose skill lands there: in the area, as high as a hand on its
 * floor gets, and open to his eyes, through a door that burns. The nearest to the middle: of a light and a thing as near the
 * light, of two lights the one listed first, and of two things the first by where they stand.
 */
function flameIn(
  sim: RunningSim,
  character: RunningCharacter,
  rules: SimRules,
  area: Area,
): Quench | null {
  const { position, stats } = character;
  let found: RunningLight | null = null;
  let thing = -1;
  let nearest = Infinity;
  for (const light of sim.lights) {
    const flame = light.position;
    if (!goesOut(light, area.y, rules) || !overlaps(area, flame.x, flame.z, 0)) continue;
    const far = apartSquared(flame, area);
    if (far >= nearest || !isOpen(sim, position, stats, flame, sim.lightWorld)) continue;
    found = light;
    nearest = far;
  }
  const { burnables } = sim;
  for (let at = 0; burnables && at < burnables.order.length; at += 1) {
    const place = burnables.order[at] ?? 0;
    const flame = burnables.flames[place];
    // Its flame stands over its middle.
    if (!flame || !isAflame(burnables, place, area.y, rules)) continue;
    if (!overlaps(area, flame.x, flame.z, 0)) continue;
    const far = apartSquared(flame, area);
    if (far >= nearest || !isOpen(sim, position, stats, flame, sim.lightWorld)) continue;
    found = null;
    thing = place;
    nearest = far;
  }
  return found || thing >= 0 ? { character, light: found, thing } : null;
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
    const quench = flameIn(sim, character, rules, area);
    if (quench) quenches.push(quench);
  }
  // So far his noise of this tick is that of what he does: that of the skill, and none of his steps.
  for (const { character, light, thing } of quenches) {
    if (light) {
      setLit(sim, character, light, false, character.noise);
      continue;
    }
    putOut(sim, thing);
    sim.events.push({
      kind: 'putOut',
      character: character.id,
      thing,
      noise: character.noise,
      at: placeOf(character),
    });
  }
  quenches.length = 0;
}
