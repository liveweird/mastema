// What makes an orc fight as it does, with the skills and characters of content/.
import {
  actionOf,
  type Command,
  createSim,
  secondsToTicks,
  type Sim,
  type SimEvent,
  step,
} from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { beforeAll, describe, expect, it } from 'vitest';

import {
  BURNABLES,
  CHARACTERS,
  CONTENT,
  entry,
  FIGHTS,
  PERSONALITIES,
  PIECES,
  SKILLS,
} from '../apps/game/src/content';
import { createFight, roomOf, rulesOf } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';
import { createWorld } from '../apps/game/src/world/world';
import { withBot } from '../apps/game/test/difficulty/batch';

/** One who stands on a bare floor and does what the test says. */
function standing(character: string, x: number, z: number, facing: number) {
  const who = entry(CHARACTERS, character);
  return {
    character: who,
    skills: who.skills.map((id) => entry(SKILLS, id)),
    personality: entry(PERSONALITIES, 'training-dummy'),
    control: 'player' as const,
    position: { x, y: 0, z },
    facing,
  };
}

const WARRIOR = 0;
const ORC = 1;

/** The Warrior and, an arm's length ahead of him and facing him, one other. Both have noticed. */
function faceToFace(other: string, more: readonly ReturnType<typeof standing>[] = []): Sim {
  const sim = createSim({
    seed: 1,
    world: new FakeWorld([]),
    lights: [],
    rules: rulesOf(CONTENT),
    characters: [standing('warrior', 0, 0, 0), standing(other, 1.6, 0, 180), ...more],
  });
  run(sim, 60);
  return sim;
}

/** Runs for `ticks` ticks, with the commands on the first, and gives the events. */
function run(sim: Sim, ticks: number, ...commands: Command[]): SimEvent[] {
  const events: SimEvent[] = [];
  for (let tick = 0; tick < ticks; tick += 1) {
    step(sim, tick === 0 ? commands : []);
    events.push(...sim.events);
  }
  return events;
}

const use = (character: number, skill: string): Command => ({ kind: 'use', character, skill });
const aim = (character: number, x: number, z: number): Command => ({
  kind: 'aim',
  character,
  x,
  z,
});

const windupOf = (skill: string): number => secondsToTicks(entry(SKILLS, skill).windup);
const hitsOn = (events: readonly SimEvent[], character: number) =>
  events.flatMap((event) =>
    event.kind === 'hit' && event.character === character ? [event.skill] : [],
  );
const staggersOf = (events: readonly SimEvent[], character: number) =>
  events.flatMap((event) =>
    event.kind === 'staggered' && event.character === character ? [event.ticks] : [],
  );

