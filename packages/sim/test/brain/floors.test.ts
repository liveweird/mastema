// What a brain counts of the others when floors lie over one another: nobody whom no blow reaches
// from floor to floor is in an area, in the way, too near or company. And a bow shoots up and down.
// docs/design/ai.md says the same in words.
import { describe, expect, it } from 'vitest';

import { type Box, createSim, refusalOf, type Sim, step } from '../../src';
import { createMind, threatOf, wouldReach } from '../../src/brain/mind';
import { fearOf } from '../../src/brain/morale';
import { maySnuff, scoreOptions } from '../../src/brain/options';
import { createRoute, noWayTo } from '../../src/brain/path';
import {
  caughtBy,
  chooseFoe,
  middleOfFoes,
  nearestFoe,
  pastBodies,
  surrounding,
} from '../../src/brain/others';
import { takePart } from '../../src/brain/roles';
import { friendInLine, isCrowded, strays } from '../../src/brain/shots';
import { createView, measure, type View } from '../../src/brain/view';
import { createCharacter } from '../../src/characters';
import { createRng } from '../../src/rng';
import { createAwareness, seesArrow, senseHit } from '../../src/senses';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import {
  BASH,
  GOBLIN,
  GOBLIN_SKILLS,
  placed,
  type Placed,
  RULES,
  STAB,
  WARRIOR,
  WARRIOR_SKILLS,
} from '../combat/fixtures';
import { ARCHER, ARCHERY, SCATTERED, SHOT } from '../projectiles/fixtures';
import { slab, stair } from '../walks';
import { GOBLINS, LIT, personalityOf, viewOf } from './scenes';

interface Placing extends Placed {
  readonly y?: number;
}

/**
 * The view of a goblin at the origin that sees these others where they are put. A goblin is its
 * friend and a warrior its foe; the first foe is the one that it fights.
 */
function among(others: readonly Placing[], self: Placing = {}): View {
  const me = createCharacter(placed({ stats: GOBLIN, ...self }), 0);
  me.position.y = self.y ?? 0;
  const them = others.map((other, index) => createCharacter(placed(other), index + 1));
  const view = createView(me, them, GOBLINS, ARCHERY, new FakeWorld([]), createAwareness);
  view.others.forEach((other, index) => {
    const { x = 0, y = 0, z = 0 } = others[index] ?? {};
    other.known.seen = true;
    other.known.sense = 'sight';
    other.known.stage = 'alerted';
    Object.assign(other.known.place, { x, y, z });
  });
  view.foe = view.others.find(({ hostile }) => hostile) ?? null;
  if (view.foe) Object.assign(view.known.place, view.foe.known.place);
  view.known.seen = true;
  measure(view);
  return view;
}

const FOE: Placing = { stats: WARRIOR, x: 1.5 };
const friend = (x: number, y: number, z = 0): Placing => ({ stats: GOBLIN, x, y, z });

