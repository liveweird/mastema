// The Hunter with the numbers of content/ (docs/milestones/m5.md, 2.2): his shots from the dark, what
// his crossbow and his kick do, the hand that his bows need, his two quivers, and what his bot does
// with all of it. It is here, and not under packages/sim, because a package may not read content/.
import type { Room, Spawn } from '@mastema/contracts';
import {
  actionOf,
  arrowsOf,
  burnableOf,
  type Command,
  describeCombat,
  describeSenses,
  effectsOf,
  handOf,
  refusalOf,
  secondsToTicks,
  type Sim,
  type SimEvent,
  step,
  TICKS_PER_SECOND,
  vitalsOf,
} from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import {
  AMMUNITION,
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
import { shotOf } from '../packages/sim/src/brain/shots';
import type { RunningSim } from '../packages/sim/src/sim';

const HUNTER = 0;
const GOBLIN = 1;

const SHOTS = ['quick-shot', 'aimed-shot', 'crippling-bolt'];

/** One at a place on the floor, turned so many degrees from +x. */
function at(
  character: string,
  x: number,
  z: number,
  facing: number,
  control: Spawn['control'] = 'player',
): Spawn {
  const personality = character === 'hunter' ? 'average-hunter' : character;
  // Nobody commands one of the player's but the test.
  return { character, control, personality, position: { x, y: 0, z }, facing };
}

interface Built {
  /** Stone besides the floor. */
  readonly walls?: Room['boxes'];
  /** Whether the Hunter begins with a torch in his hand. */
  readonly torch?: boolean;
  readonly content?: FightContent;
}

/** An open floor in the dark. */
function fight(spawns: Spawn[], { walls = [], torch, content = CONTENT }: Built = {}): Sim {
  const made: Room = {
    id: 'floor',
    atmosphere: 'plain',
    boxes: [
      { stone: 'floor', centre: { x: 0, y: -0.15, z: 0 }, size: { x: 60, y: 0.3, z: 60 } },
      ...walls,
    ],
    pieces: [],
    lights: torch
      ? [
          {
            source: 'torch',
            position: { x: 0, y: 2, z: 0 },
            lit: true,
            mount: 'hand',
            towards: null,
            carriedBy: HUNTER,
          },
        ]
      : [],
    spawns,
    areas: [],
    doorways: [],
    exits: [],
    treasures: [],
    finds: [],
    burnables: [],
    webs: [],
  };
  return createFight(made, 1, new FakeWorld(worldBoxesOf(made, PIECES, BURNABLES)), content);
}

/** A wall across the way, its near face this far from the middle of one at 0, 0 who faces +x. */
const wall = (x: number): Room['boxes'][number] => ({
  stone: 'wall',
  centre: { x: x + 0.25, y: 1.5, z: 0 },
  size: { x: 0.5, y: 3, z: 6 },
});

/** Runs so many ticks, with these commands on the first, and gives all that happened. */
function run(sim: Sim, ticks: number, commands: readonly Command[] = []): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    step(sim, i === 0 ? commands : []);
    events.push(...sim.events);
  }
  return events;
}

/** One asks for a skill, aimed at a place on the floor. */
const useAt = (by: number, skill: string, x: number, z: number): Command[] => [
  { kind: 'aim', character: by, x, z },
  { kind: 'use', character: by, skill },
];

/** One asks for a skill, aimed at another. */
function use(sim: Sim, by: number, skill: string, on: number): Command[] {
  const target = sim.characters[on]?.position;
  if (!target) throw new Error('There is nobody to aim at');
  return useAt(by, skill, target.x, target.z);
}

const knows = (sim: Sim, observer: number, other: number) =>
  describeSenses(sim, observer).others[other];

const hitsOn = (events: readonly SimEvent[], character: number) =>
  events.flatMap((event) => (event.kind === 'hit' && event.character === character ? [event] : []));

/** The skills that one began, in their order. */
const begun = (events: readonly SimEvent[], by: number): string[] =>
  events.flatMap((event) =>
    event.kind === 'skillStarted' && event.character === by ? [event.skill] : [],
  );

const refusals = (events: readonly SimEvent[]) =>
  events.flatMap((event) => (event.kind === 'refused' ? [[event.skill, event.reason]] : []));

