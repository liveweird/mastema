import schema from '../../../contracts/schemas/feel.schema.json';
import {
  type Command,
  type Sim,
  type SimEvent,
  type SimEventKind,
  awareness,
  burnableOf,
  effectsOf,
  type Point,
  secondsToTicks,
  soundDistance,
  step,
} from '@mastema/sim';
import type { Room } from '@mastema/contracts';
import { FakeWorld } from '@mastema/sim/testing';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { SoundName } from '../src/audio/sounds';
import { CLASSES } from '../src/classes';
import {
  BURNABLES,
  CHARACTERS,
  COMBAT_RULES,
  entry,
  FEEL,
  FIGHTS,
  GROUP_RULES,
  PIECES,
  POTION,
  ROOMS,
  SENSES_RULES,
  SKILLS,
} from '../src/content';
import { worldBoxesOf } from '../src/world/pieces';
import { withFlasks } from './oil';
import {
  createDuel,
  createFight,
  type Duel,
  type DuelListener,
  roomOf,
  withClass,
} from '../src/duel';
import type { Placed } from '../src/audio/engine';
import { createFeel, SOUND_OF } from '../src/feel';
import { createMotion } from '../src/feel/motion';
import { SCREEN_UP } from '../src/render/camera';
import { createPlayerView } from '../src/render/view';
import { withoutBrains } from './rooms';

const NUMBERS = entry(FEEL, 'standard');
const NOISE = entry(SENSES_RULES, 'rules').noise;

/** The ids of the two in both rooms. */
const WARRIOR = 0;
const GOBLIN = 1;

const interact = (character: number): Command => ({ kind: 'interact', character });

function rig(name = 'duel', room = entry(ROOMS, name), numbers = NUMBERS, noise = NOISE) {
  const duel = createDuel({
    room,
    seed: 1,
    world: new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES)),
  });
  const played: (Placed & { name: SoundName })[] = [];
  const holds: number[] = [];
  const cleared = { pause: 0, player: 0 };
  let listener: DuelListener = {};
  let left: Duel['ending'] = null;
  const feel = createFeel({
    duel: {
      get sim() {
        return duel.sim;
      },
      get ending() {
        return left ?? duel.ending;
      },
      listen: (to) => {
        listener = to;
        duel.listen(to);
      },
    },
    listener: WARRIOR,
    feel: numbers,
    noise,
    pause: {
      hold: (seconds) => holds.push(seconds),
      clear: () => {
        cleared.pause += 1;
      },
    },
    player: {
      play: (sound, place) => played.push({ name: sound, ...place }),
      stopAll: () => {
        cleared.player += 1;
      },
    },
  });
  /** A tick in which these happened, with these noises, by id. */
  const pretend = (events: readonly SimEvent[], noises: readonly number[] = [20, 20]): void => {
    const characters = duel.sim.characters.map((character, id) => ({
      ...character,
      noise: noises[id] ?? 0,
    }));
    listener.ticked?.({ ...duel.sim, characters, events }, []);
  };
  const run = (ticks: number, commands: readonly Command[] = []): void => {
    duel.play(commands);
    for (let i = 0; i < ticks; i++) duel.tick();
  };
  /** Has the player escape, as the feel is told of it. */
  const escape = (): void => {
    left = { at: duel.sim.tick, winner: 'adventurers', escaped: true };
  };
  const offset = (part = 1) => feel.shake(part, { x: 0, z: 0 });
  const names = () => played.map((sound) => sound.name);
  return { duel, feel, played, holds, cleared, pretend, run, escape, offset, names };
}

function at(sim: Sim, id: number) {
  const character = sim.characters[id];
  if (!character) throw new Error(`There is no character ${String(id)}`);
  return { ...character.position };
}

/** The room of fire with the Warrior before a barrel, his torch lit already. */
function besideBarrel(): Room {
  const fire = entry(ROOMS, 'fire');
  const spawn = fire.spawns[0] ?? expect.fail();
  return {
    ...fire,
    lights: fire.lights.map((light, i) => (i === 0 ? { ...light, lit: true } : light)),
    spawns: [{ ...spawn, position: { x: -1, y: 0, z: 1 }, facing: 90 }],
  };
}

/** The same, where he stands in its flames once it burns. */
function inFlames(): Room {
  const room = besideBarrel();
  const spawn = room.spawns[0] ?? expect.fail();
  return { ...room, spawns: [{ ...spawn, position: { x: -1, y: 0, z: 1.2 } }] };
}

/** An event of each kind that lands on the goblin, by the Warrior. */
function eventsOf(sim: Sim): { readonly [K in SimEventKind]: SimEvent } {
  const who = { character: GOBLIN, at: at(sim, GOBLIN) };
  const blow = { ...who, by: WARRIOR, skill: 'cleave' };
  return {
    skillStarted: { kind: 'skillStarted', ...who, skill: 'goblin-stab' },
    committed: { kind: 'committed', ...who, skill: 'goblin-stab' },
    feinted: { kind: 'feinted', ...who, skill: 'goblin-stab' },
    burntThrough: { kind: 'burntThrough', door: 0, thing: 0, by: WARRIOR, at: at(sim, GOBLIN) },
    fellApart: { kind: 'fellApart', thing: 0, at: at(sim, GOBLIN) },
    scattered: { kind: 'scattered', ...who, thing: 0, noise: 20 },
    swapped: { kind: 'swapped', ...who, light: 0, stowed: true, quenched: true },
    threw: { kind: 'threw', ...who, item: 'oil-flask' },
    spilt: { kind: 'spilt', ...who, thing: 0, noise: 8 },
    hit: { kind: 'hit', ...blow, damage: 20, rear: false, ambush: false },
    blocked: { kind: 'blocked', ...blow, energy: 20 },
    parried: { kind: 'parried', ...blow },
    guardBroken: { kind: 'guardBroken', ...blow },
    dodged: { kind: 'dodged', ...who },
    staggered: { kind: 'staggered', ...who, by: WARRIOR, ticks: 15 },
    refused: { kind: 'refused', ...who, skill: 'goblin-stab', reason: 'energy' },
    noticed: { kind: 'noticed', character: GOBLIN, other: WARRIOR, stage: 'alerted' },
    died: { kind: 'died', ...who, by: WARRIOR },
    ended: { kind: 'ended', winner: 'adventurers' },
    afflicted: { kind: 'afflicted', ...who, by: WARRIOR, effect: 'bleeding' },
    relieved: { kind: 'relieved', ...who, effect: 'bleeding' },
    hurt: { kind: 'hurt', ...who, effect: 'bleeding', damage: 1 },
    interrupted: { kind: 'interrupted', ...who, by: WARRIOR, skill: 'bandage' },
    loosed: { kind: 'loosed', ...who, skill: 'goblin-shot', arrow: 0 },
    struck: { kind: 'struck', by: GOBLIN, arrow: 0, broke: false, at: who.at },
    sparked: { kind: 'sparked', ...who, light: 0 },
    took: { kind: 'took', ...who, item: 'arrow' },
    called: { kind: 'called', ...who },
    fled: { kind: 'fled', ...who },
    rallied: { kind: 'rallied', ...who },
    kindled: { kind: 'kindled', ...who, light: 0, noise: 4 },
    quenched: { kind: 'quenched', ...who, light: 0, noise: 4 },
    dropped: { kind: 'dropped', ...who, light: 0 },
    fell: { kind: 'fell', ...who },
    landed: { kind: 'landed', ...who, damage: 30, hard: true },
    opened: { kind: 'opened', ...who, door: 0, noise: 6 },
    shut: { kind: 'shut', ...who, door: 0, noise: 6 },
    cut: { kind: 'cut', ...who, door: 0, noise: 6 },
    burned: { kind: 'burned', ...who, door: 0, noise: 2 },
    bared: { kind: 'bared', ...who, web: 0, burned: false, noise: 6 },
    ignited: { kind: 'ignited', ...who, thing: 0, noise: 4 },
    putOut: { kind: 'putOut', ...who, thing: 0, noise: 4 },
    left: { kind: 'left', ...who },
    drank: { kind: 'drank', ...who, item: 'healing-potion', health: 40 },
    wielded: { kind: 'wielded', ...who, item: 'axe', inHand: true },
  };
}

