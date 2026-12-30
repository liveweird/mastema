// A brain on stairs and at edges (decisions 31 to 34 of docs/milestones/m4.md): a stair is no wall to
// it, an edge is, it never dodges or leaps over one, and it goes after a foe whom no blow of its own
// reaches, or keeps out of his way. docs/design/ai.md says the same in words.
import type { UtilityPersonality } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  type Box,
  type Command,
  createSim,
  type LightPlacement,
  type Sim,
  type SimCharacter,
  type SimRules,
  step,
} from '../../src';
import { createMind } from '../../src/brain/mind';
import { clearance, dodgeWay, steer } from '../../src/brain/steer';
import { carriesOff } from '../../src/brain/throw';
import { createView, type View } from '../../src/brain/view';
import { createCharacter } from '../../src/characters';
import { createAwareness, describeSenses, senseHit } from '../../src/senses';
import { bottomOf, type RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { GOBLIN, GOBLIN_SKILLS, LUNGE, placed, RULES, STAB, WARRIOR } from '../combat/fixtures';
import { source } from '../fixtures';
import { slab, stair } from '../walks';
import { type Member, thinker } from './casts';
import { decisionOf, GOBLINS, LIT, mindOf, only, personalityOf, viewOf } from './scenes';

/** A body that only a hundred fights could kill, and one that stands still of its own accord. */
const TARGET = { ...WARRIOR, health: 1_000_000, speed: { sneak: 0, walk: 0, run: 0 } };

/** A floor at 0 between these ends, solid down to a floor far below at -2. */
const island = (minX: number, maxX: number, minZ: number, maxZ: number): Box[] => [
  slab(-40, 40, -40, 40, -2),
  {
    centre: { x: (minX + maxX) / 2, y: -1, z: (minZ + maxZ) / 2 },
    size: { x: maxX - minX, y: 2, z: maxZ - minZ },
  },
];

/** A stair of 24 treads along +x from x = 0 to a gallery 3 m up, from x = 7.2 to 12.2. */
const GALLERY = stair(24, 0.125, 0.3);

/** What a goblin sees among these others in a world of these boxes. */
const viewIn = (
  boxes: readonly Box[],
  self: SimCharacter,
  others: readonly SimCharacter[],
): View => {
  const world = new FakeWorld(boxes);
  const bottom = bottomOf(boxes);
  return createView(self, others, GOBLINS, RULES, world, createAwareness, null, null, bottom);
};

/** One who stands at this place in a world of these boxes, with nobody about. */
function standing(boxes: readonly Box[], x: number, y: number, z: number) {
  const character = createCharacter(placed({ stats: GOBLIN, x, z }), 0);
  character.position.y = y;
  return { view: viewIn(boxes, character, []), mind: createMind() };
}

/** The same, with its enemy where it is put, whom it sees. */
function beside(boxes: readonly Box[], x: number, z: number, him: { x: number; z: number }) {
  const me = createCharacter(placed({ stats: GOBLIN, x, z }), 0);
  const foe = createCharacter(placed({ stats: WARRIOR, ...him }), 1);
  const view = viewIn(boxes, me, [foe]);
  const [other] = view.others;
  if (!other) throw new Error('There is no enemy');
  other.known.seen = true;
  Object.assign(other.known.place, { x: him.x, y: 0, z: him.z });
  view.foe = other;
  return view;
}

interface Standing extends Member {
  readonly y?: number;
}

/** A run with paths, in which each of the cast stands at its height. */
function scene(
  boxes: readonly Box[],
  cast: readonly Standing[],
  seed = 1,
  rules: SimRules = RULES,
  lights: readonly LightPlacement[] = LIT,
) {
  return createSim({
    seed,
    world: new FakeWorld(boxes),
    boxes,
    lights,
    rules,
    characters: cast.map(({ y = 0, personality, ...member }) => {
      const spawn = placed(member);
      return {
        ...spawn,
        ...(personality ? { personality } : {}),
        position: { ...spawn.position, y },
      };
    }),
  });
}

interface Watched {
  /** The ticks on which the first of the cast began a skill, and the height of the foe over it then. */
  uses: { skill: string; above: number }[];
  hits: number;
  falls: number;
  /** The most ticks in a row on which it was free and did not move. */
  still: number;
  /** The most turns back on its own way, each less than half a second after the one before. */
  toAndFro: number;
  dodges: number;
  /** The least x that it came to. */
  west: number;
}

/** Runs so many ticks and notes what the character `id` does to and about the character `foe`. */
function watch(
  sim: Sim,
  ticks: number,
  id = 1,
  foe = 0,
  orders: (tick: number) => readonly Command[] = () => [],
): Watched {
  const self = (sim as RunningSim).characters[id];
  const other = (sim as RunningSim).characters[foe];
  if (!self || !other) throw new Error('There are not two');
  const seen: Watched = {
    uses: [],
    hits: 0,
    falls: 0,
    still: 0,
    toAndFro: 0,
    dodges: 0,
    west: Infinity,
  };
  let last = { ...self.position };
  let way = { x: 0, z: 0 };
  let rest = 0;
  let since = 0;
  let chain = 0;
  for (let count = 0; count < ticks; count += 1) {
    step(sim, orders(sim.tick + 1));
    for (const event of sim.events) {
      if (event.kind === 'skillStarted' && event.character === id) {
        seen.uses.push({ skill: event.skill, above: other.position.y - self.position.y });
      }
      if (event.kind === 'hit' && event.by === id) seen.hits += 1;
      if (event.kind === 'fell' && event.character === id) seen.falls += 1;
      if (event.kind === 'dodged' && event.character === id) seen.dodges += 1;
    }
    const x = self.position.x - last.x;
    const z = self.position.z - last.z;
    const moved = Math.hypot(x, z);
    // One that has given up, or never noticed anyone, stands at its post.
    const { stage } = viewOf(sim, id).known;
    const idle = stage === 'unaware' || stage === 'gaveUp';
    rest = moved < 0.002 && !idle ? rest + 1 : 0;
    seen.still = Math.max(seen.still, rest);
    since += 1;
    if (moved > 0.005) {
      if (x * way.x + z * way.z < -0.5 * moved * Math.hypot(way.x, way.z)) {
        chain = since < 30 ? chain + 1 : 0;
        seen.toAndFro = Math.max(seen.toAndFro, chain);
        since = 0;
      }
      way = { x, z };
    }
    seen.west = Math.min(seen.west, self.position.x);
    last = { ...self.position };
  }
  return seen;
}

describe('a stair is no wall to a brain', () => {
  it('goes up it and down it', () => {
    expect(clearance(standing(GALLERY, -1, 0, 0).view, 1, 0, 3)).toBe(1);
    expect(clearance(standing(GALLERY, 8, 3, 0).view, -1, 0, 3)).toBe(1);
    // All of it, up and down.
    expect(clearance(standing(GALLERY, -1, 0, 0).view, 1, 0, 10)).toBe(1);
    expect(clearance(standing(GALLERY, 9, 3, 0).view, -1, 0, 10)).toBe(1);
  });

  it('is a wall where it is too high to step onto, from the side', () => {
    // Tread 12 is 1.5 m high and its side lies at z = 1.5.
    const free = clearance(standing(GALLERY, 3.45, 0, 3).view, 0, -1, 3);

    expect(free).toBeLessThan(0.5);
    expect(free).toBeGreaterThan(0.3);
  });

  it('is climbed by a goblin that stands beside its foot, to strike one at its head', () => {
    const sim = scene(GALLERY, [
      { stats: TARGET, x: 9, y: 3, facing: 180 },
      thinker(GOBLINS, { x: 2, z: 2.6, facing: 0 }),
    ]);
    step(sim);
    senseHit(sim as RunningSim, 1, 0);
    const seen = watch(sim, 900);

    expect(seen.hits).toBeGreaterThan(0);
    expect(seen.falls).toBe(0);
  });
});

describe('an edge is a wall to a brain', () => {
  const ISLAND = island(-4, 1, -4, 4);

  it('stops it where the ground ends, and no earlier', () => {
    const free = clearance(standing(ISLAND, -1, 0, 0).view, 1, 0, 4);

    // The edge is 2 m on: the ground is asked every 25 cm.
    expect(free).toBeLessThanOrEqual(0.5);
    expect(free).toBeGreaterThan(0.4);
    expect(clearance(standing(ISLAND, -1, 0, 0).view, 1, 0, 2)).toBe(1);
  });

  it('turns it along the edge', () => {
    const { view, mind } = standing(ISLAND, 0.5, 0, 0);
    const way = { x: 0, z: 0 };

    expect(steer(view, mind, 0.8, 0.6, 2, way)).toBe(false);
    expect(clearance(view, way.x, way.z, 1.2)).toBe(1);
    expect(way.z).toBeGreaterThan(0);
  });

  it('lets one who hangs on a rim go back to the floor', () => {
    expect(clearance(standing(ISLAND, 1.2, 0, 0).view, -1, 0, 2)).toBe(1);
  });
});

describe('a brain does not dodge over an edge', () => {
  const way = () => ({ x: 0, z: 0 });

  it('while another way has room', () => {
    // The foe is along -x, so straight back is over the edge, 30 cm on.
    const { view } = standing(island(-4, 0.3, -4, 4), 0, 0, 0);
    for (const side of [1, -1]) {
      const out = way();

      expect(dodgeWay(view, side, { x: -1, z: 0 }, out)).toBe(true);
      expect(clearance(view, out.x, out.z, view.own.dodgeDistance)).toBe(1);
      expect(out.x).toBeLessThan(0.1);
    }
  });

  it('and not at all when every way leads over one', () => {
    const { view } = standing(island(-0.3, 0.3, -0.3, 0.3), 0, 0, 0);

    expect(dodgeWay(view, 1, { x: -1, z: 0 }, way())).toBe(false);
  });

  it('nor by a way that a wall sends along to one', () => {
    // A wall just behind, and the floor ends 20 cm to each side.
    const wall: Box = { centre: { x: 0.9, y: 1, z: 0 }, size: { x: 0.2, y: 2, z: 10 } };
    const { view } = standing([...island(-4, 1, -0.2, 0.2), wall], 0.45, 0, 0);
    for (const side of [1, -1]) {
      // Straight into the wall it stays where it is, and that is safe.
      expect(dodgeWay(view, side, { x: -1, z: 0 }, way())).toBe(true);
      // A little aslant, the wall sends it along and over the edge.
      const out = way();

      expect(dodgeWay(view, side, { x: -0.96, z: -0.28 }, out), JSON.stringify(out)).toBe(false);
    }
  });

  it('nor past the corner of a box, round which the movement goes on', () => {
    // A pillar stands half in the way. The body slides off its corner and takes up its way again.
    const pillar: Box = { centre: { x: -0.5, y: 1.25, z: 1 }, size: { x: 1, y: 2.5, z: 0.4 } };
    const { view } = standing([...island(-5, 5, -5, 1.9), pillar], 0.2, 0, 0);

    expect(carriesOff(view, 0, 1, view.own.dodgeDistance, view.own.dodgeTicks)).toBe(true);
  });

  it('nor one on which only the one that it fights would stop it: he may be gone', () => {
    // The floor ends 1 m on, and he stands before the edge, right in the way.
    const view = beside(island(-4, 1, -4, 4), 0, 0, { x: 0.8, z: 0 });

    expect(carriesOff(view, 1, 0, 2.5, view.own.dodgeTicks)).toBe(true);
  });

  it('nor one that a body sends aside over an edge', () => {
    // Along the floor all is well, but it brushes him and slides off to the side.
    const boxes = island(-6, 6, -6, 0.05);
    const alone = standing(boxes, 0, 0, 0).view;
    const view = beside(boxes, 0, 0, { x: 1.2, z: -0.55 });

    expect(carriesOff(alone, 1, 0, 2.5, alone.own.dodgeTicks)).toBe(false);
    expect(carriesOff(view, 1, 0, 2.5, view.own.dodgeTicks)).toBe(true);
  });

  /** A goblin whom only its dodge can save, before a Warrior who Cleaves. */
  const DODGER = personalityOf({
    weights: only('dodge'),
    lapses: 0,
    randomness: 0,
    parryShare: 0,
    timingError: 0,
    decideEvery: 3,
  });
  /** Two stones over nothing near: hers is too small to dodge on, his is 40 cm from it. */
  const STONES: Box[] = [
    slab(-40, 40, -40, 40, -2),
    { centre: { x: 30.3, y: -1, z: 0 }, size: { x: 0.6, y: 2, z: 0.6 } },
    { centre: { x: 32, y: -1, z: 0 }, size: { x: 2, y: 2, z: 2 } },
  ];
  const cleave = (tick: number): readonly Command[] =>
    tick === 30 ? [{ kind: 'use', character: 0, skill: 'cleave' }] : [];

  it('and says that it has nowhere to dodge to', () => {
    const sim = scene(
      STONES,
      [{ stats: TARGET, x: 31.4, facing: 180 }, thinker(DODGER, { x: 30.3, facing: 0 })],
      1,
    );
    const why = new Set<string>();
    const seen = watch(sim, 120, 1, 0, (tick) => {
      if (tick > 1) why.add(decisionOf(sim, 1).scores.dodge.why);
      return cleave(tick);
    });

    expect(why).toContain('there is nowhere to dodge to');
    expect(seen.dodges).toBe(0);
  });

  it('and does not, when the room has gone since it chose to', () => {
    const sim = scene(
      [...STONES, slab(-4, 4, -4, 4, 0)],
      [{ stats: TARGET, x: 1.1, facing: 180 }, thinker(DODGER, { x: 0, facing: 0 })],
      1,
    );
    const [him, it_] = (sim as RunningSim).characters;
    if (!him || !it_) throw new Error('There are not two');
    let moved = false;
    const seen = watch(sim, 120, 1, 0, (tick) => {
      const chosen = tick > 1 && mindOf(sim, 1).answer.kind === 'dodge';
      // Both are put over to the stones, as they stand to each other.
      if (chosen && !moved && mindOf(sim, 1).answer.at > tick + 1) {
        Object.assign(it_.position, { x: 30.3 });
        Object.assign(him.position, { x: 31.4 });
        moved = true;
      }
      return cleave(tick);
    });

    expect(moved).toBe(true);
    expect(seen.dodges).toBe(0);
    expect(seen.falls).toBe(0);
  });

  it('nor one that ends on a rim on which it hangs', () => {
    // It hangs already, its middle 5 cm past the edge: thrown along the edge it would fall.
    const { view } = standing(island(-4, 0, -4, 4), 0.05, 0, 0);
    const out = way();

    expect(dodgeWay(view, -1, { x: 0, z: -1 }, out)).toBe(true);
    expect(out.x).toBeLessThan(-0.1);
  });

  it('nor slantwise off the side of a stair, but where the side is low the body comes down', () => {
    // On the ninth tread, 1.125 m up: the way leaves the side of the stair from high on it.
    const high = standing(GALLERY, 2.5, 1.125, 0.5).view;
    expect(carriesOff(high, -0.6, 0.8, 2, high.own.dodgeTicks)).toBe(true);
    // Straight down the stair it may be thrown.
    expect(carriesOff(high, -1, 0, 2, high.own.dodgeTicks)).toBe(false);
    // From the fifth, 62 cm up, the movement takes it down the treads: the last one is a step.
    const low = standing(GALLERY, 1.2, 0.625, 0.5).view;
    expect(carriesOff(low, -0.6, 0.8, 2, low.own.dodgeTicks)).toBe(false);
  });

  it('so it never falls in a fight on a small floor, though it dodges', () => {
    let falls = 0;
    let dodges = 0;
    for (let seed = 1; seed <= 8; seed += 1) {
      const sim = scene(
        island(-2.5, 2.5, -2.5, 2.5),
        [
          { stats: TARGET, x: -1, facing: 0 },
          thinker(personalityOf({ weights: { dodge: 3 }, lapses: 0 }), { x: 1.2, facing: 180 }),
        ],
        seed,
      );
      const seen = watch(sim, 1200, 1, 0, (tick) =>
        tick % 90 === 0 ? [{ kind: 'use', character: 0, skill: 'cleave' }] : [],
      );
      falls += seen.falls;
      dodges += seen.dodges;
    }

    expect(falls).toBe(0);
    expect(dodges).toBeGreaterThan(5);
  });
});

describe('a goblin does not lunge where the leap would end over an edge', () => {
  const HEAVY: UtilityPersonality = personalityOf({
    weights: only('heavyAttack'),
    lapses: 0,
    randomness: 0,
  });
  /** A goblin that would only lunge, and a Warrior 1.4 m from it. The floor ends at `end`. */
  function meets(end: number, seed: number) {
    return scene(
      island(-6, end, -4, 4),
      [
        { stats: TARGET, x: 0, facing: 180 },
        thinker(HEAVY, { x: -1.4, facing: 0, skills: [STAB, LUNGE] }),
      ],
      seed,
    );
  }

  it('as one whose foe has his back to a pit', () => {
    let tooFar = 0;
    let refused = false;
    for (let seed = 1; seed <= 4; seed += 1) {
      const sim = meets(0.45, seed);
      for (let tick = 0; tick < 600; tick += 1) {
        step(sim);
        refused ||=
          decisionOf(sim, 1).scores.heavyAttack.why === 'its leap would carry it over an edge';
        for (const event of sim.events) {
          if (event.kind === 'fell') throw new Error('One fell');
          if (event.kind !== 'skillStarted' || event.skill !== LUNGE.id) continue;
          // The Warrior stands at the origin: the leap goes from where it began towards him.
          const { x, z } = event.at;
          if (x - (LUNGE.leap * x) / Math.hypot(x, z) > 0.45) tooFar += 1;
        }
      }
    }

    expect(refused).toBe(true);
    expect(tooFar).toBe(0);
  });

  it('but does where there is floor enough behind him', () => {
    const seen = watch(meets(6, 1), 600);

    expect(seen.uses.filter(({ skill }) => skill === LUNGE.id).length).toBeGreaterThan(0);
  });

  /**
   * A goblin that has just begun to lunge at one 1.4 m along +x, with a chasm 1.5 m wide to its side.
   * `aside` puts him across the chasm, and it knows at once.
   */
  function lunging() {
    const sim = scene(
      [...island(-8, 8, -1, 8), { centre: { x: 0, y: -1, z: -5 }, size: { x: 16, y: 2, z: 5 } }],
      [
        { stats: TARGET, x: 0, facing: 180 },
        thinker(personalityOf({ ...HEAVY, reaction: 0 }), {
          x: -1.4,
          facing: 0,
          skills: [STAB, LUNGE],
        }),
      ],
    ) as RunningSim;
    const [warrior, goblin] = sim.characters;
    const fighter = sim.combat[1];
    if (!warrior || !goblin || !fighter) throw new Error('There are not two');
    for (let tick = 0; tick < 300 && fighter.action !== 'attack'; tick += 1) step(sim);
    expect(fighter.action).toBe('attack');
    const aside = (): void => {
      Object.assign(warrior.position, { x: goblin.position.x + 0.2, z: -3 });
      senseHit(sim, 1, 0);
    };
    return { sim, warrior, goblin, fighter, aside };
  }

  it('drops it as soon as the way towards him leads over, long before it is committed', () => {
    const { sim, goblin, fighter, aside } = lunging();
    aside();
    step(sim);
    step(sim);

    expect(fighter.commitsAt - sim.tick).toBeGreaterThan(2);
    expect(goblin.intent.guard).toBe(true);
  });

  it('and turns no further, when it lacks the energy to drop it', () => {
    const { sim, goblin, fighter, aside } = lunging();
    // Turned off what it aims at, towards the chasm, and on its way back.
    Object.assign(goblin.facing, { x: Math.cos(0.55), z: -Math.sin(0.55) });
    fighter.energy = 0;
    aside();
    // What a brain asks for is done a tick later.
    step(sim);
    step(sim);
    const held = goblin.facing.z;
    // It still has a way to turn to what it aimed at before, and none that leads over the edge.
    expect(held).toBeLessThan(-0.05);
    expect(held).toBeGreaterThan(-0.4);
    for (let tick = 0; tick < 60; tick += 1) {
      step(sim);
      expect(goblin.facing.z).toBeCloseTo(held, 6);
    }
  });

  it('drops one that faces over the edge just before it is committed', () => {
    const { sim, goblin, fighter } = lunging();
    while (sim.tick < fighter.commitsAt - 3) step(sim);
    expect(goblin.intent.guard).toBe(false);
    // Its enemy is where he was, and it faces the chasm.
    Object.assign(goblin.facing, { x: 0, z: -1 });
    step(sim);

    expect(goblin.intent.guard).toBe(true);
  });

  it('nor starts one whose way an edge has come to lie in since it chose to', () => {
    const sim = scene(island(-8, 0.45, -4, 4), [
      { stats: TARGET, x: 0, facing: 180 },
      thinker(personalityOf({ ...HEAVY, decideEvery: 4 }), {
        x: -5,
        facing: 0,
        skills: [STAB, LUNGE],
      }),
    ]) as RunningSim;
    const [, goblin] = sim.characters;
    if (!goblin) throw new Error('It is not there');
    for (let tick = 0; tick < 600 && mindOf(sim, 1).option !== 'heavyAttack'; tick += 1) step(sim);
    expect(mindOf(sim, 1).option).toBe('heavyAttack');
    // Where the leap from here towards him would end past the floor.
    Object.assign(goblin.position, { x: -1.4, z: 0 });
    senseHit(sim, 1, 0);
    const seen = watch(sim, 20);

    expect(seen.uses).toEqual([]);
  });

  it('and drops one whose aim has moved over an edge', () => {
    let lunges = 0;
    for (let seed = 1; seed <= 6; seed += 1) {
      // Floor all along +x, a chasm 1.5 m wide to the side of the two, and floor again beyond it.
      const sim = scene(
        [...island(-8, 8, -1, 8), { centre: { x: 0, y: -1, z: -5 }, size: { x: 16, y: 2, z: 5 } }],
        [
          { stats: TARGET, x: 0, facing: 180 },
          thinker(HEAVY, { x: -2, facing: 0, skills: [STAB, LUNGE] }),
        ],
        seed,
      );
      const warrior = (sim as RunningSim).characters[0];
      const goblin = (sim as RunningSim).characters[1];
      if (!warrior || !goblin) throw new Error('There are not two');
      let moved = false;
      for (let tick = 0; tick < 600; tick += 1) {
        step(sim);
        for (const event of sim.events) {
          if (event.kind === 'fell' && event.character === 1) throw new Error('It fell');
          if (event.kind !== 'skillStarted' || event.character !== 1) continue;
          lunges += 1;
          // As the lunge starts he stands at the goblin's side, across the chasm.
          if (!moved) {
            Object.assign(warrior.position, { x: goblin.position.x + 0.2, z: -3 });
            // It knows at once where he has got to.
            senseHit(sim as RunningSim, 1, 0);
            moved = true;
          }
        }
        expect(goblin.position.z).toBeGreaterThan(-1.2);
      }
    }

    expect(lunges).toBeGreaterThan(0);
  });
});

describe('one whose foe stands higher or lower than a blow reaches', () => {
  it('goes up the stair to him, and neither waits under him nor strikes at the air', () => {
    const sim = scene(GALLERY, [
      { stats: TARGET, x: 9, y: 3, z: 1, facing: 90 },
      thinker(GOBLINS, { x: 9, z: 3, facing: -90 }),
    ]);
    // It neither circles below him nor draws back: it has to go to him.
    const why = new Set<string>();
    const seen = watch(sim, 900, 1, 0, () => {
      if (sim.tick > 0) {
        const { circle, retreat } = decisionOf(sim, 1).scores;
        why.add(`circle: ${circle.why}`).add(`retreat: ${retreat.why}`);
      }
      return [];
    });

    expect(why).toContain('circle: he is out of reach there');
    expect(why).toContain('retreat: he is out of reach there');
    expect(seen.uses.length).toBeGreaterThan(0);
    expect(seen.uses.filter(({ above }) => Math.abs(above) > RULES.combat.blowHeight)).toEqual([]);
    expect(seen.hits).toBeGreaterThan(0);
  });

  it.each([
    ['past the side of the gallery', { x: 9, y: 3, z: 1.85 }, { x: 9, z: 3 }],
    ['past its far end', { x: 12.55, y: 3, z: 0 }, { x: 14, z: 0 }],
  ])('goes to strike one who hangs %s, further out than its own body would hang', (_, him, it_) => {
    const sim = scene(GALLERY, [
      { stats: TARGET, facing: 90, ...him },
      thinker(GOBLINS, { facing: 180, ...it_ }),
    ]);
    step(sim);
    senseHit(sim as RunningSim, 1, 0);
    const seen = watch(sim, 1500);

    expect(seen.hits).toBeGreaterThan(0);
    expect(seen.falls).toBe(0);
    expect((sim as RunningSim).characters[1]?.position.y).toBe(3);
  });

  it('takes no flame for one who hangs: it goes to look where it saw a torch beside a block', () => {
    // He stands hidden behind the block and holds the flame 0.37 m from it: further out than its own
    // body would hang from the top, and no further than his.
    const boxes: Box[] = [
      slab(-12, 12, -8, 8, 0),
      { centre: { x: 4.5, y: 0.6, z: 0 }, size: { x: 1, y: 1.2, z: 3 } },
    ];
    const torch = { source: source(), position: { x: 3.63, y: 1.5, z: 0 }, carriedBy: 0 };
    const sim = scene(
      boxes,
      [{ stats: TARGET, x: 3.38, z: 0.25, facing: 0 }, thinker(GOBLINS, { x: 10, facing: 180 })],
      1,
      RULES,
      [...LIT, torch],
    );
    step(sim);
    // It is the flame that it sees, not him.
    expect(describeSenses(sim, 1).others[0]).toMatchObject({ seen: false, sense: 'sign' });

    for (let tick = 0; tick < 360; tick += 1) step(sim);

    const { x, z } = sim.characters[1]?.position ?? { x: NaN, z: NaN };
    expect(Math.hypot(x - 10, z)).toBeGreaterThan(2);
  });

  it('keeps the side that it has turned to for a while, where there is no way to him', () => {
    // He stands on a block that nothing leads up onto, and it in a slot before him, walled on both
    // sides: neither way round is open.
    const boxes: Box[] = [
      slab(-12, 12, -8, 8, 0),
      { centre: { x: 4, y: 1, z: 0 }, size: { x: 3, y: 2, z: 3 } },
      { centre: { x: 0, y: 1, z: 0.9 }, size: { x: 2, y: 2, z: 1 } },
      { centre: { x: 0, y: 1, z: -0.9 }, size: { x: 2, y: 2, z: 1 } },
    ];
    const sim = scene(boxes, [
      { stats: TARGET, x: 3.2, y: 2, facing: 180 },
      thinker(personalityOf({ weights: only('circle'), lapses: 0, randomness: 0 }), {
        x: 0,
        facing: 0,
      }),
    ]);
    step(sim);
    senseHit(sim as RunningSim, 1, 0);
    let side = mindOf(sim, 1).side;
    let turns = 0;
    let circled = 0;
    for (let tick = 0; tick < 600; tick += 1) {
      step(sim);
      const mind = mindOf(sim, 1);
      circled += mind.option === 'circle' ? 1 : 0;
      turns += mind.side === side ? 0 : 1;
      side = mind.side;
    }

    expect(circled).toBeGreaterThan(150);
    expect(turns).toBeGreaterThan(0);
    expect(turns).toBeLessThanOrEqual(10);
  });

  it('does not strike at the air when he has gone up since it chose to', () => {
    const sim = scene(
      [slab(-20, 20, -8, 8, 0)],
      [
        { stats: TARGET, x: 0, facing: 180 },
        thinker(
          personalityOf({ weights: only('attack'), lapses: 0, decideEvery: 4, reaction: 0 }),
          {
            x: -5,
            facing: 0,
          },
        ),
      ],
    ) as RunningSim;
    const [warrior, goblin] = sim.characters;
    if (!warrior || !goblin) throw new Error('There are not two');
    for (let tick = 0; tick < 600 && mindOf(sim, 1).option !== 'attack'; tick += 1) step(sim);
    expect(mindOf(sim, 1).option).toBe('attack');
    Object.assign(warrior.position, { x: goblin.position.x + 1, y: 3, z: goblin.position.z });
    senseHit(sim, 1, 0);
    const seen = watch(sim, 30);

    expect(seen.uses).toEqual([]);
  });

  it.each([
    // The gallery goes on past its stair as a floor in the air, and he is on that.
    ['the floor in the air that he was on', { x: 14, z: 0 }],
    ['where he hung past the side of the gallery', { x: 9, z: 1.85 }],
  ])('does not take it that it is there when it stands under %s', (_, him) => {
    const boxes: Box[] = [
      ...GALLERY,
      { centre: { x: 14, y: 2.9, z: 0 }, size: { x: 4, y: 0.2, z: 3 } },
    ];
    const sim = scene(boxes, [
      { stats: TARGET, ...him, y: 3, facing: 180 },
      thinker(GOBLINS, { x: 9, z: 3, facing: -90 }),
    ]) as RunningSim;
    step(sim);
    senseHit(sim, 1, 0);
    const [warrior, goblin] = sim.characters;
    if (!warrior || !goblin) throw new Error('There are not two');
    for (let tick = 0; tick < 30; tick += 1) step(sim);
    Object.assign(warrior.position, { x: -60, y: 0 });
    for (let tick = 0; tick < 900 && mindOf(sim, 1).stage !== 'searching'; tick += 1) step(sim);
    expect(mindOf(sim, 1).stage).toBe('searching');
    const { place } = viewOf(sim, 1).known;
    expect(place.y).toBe(3);
    Object.assign(goblin.position, { x: place.x, y: 0, z: place.z });
    let highest = 0;
    for (let tick = 0; tick < 900; tick += 1) {
      step(sim);
      highest = Math.max(highest, goblin.position.y);
    }

    expect(highest).toBeGreaterThan(1);
  });

  /** A floor with a block of 2 m that nothing leads up onto, and a pit of 2 m with no way out. */
  const LEDGE: Box[] = [
    slab(-12, 12, -8, 8, 0),
    { centre: { x: 4, y: 1, z: 0 }, size: { x: 3, y: 2, z: 3 } },
  ];
  const PIT: Box[] = [
    slab(-2, 2, -2, 2, -2),
    { centre: { x: -7, y: -1, z: 0 }, size: { x: 10, y: 2, z: 16 } },
    { centre: { x: 7, y: -1, z: 0 }, size: { x: 10, y: 2, z: 16 } },
    { centre: { x: 0, y: -1, z: -5 }, size: { x: 4, y: 2, z: 6 } },
    { centre: { x: 0, y: -1, z: 5 }, size: { x: 4, y: 2, z: 6 } },
  ];

  it.each([
    ['on a ledge with no stair', LEDGE, { x: 3.2, y: 2 }, { x: 0.5 }],
    ['in a pit with no stair', PIT, { x: 1, y: -2 }, { x: 3 }],
    ['on the rim of the pit that it is in', PIT, { x: 2.5, y: 0 }, { x: -1, y: -2 }],
  ])('keeps out of the way of one %s', (_, boxes, him, it_) => {
    for (let seed = 1; seed <= 3; seed += 1) {
      const sim = scene(
        boxes,
        [{ stats: TARGET, facing: 180, ...him }, thinker(GOBLINS, { facing: 0, ...it_ })],
        seed,
      );
      step(sim);
      senseHit(sim as RunningSim, 1, 0);
      const seen = watch(sim, 1800);

      expect(seen.uses, `seed ${String(seed)}`).toEqual([]);
      expect(seen.falls).toBe(0);
      expect(seen.still, `still, seed ${String(seed)}`).toBeLessThan(600);
      expect(seen.toAndFro, `to and fro, seed ${String(seed)}`).toBeLessThan(6);
    }
  });

  it('looks for him on his floor, not under it', () => {
    // It notices him on the gallery and is held still. Then he is gone.
    const sim = scene(GALLERY, [
      { stats: TARGET, x: 9, y: 3, facing: 180 },
      thinker(GOBLINS, { x: 9, z: 3, facing: -90 }),
    ]);
    const { characters } = sim as RunningSim;
    const warrior = characters[0];
    const goblin = characters[1];
    if (!warrior || !goblin) throw new Error('There are not two');
    step(sim);
    senseHit(sim as RunningSim, 1, 0);
    step(sim);
    step(sim);
    Object.assign(warrior.position, { x: -60, y: 0, z: 40 });
    let highest = 0;
    for (let tick = 0; tick < 900; tick += 1) {
      step(sim);
      highest = Math.max(highest, goblin.position.y);
    }

    expect(highest).toBe(3);
  });
});

it('one who flees along a gallery is cornered at its end, and does not fall off it', () => {
  // A walk 1.4 m wide that ends at x = 6.
  const WALK = island(-6, 6, -0.7, 0.7);
  const timid = personalityOf({ courage: 0, weights: only('flee'), lapses: 0 });
  const sim = scene(WALK, [
    { stats: { ...TARGET, speed: GOBLIN.speed }, x: -1, facing: 0 },
    thinker(timid, { x: 1, facing: 180 }),
    { stats: GOBLIN, x: -40, y: -2 },
  ]);
  const goblin = (sim as RunningSim).characters[1];
  if (!goblin) throw new Error('Nobody flees');
  let fled = false;
  let east = 0;
  const follow = (): Command[] => [{ kind: 'move', character: 0, x: 1, z: 0, pace: 'walk' }];
  for (let tick = 0; tick < 600; tick += 1) {
    step(sim, follow());
    for (const event of sim.events) {
      fled ||= event.kind === 'fled' && event.character === 1;
      if (event.kind === 'fell' && event.character === 1) throw new Error('It fell');
    }
    east = Math.max(east, goblin.position.x);
  }

  expect(fled).toBe(true);
  expect(east).toBeGreaterThan(5);
  // It ends its flight there and turns on the one who follows.
  expect(mindOf(sim, 1).flees).toBe(false);
  expect(viewOf(sim, 1).foe?.id).toBe(0);
});

it('one with no stair to it swings at nobody, whatever its skills', () => {
  const sim = scene(
    GALLERY,
    [{ stats: TARGET, x: 9, y: 3, z: 1.2, facing: 90 }, thinker(GOBLINS, { x: 9, z: 2.6 })],
    1,
  );
  const seen = watch(sim, 120);

  expect(seen.uses).toEqual([]);
  expect(GOBLIN_SKILLS.length).toBeGreaterThan(1);
});

it('one that circles where both ways are edges does not tremble on the spot', () => {
  // A walk 1 m wide: whichever way round it goes, there is no floor.
  const sim = scene(island(-6, 6, -0.5, 0.5), [
    { stats: TARGET, x: -2, facing: 0 },
    thinker(personalityOf({ weights: only('circle'), lapses: 0, keepDistance: 3 }), {
      x: 1,
      facing: 180,
    }),
  ]);
  step(sim);
  senseHit(sim as RunningSim, 1, 0);
  const goblin = (sim as RunningSim).characters[1];
  if (!goblin) throw new Error('Nobody circles');
  let last = { ...goblin.position };
  let way = { x: 0, z: 0 };
  let trembles = 0;
  for (let tick = 0; tick < 900; tick += 1) {
    step(sim);
    const move = { x: goblin.position.x - last.x, z: goblin.position.z - last.z };
    // Straight back on what it did the tick before.
    if (move.x * way.x + move.z * way.z < 0) trembles += 1;
    way = move;
    last = { ...goblin.position };
    expect(goblin.position.y).toBe(0);
  }

  expect(trembles).toBeLessThan(150);
});
