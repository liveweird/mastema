import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS } from '../src/content';
import { SPIDER_ACTS, withTrialSpider } from '../src/debug/trial-spider';
import { createDuel } from '../src/duel';
import { readOptions } from '../src/options';
import { savedDungeon } from '../src/page/save';
import { boxesOf } from '../src/world/pieces';

const catacomb = entry(ROOMS, 'catacomb');

describe('the trial of a spider', () => {
  it('is asked for by the address, and is not saved', () => {
    expect(readOptions('room=catacomb&spider=run').spider).toBe('run');
    expect(readOptions('room=catacomb').spider).toBeNull();
    expect(savedDungeon(readOptions('dungeon=1&spider=walk'))).toBeNull();
    expect(readOptions('dungeon=1&spider=walk&resume=1').resume).toBe(false);
  });

  it('leaves the room alone without it', () => {
    expect(withTrialSpider(catacomb, null)).toBe(catacomb);
  });

  it.each(SPIDER_ACTS)('stands the Warrior and a goblin where there is room: %s', (act) => {
    const room = withTrialSpider(catacomb, act);
    const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));
    const duel = createDuel({ room, seed: 1, world });
    const [warrior, goblin] = duel.sim.characters;
    const before = { ...goblin?.position };
    for (let tick = 0; tick < 900; tick++) duel.tick();
    // The goblin only serves for scale.
    expect(goblin?.position).toEqual(before);
    expect(warrior?.dead).toBe(false);
  });
});