describe('the table', () => {
  const kinds = [...schema.properties.events.required].sort();

  it('has a row for every kind of event, and every row its numbers in content', () => {
    expect(Object.keys(SOUND_OF).sort()).toEqual(kinds);
    expect(Object.keys(NUMBERS.events).sort()).toEqual(kinds);
    expect(Object.keys(eventsOf(rig().duel.sim)).sort()).toEqual(kinds);
  });

  it.each(['hit', 'blocked', 'parried', 'guardBroken', 'died'] as const)(
    'answers %s with its pause, its trauma, a sound, and a flash of one who was hurt',
    (kind) => {
      const { duel, feel, holds, pretend, offset, names } = rig('practice');
      // On every second tick the shake stands at a jolt, as far out as the trauma sends it.
      duel.tick();
      duel.tick();
      const numbers = NUMBERS.events[kind];

      pretend([eventsOf(duel.sim)[kind]]);

      expect(holds).toEqual([numbers.pause]);
      const { x, z } = offset();
      expect(Math.sqrt(x * x + z * z)).toBeCloseTo(
        NUMBERS.shake.maxOffset * numbers.trauma ** 2,
        9,
      );
      // White means hurt: a guard that held gives a spark instead.
      expect(feel.flashing(GOBLIN)).toBe(kind !== 'blocked' && kind !== 'parried');
      expect(feel.flashing(WARRIOR)).toBe(false);
      const sound = { hit: 'hit', blocked: 'block', parried: 'parry' } as const;
      expect(names()).toEqual([
        { ...sound, guardBroken: 'guardBreak', died: 'death' }[kind as 'hit'],
      ]);
    },
  );

  it.each([
    ['his own', WARRIOR, 30, true, true],
    // The shake would tell of a fall that he cannot see.
    ['another', GOBLIN, 30, false, true],
    // The dead lose nothing.
    ['one who is dead', WARRIOR, 0, true, false],
  ])('answers the hard landing of %s', (_, character, damage, shakes, flashes) => {
    const { duel, feel, holds, pretend, offset, names } = rig('practice');
    duel.tick();
    duel.tick();
    const { landed } = eventsOf(duel.sim);

    pretend([{ ...landed, character, damage, at: at(duel.sim, character) } as SimEvent]);

    const { x, z } = offset();
    expect(Math.sqrt(x * x + z * z)).toBeCloseTo(
      shakes ? NUMBERS.shake.maxOffset * NUMBERS.events.landed.trauma ** 2 : 0,
      9,
    );
    expect(feel.flashing(character)).toBe(flashes);
    expect(holds).toEqual([]);
    expect(names()).toEqual(['landing']);
  });

  it.each([
    ['a hard one', true, [0.1]],
    ['a shallow one not at all', false, []],
  ])('holds still for %s where content gives a landing a pause', (_, hard, held) => {
    const numbers = structuredClone(NUMBERS);
    numbers.events.landed.pause = 0.1;
    const { duel, holds, pretend } = rig('practice', entry(ROOMS, 'practice'), numbers);
    const { landed } = eventsOf(duel.sim);

    pretend([{ ...landed, hard, damage: hard ? 30 : 0 } as SimEvent]);

    expect(holds).toEqual(held);
  });

  it('answers a shallow landing with a footfall and nothing else', () => {
    const { duel, feel, holds, pretend, offset, names } = rig('practice');
    const { landed } = eventsOf(duel.sim);

    pretend([{ ...landed, damage: 0, hard: false } as SimEvent]);

    expect(names()).toEqual(['stepRun']);
    expect(holds).toEqual([]);
    expect(offset()).toEqual({ x: 0, z: 0 });
    expect(feel.flashing(GOBLIN)).toBe(false);
  });

  it('flashes for as long as content says', () => {
    const { duel, feel, pretend } = rig('practice');
    pretend([eventsOf(duel.sim).hit]);
    const lit = secondsToTicks(NUMBERS.events.hit.flash);

    for (let tick = 0; tick < lit; tick++) {
      expect(feel.flashing(GOBLIN), String(tick)).toBe(true);
      duel.tick();
    }
    expect(feel.flashing(GOBLIN)).toBe(false);
  });

  it.each([
    ['dodged', 'dodge'],
    ['feinted', 'feint'],
    ['skillStarted', 'callStab'],
  ] as const)('answers %s with a sound and nothing else', (kind, sound) => {
    const { duel, feel, holds, pretend, offset, names } = rig('practice');
    pretend([eventsOf(duel.sim)[kind]]);

    expect(names()).toEqual([sound]);
    expect(holds).toEqual([]);
    expect(offset()).toEqual({ x: 0, z: 0 });
    expect(feel.flashing(GOBLIN)).toBe(false);
  });

  it.each([
    ['head-wound', 'wound'],
    ['leg-wound', 'wound'],
    ['arm-wound', 'wound'],
    ['hold-ground', 'holdGround'],
    ['venom', 'venom'],
    ['blinded', 'grit'],
  ])('answers the start of %s with a sound of its own', (effect, sound) => {
    const { duel, holds, pretend, offset, names } = rig('practice');
    const { afflicted } = eventsOf(duel.sim);

    pretend([{ ...afflicted, effect } as SimEvent]);

    expect(names()).toEqual([sound]);
    expect(holds).toEqual([]);
    expect(offset()).toEqual({ x: 0, z: 0 });
  });

  // It is a gift, so it must not sound or look as a harm does: the draught is all that is heard.
  it.each(['swiftness', 'owls-eyes', 'stoneskin'])(
    'makes no sound and no flash of the start of %s',
    (effect) => {
      const { duel, feel, holds, pretend, offset, names } = rig('practice');
      const { afflicted } = eventsOf(duel.sim);

      pretend([{ ...afflicted, character: WARRIOR, by: WARRIOR, effect } as SimEvent]);

      expect(names()).toEqual([]);
      expect(holds).toEqual([]);
      expect(offset()).toEqual({ x: 0, z: 0 });
      expect(feel.flashing(WARRIOR)).toBe(false);
    },
  );

  it('gives the bandage a sound of its own as it begins, and no other skill of his', () => {
    const { sim } = rig().duel;
    const made = entry(CHARACTERS, 'warrior').skills.map((skill) =>
      SOUND_OF.skillStarted(
        { kind: 'skillStarted', character: 0, skill, at: { x: 0, y: 0, z: 0 } },
        sim,
        WARRIOR,
      ),
    );

    expect(made).toEqual(['windup', 'windup', 'windup', 'windup', 'windup', 'bandage']);
  });

  it('tells of no wound that he neither dealt, took nor could hear', () => {
    const { duel, pretend, names } = rig();
    const { afflicted } = eventsOf(duel.sim);
    const far = { x: -40, y: 0, z: 0 };

    pretend([{ ...afflicted, effect: 'head-wound', by: GOBLIN, at: far } as SimEvent], [0, 0]);

    expect(names()).toEqual([]);
  });

  // Commitment does not show: a sound for it would give it away (docs/design/combat.md).
  it.each([
    'committed',
    'staggered',
    'noticed',
    'ended',
    // A bleeding is no wound.
    'afflicted',
    // These have no sound.
    'relieved',
    'hurt',
    'interrupted',
    'took',
    'rallied',
    // The dodge that carried him over is heard already.
    'fell',
  ] as const)('makes no sound of %s', (kind) => {
    const { duel, pretend, names } = rig('practice');
    pretend([eventsOf(duel.sim)[kind]]);

    expect(names()).toEqual([]);
  });

  it('tells only the player of a refusal', () => {
    const { duel, pretend, names } = rig('practice');
    const { refused } = eventsOf(duel.sim);
    pretend([refused]);
    expect(names()).toEqual([]);

    pretend([{ ...refused, character: WARRIOR } as SimEvent]);

    expect(names()).toEqual(['refused']);
  });

  it('lets the player hear his own draught, and nobody hear another’s', () => {
    const { duel, pretend, names } = rig('practice');
    const { drank } = eventsOf(duel.sim);
    pretend([drank]);
    expect(names()).toEqual([]);

    pretend([{ ...drank, character: WARRIOR } as SimEvent]);

    expect(names()).toEqual(['drink']);
  });

  it('lets the player hear his own change of weapon as a find taken, and nobody another’s', () => {
    const { duel, pretend, names } = rig('practice');
    const { wielded } = eventsOf(duel.sim);
    pretend([wielded]);
    expect(names()).toEqual([]);

    pretend([{ ...wielded, character: WARRIOR } as SimEvent]);

    expect(names()).toEqual(['find']);
  });

  it('lets the player hear his torch put out as he puts it away, and taken as he takes it', () => {
    const { duel, pretend, names } = rig('practice');
    const { swapped } = eventsOf(duel.sim);
    pretend([swapped]);
    expect(names()).toEqual([]);

    pretend([{ ...swapped, character: WARRIOR } as SimEvent]);
    expect(names()).toEqual(['quench']);

    pretend([{ ...swapped, character: WARRIOR, stowed: false, quenched: false } as SimEvent]);

    expect(names()).toEqual(['quench', 'find']);
  });

  it('lets a thing that catches be heard, and then crackle while he sees it', () => {
    const { run, names } = rig('fire', besideBarrel());
    const heard = (name: string): number => names().filter((one) => one === name).length;

    // His hand is done with it after 1 s.
    run(secondsToTicks(1.1), [interact(WARRIOR)]);
    expect([heard('catchFire'), heard('crackle')]).toEqual([1, 0]);
    run(secondsToTicks(NUMBERS.burnable.crackle) * 4);
    expect(heard('crackle')).toBe(4);
    run(secondsToTicks(entry(BURNABLES, 'barrel').lasts));
    const all = heard('crackle');
    run(secondsToTicks(NUMBERS.burnable.crackle) * 4);
    // Burnt, it is silent.
    expect(heard('crackle')).toBe(all);
  });

  it('lets one that catches by the heat be heard to catch, once', () => {
    const room = besideBarrel();
    const first = room.burnables[1] ?? expect.fail();
    const near = { ...first, position: { ...first.position, x: first.position.x + 1.4 } };
    const { duel, run, names } = rig('fire', { ...room, burnables: [first, near] });
    const caught = (): number => names().filter((one) => one === 'catchFire').length;

    run(secondsToTicks(1.1), [interact(WARRIOR)]);
    expect(caught()).toBe(1);
    run(secondsToTicks(entry(BURNABLES, 'barrel').warms) + 2);

    expect(burnableOf(duel.sim, 1)?.stage).toBe('burning');
    expect(caught()).toBe(2);
  });

  // Its flame is in the middle of its box, where no line of a body's sight goes while it is shut.
  it('lets a door that burns crackle while the player sees its flame', () => {
    const { duel, run, names } = rig('doors');
    const heard = (name: string): number => names().filter((one) => one === name).length;

    run(1, [
      { kind: 'aim', character: WARRIOR, x: 0.1, z: -3 },
      { kind: 'guard', character: WARRIOR, up: true },
    ]);
    run(secondsToTicks(1.5), [interact(WARRIOR)]);
    expect(burnableOf(duel.sim, 0)?.stage).toBe('burning');
    const before = heard('crackle');
    run(secondsToTicks(NUMBERS.burnable.crackle) * 4);

    expect(heard('crackle') - before).toBe(4);

    // Three metres off and with his back to it he sees it no more.
    run(secondsToTicks(1), [
      { kind: 'guard', character: WARRIOR, up: false },
      { kind: 'aim', character: WARRIOR, x: 20, z: -3 },
      { kind: 'move', character: WARRIOR, x: 1, z: 0, pace: 'run' },
    ]);
    run(10, [{ kind: 'move', character: WARRIOR, x: 0, z: 0, pace: 'walk' }]);
    const behind = heard('crackle');
    run(secondsToTicks(NUMBERS.burnable.crackle) * 4);
    expect(heard('crackle')).toBe(behind);
  });

  it.each([
    ['says nothing of the guard key that sets a shut door alight', 'shut', 0],
    ['refuses the guard with a torch in hand where the key sets nothing alight', 'open', 1],
  ] as const)('%s', (_, door, refusals) => {
    const doors = entry(ROOMS, 'doors');
    const { run, names } = rig('doors', {
      ...doors,
      doorways: doors.doorways.map((doorway, i) => (i === 0 ? { ...doorway, door } : doorway)),
    });

    run(1, [
      { kind: 'aim', character: WARRIOR, x: 0.1, z: -3 },
      { kind: 'guard', character: WARRIOR, up: true },
    ]);

    expect(names().filter((name) => name === 'refused')).toHaveLength(refusals);
  });

  it('lets whoever burns crackle while the player sees him, and he himself', () => {
    const { duel, run, names } = rig('fire', inFlames());
    const heard = (name: string): number => names().filter((one) => one === name).length;

    // His hand is done with the barrel after 1 s, and he catches half a second later.
    run(secondsToTicks(1.7), [interact(WARRIOR)]);
    expect(effectsOf(duel.sim, WARRIOR).map(({ effect }) => effect)).toContain('burning');
    expect(heard('alight')).toBe(1);
    const before = heard('crackle');
    run(secondsToTicks(NUMBERS.burnable.crackle) * 4);

    // The barrel's own, and his.
    expect(heard('crackle') - before).toBe(8);
  });

  it('is a flame that is smothered when a dodge rolls the burning out, and nothing when it ends', () => {
    const { duel, pretend, names } = rig('practice');
    const { relieved, dodged } = eventsOf(duel.sim);
    const out = { ...relieved, effect: 'burning' } as SimEvent;
    pretend([out]);
    expect(names()).toEqual([]);
    // Another who dodges on that tick has nothing to do with it.
    pretend([{ ...dodged, character: WARRIOR } as SimEvent, out]);
    expect(names()).toEqual(['dodge']);

    pretend([dodged, out]);

    expect(names()).toEqual(['dodge', 'dodge', 'smother']);
  });

  it('lets nothing crackle on behind the end of a run that he has escaped from', () => {
    const { run, names, escape } = rig('fire', besideBarrel());
    run(secondsToTicks(1.1), [interact(WARRIOR)]);
    run(secondsToTicks(NUMBERS.burnable.crackle));
    const before = names().length;
    expect(names()).toContain('crackle');

    escape();
    run(secondsToTicks(NUMBERS.burnable.crackle) * 4);

    expect(names()).toHaveLength(before);
  });

  it('lets one that takes flight shriek', () => {
    const { duel, pretend, names } = rig('practice');
    pretend([eventsOf(duel.sim).fled]);
    expect(names()).toEqual(['shriek']);
  });

  // Its shout to its allies is heard by the event `called`.
  it('gives each blow of the skirmisher a call of its own', () => {
    const { sim } = rig().duel;
    const blows = entry(CHARACTERS, 'goblin-skirmisher').skills.filter(
      (id) => !entry(SKILLS, id).call,
    );
    const calls = blows.map((skill) =>
      SOUND_OF.skillStarted(
        { kind: 'skillStarted', character: 1, skill, at: { x: 0, y: 0, z: 0 } },
        sim,
        WARRIOR,
      ),
    );

    expect(calls).toEqual(['callStab', 'callLunge']);
  });
});

