import { type Command, effectsOf, type Sim, vitalsOf, type Work, workOf } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, CHARACTERS, entry, PIECES, POTION, ROOMS, SKILLS } from '../src/content';
import { catchUp } from '../src/save/catch-up';
import { boxesOf } from '../src/world/pieces';
import { createDuel, type Duel, type DuelListener } from '../src/duel';
import { createPosedReader } from '../src/render/characters/posed';
import { strikeUntil, withBrute, withExit, withFindsOf, withoutBrains, withPotions } from './rooms';

const room = entry(ROOMS, 'practice');
const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));
const WARRIOR = 0;
const DUMMY = 1;

const always = (): boolean => true;
const newDuel = (): Duel => createDuel({ room, seed: 1, world });

function run(duel: Duel, ticks: number, ...commands: Command[]): void {
  duel.play(commands);
  for (let tick = 0; tick < ticks; tick++) duel.tick();
}

const guard = (up: boolean): Command => ({ kind: 'guard', character: WARRIOR, up });
const dodge: Command = { kind: 'dodge', character: WARRIOR };
const walk = (x: number, z: number): Command => ({
  kind: 'move',
  character: WARRIOR,
  x,
  z,
  pace: 'walk',
});

const facing = (sim: Sim) => {
  const found = sim.characters[WARRIOR]?.facing;
  if (!found) throw new Error('There is no Warrior');
  return found;
};