const loosed = (events: readonly SimEvent[]): number =>
  events.filter((event) => event.kind === 'loosed').length;

const distance = (sim: Sim, one: number, other: number): number => {
  const [a, b] = [sim.characters[one]?.position, sim.characters[other]?.position];
  if (!a || !b) throw new Error('One of them is not there');
  return Math.hypot(a.x - b.x, a.z - b.z);
};

const quivers = (sim: Sim): [number, number] => [
  arrowsOf(sim, HUNTER, 'arrow'),
  arrowsOf(sim, HUNTER, 'bolt'),
];

/** Content in which every arrow and bolt can be used again, so that no chance has a say. */
const unbroken: FightContent = {
  ...CONTENT,
  ammunition: Object.fromEntries(
    Object.values(AMMUNITION).map((one) => [one.id, { ...one, survives: { body: 1, stone: 1 } }]),
  ),
};

/** The Hunter with so many arrows and bolts at the start. */
function carrying(content: FightContent, arrows: number, bolts: number): FightContent {
  const hunter = entry(CHARACTERS, 'hunter');
  return {
    ...content,
    characters: {
      ...CHARACTERS,
      hunter: {
        ...hunter,
        supplies: {
          ...hunter.supplies,
          ammunition: [
            { kind: 'arrow', count: arrows, most: 20 },
            { kind: 'bolt', count: bolts, most: 10 },
          ],
        },
      },
    },
  };
}

describe('an Aimed Shot from the dark', () => {
  /** The goblin stands side-on, 5 m off: the Hunter sees 6 m in the dark, and it sees him not. */
  function shoot(foe: string, facing: number) {
    const sim = fight([at('hunter', 0, 0, 0), at(foe, 5, 0, facing)]);
    // Long enough for one who faces him to be alerted.
    run(sim, 60);
    const stage = knows(sim, GOBLIN, HUNTER)?.stage;
    const events = run(sim, 120, use(sim, HUNTER, 'aimed-shot', GOBLIN));
    return { sim, stage, events };
  }

  it('kills an archer that has not noticed him', () => {
    const { sim, stage, events } = shoot('goblin-archer', 90);

    expect(stage).toBe('unaware');
    // 12 of the arrow and 16 of the shot, by the ambush of 2.
    // It has 45 health, so no more than that is taken.
    expect(hitsOn(events, GOBLIN)).toMatchObject([{ ambush: true, rear: false, damage: 45 }]);
    expect(describeCombat(sim, GOBLIN).health).toBe(0);
  });

  it('leaves a skirmisher that has not noticed him with 4 health', () => {
    const { sim, events } = shoot('goblin-skirmisher', 90);

    expect(hitsOn(events, GOBLIN)).toMatchObject([{ ambush: true, damage: 56 }]);
    expect(describeCombat(sim, GOBLIN).health).toBe(4);
  });

  it('is not heard while he draws, nor is the draw of a Quick Shot', () => {
    for (const skill of ['aimed-shot', 'quick-shot']) {
      const sim = fight([at('hunter', 0, 0, 0), at('goblin-archer', 5, 0, 90)]);
      run(sim, 60);

      const events = run(sim, secondsToTicks(entry(SKILLS, skill).windup), [
        ...use(sim, HUNTER, skill, GOBLIN),
      ]);

      expect(begun(events, HUNTER), skill).toEqual([skill]);
      expect(knows(sim, GOBLIN, HUNTER)?.stage, skill).toBe('unaware');
    }
  });

  it('does less to one that is alerted', () => {
    const { sim, stage, events } = shoot('goblin-skirmisher', 180);

    expect(stage).toBe('alerted');
    expect(hitsOn(events, GOBLIN)).toMatchObject([{ ambush: false, damage: 28 }]);
    expect(describeCombat(sim, GOBLIN).health).toBe(32);
  });
});

describe('Quick Shot', () => {
  it('takes 12, and he stands still until it is loosed', () => {
    const sim = fight([at('hunter', 0, 0, 0), at('goblin-skirmisher', 5, 0, 180)]);
    run(sim, 60);

    const events = run(sim, 90, use(sim, HUNTER, 'quick-shot', GOBLIN));

    expect(hitsOn(events, GOBLIN)).toMatchObject([{ damage: 12 }]);
    expect(entry(SKILLS, 'quick-shot').walkShare).toBe(0);
    expect(quivers(sim)).toEqual([19, 10]);
  });
});