describe('what is heard of a treasure and of the way out', () => {
  const { seconds: leaving, noise: heard } = entry(COMBAT_RULES, 'rules').exit;

  it.each([
    ['the treasure that he takes', WARRIOR, 'treasure', ['treasure']],
    // Picking up is silent to the simulation, so another's hand tells him nothing.
    ['one that another takes', GOBLIN, 'treasure', []],
    ['the potion that he takes', WARRIOR, 'find', ['find']],
    ['one that another takes from the floor', GOBLIN, 'find', []],
    ['an arrow that he picks up', WARRIOR, 'arrow', []],
    ['a torch that he picks up', WARRIOR, 'torch', []],
  ] as const)('answers %s', (_, character, item, sounds) => {
    const { duel, feel, holds, pretend, offset, names } = rig('practice');
    const { took } = eventsOf(duel.sim);

    pretend([{ ...took, character, item, at: at(duel.sim, character) } as SimEvent]);

    expect(names()).toEqual(sounds);
    expect(holds).toEqual([]);
    expect(offset()).toEqual({ x: 0, z: 0 });
    expect(feel.flashing(character)).toBe(false);
  });

  /** One who leaves `far` metres from him, the noise of whose work is gone on this tick. */
  function gone(character: number, far: number) {
    const made = rig();
    const warrior = at(made.duel.sim, WARRIOR);
    const from = { x: warrior.x - far, y: 0, z: warrior.z };
    made.pretend([{ kind: 'left', character, at: from }], [0, 0]);
    return made.names();
  }

  it('answers his leaving with the grate', () => {
    expect(gone(WARRIOR, 0)).toEqual(['grate']);
  });

  it('hears another leave no further than the work at a way out carries', () => {
    expect(gone(GOBLIN, heard - 0.1)).toEqual(['grate']);
    expect(gone(GOBLIN, heard + 0.1)).toEqual([]);
  });

  // The whole way in a run: the press, the work and its end.
  const room = withoutBrains(entry(ROOMS, 'duel'));
  const [{ position } = expect.fail()] = room.spawns;
  /** A metre ahead of the Warrior, who faces −x. */
  const ahead = { x: position.x - 1, y: 0, z: position.z };

  it.each([
    [
      'treasure',
      { treasures: [{ position: ahead, worth: 100 }] },
      entry(COMBAT_RULES, 'rules').hand.pickUp,
    ],
    [
      'find',
      { finds: [{ item: POTION, position: ahead, heldBy: null }] },
      entry(COMBAT_RULES, 'rules').hand.pickUp,
    ],
    [
      'grate',
      {
        exits: [
          {
            centre: { ...ahead, y: 1 },
            size: { x: 0.2, y: 2, z: 1 },
            side: entry(CHARACTERS, 'warrior').side,
          },
        ],
      },
      leaving,
    ],
  ])('sounds the %s once, as his work is done and not before', (sound, holds, seconds) => {
    const { run, names } = rig('duel', { ...room, ...holds });
    const ticks = secondsToTicks(seconds);

    run(ticks, [
      { kind: 'aim', character: WARRIOR, x: ahead.x, z: ahead.z },
      { kind: 'interact', character: WARRIOR },
    ]);
    expect(names()).toEqual([]);
    run(1);
    expect(names()).toEqual([sound]);
    run(120);
    expect(names()).toEqual([sound]);
  });
});

describe('what is heard of a flint', () => {
  const room = roomOf(entry(FIGHTS, 'skirmisher-and-archer'));
  const heard = entry(COMBAT_RULES, 'rules').torch.flint.noise;
  /** A strike by this one, as he stands where the goblin does. */
  const strike = (sim: Sim, character: number): SimEvent => ({
    kind: 'sparked',
    character,
    light: 0,
    at: at(sim, GOBLIN),
  });

  it('is a strike of his own, and one that another makes within its noise', () => {
    const { duel, pretend, names } = rig('duel', withoutBrains(room));

    pretend([strike(duel.sim, WARRIOR)], [heard, 0]);
    pretend([strike(duel.sim, GOBLIN)], [0, 0]);
    expect(names()).toEqual(['flint']);

    pretend([strike(duel.sim, GOBLIN)], [0, 100]);
    expect(names()).toEqual(['flint', 'flint']);
  });
});

