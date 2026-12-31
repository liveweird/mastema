// What the player is told of the shot that he places or draws: his line ends where the shot would,
// and a ring lies under the enemy that it would hit.
import type { Room, Spawn } from '@mastema/contracts';
import { attackOf, type Command, type Sim } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { CLASSES } from '../src/classes';
import { BURNABLES, CHARACTERS, entry, FEEL, PIECES, ROOMS, SKILLS } from '../src/content';
import { createDuel, type DuelOptions, withClass } from '../src/duel';
import { buildMarkings } from '../src/render/markings';
import { aimLineOf, createAimLine } from '../src/render/markings/aim-line';
import { createPlayerView } from '../src/render/view';
import { boxesOf } from '../src/world/pieces';
import { headlessApp } from './headless';
import { withExit, withoutBrains } from './rooms';

const HUNTER = 0;
const practice = entry(ROOMS, 'practice');
const GOBLIN = entry(CHARACTERS, 'goblin-skirmisher');
/** How wide the ring of a goblin is, in metres. */
const RING = GOBLIN.radius + 0.15;

type Place = readonly [x: number, z: number];

const at = (spawn: Spawn, [x, z]: Place): Spawn => ({ ...spawn, position: { x, y: 0, z } });

interface Scene {
  /** Where the Hunter and the dummy stand. He faces −x. */
  readonly hunter?: Place;
  readonly dummy?: Place;
  /** More of the room's spawns, after those two. */
  readonly more?: readonly Spawn[];
  readonly adapt?: DuelOptions['adapt'];
  /** What is still to be done to the room. */
  readonly change?: (room: Room) => Room;
}

/**
 * An open floor with the practice room's torch, by which the dummy stands 2 m before the Hunter.
 * Nobody does anything but what the test commands.
 */
function scene({
  hunter = [1, -2],
  dummy = [-1, -2],
  more = [],
  adapt,
  change = withoutBrains,
}: Scene = {}) {
  const [first, second] = practice.spawns;
  if (!first || !second) throw new Error('The practice room has two spawns');
  const open: Room = change(
    withClass(
      {
        ...practice,
        boxes: [
          { stone: 'floor', centre: { x: 0, y: -0.15, z: 0 }, size: { x: 80, y: 0.3, z: 80 } },
        ],
        finds: [],
        burnables: [],
        webs: [],
        spawns: [at(first, hunter), at(second, dummy), ...more],
      },
      CLASSES.hunter,
    ),
  );
  const duel = createDuel({
    room: open,
    seed: 1,
    world: new FakeWorld(boxesOf(open, PIECES, BURNABLES)),
    ...(adapt && { adapt }),
  });
  const app = headlessApp();
  const view = createPlayerView(duel, HUNTER, entry(FEEL, 'standard').view);
  /** What he holds a key for, and where his cursor is. */
  const keys = { held: null as string | null, aim: [dummy[0], dummy[1]] as Place };
  const off = new Set<string>();
  const draw = buildMarkings(app, duel, view, (name) => !off.has(name), {
    skill: () => keys.held,
    at: (_from, out) => {
      [out.x, out.z] = keys.aim;
      return true;
    },
  });
  const entities = (name: string): pc.Entity[] =>
    app.root.children.filter(
      (child): child is pc.Entity => child instanceof pc.Entity && child.name === name,
    );
  /** How far out the line ends, along the floor from where it starts, or 0 for none. */
  const end = (): number => {
    const he = duel.sim.characters[HUNTER];
    if (!he) throw new Error('Nobody is there');
    return Math.max(
      0,
      ...entities('aim line')
        .filter(({ enabled }) => enabled)
        .map((piece) => {
          const { x, z } = piece.getLocalPosition();
          return Math.hypot(x - he.position.x, z - he.position.z) + piece.getLocalScale().z;
        }),
    );
  };
  /** The ring that lies, if any. */
  const ring = () => {
    for (const [name, whole] of [
      ['shot ring', true],
      ['shot ring in parts', false],
    ] as const) {
      const [entity] = entities(name);
      if (!entity?.enabled) continue;
      const { x, z } = entity.getLocalPosition();
      return { whole, x, z, radius: entity.getLocalScale().x };
    }
    return null;
  };
  const run = (ticks: number, ...commands: Command[]): void => {
    if (commands.length > 0) duel.play(commands);
    for (let tick = 0; tick < ticks; tick++) duel.tick();
    draw(1);
  };
  // The senses have their first ticks.
  run(30);
  return { duel, app, draw, run, keys, off, end, ring };
}