describe('the brute', () => {
  it('is not staggered by a Cleave', () => {
    const sim = faceToFace('orc-brute');

    const events = run(sim, 90, aim(WARRIOR, 1.6, 0), use(WARRIOR, 'cleave'));

    expect(hitsOn(events, ORC)).toEqual(['cleave']);
    expect(staggersOf(events, ORC)).toEqual([]);
  });

  it('is staggered by a parry, for as long as anyone', () => {
    const sim = faceToFace('orc-brute');
    const early = windupOf('brute-backhand') - 2;

    const events = [
      ...run(sim, early, aim(ORC, 0, 0), use(ORC, 'brute-backhand')),
      ...run(sim, 30, { kind: 'guard', character: WARRIOR, up: true }),
    ];

    expect(events.map(({ kind }) => kind)).toContain('parried');
    expect(staggersOf(events, ORC)).toEqual([
      secondsToTicks(entry(CHARACTERS, 'warrior').guard.parryStagger),
    ]);
  });

  /** The Slam from its start until well after it would have landed, the Warrior under it. */
  function slam(bash: boolean): SimEvent[] {
    const sim = faceToFace('orc-brute');
    // Late: the Slam is committed by then, and only a skill that interrupts stops it.
    const late = windupOf('brute-slam') - windupOf('shield-bash') - 6;
    return [
      ...run(sim, late, aim(ORC, 0, 0), use(ORC, 'brute-slam')),
      ...run(sim, 60, aim(WARRIOR, 1.6, 0), ...(bash ? [use(WARRIOR, 'shield-bash')] : [])),
    ];
  }

  it('has its Slam, once committed, broken off in the windup by a Shield Bash', () => {
    const left = slam(false);
    const bashed = slam(true);

    expect(hitsOn(left, WARRIOR)).toEqual(['brute-slam']);
    // The brute's own, for the Warrior's Bash is committed too.
    const ofBrute = (kind: SimEvent['kind']) =>
      bashed.findIndex(
        (event) => event.kind === kind && 'character' in event && event.character === ORC,
      );
    expect(ofBrute('committed')).toBeGreaterThanOrEqual(0);
    expect(ofBrute('committed')).toBeLessThan(ofBrute('staggered'));
    expect(hitsOn(bashed, ORC)).toEqual(['shield-bash']);
    expect(staggersOf(bashed, ORC).length).toBe(1);
    expect(hitsOn(bashed, WARRIOR)).toEqual([]);
  });

  it('harms with its Slam a goblin that stands in it, and with its Backhand none', () => {
    const goblin = 2;
    const struck = (skill: string) => {
      // Beside the Warrior, in front of the brute.
      const sim = faceToFace('orc-brute', [standing('goblin-skirmisher', 0.4, 0.8, 0)]);
      return run(sim, 120, aim(ORC, 0.2, 0.4), use(ORC, skill));
    };

    const slammed = struck('brute-slam');
    const backhanded = struck('brute-backhand');

    expect(hitsOn(slammed, goblin)).toEqual(['brute-slam']);
    expect(hitsOn(slammed, WARRIOR)).toEqual(['brute-slam']);
    expect(hitsOn(backhanded, goblin)).toEqual([]);
    expect(hitsOn(backhanded, WARRIOR)).toEqual(['brute-backhand']);
  });
});

describe('the orc warrior, against the bot', () => {
  const FIGHTS_FOUGHT = 100;
  /** Its blows that reached the Warrior, a guard or a body, and those that found him recovering. */
  let blows = 0;
  let inRecovery = 0;

  beforeAll(async () => {
    const room = withBot(roomOf(entry(FIGHTS, 'orc-warrior')));
    const world = await createWorld(boxesOf(room, PIECES, BURNABLES));
    const timeOut = secondsToTicks(entry(FIGHTS, 'orc-warrior').timeOut);
    for (let seed = 1; seed <= FIGHTS_FOUGHT; seed += 1) {
      const sim = createFight(room, seed, world);
      let over = false;
      while (!over && sim.tick < timeOut) {
        // What he was at when the blow reached him: it may stagger him out of it.
        const { kind, phase } = actionOf(sim, WARRIOR);
        step(sim);
        for (const event of sim.events) {
          over ||= event.kind === 'ended';
          const reached =
            event.kind === 'hit' || event.kind === 'blocked' || event.kind === 'parried';
          if ((!reached && event.kind !== 'guardBroken') || event.by !== ORC) continue;
          blows += 1;
          if (kind === 'attack' && phase === 'recovery') inRecovery += 1;
        }
      }
    }
    world.destroy();
  });

  it('reaches him many times', () => {
    expect(blows).toBeGreaterThan(3 * FIGHTS_FOUGHT);
  });

  // A finding of slice 16, not a goal that was met: about 2 blows in 10 find him recovering, 2 find
  // him staggered and the rest find him at something else. The Hew winds up for 29 ticks, the Cleave
  // recovers for 27 and the orc sees it 18 ticks late. When this passes, make it an `it`.
  it.fails("strikes mostly in its foe's recovery", () => {
    expect(inRecovery / blows).toBeGreaterThan(0.5);
  });
});