describe('one on another floor', () => {
  const stab = (view: View) => view.own.moves.find(({ id }) => id === STAB.id);

  it('is in no blow', () => {
    const count = (y: number): [number, number] => {
      const view = among([FOE, { stats: WARRIOR, x: 1.4, y, z: 0.2 }]);
      const move = stab(view);
      if (!move) throw new Error('It has no Stab');
      return [caughtBy(view, move), surrounding(view, 2)];
    };

    expect(count(-1)).toEqual([2, 2]);
    expect(count(-3)).toEqual([1, 1]);
    expect(count(3)).toEqual([1, 1]);
  });

  it('has no blow that it could step into', () => {
    const into = (y: number): boolean => {
      const view = among([{ ...FOE, y }]);
      const mind = createMind(2);
      mind.doing = BASH.id;
      mind.since = view.tick;
      return wouldReach(view, mind, 0.5);
    };

    expect(into(0)).toBe(true);
    expect(into(3)).toBe(false);
  });

  it('is nobody to draw back from for a bow, unless he shoots', () => {
    const off = (y: number): number => {
      const view = among([{ ...FOE, y }], { stats: ARCHER, skills: [SHOT, STAB] });
      view.own.arrows.fill(3);
      return strays(view);
    };

    expect(off(0)).toBeLessThan(0);
    expect(off(-3)).toBe(0);
  });

  it('is no opening, though it is seen to stagger', () => {
    const chosen = (y: number): number | undefined => {
      const view = among([
        { ...FOE, y },
        { ...FOE, x: 0, z: 1.4 },
      ]);
      const [first] = view.others;
      if (!first) throw new Error('There is no foe');
      first.known.action = 'stagger';
      return chooseFoe(view, createMind(3), 0)?.id;
    };

    expect(chosen(0)).toBe(1);
    // The other stands nearer, on its own floor.
    expect(chosen(-3)).toBe(2);
  });

  it('is not too near a bow, unless he shoots', () => {
    const bow = (y: number): boolean => {
      const view = among([{ ...FOE, y }], { stats: ARCHER, skills: [SHOT, STAB] });
      view.own.arrows.fill(3);
      return isCrowded(view);
    };

    expect(bow(0)).toBe(true);
    expect(bow(-3)).toBe(false);
  });

  it('is no nearest foe and no crowd, unless he shoots', () => {
    const near = (y: number, skills = WARRIOR_SKILLS): number =>
      nearestFoe(among([{ ...FOE, y, skills }]));
    const crowd = (y: number): boolean =>
      middleOfFoes(
        among([
          { ...FOE, y },
          { ...FOE, x: 1, z: 1, y },
        ]),
        5,
        { x: 0, z: 0 },
      );

    expect(near(0)).toBe(1.5);
    expect(near(-3)).toBe(Infinity);
    expect(near(-3, [SHOT])).toBe(1.5);
    expect(crowd(0)).toBe(true);
    expect(crowd(-3)).toBe(false);
  });

  it('strikes no blow that it has to answer', () => {
    const answers = (y: number): boolean => {
      const view = among([{ ...FOE, y }]);
      const mind = createMind(2);
      mind.doing = 'cleave';
      mind.since = 0;
      view.tick = 1;
      view.known.facing.x = -1;
      if (view.foe) view.foe.known.facing.x = -1;
      return threatOf(view, mind) !== null;
    };

    expect(answers(0)).toBe(true);
    expect(answers(1)).toBe(true);
    expect(answers(-3)).toBe(false);
    expect(answers(3)).toBe(false);
  });

  it('does not hold a shot as a friend below the line of it', () => {
    const held = (him: number, between: number): boolean =>
      friendInLine(among([{ ...FOE, x: 4, y: him }, friend(2, between)]));

    expect(held(0, 0)).toBe(true);
    expect(held(0, -3)).toBe(false);
    expect(held(0, 3)).toBe(false);
    // Halfway up to one on a gallery, the arrow flies 1.5 m up.
    expect(held(3, 1.5)).toBe(true);
    expect(held(3, 0)).toBe(false);
  });

  it('is no company to one who is afraid', () => {
    const fear = (y: number): number => {
      const view = among([FOE, friend(1, y)]);
      view.own.health = 1;
      return fearOf(view);
    };

    expect(fear(0)).toBe(0);
    expect(fear(-3)).toBe(RULES.groups.fear.alone);
  });

  it('is no ally at the fight', () => {
    const part = (y: number): string => {
      const view = among([FOE, friend(1, y, 0.3)]);
      view.tick = 1;
      const mind = createMind(3);
      takePart(view, mind, createRng(1));
      return mind.roleWhy;
    };

    expect(part(0)).not.toBe('it is alone');
    expect(part(-3)).toBe('it is alone');
  });

  it('is no body in the way', () => {
    const free = (y: number): number =>
      pastBodies(among([friend(1, y)]), 1, 0, 2, 1, { fraction: 0, normalX: 0, normalZ: 0 }, null);

    expect(free(0)).toBeLessThan(1);
    expect(free(1)).toBeLessThan(1);
    expect(free(-3)).toBe(1);
    expect(free(1.2)).toBe(1);
  });
});

const BOWMAN = personalityOf({
  weights: { approach: 0.6, circle: 0.8, retreat: 1.4, attack: 1.2, heavyAttack: 0, fetch: 1 },
  lapses: 0,
  courage: 0.3,
  keepDistance: 9,
});