describe('a level arrow', () => {
  /** The goblin stands 5 m off, on the line of the shot, and is seen. */
  function shoot(aim: number) {
    const sim = fight([at('hunter', 0, 0, 0), at('goblin-skirmisher', 5, 0, 180)]);
    run(sim, 60);
    return run(sim, 120, useAt(HUNTER, 'quick-shot', aim, 0));
  }

  // His arrow leaves at 1.6 m, and the goblin is 1.2 m tall (docs/milestones/m5.md, 2.2).
  it('passes over a goblin that is not the mark of the shot', () => {
    // The aim is more than 3 m beyond it, so it is nobody's mark.
    const events = shoot(12);

    expect(loosed(events)).toBe(1);
    expect(hitsOn(events, GOBLIN)).toEqual([]);
  });

  it('is sloped to the goblin that is', () => {
    expect(hitsOn(shoot(5), GOBLIN)).toHaveLength(1);
  });
});

describe('Crippling Bolt', () => {
  /** The brute stands 5 m off and faces him. Nobody commands it. */
  function shot() {
    const sim = fight([at('hunter', 0, 0, 0), at('orc-brute', 5, 0, 180)]);
    run(sim, 60);
    return { sim, events: run(sim, 50, use(sim, HUNTER, 'crippling-bolt', GOBLIN)) };
  }

  it('takes 18 and wounds the leg of a brute, which slows it', () => {
    const { sim, events } = shot();

    expect(hitsOn(events, GOBLIN)).toMatchObject([{ damage: 18 }]);
    expect(effectsOf(sim, GOBLIN).map(({ effect }) => effect)).toEqual(['leg-wound']);
    const { speed } = entry(CHARACTERS, 'orc-brute');
    expect(sim.characters[GOBLIN]?.stats.speed.walk).toBeCloseTo(0.7 * speed.walk, 9);
    expect(sim.characters[GOBLIN]?.stats.speed.run).toBeCloseTo(0.7 * speed.run, 9);
  });

  it('is reloaded while he can neither turn nor shoot, and walks slowly', () => {
    const { sim } = shot();
    expect(actionOf(sim, HUNTER)).toMatchObject({ kind: 'attack', phase: 'recovery' });
    const facing = { ...sim.characters[HUNTER]?.facing };

    const events = run(sim, 30, [
      ...useAt(HUNTER, 'quick-shot', 0, 5),
      { kind: 'move', character: HUNTER, x: -1, z: 0, pace: 'walk' },
    ]);

    expect(sim.characters[HUNTER]?.facing).toEqual(facing);
    expect(begun(events, HUNTER)).toEqual([]);
    expect(loosed(events)).toBe(0);
    const walked = -(sim.characters[HUNTER]?.position.x ?? 0);
    const { walk } = entry(CHARACTERS, 'hunter').speed;
    expect(walked).toBeCloseTo((0.3 * walk * 30) / TICKS_PER_SECOND, 6);

    // Once it is loaded, he shoots again.
    run(sim, 90);
    expect(begun(run(sim, 30, useAt(HUNTER, 'quick-shot', 0, 5)), HUNTER)).toEqual(['quick-shot']);
  });
});

describe('Kick', () => {
  /** Face to face, within the goblin's Stab. */
  const facing = () => fight([at('hunter', 0, 0, 0), at('goblin-skirmisher', 1.2, 0, 180)]);
  const health = entry(CHARACTERS, 'hunter').health;

  it('breaks the blow of a goblin that is committed to it', () => {
    const sim = facing();
    run(sim, 1);
    // Committed 14 ticks after it starts, and it would hit after 24.
    run(sim, 6, use(sim, GOBLIN, 'goblin-stab', HUNTER));

    const events = run(sim, 60, use(sim, HUNTER, 'kick', GOBLIN));

    expect(events).toContainEqual(
      expect.objectContaining({ kind: 'staggered', character: GOBLIN, by: HUNTER }),
    );
    expect(hitsOn(events, GOBLIN)).toMatchObject([{ damage: 4 }]);
    expect(hitsOn(events, HUNTER)).toEqual([]);
    expect(describeCombat(sim, HUNTER).health).toBe(health);
  });

  it('without it that blow lands', () => {
    const sim = facing();
    run(sim, 1);

    const events = run(sim, 66, use(sim, GOBLIN, 'goblin-stab', HUNTER));

    expect(hitsOn(events, HUNTER)).toHaveLength(1);
  });
});

