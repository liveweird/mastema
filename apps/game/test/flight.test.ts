// The way of a thrown torch, which the game reads from the simulation and never writes.
import type { Command } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, COMBAT_RULES, entry, PIECES, ROOMS } from '../src/content';
import { createDuel } from '../src/duel';
import { landedOn, thrownOf } from '../src/flight';
import { boxesOf } from '../src/world/pieces';
import { withoutBrains } from './rooms';

const room = withoutBrains(entry(ROOMS, 'catacomb'));
const FLIES = Math.round(entry(COMBAT_RULES, 'rules').torch.throw.seconds * 60);
const aim: Command = { kind: 'aim', character: 0, x: 3, z: 0 };

describe('a thrown torch', () => {
  it('is in the air from the throw until it lands, and says on which tick it did', () => {
    const duel = createDuel({
      room,
      seed: 1,
      world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)),
    });
    const torch = () => {
      const light = duel.sim.lights[0];
      if (!light) throw new Error('The catacomb has no torch');
      return light;
    };
    duel.tick();
    expect(thrownOf(torch())).toBeNull();

    duel.play([aim, { kind: 'throw', character: 0 }]);
    duel.tick();
    const thrown = thrownOf(torch());

    expect(thrown?.since).toBe(duel.sim.tick);
    expect(thrown?.to.x).toBeCloseTo(3, 6);
    expect(landedOn(torch(), duel.sim.tick)).toBe(false);

    while (thrownOf(torch()) && duel.sim.tick < 600) duel.tick();
    expect(duel.sim.tick).toBe((thrown?.since ?? 0) + FLIES);
    expect(landedOn(torch(), duel.sim.tick)).toBe(true);
    duel.tick();
    expect(landedOn(torch(), duel.sim.tick)).toBe(false);
  });
});