describe('what is heard of a bow and its arrows', () => {
  const room = roomOf(entry(FIGHTS, 'skirmisher-and-archer'));
  const ARCHER = 2;
  /** An event of the goblin's shot, as the archer's. `from` is where it happens. */
  const shot = (kind: 'skillStarted' | 'loosed', from: Point): SimEvent =>
    kind === 'loosed'
      ? { kind, character: ARCHER, skill: 'goblin-shot', arrow: 0, at: from }
      : { kind, character: ARCHER, skill: 'goblin-shot', at: from };
  const struck = (from: Point, by = ARCHER): SimEvent => ({
    kind: 'struck',
    by,
    arrow: 0,
    broke: false,
    at: from,
  });

  /**
   * The archer stands `dx`, `dz` from the Warrior, who faces −x, and the fight runs long enough for
   * the senses to know whether he sees it.
   */
  function facing(dx: number, dz: number) {
    const spawns = room.spawns.map((spawn, id) =>
      id === ARCHER ? { ...spawn, position: { x: 7 + dx, y: 0, z: dz } } : spawn,
    );
    const made = rig('duel', withoutBrains({ ...room, spawns }));
    made.run(2);
    const from = at(made.duel.sim, ARCHER);
    return { ...made, from, seen: () => awareness(made.duel.sim, WARRIOR, ARCHER).seen };
  }
  // In front of him in the open, and behind his back, far off.
  const inSight = () => facing(-5, 1);
  const behind = () => facing(1.4, 5.5);

  it.each([
    ['skillStarted', 'bowDraw'],
    ['loosed', 'bowLoose'],
  ] as const)('is the %s of an archer whom he sees: %s', (kind, sound) => {
    const { from, pretend, names, seen, holds } = inSight();
    expect(seen()).toBe(true);

    // It makes no noise: an archer who stands and shoots is not heard by his noise.
    pretend([shot(kind, from)], [0, 0, 0]);

    expect(names()).toEqual([sound]);
    expect(holds).toEqual([]);
  });

  it.each(['skillStarted', 'loosed'] as const)(
    'is nothing of the %s of one whom he neither sees nor could hear',
    (kind) => {
      const { from, pretend, names, seen } = behind();
      expect(seen()).toBe(false);

      pretend([shot(kind, from)], [0, 0, 0]);

      expect(names()).toEqual([]);
    },
  );

  it('goes by the noise rule for one whom he does not see but who is loud', () => {
    const { from, pretend, names } = behind();

    pretend([shot('loosed', from)], [0, 0, NOISE.fighting]);

    expect(names()).toEqual(['bowLoose']);
  });

  it('is an arrow in stone where he sees the place, and nothing where he does not', () => {
    const { duel, from, pretend, names } = inSight();
    const warrior = at(duel.sim, WARRIOR);

    pretend([struck({ x: from.x, y: 1, z: from.z })]);
    expect(names()).toEqual(['arrowStone']);
    // Behind his back, beyond what is near.
    pretend([struck({ x: warrior.x + 1.8, y: 1, z: warrior.z + 6 })]);
    expect(names()).toEqual(['arrowStone']);
    // His own would be heard anywhere.
    pretend([struck({ x: warrior.x + 1.8, y: 1, z: warrior.z + 6 }, WARRIOR)]);
    expect(names()).toEqual(['arrowStone', 'arrowStone']);
  });

  /** A blow of the shot, or of a skill, on the Warrior. */
  const blow = (sim: Sim, kind: 'hit' | 'blocked' | 'parried' | 'guardBroken', skill: string) => {
    const base = { character: WARRIOR, by: ARCHER, skill, at: at(sim, WARRIOR) };
    if (kind === 'hit') return { kind, ...base, damage: 12, rear: false, ambush: false } as const;
    if (kind === 'blocked') return { kind, ...base, energy: 8 } as const;
    return { kind, ...base } as const;
  };

  it.each([
    ['hit', 'arrowBody', 'hit'],
    ['blocked', 'arrowShield', 'block'],
    ['parried', 'arrowShield', 'parry'],
    // A guard that breaks is the greater news, whatever broke it.
    ['guardBroken', 'guardBreak', 'guardBreak'],
  ] as const)('answers a %s by an arrow with one sound, %s', (kind, ofArrow, ofSkill) => {
    const arrow = inSight();
    arrow.pretend([blow(arrow.duel.sim, kind, 'goblin-shot')]);
    expect(arrow.names()).toEqual([ofArrow]);

    const skill = inSight();
    skill.pretend([blow(skill.duel.sim, kind, 'goblin-stab')]);
    expect(skill.names()).toEqual([ofSkill]);
  });

  // The whole way in one fight: the draw, the loosing and the stone, each once.
  it('is heard of one shot from the draw to the stone', () => {
    // At the near face of a pier, within the 6 m that the Warrior sees in the dark.
    const { run, played, names } = facing(-4, -1.5);
    played.length = 0;

    run(130, [
      { kind: 'aim', character: ARCHER, x: 1, z: -1.5 },
      { kind: 'use', character: ARCHER, skill: 'goblin-shot' },
    ]);

    expect(names()).toEqual(['bowDraw', 'bowLoose', 'arrowStone']);
  });
});

describe('what the Warrior hears', () => {
  /** The goblin's call from a place, with the noise it makes. */
  function call(dx: number, dz: number, noise = NOISE.fighting) {
    const { duel, played, pretend } = rig();
    const warrior = at(duel.sim, WARRIOR);
    const event = {
      kind: 'skillStarted',
      character: GOBLIN,
      skill: 'goblin-stab',
      at: { x: warrior.x + dx, y: 0, z: warrior.z + dz },
    } as const;
    pretend([event], [0, noise]);
    return played[0];
  }

  it('is nothing beyond the reach of the noise, by the hearing of the Warrior', () => {
    expect(call(-19.9, 0)).toBeDefined();
    expect(call(-20.1, 0)).toBeUndefined();
    expect(call(-5, 0, 4)).toBeUndefined();
    expect(call(-3, 0, 4)).toBeDefined();
    expect(call(-1, 0, 0)).toBeUndefined();
  });

  it('is fainter from farther away', () => {
    const near = call(-2, 0)?.gain ?? 0;
    const middle = call(-6, 0)?.gain ?? 0;
    const far = call(-12, 0)?.gain ?? 0;

    expect(near).toBe(1);
    expect(middle).toBeCloseTo(NUMBERS.sound.fullWithin / 6, 9);
    expect(far).toBeCloseTo(NUMBERS.sound.fullWithin / 12, 9);
  });

  it('leans to the side of the screen that it comes from', () => {
    // The right of the screen is towards +x and −z, and up is towards −x and −z.
    expect(call(3, -3)?.pan).toBeGreaterThan(0.2);
    expect(call(-3, 3)?.pan).toBeLessThan(-0.2);
    expect(call(3 * SCREEN_UP.x, 3 * SCREEN_UP.z)?.pan).toBeCloseTo(0, 9);
    expect(call(14, -10)?.pan).toBeCloseTo(NUMBERS.sound.panMost, 9);
  });

  it('includes what is done to him and by him, whatever the noise says', () => {
    const { duel, pretend, names } = rig();
    const { parried } = eventsOf(duel.sim);

    pretend([{ ...parried, at: { x: -40, y: 0, z: 0 } } as SimEvent], [0, 0]);

    expect(names()).toEqual(['parry']);
  });
});

describe('footsteps', () => {
  // The goblin would come for him, and be heard.
  const still = () => rig('duel', withoutBrains(entry(ROOMS, 'duel')));
  const walk = (character: number, pace: 'sneak' | 'walk' | 'run'): Command => ({
    kind: 'move',
    character,
    x: -1,
    z: 0,
    pace,
  });

  it.each([
    ['sneak', 'stepSneak', 1.5],
    ['walk', 'stepWalk', 3],
  ] as const)('are heard at each stride of a %s', (pace, sound, speed) => {
    const { run, names } = still();

    run(180, [walk(WARRIOR, pace)]);

    const strides = (3 * speed) / NUMBERS.sound.stride[pace];
    expect(names().every((name) => name === sound)).toBe(true);
    expect(names().length).toBeGreaterThanOrEqual(Math.floor(strides));
    expect(names().length).toBeLessThanOrEqual(Math.ceil(strides + 0.5));
  });

  it('are those of a run along a wall, which slows him and hushes nothing', () => {
    const { duel, run, played, names } = still();
    const [warrior] = duel.sim.characters;
    if (!warrior) throw new Error('No Warrior');
    // Slantwise at the far wall, the way he faces.
    const aim: Command = { kind: 'aim', character: WARRIOR, x: -600, z: -800 };
    run(120, [aim, { ...walk(WARRIOR, 'run'), x: -0.6, z: -0.8 } as Command]);
    played.length = 0;
    const from = { ...warrior.position };

    run(60);

    expect(warrior.position.z).toBeCloseTo(from.z, 9);
    expect(from.x - warrior.position.x).toBeCloseTo(0.6 * 5.4, 6);
    expect(warrior.noise).toBe(NOISE.running);
    expect(new Set(names())).toEqual(new Set(['stepRun']));
  });

  it('are those of a run when he runs', () => {
    const { run, names } = still();

    run(90, [walk(WARRIOR, 'run')]);

    expect(names()).toContain('stepRun');
    expect(names()).not.toContain('stepWalk');
  });

  it('are none while he stands', () => {
    const { run, names } = still();

    run(300);

    expect(names()).toEqual([]);
  });

  // They start 11.5 m apart: a walk carries 6 m, a run 12.
  it('of the goblin are heard only as far as its pace carries', () => {
    const east = (pace: 'walk' | 'run'): Command[] => [
      { kind: 'move', character: GOBLIN, x: 1, z: 0, pace },
      { kind: 'aim', character: GOBLIN, x: 9, z: -3.5 },
    ];
    const walking = still();
    walking.run(60, east('walk'));
    expect(walking.names()).toEqual([]);

    const running = still();
    running.run(60, east('run'));
    expect(running.names()).toContain('stepRun');
    expect(running.played[0]?.gain).toBeLessThan(0.5);
  });
});