describe('a torch in his hand', () => {
  it('refuses every shot and says why, and after he lets it fall it does not', () => {
    const sim = fight([at('hunter', 0, 0, 0)], { torch: true });
    run(sim, 1);

    for (const skill of SHOTS) {
      expect(refusalOf(sim, HUNTER, skill), skill).toBe('hands');
      expect(refusals(run(sim, 30, useAt(HUNTER, skill, 5, 0))), skill).toEqual([[skill, 'hands']]);
    }
    expect(quivers(sim)).toEqual([20, 10]);

    run(sim, 30, [{ kind: 'drop', character: HUNTER }]);

    for (const skill of SHOTS) expect(refusalOf(sim, HUNTER, skill), skill).toBeNull();
    expect(loosed(run(sim, 60, useAt(HUNTER, 'quick-shot', 5, 0)))).toBe(1);
  });

  it('leaves him the kick, the knife and the bandage', () => {
    for (const skill of ['kick', 'knife', 'bandage']) {
      expect(entry(SKILLS, skill).needsHand, skill).toBe(false);
    }
  });
});

describe('his quivers', () => {
  it('give the last arrow, and no shot of the bow after it', () => {
    const sim = fight([at('hunter', 0, 0, 0)], { content: carrying(CONTENT, 1, 10) });
    run(sim, 1);

    // Until the Quick Shot has cooled down, too.
    expect(loosed(run(sim, 180, useAt(HUNTER, 'quick-shot', 5, 0)))).toBe(1);
    expect(quivers(sim)).toEqual([0, 10]);

    for (const skill of ['quick-shot', 'aimed-shot']) {
      const events = run(sim, 30, useAt(HUNTER, skill, 5, 0));
      expect(refusals(events), skill).toEqual([[skill, 'supplies']]);
    }
    // His bolts are another quiver.
    expect(loosed(run(sim, 90, useAt(HUNTER, 'crippling-bolt', 5, 0)))).toBe(1);
  });

  it('take arrows up again to 20 and no further, and bolts apart from arrows', () => {
    // The wall stands within reach of his hand, so that what he shoots into it he can take back.
    const sim = fight([at('hunter', 0, 0, 0), at('goblin-archer', -3, 0, 0)], {
      walls: [wall(1.2)],
      content: unbroken,
    });
    const interact: Command = { kind: 'interact', character: HUNTER };
    run(sim, 1);
    // The archer shoots him in the back, and its arrow lies at his feet.
    run(sim, 90, use(sim, GOBLIN, 'goblin-shot', HUNTER));
    expect(quivers(sim)).toEqual([20, 10]);
    // With his quiver full there is nothing for his hand.
    expect(handOf(sim, HUNTER).work).toBe('none');
    expect(refusals(run(sim, 60, [interact]))).toEqual([['interact', 'nothing']]);
    expect(quivers(sim)).toEqual([20, 10]);

    run(sim, 90, useAt(HUNTER, 'quick-shot', 5, 0));
    expect(quivers(sim)).toEqual([19, 10]);
    run(sim, 90, [interact]);
    expect(quivers(sim)).toEqual([20, 10]);
    // Two have flown and one is back: one still lies there, and he takes it no more.
    expect(refusals(run(sim, 60, [interact]))).toEqual([['interact', 'nothing']]);

    run(sim, 150, useAt(HUNTER, 'crippling-bolt', 1.2, 0));
    expect(quivers(sim)).toEqual([20, 9]);
    run(sim, 90, [interact]);
    expect(quivers(sim)).toEqual([20, 10]);
  });
});

