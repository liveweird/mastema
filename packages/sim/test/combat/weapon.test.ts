// The weapons of a run and the hand that changes to one and back (docs/design/combat.md#weapons).
import type { Item, RoomFind, Skill, UtilityPersonality } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  carriedOf,
  type CharacterSpawn,
  type Command,
  cooldownOf,
  createRecorder,
  createSim,
  describeCombat,
  handOf,
  hashSim,
  type LightPlacement,
  refusalOf,
  replay,
  type Setup,
  type Sim,
  type SimEvent,
  type SimRules,
  wieldedOf,
  wieldOf,
  workOf,
} from '../../src';
import type { RunningSim } from '../../src/sim';
import { handOver } from '../../src/testing';
import { FakeWorld } from '../../src/testing/fake-world';
import { GOBLINS, viewOf } from '../brain/scenes';
import { source } from '../fixtures';
import { hashByBytes } from '../reference/hash-by-bytes';
import { rulesWith } from '../projectiles/fixtures';
import { slab } from '../walks';
import {
  BASH,
  CLEAVE,
  dodge,
  GOBLIN,
  guard,
  LUNGE,
  move,
  placed,
  type Placed,
  RULES,
  run,
  SMASH,
  STAB,
  use,
  WARRIOR,
  WHIRL,
} from './fixtures';

/** The ticks of changing: the 0.8 s of the axe. And those of taking a find. */
const WORK = 48;
const TAKES = 36;

const CHOP: Skill = {
  ...CLEAVE,
  id: 'chop',
  name: 'Chop',
  aim: { kind: 'cone', reach: 2, arc: 60 },
  windup: 0.5,
  recovery: 0.5,
  energy: 24,
  damage: 28,
  guardCost: 34,
};
const SUNDER: Skill = {
  ...CLEAVE,
  id: 'sunder',
  name: 'Sunder',
  aim: { kind: 'cone', reach: 2.1, arc: 40 },
  windup: 0.8,
  energy: 32,
  damage: 48,
  guardCost: 80,
};
const HAMSTRING: Skill = {
  ...CLEAVE,
  id: 'hamstring',
  name: 'Hamstring',
  aim: { kind: 'cone', reach: 1.9, arc: 50 },
  damage: 14,
  cooldown: 8,
};

const AXE: Item = {
  id: 'axe',
  name: 'Axe',
  piece: 'axe',
  slot: 'weapon',
  most: 1,
  drink: null,
  wield: {
    seconds: 0.8,
    skills: [
      { for: CLEAVE.id, skill: CHOP.id },
      { for: SMASH.id, skill: SUNDER.id },
      { for: WHIRL.id, skill: HAMSTRING.id },
    ],
  },
  throw: null,
};

const skillsOfAxe = (...skills: readonly Skill[]): Record<string, Skill> =>
  Object.fromEntries(skills.map((skill) => [skill.id, skill]));

const WITH_ARMS: SimRules = {
  ...RULES,
  items: { [AXE.id]: AXE },
  skills: skillsOfAxe(CHOP, SUNDER, HAMSTRING),
};

/** The Warrior's skills, and those of them that the axe gives him. */
const OWN = [CLEAVE.id, BASH.id, SMASH.id, WHIRL.id];
const WITH_AXE = [CHOP.id, BASH.id, SUNDER.id, HAMSTRING.id];

/** A Stab that stops nobody. */
const PRICK: Skill = { ...STAB, stagger: 0 };

const FLOOR = slab(-30, 30, -30, 30, 0);
/** Light to see by that no hand puts out, so that a hand finds nothing but what lies there. */
const DAYLIGHT: LightPlacement = {
  source: source({ reach: 100, putOut: null, kindle: null }),
  position: { x: 0, y: 2, z: 0 },
};

type Wielder = Placed & {
  readonly carries?: readonly string[];
  readonly personality?: UtilityPersonality;
};

