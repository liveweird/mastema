// The rules of combat over random fights. Each tick is judged from the state before it, by rules
// written here a second time, with the angles that the simulation may not take.
import * as fc from 'fast-check';
import { afterAll, describe, expect, it } from 'vitest';

import {
  type Area,
  areaOf,
  type Command,
  describeCombat,
  type Fighter,
  hashSim,
  type Sim,
  type SimEvent,
  step,
} from '../../src';
import { commander, type Fight, FIGHT_RUNS, fights, start, world } from './fights';
import { ofKind } from './fixtures';
import { insideByAngles } from './oracle';

/** How often each case came up. */
const met = {
  ticks: 0,
  attacks: 0,
  hits: 0,
  misses: 0,
  keptOffByAWall: 0,
  fromBehind: 0,
  /** A blow on a committed attacker that did not stop it. */
  traded: 0,
  /** Two who hit each other on the same tick. */
  struckEachOther: 0,
  twoHitsOnATick: 0,
  twoHitsOnOne: 0,
  staggeredBeforeCommitment: 0,
  interruptedAfterCommitment: 0,
  staggeredInRecovery: 0,
  staggeredIdle: 0,
  feints: 0,
  refusedForEnergy: 0,
  refusedForCooldown: 0,
  refusedForTarget: 0,
  refusedAsUnknown: 0,
  deaths: 0,
  bothSidesDyingOnATick: 0,
  endings: 0,
};

interface Before {
  readonly fighter: Fighter;
  readonly x: number;
  readonly z: number;
  readonly facing: { readonly x: number; readonly z: number };
  readonly dead: boolean;
}

const snapshot = (sim: Sim): Before[] =>
  sim.characters.map(({ id, position, facing, dead }) => ({
    fighter: describeCombat(sim, id),
    x: position.x,
    z: position.z,
    facing: { ...facing },
    dead,
  }));

/** The attack that a character was still in after the commands of this tick, or nothing. */
function running(sim: Sim, was: Before, id: number): Fighter | null {
  const { fighter, dead } = was;
  const dropped = sim.events.some((event) => event.kind === 'feinted' && event.character === id);
  if (dead || dropped || fighter.action !== 'attack' || fighter.until <= sim.tick) return null;
  return fighter;
}

/** Where the attack of this tick lands: the fixed area, or the cone at the character now. */
function areaNow(sim: Sim, attack: Fighter, id: number): Area {
  const character = sim.characters[id];
  const skill = character?.skills[attack.skill];
  if (!character || !skill) throw new Error('No character or skill');
  return attack.area ?? areaOf(character, skill);
}

/** Those that each attacker must hit on this tick, and nobody else. */
function judgeAreas(sim: Sim, before: readonly Before[], struck: Map<string, number[]>): void {
  const hits = ofKind(sim.events, 'hit');
  for (const attacker of sim.characters) {
    const was = before[attacker.id];
    const attack = was && running(sim, was, attacker.id);
    const active = attack && attack.activeAt <= sim.tick && sim.tick < attack.recoversAt;
    const by = hits.filter((hit) => hit.by === attacker.id).map((hit) => hit.character);
    if (!active) {
      expect(by).toEqual([]);
      continue;
    }
    const already = attack.struck;
    const area = areaNow(sim, attack, attacker.id);
    for (const target of sim.characters) {
      const enemy = target.stats.side !== attacker.stats.side && !before[target.id]?.dead;
      const inside = insideByAngles(
        area,
        target.position.x,
        target.position.z,
        target.stats.radius,
      );
      if (inside === 'edge') continue;
      const middle = (of: typeof target) => ({
        x: of.position.x,
        y: of.stats.height / 2,
        z: of.position.z,
      });
      const seen = world.lineOfSight(middle(attacker), middle(target));
      const due = enemy && inside && seen && !already.includes(target.id);
      expect(by.includes(target.id), `${String(attacker.id)} on ${String(target.id)}`).toBe(due);
      if (enemy && inside && !seen) met.keptOffByAWall += 1;
    }
    // One use hits a character once at most.
    const use = `${String(attacker.id)}/${String(attack.since)}`;
    const all = [...(struck.get(use) ?? []), ...by];
    expect(new Set(all).size).toBe(all.length);
    struck.set(use, all);
    if (sim.tick === attack.recoversAt - 1) {
      met.attacks += 1;
      if (all.length === 0) met.misses += 1;
    }
  }
}