describe('the bot of the Hunter', () => {
  const bot = entry(PERSONALITIES, 'average-hunter');

  // docs/milestones/m5.md, section 4. That its numbers are a person's, tests/rogue.test.ts holds.
  it('keeps 9 m and fetches arrows', () => {
    if (bot.brain !== 'utility') throw new Error('It scores');

    expect(bot.keepDistance).toBe(9);
    expect(bot.weights.fetch).toBeGreaterThan(0);
  });

  // The late player of the measure: everything reaches him a quarter of a second later.
  it('has a late twin that differs only in reacting 0.25 s later', () => {
    const late = entry(PERSONALITIES, 'late-hunter');
    if (bot.brain !== 'utility' || late.brain !== 'utility') throw new Error('Both score');

    expect(late).toEqual({ ...bot, id: 'late-hunter', reaction: bot.reaction + 0.25 });
  });

  /** The Hunter under his bot, and what he has of it after a tick. */
  function thinking(foe: Spawn, built: Built = {}) {
    const sim = fight([at('hunter', 0, 0, 0, 'brain'), foe], built) as RunningSim;
    run(sim, 1);
    const view = sim.views[HUNTER];
    const mind = sim.brains[HUNTER]?.mind;
    if (!view || !mind) throw new Error('The Hunter has no brain');
    return { sim, view, mind };
  }

  it('takes the kick to interrupt and the knife for his quick blow', () => {
    const { view, mind } = thinking(at('goblin-skirmisher', 1.2, 0, 180), {
      content: carrying(CONTENT, 0, 0),
    });

    expect(moveFor(view, mind, 'attack')?.id).toBe('knife');
    expect(moveFor(view, mind, 'interrupt')?.id).toBe('kick');
    expect(moveFor(view, mind, 'heavyAttack')).toBeNull();
  });

  it('chooses the hardest shot that he can loose before his foe is upon him', () => {
    // It stands 5.5 m off, for he sees no further in the dark, and nobody commands it.
    const { sim, view } = thinking(at('orc-brute', 5.5, 0, 180));
    expect(shotOf(view)?.id).toBe('quick-shot');

    // Had he seen it from further off.
    view.distance = 12;
    expect(shotOf(view)?.id).toBe('aimed-shot');
    view.own.readyAt = view.own.readyAt.map((ready, place) => (place === 1 ? 1e6 : ready));
    expect(shotOf(view)?.id).toBe('crippling-bolt');

    expect(begun(run(sim, 300), HUNTER)[0]).toBe('quick-shot');
    expect(distance(sim, HUNTER, GOBLIN)).toBeGreaterThan(5);
  });

  it('backs away from one that is too near for a shot', () => {
    const { sim } = thinking(at('goblin-skirmisher', 3.5, 0, 180));

    run(sim, 150);

    expect(distance(sim, HUNTER, GOBLIN)).toBeGreaterThan(5);
  });

  it('takes the knife or the kick to one that is upon him, in a corner', () => {
    // Stone behind him and on both sides, so that he cannot back away.
    const side = (z: number): Room['boxes'][number] => ({
      stone: 'wall',
      centre: { x: 0.5, y: 1.5, z },
      size: { x: 3, y: 3, z: 0.5 },
    });
    const { sim } = thinking(at('goblin-skirmisher', 1.1, 0, 180), {
      walls: [wall(-1), side(0.75), side(-0.75)],
    });

    const used = begun(run(sim, 180), HUNTER);

    expect(used.length).toBeGreaterThan(0);
    for (const skill of used) expect(['knife', 'kick']).toContain(skill);
  });

  it('fetches an arrow when it has none, and shoots it', () => {
    const content = carrying(unbroken, 0, 0);
    const sim = fight([at('hunter', 0, 0, 0, 'brain'), at('goblin-archer', 7, 0, 180)], {
      content,
    });
    run(sim, 1);
    // The archer shoots him once, so that an arrow lies at his feet.
    const events = run(sim, 420, use(sim, GOBLIN, 'goblin-shot', HUNTER));

    const acts = events.flatMap((event) => {
      if (event.kind === 'took' && event.character === HUNTER) return ['took'];
      return event.kind === 'loosed' && event.character === HUNTER ? ['loosed'] : [];
    });
    expect(acts.slice(0, 2)).toEqual(['took', 'loosed']);
  });
});