/** A Warrior at the origin who carries the axe. */
const HE: Wielder = { skills: [CLEAVE, BASH, SMASH, WHIRL], carries: [AXE.id] };
/** A goblin far off, who is in nobody's way. */
const FAR: Wielder = { stats: GOBLIN, x: 20, z: 20, facing: 180 };
/** One within the reach of its Stab of the Warrior, ahead of him and facing him. */
const BESIDE: Wielder = { stats: GOBLIN, x: 1.2, z: 0, facing: 180 };

const spawnOf = ({ carries, personality, ...rest }: Wielder): CharacterSpawn => ({
  ...placed(rest),
  ...(personality && { personality }),
  ...(carries && { carries }),
});

function setup(
  characters: readonly Wielder[],
  rules: SimRules = WITH_ARMS,
  finds?: readonly RoomFind[],
): Setup {
  return {
    seed: 1,
    boxes: [FLOOR],
    lights: [DAYLIGHT],
    rules,
    characters: characters.map(spawnOf),
    ...(finds && { finds }),
  };
}

function scene(characters: readonly Wielder[], rules?: SimRules, finds?: readonly RoomFind[]): Sim {
  const made = setup(characters, rules, finds);
  return createSim({ ...made, world: new FakeWorld(made.boxes) });
}

const change = (character = 0): Command => ({ kind: 'use', character, skill: AXE.id });
const interact = (character = 0): Command => ({ kind: 'interact', character });
const lying = (x: number, z = 0): RoomFind => ({
  item: AXE.id,
  position: { x, y: 0, z },
  heldBy: null,
});

type Told = readonly (SimEvent & { tick: number })[];
const of = (events: Told, kind: SimEvent['kind']): Told =>
  events.filter((event) => event.kind === kind);
const refusals = (events: Told) =>
  events.flatMap((event) => (event.kind === 'refused' ? [[event.skill, event.reason]] : []));
const skillsOf = (sim: Sim, id = 0) => sim.characters[id]?.skills.map((skill) => skill.id);
/** The skill that the Warrior is at. */
const striking = (sim: Sim) => sim.characters[0]?.skills[describeCombat(sim, 0).skill]?.id;
/** Changes to the axe, or back, and waits until it is done. */
const changed = (sim: Sim, character = 0) => run(sim, WORK + 1, change(character));

