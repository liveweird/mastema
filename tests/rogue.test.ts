// The Rogue with the numbers of content/ (docs/milestones/m5.md, 2.1): he kills one who has not
// noticed him and nobody hears it, sand breaks a blow and breaks contact, Snuff puts a fire out, and
// his bot knows which of his skills is which. It is here, and not under packages/sim, because a package may not read
// content/.
import type { Room, Spawn } from '@mastema/contracts';
import {
  actionOf,
  burnableOf,
  type Command,
  describeCombat,
  describeSenses,
  effectsOf,
  type Sim,
  type SimEvent,
  step,
} from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import {
  BURNABLES,
  CHARACTERS,
  CONTENT,
  entry,
  PERSONALITIES,
  PIECES,
  ROOMS,
  SKILLS,
} from '../apps/game/src/content';
import { createFight, type FightContent } from '../apps/game/src/duel';
import { worldBoxesOf } from '../apps/game/src/world/pieces';
import { moveFor } from '../packages/sim/src/brain/options';
import type { RunningSim } from '../packages/sim/src/sim';

const ROGUE = 0;
const GOBLIN = 1;
const OTHER = 2;

/** One at a place on the floor, turned so many degrees from +x. */
function at(character: string, x: number, z: number, facing: number): Spawn {
  const personality = character === 'rogue' ? 'average-rogue' : character;
  // Nobody commands him but the test.
  return { character, control: 'player', personality, position: { x, y: 0, z }, facing };
}

/** An open floor in the dark. */
function room(spawns: Spawn[]): Room {
  return {
    id: 'floor',
    atmosphere: 'plain',
    boxes: [{ stone: 'floor', centre: { x: 0, y: -0.15, z: 0 }, size: { x: 30, y: 0.3, z: 30 } }],
    pieces: [],
    lights: [],
    spawns,
    areas: [],
    doorways: [],
    exits: [],
    treasures: [],
    finds: [],
    burnables: [],
    webs: [],
  };
}

function fight(spawns: Spawn[], content: FightContent = CONTENT): Sim {
  const made = room(spawns);
  return createFight(made, 1, new FakeWorld(worldBoxesOf(made, PIECES, BURNABLES)), content);
}

/** Runs so many ticks, with these commands on the first, and gives all that happened. */
function run(sim: Sim, ticks: number, commands: readonly Command[] = []): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    step(sim, i === 0 ? commands : []);
    events.push(...sim.events);
  }
  return events;
}

/** One asks for a skill, aimed at another. */
function use(sim: Sim, by: number, skill: string, on: number): Command[] {
  const target = sim.characters[on]?.position;
  if (!target) throw new Error('There is nobody to aim at');
  return [
    { kind: 'aim', character: by, x: target.x, z: target.z },
    { kind: 'use', character: by, skill },
  ];
}

const knows = (sim: Sim, observer: number, other: number) =>
  describeSenses(sim, observer).others[other];

const hitsOn = (events: readonly SimEvent[], character: number) =>
  events.flatMap((event) => (event.kind === 'hit' && event.character === character ? [event] : []));

describe('a Backstab on a goblin that has not noticed him', () => {
  // He stands behind it, and the second goblin stands 6 m off and looks away.
  const spawns = [
    at('rogue', 0, 0, 0),
    at('goblin-skirmisher', 1.2, 0, 0),
    at('goblin-skirmisher', 1.2, 6, 90),
  ];

  function backstab(content: FightContent) {
    const sim = fight(spawns, content);
    // Nobody notices anybody before the first tick.
    run(sim, 1);
    const events = run(sim, 90, use(sim, ROGUE, 'backstab', GOBLIN));
    return { sim, events };
  }

  it('kills it, and the other stays unaware', () => {
    const { sim, events } = backstab(CONTENT);

    // 24 by the ambush of 2.5, and half as much again from behind.
    expect(hitsOn(events, GOBLIN)).toMatchObject([{ ambush: true, rear: true, damage: 60 }]);
    expect(describeCombat(sim, GOBLIN).health).toBe(0);
    expect(events).toContainEqual(expect.objectContaining({ kind: 'died', character: GOBLIN }));
    expect(knows(sim, OTHER, ROGUE)).toMatchObject({ stage: 'unaware', heard: false });
  });

  it('wakes the other when it is as loud as other blows', () => {
    const loud = { ...entry(SKILLS, 'backstab'), quiet: false };
    const { sim, events } = backstab({ ...CONTENT, skills: { ...SKILLS, backstab: loud } });

    expect(events).toContainEqual(expect.objectContaining({ kind: 'died', character: GOBLIN }));
    expect(events).toContainEqual(
      expect.objectContaining({ kind: 'noticed', character: OTHER, other: ROGUE }),
    );
    expect(knows(sim, OTHER, ROGUE)?.stage).not.toBe('unaware');
  });
});

