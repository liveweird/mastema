// Doors in the real room `doors`, with the real numbers (slice 15c of docs/milestones/m4-doors.md): a
// shut one stops what a wall stops, and nobody is ever inside one, whatever walks, dodges, falls,
// is thrown and works about it.
import type { Room, RoomDoorway } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  arrowsIn,
  awareness,
  burnableOf,
  type Command,
  createSim,
  describeCombat,
  doorOf,
  landingAt,
  type Sim,
  type SimCharacter,
  step,
  vitalsOf,
} from '@mastema/sim';

import {
  BURNABLES,
  CHARACTERS,
  COMBAT_RULES,
  entry,
  FIGHTS,
  PIECES,
  ROOMS,
} from '../apps/game/src/content';
import { roomOf, setupOf } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';
import { beginFall } from '../packages/sim/src/combat/fall';
import type { RunningSim } from '../packages/sim/src/sim';
import { FakeWorld } from '../packages/sim/src/testing/fake-world';

const room = entry(ROOMS, 'doors');
const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));
const DOORWAY = room.doorways[0] ?? expect.fail();

/** Who stands where in a scene: nobody has a brain, so the test commands everyone. */
interface One {
  readonly character: string;
  readonly x: number;
  readonly z: number;
  readonly facing?: number;
  readonly control?: 'player' | 'brain';
}

/** The room `doors` with these in it. The first Warrior among them holds its torch. */
function scene(cast: readonly One[], doorways: readonly RoomDoorway[] = room.doorways): Sim {
  const [warrior] = room.spawns;
  if (!warrior) throw new Error('The room has no spawn');
  const changed: Room = {
    ...room,
    doorways: [...doorways],
    spawns: cast.map(({ character, x, z, facing = 0, control = 'player' }) => ({
      character,
      control,
      personality: control === 'brain' ? character : warrior.personality,
      position: { x, y: 0, z },
      facing,
    })),
  };
  return createSim({ ...setupOf(changed, 1), world });
}

const interact = (character: number): Command => ({ kind: 'interact', character });
const use = (character: number, skill: string): Command => ({ kind: 'use', character, skill });
const move = (character: number, x: number, z: number): Command => ({
  kind: 'move',
  character,
  x,
  z,
  pace: 'walk',
});
const aim = (character: number, x: number, z: number): Command => ({
  kind: 'aim',
  character,
  x,
  z,
});

function run(sim: Sim, ticks: number, ...commands: Command[]): Sim['events'][number][] {
  const seen: Sim['events'][number][] = [];
  for (let tick = 0; tick < ticks; tick += 1) {
    step(sim, tick === 0 ? commands : []);
    seen.push(...sim.events);
  }
  return seen;
}

/** A Warrior a little before the shut door, on the side of +x, and a goblin close on the other. */
const BEFORE: One = { character: 'warrior', x: 0.9, z: -3, facing: 180 };

describe('a shut door of the room doors', () => {
  it('stops the Warrior’s blow, as a wall does', () => {
    const goblin: One = { character: 'goblin-skirmisher', x: -0.5, z: -3 };
    const struck = (doorways: readonly RoomDoorway[]): boolean => {
      const sim = scene([BEFORE, goblin], doorways);
      run(sim, 5);
      const events = run(sim, 90, aim(0, -0.5, -3), use(0, 'cleave'));
      return events.some(({ kind }) => kind === 'hit' || kind === 'blocked');
    };
    const open = room.doorways.map((doorway) => ({ ...doorway, door: 'open' as const }));

    expect(struck(open)).toBe(true);
    expect(struck(room.doorways)).toBe(false);
  });

  it('stops a goblin’s arrow', () => {
    const archer: One = { character: 'goblin-archer', x: -3, z: -3 };
    const shot = (doorways: readonly RoomDoorway[]) => {
      const sim = scene([BEFORE, archer], doorways);
      run(sim, 5);
      const skill = sim.characters[1]?.skills.find(({ ammunition }) => ammunition !== null)?.id;
      run(sim, 150, aim(1, 0.9, -3), use(1, skill ?? expect.fail()));
      return { health: vitalsOf(sim, 0).health, arrows: arrowsIn(sim) };
    };
    const open = room.doorways.map((doorway) => ({ ...doorway, door: 'open' as const }));

    expect(shot(open).health).toBeLessThan(entry(CHARACTERS, 'warrior').health);
    const stopped = shot(room.doorways);
    expect(stopped.health).toBe(entry(CHARACTERS, 'warrior').health);
    const [arrow, none] = stopped.arrows.filter(({ state }) => state !== 'quiver');
    expect(none).toBeUndefined();
    // Stopped at the face of the door on the archer's side.
    expect(arrow?.position.x).toBeCloseTo(-0.07, 2);
  });

  it.each<[string, string, Command[][]]>([
    ['a dodge', 'warrior', [[move(0, -1, 0), { kind: 'dodge', character: 0 }]]],
    ['a leap', 'goblin-skirmisher', [[aim(0, -3, -3)], [use(0, 'goblin-lunge')]]],
  ])('stops %s, as a wall does', (_what, leaper, script) => {
    const sim = scene([{ character: leaper, x: 0.9, z: -3, facing: 180 }]);
    run(sim, 5);
    for (const commands of script) run(sim, 1, ...commands);
    let nearest = 0.9;
    for (let tick = 0; tick < 90; tick += 1) {
      step(sim);
      nearest = Math.min(nearest, sim.characters[0]?.position.x ?? 0);
    }

    // Against its face at x = 0.25, 1 cm off it.
    expect(nearest).toBeCloseTo(0.26 + entry(CHARACTERS, leaper).radius, 6);
  });
});