describe('changing to a weapon', () => {
  it('takes 0.8 s, is told, is heard by nobody, and changes the skills at three places', () => {
    const sim = scene([HE, FAR]);

    const began = run(sim, 1, change());
    expect([workOf(sim, 0), wieldOf(sim, 0), sim.characters[0]?.noise]).toEqual([
      'wield',
      AXE.id,
      0,
    ]);
    const waited = run(sim, WORK - 1);
    expect(of([...began, ...waited], 'wielded')).toEqual([]);
    expect([skillsOf(sim), wieldedOf(sim, 0)]).toEqual([OWN, null]);

    const events = run(sim, 1);

    expect(of(events, 'wielded')).toEqual([
      {
        kind: 'wielded',
        character: 0,
        item: AXE.id,
        inHand: true,
        at: { x: 0, y: 0, z: 0 },
        tick: WORK + 1,
      },
    ]);
    expect([skillsOf(sim), wieldedOf(sim, 0), wieldOf(sim, 0)]).toEqual([WITH_AXE, AXE.id, null]);
    // It is spent never, and he is free at once.
    expect([carriedOf(sim, 0, AXE.id), describeCombat(sim, 0).action]).toEqual([1, 'free']);
    expect(refusalOf(sim, 0, CLEAVE.id)).toBe('unknown');
    expect(refusalOf(sim, 0, CHOP.id)).toBeNull();
  });

  it('changes back, and they are his own', () => {
    const sim = scene([HE, FAR]);
    const own = [...(sim.characters[0]?.skills ?? [])];
    changed(sim);

    const events = changed(sim);

    expect(of(events, 'wielded')).toMatchObject([{ item: AXE.id, inHand: false }]);
    expect(wieldedOf(sim, 0)).toBeNull();
    for (const [place, skill] of own.entries()) {
      expect(sim.characters[0]?.skills[place], skill.id).toBe(skill);
    }
  });

  it('strikes with its blow, by the numbers of that', () => {
    const sim = scene([HE, BESIDE]);
    changed(sim);

    const events = run(sim, 60, use(0, CHOP));

    expect(of(events, 'hit')).toMatchObject([{ character: 1, skill: CHOP.id, damage: 28 }]);
  });

  // The buffer holds a skill by its id, and the key that he pressed stands for a place.
  it('strikes what was asked for in its last ticks with what he then holds, both ways', () => {
    const pressed = (sim: Sim, at: number, asked: Skill) => {
      run(sim, 1, change());
      run(sim, at - 2);
      const events = run(sim, WORK + 40 - at, use(0, asked));
      return [refusals(events), striking(sim)];
    };
    for (const at of [WORK - 4, WORK, WORK + 1]) {
      const sim = scene([HE, FAR]);
      expect(pressed(sim, at, CLEAVE), `at ${String(at)}`).toEqual([[], CHOP.id]);
      run(sim, 60);
      expect(pressed(sim, at, CHOP), `back at ${String(at)}`).toEqual([[], CLEAVE.id]);
    }
  });

  it('lets a skill that both have wait as it is', () => {
    const sim = scene([HE, BESIDE]);
    run(sim, 1, change());
    run(sim, WORK - 4);

    const events = run(sim, 10, use(0, BASH));

    expect([refusals(events), striking(sim)]).toEqual([[], BASH.id]);
  });

  it.each([
    ['a step', move(0, 0, 1)],
    ['the guard', guard(0)],
    ['a dodge', dodge(0)],
  ])('is broken off by %s, and nothing has changed', (_what, command) => {
    const sim = scene([HE, FAR]);
    run(sim, 1, change());
    run(sim, 20);

    const events = run(sim, WORK, command);

    expect(of(events, 'wielded')).toEqual([]);
    expect([skillsOf(sim), wieldedOf(sim, 0)]).toEqual([OWN, null]);
  });

  it('is broken off by a stagger, and not by a blow that does not stagger', () => {
    const struck = (stab: Skill) => {
      const sim = scene([HE, { ...BESIDE, skills: [stab] }]);
      run(sim, 1, change(), use(1, stab));
      const events = run(sim, WORK);
      return [of(events, 'hit').length, of(events, 'wielded').length, wieldedOf(sim, 0)];
    };

    expect(struck(STAB)).toEqual([1, 0, null]);
    expect(struck(PRICK)).toEqual([1, 1, AXE.id]);
  });

  it('is refused as `supplies` with none carried', () => {
    const sim = scene([{ ...HE, carries: [] }, FAR]);

    expect(refusalOf(sim, 0, AXE.id)).toBe('supplies');
    expect(refusals(run(sim, 1, change()))).toEqual([[AXE.id, 'supplies']]);
    expect(describeCombat(sim, 0).action).toBe('free');
  });

  it('is unknown to one who carries what does not fit him', () => {
    const sim = scene([{ ...HE, skills: [CLEAVE, BASH, SMASH] }, FAR]);

    expect(refusals(changed(sim))).toEqual([[AXE.id, 'unknown']]);
    expect(skillsOf(sim)).toEqual([CLEAVE.id, BASH.id, SMASH.id]);
  });

  it('keeps a cooldown at its place, whatever is in the hand', () => {
    const sim = scene([HE, FAR]);
    // The Whirlwind, and all of it: its 8 s run from its commitment.
    run(sim, 200, use(0, WHIRL));

    changed(sim);
    expect(cooldownOf(sim, 0, HAMSTRING.id)).toBeGreaterThan(0);
    expect(refusals(run(sim, 1, use(0, HAMSTRING)))).toEqual([[HAMSTRING.id, 'cooldown']]);
    changed(sim);

    expect(cooldownOf(sim, 0, WHIRL.id)).toBeGreaterThan(0);
    expect(refusalOf(sim, 0, WHIRL.id)).toBe('cooldown');
  });

  // The goblin's Stab, begun as much later than the change as it is shorter, can first hit as the
  // change is done.
  it.each([[[0, 1]], [[1, 0]]])('is done before a blow of its tick lands, listed %j', (listed) => {
    const cast = [HE, BESIDE];
    const sim = scene(listed.map((who) => cast[who] ?? {}));
    const he = listed.indexOf(0);
    const goblin = listed.indexOf(1);

    const events = [
      ...run(sim, 1, change(he)),
      ...run(sim, WORK - 25),
      ...run(sim, 25, use(goblin, STAB)),
    ].flatMap(({ kind, tick }) => (kind === 'wielded' || kind === 'hit' ? [[tick, kind]] : []));

    expect(events).toEqual([
      [WORK + 1, 'wielded'],
      [WORK + 1, 'hit'],
    ]);
    expect(wieldedOf(sim, he)).toBe(AXE.id);
  });
});

