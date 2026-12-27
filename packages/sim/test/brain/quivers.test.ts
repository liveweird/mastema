// What a brain makes of two quivers: which shot it takes, when it counts as empty, and what it
// goes to fetch.
import type { Skill } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { arrowsOf, createSim, type Sim, type SimEvent } from '../../src';
import { isEmpty, shotOf } from '../../src/brain/shots';
import { createView, type View } from '../../src/brain/view';
import { createCharacter } from '../../src/characters';
import { createAwareness } from '../../src/senses/awareness';
import { FakeWorld } from '../../src/testing/fake-world';
import { placed, type Placed, STAB, WARRIOR } from '../combat/fixtures';
import { ARCHERY, arrowsIn, CROSSBOW, quiver, SHOT } from '../projectiles/fixtures';
import { decisionOf, GOBLINS, LIT, mindOf, personalityOf, runFor } from './scenes';

const BOWMAN = personalityOf({
  weights: { approach: 0.6, circle: 0.8, retreat: 1.4, attack: 1.2, heavyAttack: 0, fetch: 1 },
  lapses: 0,
  courage: 0.3,
  keepDistance: 9,
});
const STURDY = { ...WARRIOR, health: 10_000 };
const BOTH: readonly Skill[] = [SHOT, CROSSBOW, STAB];

function viewWith(arrows: number, bolts: number): View {
  const stats = quiver(['arrow', arrows, 12], ['bolt', bolts, 12]);
  const self = createCharacter(placed({ stats, skills: BOTH }), 0);
  return createView(self, [], GOBLINS, ARCHERY, new FakeWorld([]), createAwareness);
}

describe('a brain with two quivers', () => {
  it('knows from the start how many it has for each of its skills', () => {
    expect(viewWith(3, 2).own.arrows).toEqual([3, 2, 0]);
  });

  // The bolt's shot is the harder of the two.
  it.each([
    ['both full', 3, 2, CROSSBOW.id, false],
    ['no arrow', 0, 2, CROSSBOW.id, false],
    ['no bolt', 3, 0, SHOT.id, false],
    ['neither', 0, 0, null, true],
  ])('with %s takes the shot that has something to loose', (_name, arrows, bolts, shot, empty) => {
    const view = viewWith(arrows, bolts);

    expect(shotOf(view)?.id ?? null).toBe(shot);
    expect(isEmpty(view)).toBe(empty);
  });

  it('passes over the harder shot when its quiver is empty', () => {
    const harder: Skill = { ...CROSSBOW, damage: 20 };
    const stats = quiver(['arrow', 1, 12], ['bolt', 0, 12]);
    const self = createCharacter(placed({ stats, skills: [SHOT, harder] }), 0);
    const view = createView(self, [], GOBLINS, ARCHERY, new FakeWorld([]), createAwareness);

    expect(shotOf(view)?.id).toBe(SHOT.id);
  });
});

/** An archer at the origin that thinks, and a sturdy Warrior 9 m ahead whom nobody drives. */
function scene(archer: Placed): Sim {
  const it = placed({ control: 'brain', facing: 0, ...archer });
  return createSim({
    seed: 1,
    world: new FakeWorld([]),
    lights: LIT,
    rules: ARCHERY,
    characters: [{ ...it, personality: BOWMAN }, placed({ stats: STURDY, x: 9, facing: 180 })],
  });
}

function watch(sim: Sim, ticks: number, each?: () => void): SimEvent[] {
  const events: SimEvent[] = [];
  runFor(sim, ticks, undefined, () => {
    each?.();
    events.push(...sim.events.map((event) => ({ ...event })));
  });
  return events;
}