/** Whether a body is inside the box of a doorway, by plain arithmetic and more than a hair. */
function isInside({ centre, size }: RoomDoorway, { position, stats }: SimCharacter): boolean {
  const HAIR = 1e-6;
  const dx = Math.max(0, Math.abs(position.x - centre.x) - size.x / 2);
  const dz = Math.max(0, Math.abs(position.z - centre.z) - size.z / 2);
  return (
    Math.sqrt(dx * dx + dz * dz) < stats.radius - HAIR &&
    position.y < centre.y + size.y / 2 - HAIR &&
    position.y + stats.height > centre.y - size.y / 2 + HAIR
  );
}

/** What one of a scene sets out to do next. */
interface Order {
  readonly who: number;
  readonly act:
    'handle' | 'work' | 'walk' | 'dodge' | 'strike' | 'throw' | 'drop' | 'stand' | 'lift';
  /** Along the doorway, across it and up, each from 0 to 1. */
  readonly along: number;
  readonly across: number;
  readonly up: number;
  readonly ticks: number;
}

/** From 0 to 1, spread evenly: the values of `fc.double` are nearly all next to 0. */
const share = fc.integer({ min: 0, max: 1000 }).map((n) => n / 1000);

const order: fc.Arbitrary<Order> = fc.record({
  who: fc.nat(3),
  act: fc.constantFrom(
    'handle',
    'handle',
    'work',
    'work',
    'work',
    'walk',
    'walk',
    'walk',
    'dodge',
    'dodge',
    'strike',
    'throw',
    'drop',
    'stand',
    'lift',
    'lift',
  ),
  along: share,
  across: share,
  up: share,
  ticks: fc.integer({ min: 1, max: 40 }),
});

const CAST: readonly One[] = [
  { character: 'warrior', x: 1.2, z: -3, facing: 180 },
  { character: 'warrior', x: -1.2, z: -3 },
  { character: 'goblin-skirmisher', x: 1.4, z: -1.8, facing: 180 },
  { character: 'goblin-skirmisher', x: -1.4, z: -4 },
];

/** What happened over all the scenes, to show that they were a real mix. */
const often = {
  opened: 0,
  shut: 0,
  blocked: 0,
  blockedByAFaller: 0,
  dodged: 0,
  lifted: 0,
  fellFromTheTop: 0,
  landedInTheDoorway: 0,
  thrown: 0,
  overlapped: 0,
  onTop: 0,
};

/**
 * Puts a body in the air over the doorway or beside it and lets it fall, as if it had come over an
 * edge there. It is never put inside what is solid.
 */
function lift(sim: Sim, id: number, { along, across, up }: Order): void {
  const running = sim as RunningSim;
  const character = running.characters[id];
  const fighter = running.combat[id];
  const { rules } = running;
  if (!rules || !character || !fighter || fighter.action === 'fall' || character.dead) return;
  const { radius, height } = character.stats;
  const at = {
    x: DOORWAY.centre.x + (across - 0.5) * 1.4,
    y: 0.5 + up * 5.5,
    z: DOORWAY.centre.z + (along - 0.5) * 1.6,
  };
  const hit = { fraction: 0, normalX: 0, normalZ: 0 };
  const inside = isInside(DOORWAY, { ...character, position: at });
  if (sim.world.sweep({ radius: radius + 0.01, height }, at, at, hit)) return;
  if (doorOf(sim, 0)?.shut === true && inside) return;
  Object.assign(character.position, at);
  // To hurt nobody to death, so that there is someone left to work the door.
  fighter.health = character.stats.health;
  beginFall(running, character, rules, landingAt(sim.world, radius, at, sim.bottom));
  often.lifted += 1;
}