describe('a weapon that lies there', () => {
  const unarmed: Wielder = { ...HE, carries: [] };

  it('is taken as any find, and carried', () => {
    const sim = scene([unarmed, FAR], WITH_ARMS, [lying(1)]);
    expect(handOf(sim, 0)).toEqual({ work: 'find', thing: 0 });

    run(sim, TAKES + 1, interact());

    expect([carriedOf(sim, 0, AXE.id), wieldedOf(sim, 0)]).toEqual([1, null]);
  });

  it('is one too many for one who carries one', () => {
    const sim = scene([HE, FAR], WITH_ARMS, [lying(1)]);

    expect(refusals(run(sim, 1, interact()))).toEqual([['interact', 'full']]);
  });

  it('is none for one whom it does not fit, who is told of nothing', () => {
    const sim = scene([{ ...unarmed, skills: [CLEAVE, BASH, SMASH] }, FAR], WITH_ARMS, [lying(1)]);
    expect(handOf(sim, 0).work).toBe('none');

    // As where nothing lies.
    expect(refusals(run(sim, 1, interact()))).toEqual([['interact', 'nothing']]);
    expect(carriedOf(sim, 0, AXE.id)).toBe(0);
  });
});

describe('a brain', () => {
  /** A goblin that thinks, far off. */
  const watcher: Wielder = { ...FAR, control: 'brain', personality: GOBLINS };
  const movesOf = (sim: Sim) => viewOf(sim, 1).others[0]?.moves.map(({ id }) => id);

  it('knows the blows of another from the tick on which he holds them', () => {
    const sim = scene([HE, watcher]);
    const before = movesOf(sim);
    run(sim, WORK);
    expect(movesOf(sim)).toEqual(before);

    changed(sim);
    expect(movesOf(sim)).toEqual(WITH_AXE);
    changed(sim);
    expect(movesOf(sim)).toEqual(OWN);
  });

  it('knows of another what his kind does unhurt', () => {
    const sim = scene([HE, watcher]);
    // As an arm wound would.
    const he = (sim as RunningSim).characters[0];
    if (he) he.windupFactor = 2;

    changed(sim);

    const chop = viewOf(sim, 1).others[0]?.moves.find(({ id }) => id === CHOP.id);
    // The 0.5 s of the Chop, and no more.
    expect(chop?.windup).toBe(30);
  });

  it('knows its own, and whether it now fights with the hand of the torch', () => {
    const skills = skillsOfAxe({ ...CHOP, needsHand: true }, SUNDER, HAMSTRING);
    const bare: Wielder = { ...HE, stats: { ...WARRIOR, shield: false }, personality: GOBLINS };
    const sim = scene([bare, FAR], { ...WITH_ARMS, skills });
    const own = () => [viewOf(sim, 0).own.moves.map(({ id }) => id), viewOf(sim, 0).own.needsHand];
    expect(own()).toEqual([OWN, false]);

    changed(sim);
    expect(own()).toEqual([WITH_AXE, true]);
    changed(sim);
    expect(own()).toEqual([OWN, false]);
  });

  it('strikes with the blows that it holds, once it is handed him', () => {
    const sturdy: Wielder = { ...BESIDE, stats: { ...GOBLIN, health: 1000 }, everySeconds: 1000 };
    const sim = scene([{ ...HE, personality: GOBLINS }, sturdy]);
    changed(sim);

    handOver(sim, 0, 'brain');
    const begun = run(sim, 600).flatMap((event) =>
      event.kind === 'skillStarted' && event.character === 0 ? [event.skill] : [],
    );

    expect(begun.filter((skill) => WITH_AXE.includes(skill) && skill !== BASH.id)).not.toEqual([]);
    expect(begun.filter((skill) => !WITH_AXE.includes(skill))).toEqual([]);
  });
});