const place = (s: ReturnType<typeof scene>, skill = 'quick-shot'): void => {
  s.keys.held = skill;
  s.draw(1);
};

const shootAt = ([x, z]: Place, skill = 'quick-shot'): Command[] => [
  { kind: 'aim', character: HUNTER, x, z },
  { kind: 'use', character: HUNTER, skill },
];

const windup = (sim: Sim): boolean => attackOf(sim, HUNTER)?.phase === 'windup';

describe('the shot that he places', () => {
  it('has a line that ends at the enemy that it would hit, with a whole ring under him', () => {
    const s = scene();
    place(s);

    expect(s.end()).toBeCloseTo(2 - GOBLIN.radius, 3);
    expect(s.ring()).toMatchObject({ whole: true, x: -1, z: -2 });
    expect(s.ring()?.radius).toBeCloseTo(RING, 6);
  });

  it('has a ring in parts where the scatter could carry it past', () => {
    // 2 degrees are 0.45 m at 13 m.
    const s = scene({ hunter: [12, -2], dummy: [-1, -2] });
    place(s);

    expect(s.ring()).toMatchObject({ whole: false, x: -1, z: -2 });
    expect(s.end()).toBeCloseTo(13 - GOBLIN.radius, 3);

    // A truer shot is sure at the same range.
    place(s, 'aimed-shot');
    expect(s.ring()).toMatchObject({ whole: true });
  });

  it('has no ring as it points past him, and its line runs on to its range', () => {
    const s = scene();
    place(s);
    // Further from him than a shot looks for its mark: it flies level, past him.
    s.keys.aim = [1, 6];
    s.draw(1);

    expect(s.ring()).toBeNull();
    // The range of an arrow, not the 14 m that the line of the skill states.
    expect(s.end()).toBeCloseTo(18, 3);
  });

  it('tells nothing of one whom he does not see: the line runs through him', () => {
    // 12 m off and far from the torch: the Hunter sees 6 m in the dark. An orc, for a shot that
    // has no mark flies level, at 1.6 m, over a goblin.
    const orc: Spawn = { ...at(practice.spawns[1] as Spawn, [13, 15]), character: 'orc-warrior' };
    const s = scene({ hunter: [25, 15], dummy: [8, -8], more: [orc] });
    s.keys.aim = [13, 15];
    place(s);

    expect(s.ring()).toBeNull();
    expect(s.end()).toBeCloseTo(18, 3);
  });

  it('ends at a friend who stands first, and has no ring', () => {
    const friend = { ...at(practice.spawns[0] as Spawn, [0, -2]), character: 'warrior' };
    const s = scene({ hunter: [1.5, -2], dummy: [-1.5, -2], more: [friend] });
    place(s);

    expect(s.ring()).toBeNull();
    expect(s.end()).toBeCloseTo(1.5 - entry(CHARACTERS, 'warrior').radius, 3);
  });

  it('has no ring when he has no arrow for it', () => {
    const s = scene({
      adapt: (setup) => ({
        ...setup,
        characters: setup.characters.map((spawn, id) =>
          id === HUNTER
            ? {
                ...spawn,
                character: { ...spawn.character, supplies: { ammunition: [], bandages: 0 } },
              }
            : spawn,
        ),
      }),
    });
    place(s);

    expect(s.ring()).toBeNull();
    expect(s.end()).toBeGreaterThan(1);
  });

  it('has no ring with a torch in the hand that the shot needs', () => {
    const s = scene({
      change: (room) =>
        withoutBrains({
          ...room,
          lights: [
            ...room.lights,
            {
              source: 'torch',
              position: { x: 0, y: 0, z: 0 },
              lit: true,
              mount: 'hand',
              towards: null,
              carriedBy: HUNTER,
            },
          ],
        }),
    });
    place(s);

    expect(s.ring()).toBeNull();
    expect(s.end()).toBeGreaterThan(1);
  });

  it('has its ring though the line has no room to show, right before the enemy', () => {
    const s = scene({ hunter: [0, -2], dummy: [-0.75, -2] });
    place(s);

    expect(s.ring()).toMatchObject({ whole: true });
  });

  it('has neither line nor ring with the switch off, once the key is let go, or dead', () => {
    const s = scene();
    place(s);

    s.off.add('aim');
    s.draw(1);
    expect([s.end(), s.ring()]).toEqual([0, null]);

    s.off.clear();
    s.keys.held = null;
    s.draw(1);
    expect([s.end(), s.ring()]).toEqual([0, null]);

    place(s);
    const he = s.duel.sim.characters[HUNTER];
    (he as { dead: boolean }).dead = true;
    s.draw(1);
    expect([s.end(), s.ring()]).toEqual([0, null]);
  });

  it('keeps its ring after a restart', () => {
    const s = scene();
    place(s);
    s.duel.restart();
    s.run(30);

    expect(s.ring()).toMatchObject({ whole: true, x: -1, z: -2 });
  });

  it('has no ring once he has left the run, though he still holds the key', () => {
    const s = scene({ change: withExit });
    place(s);
    expect(s.ring()).not.toBeNull();

    s.run(121, { kind: 'interact', character: HUNTER });

    expect(s.duel.ending?.escaped).toBe(true);
    expect(s.ring()).toBeNull();
  });
});