describe('a thing that it knows of no way to', () => {
  /** A bowman with no arrow, after it has been told that no way leads to `place`, `ago` ticks ago. */
  function told(place: { x: number; y: number; z: number }, ago: number) {
    const view = among([{ ...FOE, x: 20 }], { stats: ARCHER, skills: [SHOT, STAB] });
    view.own.arrows.fill(0);
    view.arrow.seen = true;
    Object.assign(view.arrow, place);
    view.light.seen = true;
    Object.assign(view.light, place);
    view.known.seen = false;
    view.tick = 1000;
    const mind = createMind(2);
    Object.assign(mind.quarry, place, { known: true, since: view.tick });
    Object.assign(mind.route, { asked: true, count: 0, askedAt: view.tick - ago });
    Object.assign(mind.route.goal, place);
    scoreOptions(view, mind);
    return { fetch: mind.scores.fetch.why, snuff: mind.scores.snuff.why };
  }
  const PIT = { x: 3, y: -2, z: 0 };

  it('it may try again once it has moved, sideways or up or down', () => {
    const view = among([{ ...FOE, x: 20 }]);
    view.tick = 1000;
    const route = createRoute();
    Object.assign(route, { asked: true, count: 0, askedAt: view.tick });
    Object.assign(route.goal, PIT);
    const at = (x: number, y: number) => noWayTo(view, route, { x, y, z: 0 }, 0, 0);

    expect(at(PIT.x + 1, PIT.y)).toBe(true);
    expect(at(PIT.x + 1.5, PIT.y)).toBe(false);
    expect(at(PIT.x, PIT.y + 1)).toBe(false);
  });

  it('it does not take it that it may put a light out there', () => {
    const may = (count: number): boolean => {
      const view = among([{ ...FOE, x: 20 }]);
      view.light.seen = true;
      Object.assign(view.light, PIT);
      view.tick = 1000;
      const mind = createMind(2);
      Object.assign(mind.route, { asked: true, count, askedAt: view.tick });
      Object.assign(mind.route.goal, PIT);
      return maySnuff(view, mind);
    };

    expect(may(1)).toBe(true);
    expect(may(0)).toBe(false);
  });

  it('it neither fetches nor puts out, for 5 s', () => {
    expect(told(PIT, 299)).toEqual({
      fetch: 'it knows of no arrow that it could get',
      snuff: 'there is no way to it',
    });
    expect(told(PIT, 300)).toEqual({
      fetch: 'it has no arrow left and knows where one lies',
      snuff: 'the light helps the enemy',
    });
  });
});

/** A floor with a gallery 3 m up from x = 7.2, and the stair to it. */
const GALLERY = stair(24, 0.125, 0.3);

function scene(
  boxes: readonly Box[],
  cast: readonly (Placing & { readonly brain?: boolean })[],
  rules = ARCHERY,
  seed = 1,
): Sim {
  const sim = createSim({
    seed,
    world: new FakeWorld(boxes),
    boxes,
    lights: LIT,
    rules,
    characters: cast.map(({ y = 0, brain, ...one }) => {
      const spawn = placed(brain ? { ...one, control: 'brain' } : one);
      return {
        ...spawn,
        ...(brain ? { personality: BOWMAN } : {}),
        position: { ...spawn.position, y },
      };
    }),
  });
  return sim;
}
const STURDY = { ...WARRIOR, health: 100_000, speed: { sneak: 0, walk: 0, run: 0 } };
const archer: Placing & { brain: boolean } = {
  stats: ARCHER,
  skills: [SCATTERED, STAB],
  brain: true,
};

/** How often the second of the two hits the first in so many ticks, and what it starts. */
function shoots(sim: Sim, ticks = 600): { hits: number; used: Set<string> } {
  const used = new Set<string>();
  let hits = 0;
  step(sim);
  senseHit(sim as RunningSim, 1, 0);
  for (let tick = 0; tick < ticks; tick += 1) {
    step(sim);
    for (const event of sim.events) {
      if (event.kind === 'skillStarted' && event.character === 1) used.add(event.skill);
      if (event.kind === 'hit' && event.by === 1) hits += 1;
    }
  }
  return { hits, used };
}