// The user's playtest of 2026-12-27: whoever came within 2 m was noticed on any side, which left a
// third of a second for the blow.
describe('sneaking up behind a goblin', () => {
  const goes = (x: number, pace: 'sneak' | 'walk'): Command => ({
    kind: 'move',
    character: ROGUE,
    x,
    z: 0,
    pace,
  });
  /** From 4 m behind it, at this pace, to so near, where he stands for a second. */
  function comesUp(near: number, pace: 'sneak' | 'walk'): Sim {
    const sim = fight([at('rogue', -4, 0, 0), at('goblin-skirmisher', 0, 0, 0)]);
    step(sim, [goes(1, pace)]);
    while ((sim.characters[ROGUE]?.position.x ?? 0) < -near) step(sim, []);
    run(sim, 60, [goes(0, pace)]);
    return sim;
  }
  const stageOf = (sim: Sim) => knows(sim, GOBLIN, ROGUE)?.stage;

  it('he can stand behind it for a second and then kill it', () => {
    const sim = comesUp(1.1, 'sneak');
    expect(stageOf(sim)).toBe('unaware');

    const events = run(sim, 60, use(sim, ROGUE, 'backstab', GOBLIN));

    expect(hitsOn(events, GOBLIN)).toMatchObject([{ ambush: true, damage: 60 }]);
    expect(describeCombat(sim, GOBLIN).health).toBe(0);
  });

  it('is noticed when he all but touches it, or walks', () => {
    expect(stageOf(comesUp(0.85, 'sneak'))).toBe('alerted');
    expect(stageOf(comesUp(1.1, 'walk'))).toBe('alerted');
  });
});

describe('Throw Sand', () => {
  /** Face to face, 2 m apart: within the goblin's Stab. */
  const facing = () => fight([at('rogue', 0, 0, 0), at('goblin-skirmisher', 2, 0, 180)]);
  const health = entry(CHARACTERS, 'rogue').health;

  it('breaks the blow of a goblin that is committed to it', () => {
    const sim = facing();
    run(sim, 1);
    // Committed 14 ticks after it starts, and it would hit after 24.
    run(sim, 6, use(sim, GOBLIN, 'goblin-stab', ROGUE));
    const events = run(sim, 60, use(sim, ROGUE, 'throw-sand', GOBLIN));

    expect(events).toContainEqual(
      expect.objectContaining({ kind: 'staggered', character: GOBLIN, by: ROGUE }),
    );
    expect(hitsOn(events, ROGUE)).toEqual([]);
    expect(describeCombat(sim, ROGUE).health).toBe(health);
    expect(effectsOf(sim, GOBLIN).map(({ effect }) => effect)).toEqual(['blinded']);
  });

  it('without the sand that blow lands', () => {
    const sim = facing();
    run(sim, 1);

    const events = run(sim, 66, use(sim, GOBLIN, 'goblin-stab', ROGUE));

    expect(hitsOn(events, ROGUE)).toHaveLength(1);
  });

  it('is stopped by a guard', () => {
    const sim = facing();
    run(sim, 1);
    run(sim, 30, [{ kind: 'guard', character: GOBLIN, up: true }]);

    const events = run(sim, 30, use(sim, ROGUE, 'throw-sand', GOBLIN));

    expect(events).toContainEqual(expect.objectContaining({ kind: 'blocked', character: GOBLIN }));
    expect(effectsOf(sim, GOBLIN)).toEqual([]);
  });

  it('breaks contact: after 1.5 s it searches, and the next Backstab counts the ambush', () => {
    const sim = facing();
    run(sim, 45);
    expect(knows(sim, GOBLIN, ROGUE)?.stage).toBe('alerted');
    run(sim, 20, use(sim, ROGUE, 'throw-sand', GOBLIN));

    // He stands still, so that it neither sees nor hears him.
    run(sim, 90);
    expect(knows(sim, GOBLIN, ROGUE)).toMatchObject({
      stage: 'searching',
      seen: false,
      heard: false,
    });

    // He sneaks to 1.5 m, where its ears do not reach him: 0.7 m by his tread, times its 1.3.
    run(sim, 14, [{ kind: 'move', character: ROGUE, x: 1, z: 0, pace: 'sneak' }]);
    run(sim, 1, [{ kind: 'move', character: ROGUE, x: 0, z: 0, pace: 'sneak' }]);
    expect(knows(sim, GOBLIN, ROGUE)?.stage).toBe('searching');
    const events = run(sim, 40, use(sim, ROGUE, 'backstab', GOBLIN));

    // From the front: 24 by the ambush of 2.5.
    expect(hitsOn(events, GOBLIN)).toMatchObject([{ ambush: true, rear: false, damage: 60 }]);
  });
});