// The Rogue's `tread` quiets his steps, so their noise is not the pace's own number.
describe('the footsteps of one who treads softly', () => {
  const room = withoutBrains(withClass(entry(ROOMS, 'duel'), CLASSES.rogue));

  it.each([
    ['sneak', 'stepSneak', NOISE.sneaking],
    ['walk', 'stepWalk', NOISE.walking],
    ['run', 'stepRun', NOISE.running],
  ] as const)('sound of a %s, and carry as his tread has it', (pace, sound, reach) => {
    const sim = createFight(room, 1, new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES)));
    const motion = createMotion(NUMBERS.sound.stride, NOISE, {});
    const heard = new Set<string>();
    motion.reset(sim);

    // He faces −x, so that way he can run.
    for (let tick = 0; tick < 60; tick++) {
      step(sim, tick === 0 ? [{ kind: 'move', character: WARRIOR, x: -1, z: 0, pace }] : []);
      motion.read(sim, (name, _, carries) => heard.add(`${name} ${String(carries)}`));
    }

    const { tread } = entry(CHARACTERS, 'rogue');
    expect([...heard]).toEqual([`${sound} ${String(reach * tread)}`]);
  });
});

// What the simulation keeps quiet the player hears softly, for it is his own.
describe('the skills of the Rogue', () => {
  /** The practice room with him for the Warrior, and the dummy close before him, its back to him. */
  const practice = withClass(entry(ROOMS, 'practice'), CLASSES.rogue);
  const room = withoutBrains({
    ...practice,
    spawns: practice.spawns.map((spawn, id) =>
      id === GOBLIN ? { ...spawn, position: { x: -0.2, y: 0, z: 0 }, facing: 180 } : spawn,
    ),
  });

  it.each([
    ['stab', ['hit', 'swing', 'windup']],
    // It kills one who has not noticed him.
    ['backstab', ['hushedDeath', 'hushedHit', 'hushedReady', 'hushedSwing']],
    ['poisoned-blade', ['hit', 'swing', 'venom', 'windup']],
    // Sand hurts nobody: a hiss and the grit in its eyes, and no thud.
    ['throw-sand', ['grit', 'sand', 'windup']],
  ])('sound of %s as they are', (skill, sounds) => {
    const { run, names } = rig('practice', room);

    // A tick to see it, for a Backstab is aimed at someone.
    run(1);
    run(40, [{ kind: 'use', character: WARRIOR, skill }]);

    expect([...names()].sort()).toEqual(sounds);
  });

  // The simulation has one who lives through a quiet blow cry out.
  it('sounds a Backstab loud on one who lives through it', () => {
    const { duel, pretend, names } = rig('practice', room);
    const { hit } = eventsOf(duel.sim);

    pretend([{ ...hit, skill: 'backstab' } as SimEvent]);

    expect(names()).toEqual(['hit']);
  });

  it.each([
    ['stab', 'swing', NOISE.fighting],
    ['backstab', 'hushedSwing', 0],
    ['throw-sand', 'sand', 0],
  ] as const)('carry the stroke of %s as far as the simulation does', (skill, sound, reach) => {
    const sim = createFight(room, 1, new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES)));
    const motion = createMotion(NUMBERS.sound.stride, NOISE, {
      backstab: 'hushedSwing',
      'throw-sand': 'sand',
    });
    const heard: string[] = [];
    motion.reset(sim);

    // A tick to see the other, for a Backstab is aimed at someone.
    for (let tick = 0; tick < 40; tick++) {
      step(sim, tick === 1 ? [{ kind: 'use', character: WARRIOR, skill }] : []);
      motion.read(sim, (name, _, carries) => heard.push(`${name} ${String(carries)}`));
    }

    expect(heard).toEqual([`${sound} ${String(reach)}`]);
  });
});

describe('the skills of the Hunter', () => {
  /** The practice room with him for the Warrior, and the dummy before him, its back to him. */
  const practice = withClass(entry(ROOMS, 'practice'), CLASSES.hunter);
  const withDummyAt = (x: number) =>
    withoutBrains({
      ...practice,
      spawns: practice.spawns.map((spawn, id) =>
        id === GOBLIN ? { ...spawn, position: { x, y: 0, z: 0 }, facing: 180 } : spawn,
      ),
    });
  const near = withDummyAt(-0.2);
  const far = withDummyAt(-3);
  /** A tick to aim at it and see it, and then the skill, for as long as it may take. */
  const useOnIt = (run: ReturnType<typeof rig>['run'], skill: string): void => {
    run(1, [{ kind: 'aim', character: WARRIOR, x: -3, z: 0 }]);
    run(140, [{ kind: 'use', character: WARRIOR, skill }]);
  };

  // None of them is a stroke that cuts the air: no swing. The Aimed Shot takes the dummy unawares and
  // fells it.
  it.each([
    ['quick-shot', ['arrowBody', 'bowDraw', 'bowLoose', 'wound']],
    ['aimed-shot', ['arrowBody', 'bowDraw', 'bowLoose', 'hushedDeath']],
    [
      'crippling-bolt',
      ['arrowBody', 'crossbowLoose', 'crossbowNock', 'crossbowReload', 'windup', 'wound'],
    ],
  ])('sound of %s as a shot from afar', (skill, sounds) => {
    const { run, names } = rig('practice', far);

    useOnIt(run, skill);

    expect([...names()].sort()).toEqual(sounds);
  });

  it.each([
    ['kick', ['hit', 'kick', 'windup']],
    ['knife', ['hit', 'knifeStroke', 'windup']],
  ])('sound of %s as a blow', (skill, sounds) => {
    const { run, names } = rig('practice', near);

    useOnIt(run, skill);

    expect([...names()].sort()).toEqual(sounds);
  });

  // His bow is quiet by the rules: a bow all the same, and softer than the goblin's.
  it.each(['skillStarted', 'loosed'] as const)('draw and loose softly: %s', (kind) => {
    const { duel, pretend, played } = rig('practice', far);
    const from = at(duel.sim, WARRIOR);
    const event = (skill: string): SimEvent =>
      kind === 'loosed'
        ? { kind, character: WARRIOR, skill, arrow: 0, at: from }
        : { kind, character: WARRIOR, skill, at: from };

    pretend([event('goblin-shot'), event('quick-shot')]);

    expect(played.map(({ name }) => name)).toEqual(
      Array(2).fill(kind === 'loosed' ? 'bowLoose' : 'bowDraw'),
    );
    const [loud, soft] = played.map(({ gain }) => gain);
    expect(soft).toBeCloseTo((loud ?? 0) * NUMBERS.sound.quietDraw, 9);
    expect(NUMBERS.sound.quietDraw).toBeLessThan(1);
  });

  // He is not there: the flash and the sound tell him, and nothing jolts him.
  it.each([
    ['quick-shot', 0],
    ['crippling-bolt', 0],
    ['kick', 1],
    ['knife', 1],
  ])('holds and shakes for %s only if it is a blow of the hand', (skill, times) => {
    const { duel, holds, pretend, offset, feel } = rig('practice', far);
    const { hit } = eventsOf(duel.sim);

    pretend([{ ...hit, skill } as SimEvent]);

    expect(holds).toHaveLength(times);
    expect(Math.abs(offset().x) + Math.abs(offset().z) > 0).toBe(times > 0);
    expect(feel.flashing(GOBLIN)).toBe(true);
  });

  it('holds nothing as his arrow fells one far off', () => {
    const { duel, holds, pretend, offset } = rig('practice', far);
    const { hit, died } = eventsOf(duel.sim);

    pretend([{ ...hit, skill: 'aimed-shot' } as SimEvent, died]);

    expect(holds).toEqual([]);
    expect(offset()).toEqual({ x: 0, z: 0 });
  });

  // The skill of an interruption is that of the one interrupted.
  it('holds for a kick that interrupts an archer', () => {
    const { duel, holds, pretend } = rig('practice', far);
    const { hit, interrupted } = eventsOf(duel.sim);

    pretend([
      { ...hit, skill: 'kick' } as SimEvent,
      { ...interrupted, skill: 'goblin-shot' } as SimEvent,
    ]);

    expect(holds).toHaveLength(1);
  });

  it('holds and shakes for an arrow that meets him, as ever', () => {
    const { duel, holds, pretend } = rig('practice', far);
    const { hit } = eventsOf(duel.sim);

    pretend([{ ...hit, character: WARRIOR, by: GOBLIN, skill: 'goblin-shot' } as SimEvent]);

    expect(holds).toEqual([NUMBERS.events.hit.pause]);
  });

  it('reload the crossbow once in its recovery, in silence for the others', () => {
    const sim = createFight(far, 1, new FakeWorld(worldBoxesOf(far, PIECES, BURNABLES)));
    const reload = [
      { after: 0, sound: 'crossbowReload' },
      { after: 1.2, sound: 'crossbowNock' },
    ] as const;
    const motion = createMotion(NUMBERS.sound.stride, NOISE, {}, { 'crippling-bolt': reload });
    const heard: string[] = [];
    const ticks: number[] = [];
    motion.reset(sim);

    for (let tick = 0; tick < 140; tick++) {
      const commands: Command[] =
        tick === 1 ? [{ kind: 'use', character: WARRIOR, skill: 'crippling-bolt' }] : [];
      step(sim, commands);
      motion.read(sim, (name, _, carries) => {
        heard.push(`${name} ${String(carries)}`);
        ticks.push(sim.tick);
      });
    }

    expect(heard).toEqual(['crossbowReload 0', 'crossbowNock 0']);
    // The bolt is laid in 1.2 s after the recovery began.
    expect((ticks[1] ?? 0) - (ticks[0] ?? 0)).toBe(secondsToTicks(1.2));
  });
});

