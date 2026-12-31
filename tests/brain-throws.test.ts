// No brain dodges or leaps into a fall (decision 32 of docs/milestones/m4.md), held with the real
// numbers: what a brain calls a safe throw against what the movement then does, from places all over
// the room of the heights, and fights of brains there and on terraces.
import type { Room } from '@mastema/contracts';
import { type Command, type Sim, step } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS } from '../apps/game/src/content';
import { createFight } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';
import { carriesOff } from '../packages/sim/src/brain/throw';
import type { RunningSim } from '../packages/sim/src/sim';
import { type Drawn, heightsRoom, populated, terraces } from './random-rooms';

const GOBLIN = 'goblin-skirmisher';

interface Place {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * The room of the heights with one body of a kind in it, twice: as a brain sees it, and as the
 * player's commands move it. The other of each is out of the way.
 */
function bodyInHeights(who: string) {
  const room = entry(ROOMS, 'heights');
  const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));
  const fight = (control: 'brain' | 'player') => {
    const spawns: Room['spawns'] = [
      {
        character: who,
        control,
        personality: control === 'brain' && who !== 'warrior' ? who : 'average-player',
        position: { x: 3, y: 0, z: 3 },
        facing: 0,
      },
      {
        character: 'warrior',
        control: 'player',
        personality: 'average-player',
        position: { x: 9, y: 0, z: 7 },
        facing: 0,
      },
    ];
    return createFight({ ...room, spawns }, 1, world) as RunningSim;
  };
  const brain = fight('brain');
  step(brain);
  const sim = fight('player');
  const [body, other] = sim.characters;
  const fighter = sim.combat[0];
  const view = brain.views[0];
  if (!body || !other || !fighter || !view) throw new Error('There are not two');
  other.dead = true;
  const fresh = JSON.stringify(fighter);

  /** Puts both at the place. */
  const put = (at: Place): void => {
    Object.assign(view.own.position, at);
    Object.assign(body.position, at);
    Object.assign(fighter, JSON.parse(fresh));
    Object.assign(body.intent, {
      move: { x: 0, z: 0 },
      aiming: false,
      request: 'none',
      skill: '',
      guard: false,
    });
  };
  /** Whether the movement drops it, when it is thrown along the unit vector x, z. */
  const falls = (kind: 'dodge' | 'lunge', x: number, z: number): boolean => {
    Object.assign(body.facing, { x, z });
    const first: Command[] =
      kind === 'dodge'
        ? [
            { kind: 'move', character: 0, x, z, pace: 'walk' },
            { kind: 'dodge', character: 0 },
          ]
        : [{ kind: 'use', character: 0, skill: 'goblin-lunge' }];
    for (let tick = 0; tick < 70; tick += 1) {
      step(sim, tick === 0 ? first : []);
      if (sim.events.some((event) => event.kind === 'fell')) return true;
      if (tick > 2 && sim.tick >= fighter.recoversAt) break;
    }
    return false;
  };
  const calledSafe = (kind: 'dodge' | 'lunge', x: number, z: number): boolean => {
    if (kind === 'dodge') {
      return !carriesOff(view, x, z, view.own.dodgeDistance, view.own.dodgeTicks);
    }
    const lunge = view.own.moves.find(({ leap }) => leap > 0);
    if (!lunge) throw new Error('It has no lunge');
    return !carriesOff(view, x, z, lunge.leap, lunge.active);
  };
  const stands = (x: number, z: number): Place | null => {
    const y = world.ground(0, { x, y: 3.1, z });
    if (!(y > -Infinity) || y > 3.05) return null;
    const at = { x, y, z };
    const shape = { radius: body.stats.radius + 0.01, height: body.stats.height };
    const hit = { fraction: 0, normalX: 0, normalZ: 0 };
    return world.sweep(shape, at, at, hit) ? null : at;
  };
  return { put, falls, calledSafe, stands };
}

const unit = (x: number, z: number) => ({ x: x / Math.hypot(x, z), z: z / Math.hypot(x, z) });

describe('a throw that a brain calls safe', () => {
  it('is none where it slides off the side of a stair', () => {
    const goblin = bodyInHeights(GOBLIN);
    const way = unit(-1, 1);
    goblin.put({ x: -3.3, y: -1.5, z: 1.2 });
    const safe = goblin.calledSafe('lunge', way.x, way.z);

    expect(goblin.falls('lunge', way.x, way.z)).toBe(true);
    expect(safe).toBe(false);
  });

  it.each(['goblin-skirmisher', 'goblin-archer', 'orc-warrior', 'orc-brute', 'warrior'])(
    'never ends in a fall, wherever the %s stands in the heights',
    { timeout: 300_000 },
    (who) => {
      const one = bodyInHeights(who);
      const kinds = who === GOBLIN ? (['dodge', 'lunge'] as const) : (['dodge'] as const);
      const wrong: string[] = [];
      let fine = 0;
      let refused = 0;
      // Every 1.2 m, in 16 directions.
      for (let x = -9.55; x <= 9.8; x += 1.2) {
        for (let z = -7.55; z <= 7.8; z += 1.2) {
          const at = one.stands(x, z);
          if (!at) continue;
          for (let turn = 0; turn < 16; turn += 1) {
            const way = unit(Math.cos((turn * Math.PI) / 8), Math.sin((turn * Math.PI) / 8));
            for (const kind of kinds) {
              one.put(at);
              const safe = one.calledSafe(kind, way.x, way.z);
              if (!one.falls(kind, way.x, way.z)) {
                fine += 1;
                if (!safe) refused += 1;
              } else if (safe) {
                wrong.push(`${kind} from ${x.toFixed(2)},${z.toFixed(2)} turn ${String(turn)}`);
              }
            }
          }
        }
      }

      expect(wrong).toEqual([]);
      // Refused are those that would end on a rim.
      expect(refused / fine).toBeLessThan(0.06);
    },
  );
});

/** How many of those with a brain fall in a fight of this room. */
function falls(drawn: Drawn, seed: number, near: boolean): number {
  const room = populated(drawn, seed, near);
  const sim: Sim = createFight(room, seed, new FakeWorld(boxesOf(room, PIECES, BURNABLES)));
  let fallen = 0;
  for (let tick = 0; tick < 2400; tick += 1) {
    step(sim);
    fallen += sim.events.filter((event) => event.kind === 'fell').length;
    if (sim.events.some((event) => event.kind === 'ended')) break;
  }
  return fallen;
}

describe('a fight of brains', () => {
  // Each of these had a fall in it.
  it.each([
    ['heights', 13, 5],
    ['heights', 355, 1],
    ['terraces', 46, 1],
    ['terraces', 65, 2],
    ['terraces', 117, 1],
    ['terraces', 169, 5],
    ['terraces', 203, 2],
    ['terraces', 208, 4],
  ] as const)('drops none of them: %s %i, cast %i', (kind, number, cast) => {
    const drawn = kind === 'heights' ? heightsRoom(number) : terraces(number);
    const near = cast % 2 === 0;

    expect(falls(drawn, number * 100 + cast, near)).toBe(0);
  });
});