describe('Poisoned Blade', () => {
  it('cuts for 6 and its venom takes 3 a second for 8 s', () => {
    const sim = fight([at('rogue', 0, 0, 0), at('goblin-skirmisher', 1.2, 0, 180)]);
    run(sim, 1);

    const events = run(sim, 700, use(sim, ROGUE, 'poisoned-blade', GOBLIN));

    expect(hitsOn(events, GOBLIN)).toMatchObject([{ damage: 6 }]);
    const harm = events.flatMap((event) => (event.kind === 'hurt' ? [event.damage] : []));
    expect(harm).toEqual(Array.from({ length: 8 }, () => 3));
    expect(describeCombat(sim, GOBLIN).health).toBe(
      entry(CHARACTERS, 'goblin-skirmisher').health - 30,
    );
    expect(effectsOf(sim, GOBLIN)).toEqual([]);
    expect(actionOf(sim, ROGUE).kind).toBe('free');
  });
});

describe('Snuff in the catacomb', () => {
  const crypt = entry(ROOMS, 'catacomb');
  // Without the torch of the room's player, so that he stands where the other flames leave him.
  const lights = crypt.lights.filter(({ carriedBy }) => carriedBy === null);

  it.each([
    // The flame, where he stands, and where the goblin stands by it with its back to him.
    ['a wall torch', 'torch', [-5.2, -6.5], [1.8, -4.5], at('goblin-skirmisher', -4, -5, 180)],
    ['a brazier', 'brazier', [4.2, 5], [-3, 3], at('goblin-skirmisher', 5.5, 4, 0)],
  ] as const)('puts out %s from 7 m, and the goblin stays unaware', (_, source, flame, his, by) => {
    const index = lights.findIndex(
      ({ position }) => position.x === flame[0] && position.z === flame[1],
    );
    expect(lights[index]).toMatchObject({ source, lit: true });
    const far = Math.hypot(flame[0] - his[0], flame[1] - his[1]);
    expect(far).toBeGreaterThan(7);
    expect(far).toBeLessThan(8);
    const made = { ...crypt, lights, spawns: [at('rogue', his[0], his[1], 0), by] };
    const sim = createFight(made, 1, new FakeWorld(worldBoxesOf(made, PIECES, BURNABLES)));
    const events = run(sim, 60);

    events.push(
      ...run(sim, 90, [
        { kind: 'aim', character: ROGUE, x: flame[0], z: flame[1] },
        { kind: 'use', character: ROGUE, skill: 'snuff' },
      ]),
    );

    expect(events).toContainEqual(
      expect.objectContaining({ kind: 'quenched', character: ROGUE, light: index, noise: 0 }),
    );
    expect(sim.lights[index]?.lit).toBe(false);
    // He may see it: it is the goblin that must learn nothing.
    expect(
      events.filter((event) => event.kind === 'noticed' && event.character === GOBLIN),
    ).toEqual([]);
    expect(knows(sim, GOBLIN, ROGUE)).toMatchObject({
      stage: 'unaware',
      seen: false,
      heard: false,
    });
  });
});

describe('the bot of the Rogue', () => {
  const bot = entry(PERSONALITIES, 'average-rogue');
  const warrior = entry(PERSONALITIES, 'average-player');

  // docs/milestones/m5.md, section 4: only its habits differ. The same holds for the Hunter's.
  it.each(['average-rogue', 'average-hunter'])(
    'has the numbers of an average person as the Warrior’s bot has them: %s',
    (id) => {
      const human = ['reaction', 'lapses', 'timingError', 'randomness', 'parryShare'] as const;
      const its = entry(PERSONALITIES, id);
      if (its.brain !== 'utility' || warrior.brain !== 'utility') throw new Error('Both score');

      expect(human.map((number) => its[number])).toEqual(human.map((number) => warrior[number]));
    },
  );

  // The late player of the measure: everything reaches him a quarter of a second later.
  it('has a late twin that differs only in reacting 0.25 s later', () => {
    const late = entry(PERSONALITIES, 'late-rogue');
    if (bot.brain !== 'utility' || late.brain !== 'utility') throw new Error('Both score');

    expect(late).toEqual({ ...bot, id: 'late-rogue', reaction: bot.reaction + 0.25 });
  });

  it('takes Stab for its quick blow, Backstab for its hard one and the sand to interrupt', () => {
    const spawns = [at('rogue', 0, 0, 0), at('goblin-skirmisher', 1.2, 0, 180)];
    const [rogue, goblin] = spawns as [Spawn, Spawn];
    const sim = fight([{ ...rogue, control: 'brain' }, goblin]) as RunningSim;
    run(sim, 1);
    const view = sim.views[ROGUE];
    const mind = sim.brains[ROGUE]?.mind;
    if (!view || !mind) throw new Error('The Rogue has no brain');

    expect(moveFor(view, mind, 'attack')?.id).toBe('stab');
    expect(moveFor(view, mind, 'heavyAttack')?.id).toBe('backstab');
    expect(moveFor(view, mind, 'interrupt')?.id).toBe('throw-sand');
  });
});

