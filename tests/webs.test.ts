// A web can be cut in a fight as well as by the hand: whatever the player is and holds, a blow of his
// can fell it at any time. And with a torch he burns it, quicker and quieter than he cuts it.
import type { Skill } from '@mastema/contracts';
import { type Box, createSim, type Sim, step } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { CLASSES } from '../apps/game/src/classes';
import { CHARACTERS, COMBAT_RULES, CONTENT, entry, ITEMS, SKILLS } from '../apps/game/src/content';
import { rulesOf } from '../apps/game/src/duel';
import { felling } from '../packages/sim/src/webs';

/** The ids of the skills that a character has with no weapon, and with each weapon that fits it. */
function loadouts(character: string): (readonly [held: string, skills: readonly string[]])[] {
  const own = entry(CHARACTERS, character).skills;
  const fitting = Object.values(ITEMS).flatMap(({ id, wield }) => {
    if (!wield || !wield.skills.every((swap) => own.includes(swap.for))) return [];
    const held = own.map(
      (skill) => wield.skills.find((swap) => swap.for === skill)?.skill ?? skill,
    );
    return [[id, held] as const];
  });
  return [['no weapon', own], ...fitting];
}

/**
 * Whether it can be swung at a web whenever one likes: with a torch in the hand, again at once, and
 * with no enemy by, without whom a skill with the target aim is refused.
 */
const atAnyTime = ({ needsHand, cooldown, aim }: Skill): boolean =>
  !needsHand && cooldown === 0 && aim.kind !== 'target';

// A brain waits for as long as a door takes before it presses again (`brain/doors.ts`): a burn that
// took longer would be begun over and over.
it('is burnt quicker and quieter than a door is opened', () => {
  const { web, door } = entry(COMBAT_RULES, 'rules');

  expect(web.burn.seconds).toBeLessThan(door.seconds);
  expect(web.burn.noise).toBeLessThan(door.noise);
});

describe.each(Object.values(CLASSES))('the class of $character', ({ character }) => {
  it.each(loadouts(character))('has with %s a blow that fells a web at any time', (_, skills) => {
    const blows = skills
      .map((id) => entry(SKILLS, id))
      .filter((skill) => felling(skill) && atAnyTime(skill));

    expect(blows.map(({ id }) => id)).not.toEqual([]);
  });
});

const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number): Box => ({
  centre: { x, y, z },
  size: { x: sx, y: sy, z: sz },
});

/** A floor, and a wall along x = 0 with a gap of 2 m for the web, as wide as that of a dungeon. */
const GAP: readonly Box[] = [
  box(0, -0.15, 0, 12, 0.3, 8),
  box(0, 1.5, -2.5, 0.3, 3, 3.1),
  box(0, 1.5, 2.5, 0.3, 3, 3.1),
];

/** One of the content before that web, who has this skill alone and has turned to the place. */
function before(character: string, skill: string, from: number, at: number): Sim {
  const sim = createSim({
    seed: 1,
    world: new FakeWorld(GAP),
    boxes: GAP,
    lights: [],
    rules: rulesOf(CONTENT, false, false, true),
    characters: [
      {
        // A quiver is for one who holds a bow.
        character: { ...entry(CHARACTERS, character), supplies: { ammunition: [], bandages: 0 } },
        skills: [entry(SKILLS, skill)],
        personality: { id: 'training-dummy', brain: 'dummy', everySeconds: 2 },
        control: 'player',
        position: { x: -0.65, y: 0, z: from },
        facing: 0,
      },
    ],
    areas: [
      { centre: { x: -3, y: 1.5, z: 0 }, size: { x: 6, y: 3, z: 8 } },
      { centre: { x: 3, y: 1.5, z: 0 }, size: { x: 6, y: 3, z: 8 } },
    ],
    doorways: [
      {
        centre: { x: 0, y: 1.175, z: 0 },
        size: { x: 0.3, y: 2.95, z: 2 },
        between: [0, 1],
        door: 'web',
      },
    ],
  });
  for (let tick = 0; tick < 60; tick += 1) {
    step(sim, [{ kind: 'aim', character: 0, x: -0.15, z: at }]);
  }
  return sim;
}

/** Swings once, and gives whether the web fell. */
function fells(sim: Sim, skill: string): boolean {
  let cut = false;
  for (let tick = 0; tick < 200; tick += 1) {
    step(sim, tick === 0 ? [{ kind: 'use', character: 0, skill }] : []);
    cut ||= sim.events.some(({ kind }) => kind === 'cut');
  }
  return cut;
}

describe.each([
  ['warrior', 'cleave'],
  ['warrior', 'chop'],
  ['warrior', 'sunder'],
  ['rogue', 'stab'],
  ['hunter', 'knife'],
])('the %s’s %s, half a metre before a web', (character, skill) => {
  // 74 degrees off the straight way to the web, more than half the arc of any of them.
  it('cuts it from beside one end, swung at the other', () => {
    expect(fells(before(character, skill, -0.9, 0.9), skill)).toBe(true);
  });

  it('leaves it whole, swung away from it', () => {
    const sim = before(character, skill, 0, 0);
    for (let tick = 0; tick < 60; tick += 1) {
      step(sim, [{ kind: 'aim', character: 0, x: -5, z: 0 }]);
    }

    expect(fells(sim, skill)).toBe(false);
  });
});
