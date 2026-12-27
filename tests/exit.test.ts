// The way out of a dungeon, with the real content (docs/milestones/m4-filling.md, "20f"): a walk to
// it leaves, and what is meant to stop a leaving does.
import { actionOf, handOf, type Sim, step, workOf } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { AMMUNITION, CHARACTERS, entry, PIECES, SKILLS } from '../apps/game/src/content';
import { createFight } from '../apps/game/src/duel';
import { dungeonOf } from '../apps/game/src/dungeon';
import { boxesOf } from '../apps/game/src/world/pieces';
import { walkTo } from '../apps/game/test/walker';

/** Twice what the work takes. */
const MOST = 240;

/** Asks for the work of the hand and plays on, and returns the kinds of what was told. */
function leave(sim: Sim): string[] {
  const told: string[] = [];
  step(sim, [{ kind: 'interact', character: 0 }]);
  for (let i = 0; i < MOST && !told.includes('ended'); i++) {
    told.push(...sim.events.map(({ kind }) => kind));
    if (told.includes('ended')) break;
    step(sim);
  }
  return told;
}

describe.each([1, 2, 3])('the dungeon of seed %i', (seed) => {
  const { room } = dungeonOf(seed);

  it('has one way out, the Warrior’s', () => {
    expect(room.exits).toEqual([
      { position: expect.anything() as unknown, side: entry(CHARACTERS, 'warrior').side },
    ]);
  });

  it('is left by one who walks to it and holds on', () => {
    // Alone: with no brain the enemies stand where they are, and one may stand in a doorway.
    const fought = { ...room, spawns: room.spawns.slice(0, 1) };
    const world = new FakeWorld(boxesOf(fought, PIECES));
    const sim = createFight(fought, 1, world);
    const to = room.exits[0]?.position ?? expect.fail();

    expect(walkTo(sim, to).arrived).toBe(true);
    expect(handOf(sim, 0)).toEqual({ work: 'leave', thing: 0 });

    expect(leave(sim)).toContain('left');
    expect([workOf(sim, 0), actionOf(sim, 0).kind]).toEqual(['none', 'free']);
  });
});

// A blow breaks off a leaving only where it staggers, and his poise could shrug a light one off.
describe('what hurts him', () => {
  const { poise } = entry(CHARACTERS, 'warrior');
  const harmful = [
    ...Object.values(CHARACTERS)
      .filter(({ side }) => side !== entry(CHARACTERS, 'warrior').side)
      .flatMap(({ skills }) => skills.map((id) => entry(SKILLS, id))),
    ...Object.values(AMMUNITION),
  ].filter(({ damage }) => damage > 0);

  it('staggers him, every blow and arrow of an enemy', () => {
    expect(harmful.length).toBeGreaterThan(6);
    for (const { id, stagger } of harmful) {
      expect(stagger, id).toBeGreaterThan(0);
      expect(stagger, id).toBeGreaterThanOrEqual(poise.least);
      expect(stagger * poise.factor, id).toBeGreaterThan(0);
    }
  });
});