describe('what a character is read to be doing', () => {
  it('is standing free at first, the player’s own and the enemy’s not', () => {
    const duel = newDuel();
    const read = createPosedReader(duel, always);

    expect(read(WARRIOR, 1)).toMatchObject({ kind: 'free', own: true });
    expect(read(DUMMY, 1)).toMatchObject({ kind: 'free', own: false });
  });

  it('says that a poisoned player is poisoned, and never that an enemy is', () => {
    const stab = entry(SKILLS, 'goblin-stab');
    const cleave = entry(SKILLS, 'cleave');
    const kept = [stab.gives, cleave.gives] as const;
    // No rule poisons anyone yet: the arrows come with M3's slice 10. So a blow does, for this test.
    const poison = [{ effect: 'poison', on: 'hit' }];
    Object.assign(stab, { gives: poison });
    Object.assign(cleave, { gives: poison });
    try {
      const duel = newDuel();
      const read = createPosedReader(duel, always);
      expect(read(WARRIOR, 1).poisoned).toBe(false);
      // He cleaves the dummy, which strikes him back.
      run(duel, 400, { kind: 'use', character: WARRIOR, skill: 'cleave' });
      const poisoned = () => effectsOf(duel.sim, WARRIOR).length > 0;
      for (let tick = 0; tick < 600 && !poisoned(); tick++) duel.tick();
      run(duel, 1, { kind: 'use', character: WARRIOR, skill: 'cleave' });
      run(duel, 30);

      expect(effectsOf(duel.sim, DUMMY)).not.toEqual([]);
      expect(read(WARRIOR, 1).poisoned).toBe(true);
      expect(read(DUMMY, 1).poisoned).toBe(false);
    } finally {
      Object.assign(stab, { gives: kept[0] });
      Object.assign(cleave, { gives: kept[1] });
    }
  });

  // It has no clip of its own yet.
  it('shows one who falls as staggered, for as long as he is in the air and after', () => {
    const heights = entry(ROOMS, 'heights');
    const [warrior, ...others] = heights.spawns;
    if (!warrior) throw new Error('The room has no Warrior');
    // On the gallery, a little way from its open edge.
    const up = { ...warrior, position: { x: -5.5, y: 3, z: -3.6 } };
    const duel = createDuel({
      room: { ...heights, spawns: [up, ...others] },
      seed: 1,
      world: new FakeWorld(boxesOf(heights, PIECES, BURNABLES)),
    });
    const read = createPosedReader(duel, always);

    run(duel, 1, walk(0, 1), dodge);
    run(duel, 15, walk(0, 0));

    const posed = read(WARRIOR, 1);
    expect(posed).toMatchObject({ kind: 'stagger', skill: null });
    expect(posed.elapsed + posed.left).toBe(33);
  });

  it('tells how long the guard has been up, and whether it would parry', () => {
    const duel = newDuel();
    const read = createPosedReader(duel, always);
    run(duel, 3, guard(true));

    expect(read(WARRIOR, 1)).toMatchObject({ kind: 'guard', elapsed: 2, parrying: true });
    run(duel, 20);
    expect(read(WARRIOR, 1)).toMatchObject({ kind: 'guard', elapsed: 22, parrying: false });
    run(duel, 1, guard(false));
    expect(read(WARRIOR, 1)).toMatchObject({ kind: 'free', parrying: false });
  });

  it('gives a dodge its lengths, and the time in which no hit lands', () => {
    const duel = newDuel();
    const read = createPosedReader(duel, always);
    run(duel, 1, dodge);

    expect(read(WARRIOR, 1)).toMatchObject({
      kind: 'dodge',
      elapsed: 0,
      active: 18,
      recovery: 9,
      invulnerable: true,
    });
    run(duel, 16);
    expect(read(WARRIOR, 1)).toMatchObject({ elapsed: 16, invulnerable: false });
    run(duel, 20);
    expect(read(WARRIOR, 1)).toMatchObject({ kind: 'free', invulnerable: false, alongZ: 0 });
  });

  it('says that he dodges backwards when he stands', () => {
    const duel = newDuel();
    const read = createPosedReader(duel, always);
    run(duel, 1, dodge);

    const posed = read(WARRIOR, 1);
    expect(posed.alongZ).toBeCloseTo(-1, 9);
    expect(posed.alongX).toBeCloseTo(0, 9);
  });

  it('says which side he dodges to, as his own body sees it', () => {
    const duel = newDuel();
    const read = createPosedReader(duel, always);
    // He faces −x, so +z of the room is on his left.
    expect(facing(duel.sim).x).toBeCloseTo(-1, 6);
    run(duel, 1, walk(0, 1), dodge);

    const posed = read(WARRIOR, 1);
    expect(posed.alongX).toBeCloseTo(1, 3);
    expect(posed.alongZ).toBeCloseTo(0, 1);
  });

  it('keeps the lengths of an attack, and the tick of a death', () => {
    const duel = newDuel();
    const read = createPosedReader(duel, always);
    run(duel, 5, { kind: 'use', character: WARRIOR, skill: 'cleave' });

    expect(read(WARRIOR, 0.5)).toMatchObject({
      kind: 'attack',
      skill: 'cleave',
      windup: 24,
      active: 6,
      recovery: 27,
      part: 0.5,
    });
    while (!duel.ending && duel.sim.tick < 2000) duel.tick();
    run(duel, 10);
    expect(read(WARRIOR, 1)).toMatchObject({ kind: 'dead', fallen: 10 });
  });

  it('fills the same object again, so that a frame allocates nothing', () => {
    const duel = newDuel();
    const read = createPosedReader(duel, always);

    const posed = read(WARRIOR, 1);
    run(duel, 5, dodge);

    expect(read(WARRIOR, 0.5)).toBe(posed);
    expect(read(DUMMY, 1)).not.toBe(posed);
  });

  it('says when he goes low: at the pace of a sneak, and not in a fight', () => {
    const duel = newDuel();
    const read = createPosedReader(duel, always);
    run(duel, 1, { ...walk(0, 1), pace: 'sneak' } as Command);
    expect(read(WARRIOR, 1).sneaking).toBe(true);
    run(duel, 1, guard(true));
    expect(read(WARRIOR, 1).sneaking).toBe(true);
    run(duel, 20, guard(false));
    run(duel, 1, { kind: 'use', character: WARRIOR, skill: 'cleave' });
    expect(read(WARRIOR, 1).sneaking).toBe(false);
  });

  // What the dummy starts while nobody looks must not show on the body that fades.
  it('keeps what it read last of one who is not to be seen', () => {
    const duel = newDuel();
    let seen = true;
    const read = createPosedReader(duel, (id) => id === WARRIOR || seen);
    run(duel, 119);
    const { kind, tick } = read(DUMMY, 1);
    expect(kind).toBe('free');
    seen = false;
    run(duel, 5);

    expect(read(DUMMY, 1)).toMatchObject({ kind, tick });
    expect(read(WARRIOR, 1).tick).toBe(duel.sim.tick);
    seen = true;
    run(duel, 1);
    expect(read(DUMMY, 1)).toMatchObject({ kind: 'attack', tick: duel.sim.tick });

    seen = false;
    duel.restart();
    expect(read(DUMMY, 1)).toMatchObject({ kind: 'free', tick: 0 });
  });

  it('tells how long ago a blow met the guard, and forgets it with the guard', () => {
    const duel = newDuel();
    const read = createPosedReader(duel, always);
    const blocked = (): boolean => duel.sim.events.some((event) => event.kind === 'blocked');
    // He faces the dummy, which strikes from time to time. An old guard blocks and does not parry.
    run(duel, 1, guard(true));
    for (let tick = 0; tick < 600 && !blocked(); tick++) duel.tick();
    expect(blocked()).toBe(true);

    expect(read(WARRIOR, 1)).toMatchObject({ kind: 'guard', jarred: 0, tick: duel.sim.tick });
    run(duel, 5);
    expect(read(WARRIOR, 1)).toMatchObject({ kind: 'guard', jarred: 5 });
    run(duel, 2, guard(false));
    run(duel, 2, guard(true));
    expect(read(WARRIOR, 1)).toMatchObject({ kind: 'guard', jarred: null });
  });

  it('begins a stagger afresh with each blow, and counts it to its end', () => {
    const duel = newDuel();
    const read = createPosedReader(duel, always);
    const blow = (ticks: number) => {
      const [character] = duel.sim.characters;
      if (!character) throw new Error('There is no Warrior');
      return {
        kind: 'staggered',
        character: WARRIOR,
        by: DUMMY,
        ticks,
        at: character.position,
      } as const;
    };
    // He walks up to the dummy, whose blows stagger him. A second blow is put in by hand.
    run(duel, 14, walk(-1, 0));
    run(duel, 1, walk(0, 0));
    const struck = () => duel.sim.events.some(({ kind }) => kind === 'staggered');
    for (let tick = 0; tick < 600 && !struck(); tick++) duel.tick();
    expect(read(WARRIOR, 1)).toMatchObject({ kind: 'stagger', elapsed: 0 });
    const { left } = read(WARRIOR, 1);
    run(duel, 3);
    expect(read(WARRIOR, 1)).toMatchObject({ elapsed: 3, left: left - 3 });

    let told: DuelListener = {};
    const later = {
      ...duel,
      get sim() {
        return duel.sim;
      },
      listen: (listener: DuelListener) => {
        told = listener;
      },
    };
    const again = createPosedReader(later, always);
    told.ticked?.({ ...duel.sim, events: [blow(left)] }, []);
    expect(again(WARRIOR, 1)).toMatchObject({ kind: 'stagger', elapsed: 0, left: left - 3 });
  });
});