describe('a number that is changed while a fight runs', () => {
  const still = withoutBrains(entry(ROOMS, 'duel'));
  const east: Command[] = [
    { kind: 'move', character: GOBLIN, x: 1, z: 0, pace: 'walk' },
    { kind: 'aim', character: GOBLIN, x: 9, z: -3.5 },
  ];

  // The noise is a rule of the senses, which the fight holds its own copy of.
  it('waits for the next fight when it is the reach of a noise', () => {
    const noise = { ...NOISE };
    const { duel, run, names } = rig('duel', still, NUMBERS, noise);

    noise.walking = 100;
    run(60, east);
    expect(names()).toEqual([]);

    duel.restart();
    run(60, east);
    expect(names()).toContain('stepWalk');
  });

  it('applies at once when it is a stride', () => {
    const numbers = structuredClone(NUMBERS);
    const { run, names } = rig('duel', still, numbers);
    const walk: Command = { kind: 'move', character: WARRIOR, x: -1, z: 0, pace: 'walk' };
    run(60, [walk]);
    const before = names().length;

    numbers.sound.stride.walk = 0.2;
    run(60);

    expect(names().length - before).toBeGreaterThan(3 * before);
  });
});

describe('a fight', () => {
  const cleave: Command = { kind: 'use', character: WARRIOR, skill: 'cleave' };

  it('sounds each swing once, at its first active tick', () => {
    const { run, names } = rig('practice');

    run(23, [cleave]);
    expect(names().filter((name) => name === 'swing')).toEqual([]);
    run(2);
    expect(names().filter((name) => name === 'swing')).toEqual(['swing']);
    run(40);
    expect(names().filter((name) => name === 'swing')).toEqual(['swing']);
  });

  it('sounds a Whirlwind once, as it begins to turn, in the place of a swing', () => {
    const { run, names } = rig('practice', withoutBrains(entry(ROOMS, 'practice')));
    const heard = () => names().filter((name) => name === 'swing' || name === 'whirlwind');

    // Its windup is 0.5 s.
    run(30, [{ kind: 'use', character: WARRIOR, skill: 'whirlwind' }]);
    expect(heard()).toEqual([]);
    run(2);
    expect(heard()).toEqual(['whirlwind']);
    run(150);
    expect(heard()).toEqual(['whirlwind']);
  });

  it('sounds Hold Ground as it takes hold', () => {
    const { run, names } = rig('duel', withoutBrains(entry(ROOMS, 'duel')));

    run(12, [{ kind: 'use', character: WARRIOR, skill: 'hold-ground' }]);
    expect(names()).toEqual(['windup']);
    run(3);

    expect(names()).toEqual(['windup', 'holdGround']);
  });

  it('sounds no swing for a dodge', () => {
    const { run, names } = rig('duel', withoutBrains(entry(ROOMS, 'duel')));

    run(30, [{ kind: 'dodge', character: WARRIOR }]);

    expect(names()).toContain('dodge');
    expect(names()).not.toContain('swing');
  });

  it('is heard from the call to the blow', () => {
    const { duel, run, names, holds } = rig('practice');

    run(360);

    const heard = names();
    expect(heard.indexOf('callStab')).toBeGreaterThanOrEqual(0);
    expect(heard.indexOf('hit')).toBeGreaterThan(heard.indexOf('callStab'));
    expect(heard).toContain('callLunge');
    expect(holds).toContain(NUMBERS.events.hit.pause);
    expect(duel.sim.tick).toBe(360);
  });

  it('gives the same sounds, flashes and shake from run to run', () => {
    const record = () => {
      const { run, names, offset, feel } = rig('practice');
      const seen: unknown[] = [];
      for (let tick = 0; tick < 300; tick++) {
        run(1, tick === 0 ? [cleave] : []);
        seen.push([offset(), offset(0.5), feel.flashing(GOBLIN), feel.flashing(WARRIOR)]);
      }
      return { seen, names: names() };
    };
    const first = record();

    expect(record()).toEqual(first);
    expect(first.seen).toContainEqual([expect.anything(), expect.anything(), true, false]);
  });

  it('is forgotten by a restart', () => {
    const { duel, feel, cleared, pretend, offset, run } = rig('practice');
    run(1);
    pretend([eventsOf(duel.sim).died]);
    expect(feel.sounds()).toEqual(['death']);

    duel.restart();

    expect(feel.sounds()).toEqual([]);
    expect(feel.flashing(GOBLIN)).toBe(false);
    expect(offset()).toEqual({ x: 0, z: 0 });
    expect(cleared).toEqual({ pause: 1, player: 1 });
  });

  it('leaves nothing on of what was felt while a saved run was run again', () => {
    const { duel, feel, cleared, pretend, offset, run } = rig('practice');
    run(1);
    const { hit, died } = eventsOf(duel.sim);
    pretend([hit, died]);
    expect(feel.sounds()).not.toEqual([]);
    expect(feel.flashing(GOBLIN)).toBe(true);
    expect(offset()).not.toEqual({ x: 0, z: 0 });

    duel.takenUp();

    expect(feel.sounds()).toEqual([]);
    expect(feel.flashing(GOBLIN)).toBe(false);
    expect(offset()).toEqual({ x: 0, z: 0 });
    expect(cleared).toEqual({ pause: 1, player: 1 });
  });

  // The limited view hides an enemy that is not noticed: no sound may tell of it either.
  it('sounds nothing of a goblin that he neither sees nor hears', async () => {
    const met = { sounds: 0, unnoticed: 0, deaths: 0, soundsAfterADeath: 0 };
    const doing = fc.record({
      ticks: fc.integer({ min: 5, max: 50 }),
      x: fc.integer({ min: -9, max: 9 }),
      z: fc.integer({ min: -7, max: 7 }),
      pace: fc.constantFrom('sneak', 'walk', 'run'),
      act: fc.constantFrom('none', 'none', 'goblin-stab', 'goblin-lunge', 'dodge'),
    });

    await fc.assert(
      fc.property(fc.array(doing, { minLength: 4, maxLength: 12 }), (all) => {
        const { duel, played, run } = rig('duel', withoutBrains(entry(ROOMS, 'duel')));
        const view = createPlayerView(duel, WARRIOR, NUMBERS.view);
        const character = GOBLIN;
        const tick = (): void => {
          const before = played.length;
          run(1);
          const sounds = played.length - before;
          const { seen, heard } = awareness(duel.sim, WARRIOR, GOBLIN);
          met.sounds += sounds;
          if (duel.diedAt(WARRIOR) !== null) met.soundsAfterADeath += sounds;
          else if (!seen && !heard) met.unnoticed += 1;
          // What is heard is shown, as a body or as a ring.
          const shown = view.live(GOBLIN) || heard;
          if (sounds > 0 && !shown) expect({ tick: duel.sim.tick, sounds }).toBe('shown');
        };
        for (const { ticks, x, z, pace, act } of all) {
          const from = at(duel.sim, GOBLIN);
          duel.play([
            { kind: 'move', character, x: x - from.x, z: z - from.z, pace },
            { kind: 'aim', character, x, z },
          ]);
          if (act === 'dodge') duel.play([{ kind: 'dodge', character }]);
          else if (act !== 'none') duel.play([{ kind: 'use', character, skill: act }]);
          for (let i = 0; i < ticks; i++) tick();
        }
        // Then it kills him, and runs about.
        for (let i = 0; i < 1500 && duel.diedAt(WARRIOR) === null; i++) {
          const from = at(duel.sim, GOBLIN);
          const { x, z } = at(duel.sim, WARRIOR);
          const far = Math.hypot(x - from.x, z - from.z) > 1.3 ? 1 : 0;
          duel.play([
            { kind: 'move', character, x: far * (x - from.x), z: far * (z - from.z), pace: 'run' },
            { kind: 'aim', character, x, z },
          ]);
          if (far === 0) duel.play([{ kind: 'use', character, skill: 'goblin-stab' }]);
          tick();
        }
        if (duel.diedAt(WARRIOR) === null) return;
        met.deaths += 1;
        duel.play([{ kind: 'move', character, x: -1, z: 0.2, pace: 'run' }]);
        for (let i = 0; i < 90; i++) tick();
      }),
      { seed: 412, numRuns: 60 },
    );

    expect(met.sounds).toBeGreaterThan(100);
    expect(met.unnoticed).toBeGreaterThan(1000);
    expect(met.deaths).toBeGreaterThan(30);
    expect(met.soundsAfterADeath).toBeGreaterThan(100);
  });
});