describe('an archer', () => {
  it('does not shoot through the floor of a gallery', () => {
    // He stands in the middle of a block 3 m high, which hides his middle from all near below it.
    const boxes: Box[] = [
      slab(-20, 20, -10, 10, 0),
      { centre: { x: 6, y: 1.5, z: 0 }, size: { x: 4, y: 3, z: 4 } },
    ];
    const sim = scene(boxes, [
      { stats: STURDY, x: 6, y: 3, facing: 180 },
      { ...archer, x: 3, facing: 0 },
    ]);
    step(sim);
    senseHit(sim as RunningSim, 1, 0);
    const [him, it_] = (sim as RunningSim).characters;
    if (!him || !it_) throw new Error('There are not two');
    let blind = 0;
    for (let tick = 0; tick < 200; tick += 1) {
      step(sim);
      for (const event of sim.events) {
        if (event.kind !== 'skillStarted' || event.character !== 1) continue;
        const eyes = { ...it_.position, y: it_.position.y + ARCHER.eyeHeight };
        const middle = { ...him.position, y: him.position.y + WARRIOR.height / 2 };
        blind += (sim as RunningSim).world.ray(eyes, middle) <= 1 ? 1 : 0;
      }
    }

    expect(viewOf(sim, 1).outOfReach).toBe(true);
    expect(blind).toBe(0);
  });

  it('shoots up to one on a gallery where its line is free, and stays where it can', () => {
    const sim = scene(GALLERY, [
      { stats: STURDY, x: 9, y: 3, z: 1.3, facing: 90 },
      { ...archer, x: 9, z: 4, facing: -90 },
    ]);
    const { hits, used } = shoots(sim, 200);

    expect(hits).toBeGreaterThan(0);
    expect([...used]).toEqual([SHOT.id]);
    expect(viewOf(sim, 1).outOfReach).toBe(false);
    expect((sim as RunningSim).characters[1]?.position.y).toBe(0);
  });

  it('shoots down at one below', () => {
    const sim = scene(GALLERY, [
      { stats: STURDY, x: 9, z: 3.8, facing: -90 },
      { ...archer, x: 9, y: 3, z: 1.3, facing: 90 },
    ]);

    expect(shoots(sim, 200).hits).toBeGreaterThan(0);
  });

  it('that has a floor in the way draws nothing, and goes after him', () => {
    const sim = scene(GALLERY, [
      { stats: STURDY, x: 9, y: 3, z: -0.5, facing: 90 },
      { ...archer, x: 9, z: 2.2, facing: -90 },
    ]);
    step(sim);
    senseHit(sim as RunningSim, 1, 0);
    step(sim);
    const { used } = shoots(sim, 30);

    expect([...used]).toEqual([]);
  });

  it('does not fetch an arrow that no hand gets at', () => {
    const sim = scene(
      [slab(-10, 10, -10, 10, 0)],
      [
        { stats: STURDY, x: 5 },
        { ...archer, facing: 0 },
      ],
      ARCHERY,
    );
    const { arrows } = sim as RunningSim;
    const arrow = arrows[0];
    if (!arrow) throw new Error('There is no arrow');
    const place = { x: 0, y: 0, z: 0 };
    const lies = (y: number): boolean => {
      arrow.state = 'stuck';
      Object.assign(arrow.position, { x: 2, y, z: 0 });
      return seesArrow(sim as RunningSim, 1, place);
    };

    expect(lies(1.2)).toBe(true);
    expect(lies(2.5)).toBe(true);
    expect(lies(4)).toBe(false);
  });

  it('still sees one in a pit, for it can go down to it', () => {
    const sim = scene(
      [slab(-10, 1, -10, 10, 0), slab(1, 10, -10, 10, -2)],
      [
        { stats: STURDY, x: -5 },
        { ...archer, facing: 0 },
      ],
      ARCHERY,
    );
    const arrow = (sim as RunningSim).arrows[0];
    if (!arrow) throw new Error('There is no arrow');
    arrow.state = 'lying';
    Object.assign(arrow.position, { x: 4, y: -1.95, z: 0 });

    expect(seesArrow(sim as RunningSim, 1, { x: 0, y: 0, z: 0 })).toBe(true);
  });
});

it('a skill that goes for a target takes none on another floor', () => {
  const at = (y: number): string | null => {
    const sim = createSim({
      seed: 1,
      world: new FakeWorld([]),
      lights: LIT,
      rules: RULES,
      characters: [
        placed({ stats: WARRIOR, skills: WARRIOR_SKILLS }),
        placed({ stats: GOBLIN, x: 1.2, facing: 180, skills: GOBLIN_SKILLS }),
      ],
    });
    step(sim);
    senseHit(sim as RunningSim, 0, 1);
    Object.assign((sim as RunningSim).characters[1]?.position ?? {}, { y });
    return refusalOf(sim, 0, BASH.id);
  };

  expect(at(0)).toBeNull();
  expect(at(1)).toBeNull();
  expect(at(-3)).toBe('target');
  expect(at(3)).toBe('target');
});