describe('an enemy that is out of breath', () => {
  const used = (skill: string): Command => ({ kind: 'use', character: DUMMY, skill });
  const dodges: Command = { kind: 'dodge', character: DUMMY };
  const MOST = entry(CHARACTERS, 'goblin-skirmisher').energy;

  /** A goblin that does only what it is told, out of everyone's reach. */
  function goblin(): Duel {
    const alone = entry(ROOMS, 'duel');
    return createDuel({
      room: withoutBrains(alone),
      seed: 1,
      world: new FakeWorld(boxesOf(alone, PIECES, BURNABLES)),
    });
  }

  const energy = (duel: Duel): number => vitalsOf(duel.sim, DUMMY).energy;

  /** It dodges and lunges, which takes all but 20 of its 80, and stands again. */
  function spend(duel: Duel): void {
    run(duel, 40, dodges);
    run(duel, 1, used('goblin-lunge'));
    while (vitalsOf(duel.sim, DUMMY).left > 0) duel.tick();
    run(duel, 20);
    expect(energy(duel)).toBeLessThan(0.4 * MOST);
  }

  it('is tired once it is low, and until it has got well back', () => {
    const duel = goblin();
    const read = createPosedReader(duel, always);
    expect(read(DUMMY, 1).spent).toBe(0);

    spend(duel);
    expect(read(DUMMY, 1).spent).toBe(1);
    while (energy(duel) < 0.5 * MOST) duel.tick();
    expect(read(DUMMY, 1).spent).toBe(1);
    while (energy(duel) < 0.6 * MOST) duel.tick();
    run(duel, 18);
    expect(read(DUMMY, 1).spent).toBe(0);
  });

  it('eases between two ticks', () => {
    const duel = goblin();
    const read = createPosedReader(duel, always);
    run(duel, 40, dodges);
    run(duel, 1, used('goblin-stab'));
    while (vitalsOf(duel.sim, DUMMY).left > 0) duel.tick();
    run(duel, 2);

    const whole = read(DUMMY, 1).spent;
    expect(read(DUMMY, 0.5).spent).toBeCloseTo(whole - 0.5 / 18, 9);
  });

  it('shows none of it from the first tick of a windup', () => {
    const duel = goblin();
    const read = createPosedReader(duel, always);
    spend(duel);

    run(duel, 1, used('goblin-stab'));

    expect(read(DUMMY, 0)).toMatchObject({ kind: 'attack', spent: 0 });
  });

  it('shows none of it from the first tick of a dodge', () => {
    const duel = goblin();
    const read = createPosedReader(duel, always);
    spend(duel);
    // Enough for a dodge, and still too little to be rested.
    while (energy(duel) < 40) duel.tick();
    expect(read(DUMMY, 1).spent).toBe(1);

    run(duel, 1, dodges);

    expect(read(DUMMY, 0)).toMatchObject({ kind: 'dodge', spent: 0 });
  });

  /** The goblin of the practice room, low and behind its guard, with the Warrior before it. */
  function guarding(): Duel {
    const duel = createDuel({ room: withoutBrains(room), seed: 1, world });
    for (let stab = 0; stab < 5; stab++) {
      run(duel, 1, used('goblin-stab'));
      while (vitalsOf(duel.sim, DUMMY).left > 0) duel.tick();
    }
    expect(energy(duel)).toBeLessThan(0.4 * MOST);
    return duel;
  }
  const raise: Command = { kind: 'guard', character: DUMMY, up: true };
  const cleaves: Command = { kind: 'use', character: WARRIOR, skill: 'cleave' };
  const met = (duel: Duel, kind: 'blocked' | 'parried'): boolean =>
    duel.sim.events.some((event) => event.kind === kind);

  it('holds its guard as ever while a blow that it blocked shows in it', () => {
    const duel = guarding();
    const read = createPosedReader(duel, always);
    run(duel, 30, raise);
    expect(read(DUMMY, 1).spent).toBeGreaterThan(0);

    run(duel, 1, cleaves);
    for (let tick = 0; tick < 90 && !met(duel, 'blocked'); tick++) duel.tick();
    expect(met(duel, 'blocked')).toBe(true);

    expect(read(DUMMY, 0)).toMatchObject({ kind: 'guard', spent: 0 });
    // The recoil of the clip of a goblin runs 61 ticks.
    for (let tick = 0; tick < 60; tick++) {
      duel.tick();
      expect(read(DUMMY, 1)).toMatchObject({ kind: 'guard', spent: 0 });
    }
    run(duel, 3);
    expect(read(DUMMY, 1).spent).toBeGreaterThan(0);
  });

  it('holds its guard as ever on the tick on which it parries', () => {
    // A blow lands so many ticks after it was asked for: the guard is raised a moment before.
    const dry = guarding();
    run(dry, 30, raise);
    run(dry, 1, cleaves);
    const asked = dry.sim.tick;
    while (!met(dry, 'blocked')) dry.tick();
    const lands = dry.sim.tick - asked;

    const duel = guarding();
    const read = createPosedReader(duel, always);
    run(duel, 30);
    run(duel, 1, cleaves);
    run(duel, lands - 8);
    run(duel, 1, raise);
    let before = 0;
    for (let tick = 0; tick < 20 && !met(duel, 'parried'); tick++) {
      before = read(DUMMY, 1).spent;
      duel.tick();
    }
    expect(met(duel, 'parried')).toBe(true);

    expect(before).toBeGreaterThan(0);
    expect(read(DUMMY, 0)).toMatchObject({ kind: 'guard', spent: 0 });
  });

  it('is never said of the player’s side, who has his bar', () => {
    const duel = goblin();
    const read = createPosedReader(duel, always);
    for (let i = 0; i < 4; i++) {
      run(duel, 40, dodge);
      expect(read(WARRIOR, 1).spent).toBe(0);
    }
    expect(vitalsOf(duel.sim, WARRIOR).energy).toBeLessThan(0.4 * 100);
  });

  it('keeps what was read last of one who is not to be seen, and knows it when seen again', () => {
    const duel = goblin();
    let seen = true;
    const read = createPosedReader(duel, (id) => id === WARRIOR || seen);
    run(duel, 1);
    seen = false;
    spend(duel);
    expect(read(DUMMY, 1).spent).toBe(0);
    seen = true;
    run(duel, 1);

    expect(read(DUMMY, 1).spent).toBe(1);
  });

  it('is rested in a new fight', () => {
    const duel = goblin();
    const read = createPosedReader(duel, always);
    spend(duel);

    duel.restart();

    expect(read(DUMMY, 1).spent).toBe(0);
    run(duel, 1);
    expect(read(DUMMY, 1).spent).toBe(0);
  });

  // It depends on what was before: 45 of 80 is tired or not by where it came from.
  it('is as tired after a saved run is run again as it was', async () => {
    const played = goblin();
    const first = createPosedReader(played, always);
    spend(played);
    while (energy(played) < 0.5 * MOST) played.tick();
    const { spent } = first(DUMMY, 1);
    expect(spent).toBe(1);

    const again = goblin();
    const read = createPosedReader(again, always);
    const differs = await catchUp({
      duel: again,
      recording: played.recording(),
      now: () => 0,
      breathe: () => Promise.resolve(),
      progress: () => undefined,
    });
    again.takenUp();

    expect(differs).toBeNull();
    expect(read(DUMMY, 1).spent).toBe(spent);
  });
});