/** What each hit took, and what it stopped. */
function judgeBlows(sim: Sim, before: readonly Before[]): void {
  const hits = ofKind(sim.events, 'hit');
  const left = before.map(({ fighter }) => fighter.health);
  for (const hit of hits) {
    const attacker = sim.characters[hit.by];
    const target = sim.characters[hit.character];
    const skill = attacker?.skills.find(({ id }) => id === hit.skill);
    if (!attacker || !target || !skill) throw new Error('A hit by nobody');
    const towards = Math.atan2(
      attacker.position.z - target.position.z,
      attacker.position.x - target.position.x,
    );
    let off = Math.abs(towards - Math.atan2(target.facing.z, target.facing.x));
    if (off > Math.PI) off = 2 * Math.PI - off;
    if (Math.abs(off - (2 * Math.PI) / 3) > 1e-6) expect(hit.rear).toBe(off > (2 * Math.PI) / 3);
    const due = Math.min(left[hit.character] ?? 0, skill.damage * (hit.rear ? 1.5 : 1));
    expect(hit.damage).toBe(due);
    left[hit.character] = (left[hit.character] ?? 0) - due;
    met.hits += 1;
    if (hit.rear) met.fromBehind += 1;
    if (hits.some((other) => other.by === hit.character && other.character === hit.by)) {
      met.struckEachOther += 1;
    }
  }
  if (hits.length > 1) met.twoHitsOnATick += 1;

  for (const target of sim.characters) {
    expect(describeCombat(sim, target.id).health).toBe(left[target.id]);
    const taken = hits.filter((hit) => hit.character === target.id);
    const staggers = ofKind(sim.events, 'staggered').filter((each) => each.character === target.id);
    if (taken.length > 1) met.twoHitsOnOne += 1;
    if (target.dead || taken.length === 0) {
      expect(staggers).toEqual([]);
      continue;
    }
    // What it was in when the blows fell.
    const was = before[target.id];
    const fresh = sim.events.some(
      (event) => event.kind === 'skillStarted' && event.character === target.id,
    );
    const attack = was && running(sim, was, target.id);
    const committed = Boolean(attack && (attack.committed || sim.tick >= attack.commitsAt));
    const recovering = Boolean(attack && sim.tick >= attack.recoversAt);
    const trading = committed && !recovering;
    const stopping = taken.filter((hit) => {
      const skill = sim.characters[hit.by]?.skills.find(({ id }) => id === hit.skill);
      return skill?.interrupts === true || !trading;
    });
    expect(staggers.map(({ by }) => by)).toEqual(stopping.map(({ by }) => by));
    met.traded += taken.length - stopping.length;
    if (stopping.length === 0) continue;
    if (trading) met.interruptedAfterCommitment += 1;
    else if (recovering) met.staggeredInRecovery += 1;
    else if (attack ?? fresh) met.staggeredBeforeCommitment += 1;
    else met.staggeredIdle += 1;
  }
}