/** Puts other lights into a fight, as a tick of the simulation would leave them. */
function putLights(sim: Sim, lights: readonly unknown[]): void {
  (sim.lights as unknown[]).splice(0, lights.length, ...lights);
}

describe('what is heard of a torch and a fire', () => {
  const room = withoutBrains(entry(ROOMS, 'catacomb'));
  const RULES = entry(COMBAT_RULES, 'rules').torch;
  /** The place of the Warrior's torch among the lights of the run. */
  const TORCH = 0;

  /** The catacomb, and a way to say that something happens `far` metres behind the Warrior. */
  function there() {
    const made = rig('duel', room);
    made.run(1);
    const warrior = at(made.duel.sim, WARRIOR);
    const event = (
      kind: 'kindled' | 'quenched',
      far: number,
      noise: number,
      character = GOBLIN,
    ): SimEvent => ({
      kind,
      character,
      light: TORCH,
      noise,
      at: { x: warrior.x + far, y: 0, z: warrior.z },
    });
    /** Whether he hears it, with no noise on the goblin's part to go by. */
    const hears = (sound: SoundName, of: SimEvent): boolean => {
      made.played.length = 0;
      made.pretend([of], [0, 0]);
      expect(made.names().every((name) => name === sound)).toBe(true);
      return made.played.length === 1;
    };
    return { ...made, warrior, event, hears };
  }

  // Not by the source of the light nor by the rules: a skill may put it out without a sound.
  it.each([
    ['quenched', 'quench'],
    ['kindled', 'kindle'],
  ] as const)('is the %s of a light as far as the event says', (kind, sound) => {
    const { event, hears } = there();

    expect(hears(sound, event(kind, 6.9, 7))).toBe(true);
    expect(hears(sound, event(kind, 7.1, 7))).toBe(false);
  });

  it('is the quenching of a thing that is put out, as far as the event says', () => {
    const { warrior, hears } = there();
    const putOut = (far: number, noise: number, character = GOBLIN): SimEvent => ({
      kind: 'putOut',
      character,
      thing: 0,
      noise,
      at: { x: warrior.x + far, y: 0, z: warrior.z },
    });

    expect(hears('quench', putOut(6.9, 7))).toBe(true);
    expect(hears('quench', putOut(7.1, 7))).toBe(false);
    expect(hears('quench', putOut(0.1, 0))).toBe(false);
    expect(hears('quench', putOut(0, 0, WARRIOR))).toBe(true);
  });

  it('is nothing of a flame that another puts out without a sound, however near', () => {
    const { event, hears } = there();

    expect(hears('quench', event('quenched', 0.1, 0))).toBe(false);
  });

  it('is his own such flame', () => {
    const { event, hears } = there();

    expect(hears('quench', event('quenched', 0, 0, WARRIOR))).toBe(true);
  });

  it('is his torch falling as he lets it go, once', () => {
    const { run, names } = there();

    run(60, [{ kind: 'drop', character: WARRIOR }]);

    expect(names()).toEqual(['torchFall']);
  });

  it('is nothing of a throw until the torch lands, and then its fall, however far', () => {
    const { duel, run, names, warrior } = there();
    // Farther than its landing is heard: he hears it because he threw it.
    const aim: Command = { kind: 'aim', character: WARRIOR, x: warrior.x - 9.5, z: warrior.z };

    run(1, [aim, { kind: 'throw', character: WARRIOR }]);
    const ticks = Math.round(RULES.throw.seconds * 60);
    run(ticks - 1);
    expect(names()).toEqual([]);
    run(1);
    expect(names()).toEqual(['torchFall']);
    run(60);
    expect(names()).toEqual(['torchFall']);
    expect(duel.sim.lights[TORCH]?.carriedBy).toBeNull();
    const landed = duel.sim.lights[TORCH]?.position ?? warrior;
    expect(Math.hypot(landed.x - warrior.x, landed.z - warrior.z)).toBeGreaterThan(
      RULES.throw.noise + 0.9,
    );
  });

  it('is the fall of another’s torch as far as its landing is heard', () => {
    const { duel, played, pretend, warrior } = there();
    const torch = duel.sim.lights[TORCH];
    if (!torch) throw new Error('There is no torch');
    /** Heard of a torch of the goblin's that lands now, so far off. */
    const landing = (far: number): number => {
      played.length = 0;
      const lying = {
        ...torch,
        position: { x: warrior.x + far, y: 0.1, z: warrior.z },
        carriedBy: null,
        lastCarrier: GOBLIN,
        landedAt: duel.sim.tick,
      };
      putLights(duel.sim, [lying]);
      pretend([], [0, 0]);
      putLights(duel.sim, [torch]);
      return played.filter(({ name }) => name === 'torchFall').length;
    };

    expect(landing(RULES.throw.noise - 0.1)).toBe(1);
    expect(landing(RULES.throw.noise + 0.1)).toBe(0);
  });

  it('is the fire that scorches him, and the one that takes hold of him', () => {
    const { duel, pretend, names } = rig('practice');
    const { afflicted } = eventsOf(duel.sim);
    const given = (effect: string) => ({ ...afflicted, character: WARRIOR, effect }) as SimEvent;

    pretend([given('scorched')]);
    pretend([given('burning')]);

    expect(names()).toEqual(['scorch', 'alight']);
  });

  it('is the kindling of the arrow that he lights', () => {
    const { duel, pretend, names } = rig('practice');
    const { afflicted } = eventsOf(duel.sim);

    pretend([{ ...afflicted, character: WARRIOR, effect: 'lit-arrow' } as SimEvent]);

    expect(names()).toEqual(['kindle']);
  });
});

describe('what is heard of a call', () => {
  const { reach } = entry(GROUP_RULES, 'rules').call;

  /** Of a call that one of a fight sends from `dx`, `dz` of the Warrior, with no noise of its own. */
  function called(fight: string, dx: number, dz: number) {
    const made = rig('duel', withoutBrains(roomOf(entry(FIGHTS, fight))));
    made.run(1);
    const warrior = at(made.duel.sim, WARRIOR);
    const who = made.duel.sim.characters.findIndex(({ skills }) => skills.some(({ call }) => call));
    made.played.length = 0;
    const from = { x: warrior.x + dx, y: 0, z: warrior.z + dz };
    made.pretend([{ kind: 'called', character: who, at: from }], [0, 0, 0]);
    return made.played;
  }

  it.each([
    ['skirmisher-and-archer', 'shout'],
    ['orc-warrior', 'roar'],
    ['orc-brute', 'roar'],
  ])('is, in %s, a %s', (fight, sound) => {
    expect(called(fight, 3, -3).map(({ name }) => name)).toEqual([sound]);
  });

  it('carries as far as a call does, and comes from its side', () => {
    expect(called('orc-warrior', 0, reach - 0.1)).toHaveLength(1);
    expect(called('orc-warrior', 0, reach + 0.1)).toHaveLength(0);
    expect(called('orc-warrior', 3, -3)[0]?.pan).toBeGreaterThan(0.2);
    expect(called('orc-warrior', -3, 3)[0]?.pan).toBeLessThan(-0.2);
  });
});

