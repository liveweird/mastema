// What the HUD says of a flask of oil: its slot with the count, and the words of the free hand.
import type { Command } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, FEEL, PIECES } from '../src/content';
import { createDuel, type Duel } from '../src/duel';
import { createHudReader } from '../src/hud/state';
import { createPlayerView } from '../src/render/view';
import { worldBoxesOf } from '../src/world/pieces';
import { withFlasks } from './oil';

const NUMBERS = entry(FEEL, 'standard').view;
const WARRIOR = 0;
const OIL = 'oil-flask';

const interact: Command = { kind: 'interact', character: WARRIOR };
const toss: Command = { kind: 'use', character: WARRIOR, skill: OIL };

function newHud(room = withFlasks(2)) {
  const world = new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES));
  const duel = createDuel({ room, seed: 1, world });
  const read = createHudReader(duel, WARRIOR, createPlayerView(duel, WARRIOR, NUMBERS));
  duel.tick();
  return { duel, read };
}

function run(duel: Duel, ticks: number, ...commands: Command[]): void {
  duel.play(commands);
  for (let tick = 0; tick < ticks; tick++) duel.tick();
}

const oil = (view: ReturnType<ReturnType<typeof createHudReader>>) =>
  view.slots.find((each) => each.skill === OIL);

describe('the slot of the oil', () => {
  it('counts the flasks that he carries, from 0 to 2 and down as he throws', () => {
    const { duel, read } = newHud();
    expect(oil(read())).toMatchObject({ stock: 0, refusal: 'supplies', unusable: true });

    run(duel, 60, interact);
    expect(oil(read())).toMatchObject({
      stock: 1,
      refusal: null,
      picture: 'icon/item/oil-flask',
    });

    run(duel, 60, interact);
    expect(oil(read())?.stock).toBe(2);

    run(duel, 60, toss);
    expect(oil(read())?.stock).toBe(1);
  });

  it('is not there in a run without a flask', () => {
    const { read } = newHud(withFlasks(0));

    expect(oil(read())).toBeUndefined();
  });

  it.each([
    ['a run with the slot', 2],
    ['a run without a flask', 0],
  ])('says that he has none as its key gets nothing, in %s', (_, flasks) => {
    const { duel, read } = newHud(withFlasks(flasks));

    run(duel, 1, toss);

    expect(read().hand).toEqual({ ask: false, text: 'No flask of oil' });
  });

  it('has the free hand offer to set dark oil alight', () => {
    const { duel, read } = newHud(withFlasks(1, { lit: false }));
    run(duel, 60, interact);
    // Thrown from a dark hand at his own feet, it lies dark; then he lights his torch.
    run(duel, 60, { kind: 'aim', character: WARRIOR, x: 2.4, z: -4.3 }, toss);
    run(duel, 10, { kind: 'aim', character: WARRIOR, x: 3, z: -5.5 });
    expect(read().hand.text).toBe('Light your torch');
    run(duel, 150, interact);

    expect(read().hand).toEqual({ ask: true, text: 'Set the oil alight' });
  });
});