// Step 8 of docs/milestones/m8.md, in the room of fire: a Warrior with a lit torch sets a thing
// alight a metre before him, and the Rogue, 8 m from it, puts it out.
describe('Snuff at a thing that burns', () => {
  const KINDLER = 2;
  const fire = entry(ROOMS, 'fire');
  const torch = fire.lights[0] ?? expect.fail();
  /** The lone barrel of the room and the first two crates of its row. */
  const thing = (place: number) => fire.burnables[place] ?? expect.fail();
  const [BARREL, CRATE, NEXT] = [thing(0), thing(4), thing(5)];

  /** The Rogue and the goblin, with the things, and the Warrior who lights the first of them. */
  function lit(burnables: Room['burnables'], goblin: Spawn, bearing = 8): Sim {
    const { x, z } = burnables[0]?.position ?? expect.fail();
    const made: Room = {
      ...fire,
      burnables,
      lights: [{ ...torch, lit: true, carriedBy: KINDLER }, ...fire.lights.slice(1)],
      spawns: [
        at('rogue', x + bearing, z, 180),
        goblin,
        { ...at('warrior', x + 1, z, 180), personality: 'average-player' },
      ],
    };
    const world = new FakeWorld(worldBoxesOf(made, PIECES, BURNABLES));
    const sim = createFight(made, 1, world);
    // His hand takes 1 s, and then it is alight.
    run(sim, 61, [{ kind: 'interact', character: KINDLER }]);
    expect(burnableOf(sim, 0)?.stage).toBe('burning');
    return sim;
  }

  const snuff = (sim: Sim): SimEvent[] => {
    const { x, z } = burnableOf(sim, 0)?.flame ?? expect.fail();
    return run(sim, 30, [
      { kind: 'aim', character: ROGUE, x, z },
      { kind: 'use', character: ROGUE, skill: 'snuff' },
    ]);
  };

  it('puts out the barrel 8 m off, and the goblin that it set alight burns on', () => {
    const { x, z } = BARREL.position;
    // It stands in the flames, with its back to the Rogue.
    const goblin = at('goblin-skirmisher', x - 0.8, z, 180);
    const sim = lit([BARREL], goblin);
    // The same without him doing anything.
    const left = lit([BARREL], goblin);
    for (const each of [sim, left]) run(each, 60);
    const burns = () => effectsOf(sim, GOBLIN).map(({ effect }) => effect);
    expect(burns()).toContain('burning');

    const events = snuff(sim);
    run(left, 30);

    expect(events).toContainEqual(
      expect.objectContaining({ kind: 'putOut', character: ROGUE, thing: 0, noise: 0 }),
    );
    expect(burnableOf(sim, 0)?.stage).toBe('whole');
    expect(burns()).toContain('burning');
    // It knows of him what the fire told it, and nothing of what he has done.
    expect(knows(sim, GOBLIN, ROGUE)).toEqual(knows(left, GOBLIN, ROGUE));
    expect(knows(sim, GOBLIN, ROGUE)).toMatchObject({ seen: false, heard: false });
  });

  it('stops the row at its first crate: the next one cools and does not catch', () => {
    const sim = lit([CRATE, NEXT], at('goblin-skirmisher', 5, 4, 0));
    run(sim, 60);
    const warmth = () => burnableOf(sim, 1)?.warmth ?? expect.fail();

    snuff(sim);
    const warmed = warmth();
    expect(warmed).toBeGreaterThan(0);
    run(sim, 30);

    expect([0, 1].map((thing) => burnableOf(sim, thing)?.stage)).toEqual(['whole', 'whole']);
    expect(warmth()).toBeLessThan(warmed);
    run(sim, 600);
    expect(burnableOf(sim, 1)).toMatchObject({ stage: 'whole', warmth: 0, burned: 0 });
  });
});