describe('the shot that he draws', () => {
  it('shows what the placing of it showed', () => {
    const s = scene({ hunter: [12, -2] });
    place(s);
    const placed = { end: s.end(), ring: s.ring() };
    expect(placed.ring).not.toBeNull();

    s.keys.held = null;
    s.run(10, ...shootAt([-1, -2]));
    expect(windup(s.duel.sim)).toBe(true);

    expect({ end: s.end(), ring: s.ring() }).toEqual(placed);
  });

  it('has its ring only once he has turned to the enemy, and none once the arrow is gone', () => {
    // He faces −x and draws to +x, where the dummy stands behind him.
    const s = scene({ hunter: [-3, -2] });
    s.run(1, ...shootAt([-1, -2]));
    expect(windup(s.duel.sim)).toBe(true);
    expect(s.ring()).toBeNull();

    s.run(20);
    expect(s.ring()).not.toBeNull();

    s.run(20);
    expect(windup(s.duel.sim)).toBe(false);
    expect([s.end(), s.ring()]).toEqual([0, null]);
  });
});

describe('the line of an enemy archer', () => {
  it('runs through whoever stands in its way, to stone, and has no ring', () => {
    const archer: Spawn = {
      ...at(practice.spawns[1] as Spawn, [-3, -2]),
      character: 'goblin-archer',
    };
    const s = scene({ hunter: [-1, -2], dummy: [8, 8], more: [archer] });
    s.run(
      20,
      { kind: 'aim', character: 2, x: -1, z: -2 },
      { kind: 'use', character: 2, skill: 'goblin-shot' },
    );
    expect(attackOf(s.duel.sim, 2)?.phase).toBe('windup');

    const line = s.app.root.children.filter(
      (child): child is pc.Entity =>
        child instanceof pc.Entity && child.name === 'aim line' && child.enabled,
    );
    const far = Math.max(
      ...line.map((piece) => piece.getLocalPosition().x + 3 + piece.getLocalScale().z),
    );
    // Far past the Hunter, who stands 2 m before it: as far as the floor there is lit.
    expect(far).toBeGreaterThan(8);
    const out = createAimLine();
    const shooter = s.duel.sim.characters[2];
    const attack = attackOf(s.duel.sim, 2);
    if (shooter && attack) aimLineOf(s.duel.sim, shooter, attack, false, 1, out);
    const last = out.count - 1;
    const { aim } = entry(SKILLS, 'goblin-shot');
    expect((out.starts[last] ?? 0) + (out.lengths[last] ?? 0)).toBeCloseTo(
      aim.kind === 'line' ? aim.length : 0,
      6,
    );
    expect(s.ring()).toBeNull();
  });
});