describe('the burning arrow of the Hunter', () => {
  const made = entry(ROOMS, 'fire');
  /** The torch on the wall of the room of fire, and no other light. */
  const wallTorch = made.lights.filter(({ mount }) => mount === 'wall');
  /** Where he stands by it. */
  const BY_IT = at('hunter', 3, -4.3, 270);
  /** A barrel and one of the goblins, each alone across the hall. */
  const BARREL = { x: -4, y: 0, z: -2.5 };

  function inRoom(spawns: Spawn[], room: Partial<Room> = {}): Sim {
    const its: Room = { ...made, lights: wallTorch, spawns, ...room };
    return createFight(its, 1, new FakeWorld(worldBoxesOf(its, PIECES, BURNABLES)));
  }

  const lit = (sim: Sim) => effectsOf(sim, HUNTER).find(({ effect }) => effect === 'lit-arrow');

  /** He aims at the torch and reaches for it, and his hand has its time. */
  const lightAtTorch = (sim: Sim): SimEvent[] =>
    run(sim, 60, [
      { kind: 'aim', character: HUNTER, x: 3, z: -5.5 },
      { kind: 'interact', character: HUNTER },
    ]);

  it('is lit at the torch in 0.6 s, is heard 2 m far, and stays lit for 10 s', () => {
    const sim = inRoom([BY_IT]);
    run(sim, 1, [
      { kind: 'aim', character: HUNTER, x: 3, z: -5.5 },
      { kind: 'interact', character: HUNTER },
    ]);
    expect(sim.characters[HUNTER]?.noise).toBe(2);
    run(sim, secondsToTicks(0.6) - 1);
    expect(lit(sim)).toBeUndefined();
    run(sim, 1);
    expect(lit(sim)).toBeDefined();
    run(sim, secondsToTicks(10) - 1);
    expect(lit(sim)).toBeDefined();
    run(sim, 1);
    expect(lit(sim)).toBeUndefined();
  });

  it('sets a barrel alight across the hall with a Quick Shot', () => {
    const sim = inRoom([BY_IT]);
    lightAtTorch(sim);

    run(sim, 120, useAt(HUNTER, 'quick-shot', BARREL.x, BARREL.z));

    expect(burnableOf(sim, 0)?.stage).toBe('burning');
  });

  it.each(['quick-shot', 'crippling-bolt'])(
    'sets a goblin that a %s meets burning, which takes 12 more',
    (skill) => {
      const goblin = at('goblin-skirmisher', 3, 2, 270);
      // One barrel far off his line, for a room with nothing that burns has no rules of fire.
      const burnables = [{ kind: 'barrel', position: BARREL, turn: 0 as const }];
      const dark = inRoom([BY_IT, goblin], { burnables });
      const alight = inRoom([BY_IT, goblin], { burnables });
      const whole = vitalsOf(dark, GOBLIN).health;
      run(dark, 60);
      lightAtTorch(alight);

      for (const sim of [dark, alight])
        run(sim, secondsToTicks(6), use(sim, HUNTER, skill, GOBLIN));

      const byShot = whole - vitalsOf(dark, GOBLIN).health;
      expect(byShot).toBeGreaterThan(0);
      expect(whole - vitalsOf(alight, GOBLIN).health).toBe(byShot + 12);
    },
  );

  it('is none of his bot, which never lights one', () => {
    const sim = inRoom([
      { ...BY_IT, control: 'brain' },
      at('goblin-skirmisher', -6, -4, 0, 'brain'),
    ]);

    const events = run(sim, secondsToTicks(20));

    expect(events.some((event) => event.kind === 'afflicted' && event.effect === 'lit-arrow')).toBe(
      false,
    );
  });

  it('is not lit in the room of the watch, where he puts the brazier out', () => {
    const its: Room = { ...entry(ROOMS, 'watch'), spawns: [at('hunter', -7.4, 0, 180)] };
    const sim = createFight(its, 1, new FakeWorld(worldBoxesOf(its, PIECES, BURNABLES)));

    run(sim, 180, [
      { kind: 'aim', character: HUNTER, x: -8.5, z: 0 },
      { kind: 'interact', character: HUNTER },
    ]);

    expect(lit(sim)).toBeUndefined();
    expect(sim.lights[0]?.lit).toBe(false);
  });
});