/** What holds for every character on every tick. */
function judgeBodies(sim: Sim, before: readonly Before[]): void {
  for (const { id, stats, position, facing, skills } of sim.characters) {
    const was = before[id];
    if (!was) throw new Error('Nobody was there');
    const now = describeCombat(sim, id);
    expect(now.health).toBeLessThanOrEqual(was.fighter.health);
    expect(now.health).toBeGreaterThanOrEqual(0);
    expect(now.energy).toBeGreaterThanOrEqual(0);
    expect(now.energy).toBeLessThanOrEqual(stats.energy);
    const moved = Math.hypot(position.x - was.x, position.z - was.z);
    const own = (event: SimEvent) =>
      'character' in event &&
      event.character === id &&
      (event.kind === 'skillStarted' || event.kind === 'committed' || event.kind === 'feinted');
    if (was.dead) {
      expect([moved, facing, sim.events.filter(own)]).toEqual([0, was.facing, []]);
      continue;
    }
    const busy = was.fighter.until > sim.tick ? was.fighter.action : 'free';
    if (busy === 'stagger') {
      expect([moved, facing, sim.events.filter(own)]).toEqual([0, was.facing, []]);
    }
    const attack = running(sim, was, id);
    if (attack) {
      const share = skills[attack.skill]?.walkShare ?? 0;
      expect(moved).toBeLessThanOrEqual((share * stats.speed.walk) / 60 + 1e-9);
      if (attack.committed) expect(facing).toEqual(was.facing);
    }
    for (const feint of ofKind(sim.events, 'feinted')) {
      if (feint.character !== id) continue;
      // A feint costs its energy and nothing else.
      expect(now.energy).toBe(was.fighter.energy - 10);
      expect(now.readyAt).toEqual(was.fighter.readyAt);
      // A blow on the same tick may have staggered it out of its feint.
      if (now.action === 'feint') expect(now.until).toBe(sim.tick + 9);
    }
  }
}

function count(sim: Sim): void {
  met.ticks += 1;
  met.feints += ofKind(sim.events, 'feinted').length;
  for (const { reason } of ofKind(sim.events, 'refused')) {
    if (reason === 'energy') met.refusedForEnergy += 1;
    else if (reason === 'cooldown') met.refusedForCooldown += 1;
    else if (reason === 'target') met.refusedForTarget += 1;
    else met.refusedAsUnknown += 1;
  }
  const died = ofKind(sim.events, 'died');
  met.deaths += died.length;
  const sides = new Set(died.map(({ character }) => sim.characters[character]?.stats.side));
  if (sides.size > 1) met.bothSidesDyingOnATick += 1;
  met.endings += ofKind(sim.events, 'ended').length;
}

/** Runs a fight, and lets `after` see each tick. */
function play(given: Fight, after: (sim: Sim, commands: readonly Command[]) => void): Sim {
  const sim = start(given);
  const next = commander(sim, given);
  for (let commands = next(); commands; commands = next()) {
    step(sim, commands);
    after(sim, commands);
  }
  return sim;
}

// Hundreds of fights of many ticks each.
describe('over random fights', { timeout: 120_000 }, () => {
  afterAll(() => {
    console.log(`random fights, how often each case came up: ${JSON.stringify(met)}`);
  });

  it('every tick keeps to the rules', async () => {
    await fc.assert(
      fc.property(fights, (given) => {
        const struck = new Map<string, number[]>();
        let ended = 0;
        const sim = start(given);
        const next = commander(sim, given);
        for (let commands = next(); commands; commands = next()) {
          const before = snapshot(sim);
          step(sim, commands);
          judgeAreas(sim, before, struck);
          judgeBlows(sim, before);
          judgeBodies(sim, before);
          count(sim);
          ended += ofKind(sim.events, 'ended').length;
        }
        const sides = new Set(sim.characters.filter(({ dead }) => !dead).map((c) => c.stats.side));
        expect(ended).toBe(sides.size > 1 ? 0 : 1);
      }),
      FIGHT_RUNS,
    );

    // Proof that the fights met what they should.
    for (const [what, often] of Object.entries(met)) expect(often, what).toBeGreaterThan(3);
  });

  it('the same seed and commands give the same hash at every tick', async () => {
    await fc.assert(
      fc.property(fights, (given) => {
        const recorded: (readonly Command[])[] = [];
        const hashes: number[] = [];
        play(given, (sim, commands) => {
          recorded.push(commands);
          hashes.push(hashSim(sim));
        });

        const again = start(given);
        const replayed = recorded.map((commands) => {
          step(again, commands);
          return hashSim(again);
        });

        expect(replayed).toEqual(hashes);
      }),
      // A hash on every tick is slow, so fewer fights.
      { ...FIGHT_RUNS, numRuns: 20 },
    );
  });
});