/** Lays the arrows of the run on the floor at these places, each kind where it is wanted. */
function spend(sim: Sim, ...left: { kind: string; x: number; z: number }[]): void {
  const free = [...arrowsIn(sim)];
  for (const { kind, x, z } of left) {
    const [arrow] = free.splice(
      free.findIndex(({ ammunition }) => ammunition === kind),
      1,
    );
    if (!arrow) throw new Error(`There is no ${kind} left`);
    Object.assign(arrow, { state: 'lying', owner: -1 });
    Object.assign(arrow.position, { x, y: 0.02, z });
  }
  for (const arrow of free) Object.assign(arrow, { state: 'broken', owner: -1 });
}

const loosedKinds = (sim: Sim, events: readonly SimEvent[]): string[] =>
  events.flatMap((event) =>
    event.kind === 'loosed' ? [arrowsIn(sim)[event.arrow]?.ammunition ?? ''] : [],
  );

describe('an archer with two shots', () => {
  it('looses the other when the quiver of the harder is empty, and fetches nothing', () => {
    const sim = scene({ stats: quiver(['arrow', 1, 12], ['bolt', 1, 12]), skills: BOTH });
    runFor(sim, 2);
    // Its one bolt, of the harder shot, lies at its side, and its one arrow stays with it.
    spend(sim, { kind: 'bolt', x: 0.6, z: 0.6 });
    const arrow = arrowsIn(sim).find(({ ammunition }) => ammunition === 'arrow');
    if (arrow) Object.assign(arrow, { state: 'quiver', owner: 0 });
    const options = new Set<string>();
    let fetched = false;

    const events = watch(sim, 250, () => {
      if (arrowsOf(sim, 0, 'arrow') > 0) options.add(decisionOf(sim, 0).option);
      else fetched = true;
    });

    expect(options).not.toContain('fetch');
    expect(fetched).toBe(true);
    expect(loosedKinds(sim, events)[0]).toBe('arrow');
  });

  it('with neither left fetches either kind, and shoots it', () => {
    const sim = scene({ stats: quiver(['arrow', 0, 12], ['bolt', 1, 12]), skills: BOTH });
    runFor(sim, 2);
    spend(sim, { kind: 'bolt', x: 3, z: 2 });

    const events = watch(sim, 600);

    expect(events.filter(({ kind }) => kind === 'took')).not.toEqual([]);
    expect(loosedKinds(sim, events)[0]).toBe('bolt');
  });

  it('goes only for a kind that it can use, though another lies nearer', () => {
    // It has a shot for arrows alone. The bolts are those of another, far off.
    const bowman = placed({
      stats: quiver(['arrow', 1, 12]),
      skills: [SHOT, STAB],
      control: 'brain',
      facing: 0,
    });
    const sim = createSim({
      seed: 1,
      world: new FakeWorld([]),
      lights: LIT,
      rules: ARCHERY,
      characters: [
        { ...bowman, personality: BOWMAN },
        placed({ stats: STURDY, x: 9, facing: 180 }),
        placed({ stats: quiver(['bolt', 1, 1]), skills: [CROSSBOW], x: 30 }),
      ],
    });
    runFor(sim, 2);
    spend(sim, { kind: 'bolt', x: 2, z: 1 }, { kind: 'arrow', x: 3, z: -3 });
    runFor(sim, 30);
    expect(mindOf(sim, 0).quarry).toMatchObject({ known: true, x: 3, z: -3 });

    const events = watch(sim, 600);

    expect(events.filter(({ kind }) => kind === 'took')).not.toEqual([]);
    expect(arrowsIn(sim).find(({ ammunition }) => ammunition === 'bolt')?.state).toBe('lying');
  });

  it('goes for none that it has no room for', () => {
    const sim = scene({ stats: quiver(['arrow', 1, 0]), skills: [SHOT, STAB] });
    runFor(sim, 2);
    spend(sim, { kind: 'arrow', x: 3, z: 2 });
    const options = new Set<string>();

    watch(sim, 300, () => options.add(decisionOf(sim, 0).option));

    expect(options).not.toContain('fetch');
    expect(arrowsOf(sim, 0)).toBe(0);
  });
});