describe('a run without a weapon in a hand', () => {
  const POTION: Item = {
    id: 'healing-potion',
    name: 'Healing potion',
    piece: 'flask',
    slot: 'potion',
    most: 2,
    drink: { seconds: 1, heals: 40, gives: null },
    wield: null,
    throw: null,
  };
  const unarmed: Wielder = { ...HE, carries: [] };
  const after = (rules: SimRules): Sim => {
    const sim = scene([unarmed, BESIDE], rules);
    run(sim, 30, use(1, LUNGE));
    return sim;
  };

  it.each([
    ['no rules of items', RULES],
    ['rules of items without a weapon', { ...RULES, items: { [POTION.id]: POTION } }],
    ['the rules of a weapon that nobody carries', WITH_ARMS],
  ])('has the hash of the reference with %s', (_what, rules) => {
    const sim = after(rules);

    expect(hashSim(sim)).toBe(hashByBytes(sim));
    expect(hashSim(sim)).toBe(hashSim(after(RULES)));
  });

  it('has a run with one in the hand come out the same when it is replayed', () => {
    const made = setup([HE, FAR]);
    const sim = createSim({ ...made, world: new FakeWorld(made.boxes) });
    const recorder = createRecorder('test', made);
    for (let tick = 0; tick < 150; tick += 1) {
      const given = tick === 0 ? [change()] : tick === 60 ? [use(0, CHOP)] : [];
      run(sim, 1, ...given);
      recorder.note(sim, given);
    }
    expect([wieldedOf(sim, 0), hashSim(sim)]).toEqual([AXE.id, hashByBytes(sim)]);

    const again = replay(recorder.file(sim), new FakeWorld(made.boxes));

    expect(again.differsAt).toBeNull();
    expect(wieldedOf(again.sim, 0)).toBe(AXE.id);
  });
});

describe('the rules of a weapon', () => {
  it.each([
    ['lacks', skillsOfAxe(CHOP, SUNDER), /needs the rules of the skill hamstring/],
    [
      'would shoot',
      skillsOfAxe({ ...CHOP, ammunition: 'arrow' }, SUNDER, HAMSTRING),
      /cannot shoot/,
    ],
    [
      'gives an effect that there is not',
      skillsOfAxe({ ...CHOP, gives: [{ effect: 'rot', on: 'hit' }] }, SUNDER, HAMSTRING),
      /rot/,
    ],
  ])('are asked at the start: a skill that the run %s', (_what, skills, message) => {
    expect(() => scene([HE, FAR], { ...WITH_ARMS, skills })).toThrow(message);
  });

  // What he holds is read from his skills, so they must tell one weapon from another.
  it('are asked at the start: that no other weapon gives a skill of it', () => {
    const mace: Item = {
      ...AXE,
      id: 'mace',
      wield: { seconds: 1, skills: [{ for: BASH.id, skill: CHOP.id }] },
    };
    const items = { [AXE.id]: AXE, mace };

    expect(() => scene([HE, FAR], { ...WITH_ARMS, items })).toThrow(
      /Two weapons give the skill chop/,
    );
  });

  // An arrow in the air asks its archer for the skill that loosed it.
  it('are asked at the start: that it replaces no shot of anybody', () => {
    const archer: Wielder = {
      ...HE,
      skills: [{ ...CLEAVE, ammunition: 'arrow' }, BASH, SMASH, WHIRL],
    };

    const { ammunition } = rulesWith();
    expect(() => scene([archer, FAR], { ...WITH_ARMS, ammunition })).toThrow(
      /axe cannot replace cleave, a shot/,
    );
  });
});