describe('the torch of a character', () => {
  it('is in its hand while the simulation says that it carries a light', () => {
    const catacomb = entry(ROOMS, 'catacomb');
    const duel = createDuel({
      room: catacomb,
      seed: 1,
      world: new FakeWorld(boxesOf(catacomb, PIECES, BURNABLES)),
    });
    const read = createPosedReader(duel, always);
    expect(read(WARRIOR, 1).torch).toBe(true);
    expect(read(DUMMY, 1).torch).toBe(false);

    run(duel, 1, { kind: 'drop', character: WARRIOR });
    expect(read(WARRIOR, 1).torch).toBe(false);

    run(duel, 60, { kind: 'interact', character: WARRIOR });
    expect(read(WARRIOR, 1).torch).toBe(true);
  });

  // So the shield goes back on the arm (`render/characters/sling.ts` asks the same of the lights).
  it('is not in its hand once it is put away, and is again when it is taken', () => {
    const catacomb = entry(ROOMS, 'catacomb');
    const duel = createDuel({
      room: catacomb,
      seed: 1,
      world: new FakeWorld(boxesOf(catacomb, PIECES, BURNABLES)),
    });
    const read = createPosedReader(duel, always);
    const swap: Command = { kind: 'swap', character: WARRIOR };

    run(duel, 60, swap);
    expect(duel.sim.lights.some((light) => light.stowed)).toBe(true);
    expect(read(WARRIOR, 1).torch).toBe(false);

    run(duel, 60, swap);
    expect(read(WARRIOR, 1).torch).toBe(true);
  });
});