function commandsFor(sim: Sim, given: Order, id: number): Command[] {
  const me = sim.characters[id]?.position ?? { x: 0, y: 0, z: 0 };
  const side = me.x < DOORWAY.centre.x ? -1 : 1;
  const towards = (x: number, z: number) => move(id, x - me.x, z - me.z);
  const z = DOORWAY.centre.z + (given.along - 0.5) * 2;
  const across = DOORWAY.centre.x + (given.across - 0.5) * 4;
  switch (given.act) {
    case 'handle':
      return [towards(DOORWAY.centre.x + side * (0.6 + given.across * 0.6), z)];
    case 'work':
      return [move(id, 0, 0), aim(id, DOORWAY.centre.x, DOORWAY.centre.z), interact(id)];
    case 'walk':
      return [towards(across, z), aim(id, across, z)];
    case 'dodge':
      return [towards(across, z), { kind: 'dodge', character: id }];
    case 'strike': {
      const skill = sim.characters[id]?.skills[0]?.id;
      return skill ? [aim(id, DOORWAY.centre.x - side, z), use(id, skill)] : [];
    }
    case 'throw':
      return [aim(id, across, z), { kind: 'throw', character: id }];
    case 'drop':
      return [{ kind: 'drop', character: id }];
    case 'stand':
      return [move(id, 0, 0)];
    case 'lift':
      return [];
  }
}

/** Plays one scene, and gives the first body that was inside the door while it was shut. */
function play(orders: readonly Order[]): string | null {
  const sim = scene(CAST);
  let next = 0;
  let wait = 0;
  const bodies = sim.characters;
  while (next < orders.length || wait > 0) {
    const commands: Command[] = [];
    if (wait <= 0) {
      // A few at once, so that they act against each other.
      for (let one = 0; one < 3; one += 1) {
        const given = orders[next];
        next += 1;
        if (!given) break;
        if (given.act === 'lift') lift(sim, given.who, given);
        commands.push(...commandsFor(sim, given, given.who));
        wait = given.ticks;
      }
    }
    wait -= 1;
    const thrownBefore = (sim as RunningSim).lights[0]?.thrown ?? null;
    step(sim, commands);
    const shut = doorOf(sim, 0)?.shut === true;
    for (const event of sim.events) {
      if (event.kind === 'opened') often.opened += 1;
      if (event.kind === 'shut') often.shut += 1;
      if (event.kind === 'dodged') often.dodged += 1;
      // Only a door that opens takes the floor from a body here.
      if (event.kind === 'fell') often.fellFromTheTop += 1;
      if (event.kind === 'landed' && isInside(DOORWAY, bodies[event.character] ?? expect.fail())) {
        often.landedInTheDoorway += 1;
      }
      if (event.kind !== 'refused' || event.reason !== 'blocked') continue;
      often.blocked += 1;
      const falls = (body: SimCharacter): boolean =>
        describeCombat(sim, body.id).action === 'fall' &&
        isInside(DOORWAY, { ...body, position: { ...body.position, y: 0 } });
      if (bodies.some(falls)) often.blockedByAFaller += 1;
    }
    if (!thrownBefore && (sim as RunningSim).lights[0]?.thrown) often.thrown += 1;
    for (const body of bodies) {
      if (body.dead) continue;
      if (body.position.y === 3 && Math.abs(body.position.x - DOORWAY.centre.x) < 0.15) {
        often.onTop += 1;
      }
      const inside = isInside(DOORWAY, body);
      if (inside && shut) {
        return `tick ${String(sim.tick)}: ${String(body.id)} at ${JSON.stringify(body.position)}`;
      }
      if (inside) {
        const other = bodies.some((two) => two !== body && !two.dead && isInside(DOORWAY, two));
        if (other) often.overlapped += 1;
      }
    }
  }
  return null;
}

const SCENES = 600;