describe('what is heard of a web', () => {
  const RULES = entry(COMBAT_RULES, 'rules').door;
  const { fullWithin, quietDoor } = NUMBERS.sound;

  /** A cut by `character`, heard `noise` metres, standing `dz` behind the Warrior. */
  const cut = (sim: Sim, character: number, dz: number, noise: number): SimEvent => {
    const warrior = at(sim, WARRIOR);
    const where = { x: warrior.x, y: 0, z: warrior.z + dz };
    return { kind: 'cut', character, door: 0, noise, at: where };
  };

  it.each([
    ['his own', WARRIOR],
    ['another’s', GOBLIN],
  ])('is a tear, %s as well', (_, character) => {
    const { duel, pretend, names } = rig('duel', withoutBrains(entry(ROOMS, 'duel')));

    pretend([cut(duel.sim, character, 2, RULES.noise)], [0, 0]);

    expect(names()).toEqual(['webCut']);
  });

  it.each([
    ['one burnt across a way', 'webBurn', { kind: 'burned', door: 0 }],
    ['one burnt over a thing', 'webBurn', { kind: 'bared', web: 0, burned: true }],
    ['one cut over a thing', 'webCut', { kind: 'bared', web: 0, burned: false }],
  ] as const)('is, of %s, a %s that carries as far as its work', (_, name, event) => {
    const { duel, played, pretend } = rig('duel', withoutBrains(entry(ROOMS, 'duel')));
    const { noise } = entry(COMBAT_RULES, 'rules').web.burn;
    const heard = (dz: number) => {
      played.length = 0;
      const warrior = at(duel.sim, WARRIOR);
      const where = { x: warrior.x, y: 0, z: warrior.z + dz };
      pretend([{ ...event, character: GOBLIN, noise, at: where }], [0, 0]);
      return [...played];
    };

    // Quieter than a loud door, and so as soft as a quiet one.
    const gain: unknown = expect.closeTo(quietDoor * Math.min(1, fullWithin / (noise - 0.1)), 9);
    expect(heard(noise - 0.1)).toEqual([expect.objectContaining({ name, gain })]);
    expect(heard(noise + 0.1)).toEqual([]);
  });

  it.each([
    ['loud', RULES.noise, 1],
    ['quiet', RULES.quiet.noise, quietDoor],
  ] as const)(
    'carries as far as its work, and a %s one sounds as loud as a door’s',
    (_, noise, share) => {
      const { duel, played, pretend } = rig('duel', withoutBrains(entry(ROOMS, 'duel')));
      const heard = (dz: number) => {
        played.length = 0;
        pretend([cut(duel.sim, GOBLIN, dz, noise)], [0, 0]);
        return played.map(({ gain }) => gain);
      };

      expect(heard(noise - 0.1)).toEqual([
        expect.closeTo(share * Math.min(1, fullWithin / (noise - 0.1)), 9),
      ]);
      expect(heard(noise + 0.1)).toEqual([]);
    },
  );
});

describe('what is heard of a door', () => {
  const RULES = entry(COMBAT_RULES, 'rules').door;
  const { fullWithin } = NUMBERS.sound;
  /** The room `doors`, its two moved by commands alone, the goblin beyond the shut door. */
  const doors = withoutBrains(entry(ROOMS, 'doors'));
  const beyond = {
    ...doors,
    spawns: doors.spawns.map((spawn, id) =>
      id === GOBLIN ? { ...spawn, position: { x: -0.8, y: 0, z: -3 } } : spawn,
    ),
  };

  const soft = NUMBERS.sound.quietDoor;

  /**
   * An event of a door that `character` worked, heard `noise` metres, standing `dx`, `dz` from the
   * Warrior.
   */
  const worked = (
    sim: Sim,
    kind: 'opened' | 'shut',
    character: number,
    dx: number,
    dz: number,
    noise = RULES.noise,
  ): SimEvent => {
    const warrior = at(sim, WARRIOR);
    const where = { x: warrior.x + dx, y: 0, z: warrior.z + dz };
    return { kind, character, door: 0, noise, at: where };
  };

  it.each([
    ['opened', 'doorForced', 'a loud', RULES.noise, 1],
    ['shut', 'doorShut', 'a loud', RULES.noise, 1],
    ['opened', 'doorForced', 'a quiet', RULES.quiet.noise, soft],
    ['shut', 'doorShut', 'a quiet', RULES.quiet.noise, soft],
  ] as const)(
    'is as far as its work carries, from where the worker stands: %s by %s one',
    (kind, name, _, reach, share) => {
      const { duel, played, pretend } = rig('duel', withoutBrains(entry(ROOMS, 'duel')));
      /** Heard of the goblin's work there, with no noise of its own left to go by. */
      const heard = (dx: number, dz: number) => {
        played.length = 0;
        pretend([worked(duel.sim, kind, GOBLIN, dx, dz, reach)], [0, 0]);
        return [...played];
      };

      const gain: unknown = expect.closeTo(share * Math.min(1, fullWithin / (reach - 0.1)), 9);
      expect(heard(0, reach - 0.1)).toEqual([expect.objectContaining({ name, gain })]);
      expect(heard(0, reach + 0.1)).toEqual([]);
      expect(heard(1, -1)[0]?.pan).toBeGreaterThan(0);
      expect(heard(-1, 1)[0]?.pan).toBeLessThan(0);
    },
  );

  it('is softer for a quiet one, and no nearer to be heard than a loud one', () => {
    expect(soft).toBeGreaterThan(0);
    expect(soft).toBeLessThan(1);
    expect(RULES.quiet.noise).toBeLessThan(RULES.noise);
    expect(RULES.quiet.seconds).toBeGreaterThan(RULES.seconds);
  });

  it.each([
    ['loud', RULES.noise, 1],
    ['quiet', RULES.quiet.noise, soft],
  ] as const)('is always heard where it is his own, a %s one too', (_, noise, share) => {
    const { duel, played, pretend, names } = rig('duel', withoutBrains(entry(ROOMS, 'duel')));

    pretend(
      [
        worked(duel.sim, 'opened', WARRIOR, 0, 100, noise),
        worked(duel.sim, 'shut', WARRIOR, 0, 100, noise),
      ],
      [0, 0],
    );

    expect(names()).toEqual(['doorOpen', 'doorShut']);
    const gain: unknown = expect.closeTo((share * fullWithin) / 100, 9);
    expect(played.map((sound) => sound.gain)).toEqual([gain, gain]);
  });

  it('takes longer by the hand of one who sneaks, and sounds softer', () => {
    const { run, played, names } = rig('duel', doors);
    const sneak: Command = { kind: 'move', character: WARRIOR, x: 0, z: 0, pace: 'sneak' };
    const work: Command = { kind: 'interact', character: WARRIOR };

    run(secondsToTicks(RULES.quiet.seconds), [sneak, work]);
    expect(names()).toEqual([]);
    run(1);

    expect(played.map(({ name, gain }) => ({ name, gain }))).toEqual([
      { name: 'doorOpen', gain: soft },
    ]);
  });

  it('is heard once as his hand is done with it, open and shut', () => {
    const { run, names } = rig('duel', doors);
    const work: Command = { kind: 'interact', character: WARRIOR };

    run(secondsToTicks(RULES.seconds), [work]);
    expect(names()).toEqual([]);
    run(1);
    expect(names()).toEqual(['doorOpen']);
    run(2 * secondsToTicks(RULES.seconds), [work]);
    expect(names()).toEqual(['doorOpen', 'doorShut']);
  });

  it('sounds unlike his own where another heaves it open', () => {
    const { run, played } = rig('duel', beyond);

    run(secondsToTicks(RULES.seconds) + 1, [{ kind: 'interact', character: GOBLIN }]);

    // Through the doorway that has just opened, from where it stands.
    expect(played.map(({ name, gain }) => ({ name, gain }))).toEqual([
      { name: 'doorForced', gain: 1 },
    ]);
  });

  /**
   * The room `doors`, and what he hears of another's work at a second door, 2 m from him in a
   * straight line: on his side of the shut door, or past it.
   */
  function twoMetresOff(noise = RULES.noise) {
    const made = rig('duel', beyond);
    const ears = at(made.duel.sim, WARRIOR);
    const onHisSide = { x: ears.x + 2, y: 0, z: ears.z };
    const past = { x: ears.x - 2, y: 0, z: ears.z };
    const heard = (from: Point) => {
      made.played.length = 0;
      made.pretend([{ kind: 'opened', character: GOBLIN, door: 1, noise, at: from }], [0, 0]);
      return made.played.map(({ gain }) => gain);
    };
    const way = () => soundDistance(made.duel.sim.world, past, ears);
    return { ...made, onHisSide, past, heard, way };
  }

  it('beyond a shut door is heard only as its way allows', () => {
    const { run, onHisSide, past, heard, way } = twoMetresOff();

    expect(way()).toBeGreaterThan(RULES.noise);
    expect(heard(onHisSide)).toEqual([1]);
    expect(heard(past)).toEqual([]);

    run(secondsToTicks(RULES.seconds) + 1, [{ kind: 'interact', character: WARRIOR }]);
    expect(way()).toBeLessThan(RULES.noise);
    expect(heard(past)).toEqual([fullWithin / Math.max(fullWithin, way())]);
  });

  it('is as faint as its way through a shut door is long, for one that carries so far', () => {
    const { past, heard, way } = twoMetresOff(20);

    // The muffle of the door, and not the 2 m of the straight line.
    expect(way()).toBeGreaterThan(10);
    expect(heard(past)).toEqual([fullWithin / way()]);
  });
});

describe('the sounds of a flask of oil', () => {
  it('are a swish as he throws it, and a knock where it breaks', () => {
    const { run, names } = rig('fire', withFlasks(1));
    run(60, [{ kind: 'interact', character: WARRIOR }]);
    const before = names().length;

    run(1, [{ kind: 'use', character: WARRIOR, skill: 'oil-flask' }]);
    expect(names().slice(before)).toEqual(['swing']);

    run(60);
    expect(names().slice(before)).toEqual(['swing', 'torchFall']);
  });
});