describe('what a hand is at', () => {
  const doors = withoutBrains(entry(ROOMS, 'doors'));
  const interact: Command = { kind: 'interact', character: WARRIOR };

  it('is told apart: a door from a thing to pick up', () => {
    const duel = createDuel({
      room: doors,
      seed: 1,
      world: new FakeWorld(boxesOf(doors, PIECES, BURNABLES)),
    });
    const read = createPosedReader(duel, always);
    run(duel, 5, interact);
    expect(read(WARRIOR, 1)).toMatchObject({ kind: 'interact', atDoor: true });
    run(duel, 60);
    expect(read(WARRIOR, 1)).toMatchObject({ kind: 'free', atDoor: false });

    // He lets go of his torch, looks at the floor before him and takes it up again.
    run(duel, 90, { kind: 'drop', character: WARRIOR });
    run(duel, 5, { kind: 'aim', character: WARRIOR, x: 1.4, z: -4 }, interact);
    expect(read(WARRIOR, 1)).toMatchObject({ kind: 'interact', atDoor: false });
  });

  it('is told apart when he drinks a potion', () => {
    const adapt = withPotions(1);
    const duel = createDuel({ room: withBrute(room), seed: 1, world, adapt });
    const read = createPosedReader(duel, always);
    strikeUntil(duel, 1, 'brute-slam', 'head-wound');
    run(duel, 90);

    run(duel, 5, { kind: 'use', character: WARRIOR, skill: POTION });

    expect(read(WARRIOR, 1)).toMatchObject({ kind: 'interact', drinking: true, atDoor: false });
    run(duel, 60);
    expect(read(WARRIOR, 1)).toMatchObject({ kind: 'free', drinking: false });
  });

  it('is worked upright at a way out, as at a door', () => {
    const out = withExit(entry(ROOMS, 'practice'));
    const duel = createDuel({
      room: out,
      seed: 1,
      world: new FakeWorld(boxesOf(out, PIECES, BURNABLES)),
    });
    const read = createPosedReader(duel, always);

    run(duel, 5, interact);

    expect(read(WARRIOR, 1)).toMatchObject({ kind: 'interact', atDoor: true });
  });
});