describe('the room doors, played at random', { timeout: 120_000 }, () => {
  it('has no living body inside a shut door on any tick', async () => {
    await fc.assert(
      fc.property(fc.array(order, { minLength: 60, maxLength: 120 }), (orders) => {
        const found = play(orders);
        if (found !== null) expect(found).toBeNull();
      }),
      { seed: 319, numRuns: SCENES },
    );

    process.stdout.write(`${String(SCENES)} scenes of the room doors: ${JSON.stringify(often)}\n`);
    // Proof that they were a real mix.
    expect(often.opened).toBeGreaterThan(200);
    expect(often.shut).toBeGreaterThan(100);
    expect(often.blocked).toBeGreaterThan(50);
    expect(often.blockedByAFaller).toBeGreaterThan(5);
    expect(often.dodged).toBeGreaterThan(200);
    expect(often.lifted).toBeGreaterThan(500);
    expect(often.fellFromTheTop).toBeGreaterThan(5);
    expect(often.landedInTheDoorway).toBeGreaterThan(20);
    expect(often.thrown).toBeGreaterThan(50);
    expect(often.overlapped).toBeGreaterThan(20);
  });
});

describe('what a brain knows of a door, with the real content', () => {
  it('everyone sees a door that its hand gets at', () => {
    const { reach } = entry(COMBAT_RULES, 'rules').hand;
    for (const { id, sight } of Object.values(CHARACTERS)) {
      expect(sight.around, id).toBeGreaterThanOrEqual(reach);
    }
  });

  it('in the fight doors the goblin behind the door hears the fight, opens it and joins', () => {
    const fight = roomOf(entry(FIGHTS, 'doors'));
    const everyone: Room = {
      ...fight,
      spawns: fight.spawns.map((spawn) => ({ ...spawn, control: 'brain' as const })),
    };
    const behind = 2;
    for (let seed = 1; seed <= 5; seed += 1) {
      const sim = createSim({ ...setupOf(everyone, seed), world });
      const opened: number[] = [];
      let joined = false;
      let ended = false;
      for (let tick = 0; tick < 3600 && !ended; tick += 1) {
        step(sim);
        for (const event of sim.events) {
          if (event.kind === 'opened') opened.push(event.character);
          if (event.kind === 'ended') ended = true;
          if (event.kind === 'noticed' && event.character === behind && event.other === 0) {
            joined ||= event.stage === 'alerted';
          }
        }
      }

      expect({ seed, opened, joined, ended }).toEqual({
        seed,
        opened: [behind],
        joined: true,
        ended: true,
      });
    }
  });
});

describe('a wooden door that burns through', () => {
  const { x, z } = DOORWAY.centre;

  /** The Warrior lets his torch fall before the door, out of its flames, and a goblin is beyond. */
  function dropped(goblin: Partial<One> = {}): Sim {
    const sim = scene([
      { character: 'warrior', x: x + 1, z: z + 0.5, facing: 180 },
      { character: 'goblin-skirmisher', x: -5, z: z + 0.5, facing: 0, ...goblin },
    ]);
    run(sim, 60, { kind: 'drop', character: 0 });
    return sim;
  }

  it('catches by his torch and is open after 15 s', () => {
    const sim = dropped();
    expect(burnableOf(sim, 0)?.stage).toBe('burning');
    expect(doorOf(sim, 0)?.shut).toBe(true);

    const events = run(sim, 15 * 60);

    expect(doorOf(sim, 0)).toMatchObject({ shut: false, burned: true });
    expect(events.filter(({ kind }) => kind === 'burntThrough')).toHaveLength(1);
  });

  it('turns the goblin beyond to the place of the fire while it burns', () => {
    const sim = dropped({ control: 'brain' });
    run(sim, 30);
    const known = awareness(sim, 1, 0);

    expect(known.stage).toBe('suspicious');
    expect(known.seen).toBe(false);
    expect(Math.hypot(known.place.x - x, known.place.z - z)).toBeLessThan(1.5);
  });

  it('muffles a step while it burns, and not once it is gone', () => {
    const hears = (wait: number): boolean => {
      // With his back to it all, so that he sees nothing of who walks.
      const sim = dropped({ facing: 180 });
      run(sim, wait);
      let heard = false;
      for (let tick = 0; tick < 20; tick += 1) {
        step(sim, tick === 0 ? [move(0, 1, 0)] : []);
        heard ||= awareness(sim, 1, 0).heard;
      }
      return heard;
    };

    expect(hears(0)).toBe(false);
    expect(hears(16 * 60)).toBe(true);
  });
});