describe('a hand at the swap or at the flint', () => {
  const catacomb = entry(ROOMS, 'catacomb');
  const swap: Command = { kind: 'swap', character: WARRIOR };
  const interact: Command = { kind: 'interact', character: WARRIOR };
  const at = (x: number, z: number): Command => ({ kind: 'aim', character: WARRIOR, x, z });

  /** The catacomb with the Warrior alone, at this place. */
  function aloneAt(x: number, z: number): Duel {
    const [first] = catacomb.spawns;
    if (!first) throw new Error('Nobody is in the catacomb');
    const stood = { ...catacomb, spawns: [{ ...first, position: { x, y: 0, z } }] };
    const solid = new FakeWorld(boxesOf(stood, PIECES, BURNABLES));
    return createDuel({ room: stood, seed: 1, world: solid });
  }

  // He does not stoop to the floor for any of these, and the sparks fly at his hand or at the light.
  it.each<[string, Work, [number, number], Command[]]>([
    ['puts his torch away', 'swap', [8, 0], [swap]],
    ['takes it again', 'swap', [8, 0], [swap, swap]],
    ['strikes at a torch on the wall', 'flint', [0, -0.7], [swap, at(0, -1.55), interact]],
    ['strikes at a brazier on the floor', 'flint', [-7.4, 3.9], [swap, at(-7.4, 4.9), interact]],
    ['strikes at his own torch', 'flintTorch', [8, 0], [swap, swap, interact]],
  ])('is worked upright as he %s', (_, work, [x, z], wishes) => {
    const duel = aloneAt(x, z);
    const read = createPosedReader(duel, always);

    for (const [i, wish] of wishes.entries()) run(duel, i === wishes.length - 1 ? 5 : 60, wish);

    expect(workOf(duel.sim, WARRIOR)).toBe(work);
    expect(read(WARRIOR, 1)).toMatchObject({ kind: 'interact', atDoor: true });
  });
});

describe('which weapon a character is read to hold', () => {
  const lying = () => withFindsOf(room, ['axe']);
  const interact: Command = { kind: 'interact', character: WARRIOR };
  const change: Command = { kind: 'use', character: WARRIOR, skill: 'axe' };
  const onTheAxe = () => createDuel({ room: lying(), seed: 1, world });

  it('is the axe from the change on, upright all the while, and his own after a restart', () => {
    const duel = onTheAxe();
    const read = createPosedReader(duel, always);
    run(duel, 40, interact);
    expect(read(WARRIOR, 1).wields).toBeNull();

    run(duel, 10, change);

    // As at a door, he does not duck for it.
    expect(read(WARRIOR, 1)).toMatchObject({ kind: 'interact', atDoor: true, wields: null });

    run(duel, 50);

    expect(read(WARRIOR, 1)).toMatchObject({ kind: 'free', wields: 'axe' });
    expect(read(DUMMY, 1).wields).toBeNull();

    duel.restart();

    expect(read(WARRIOR, 1).wields).toBeNull();
  });

  it('is the axe in a saved run that is taken up with it in hand', async () => {
    const duel = onTheAxe();
    const read = createPosedReader(duel, always);

    const wrong = await catchUp({
      duel,
      recording: {
        ticks: 110,
        commands: [
          { tick: 1, given: [interact] },
          { tick: 50, given: [change] },
        ],
        checkpoints: [],
      },
      now: () => 0,
      breathe: () => Promise.resolve(),
      progress: () => undefined,
    });

    expect(wrong).toBeNull();
    expect(read(WARRIOR, 1).wields).toBe('axe');
  });
});
