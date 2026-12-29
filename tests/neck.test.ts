// The head of one who is tired is pushed forwards: it must not come off his body.
import { describe, expect, it } from 'vitest';

import { GUARDED } from '../apps/game/src/render/characters/tired';
import { ENEMIES, holdTired, LUNGS, readDrawn, stancesOf } from './drawn';

describe.each(ENEMIES)('the head of $id when it is tired', (look) => {
  it.each(stancesOf(look))('is on its body while it is %s, as without', async (_, all) => {
    const drawn = await readDrawn(look);
    const off: string[] = [];
    let on = 0;
    for (const stance of all) {
      const [gait, doing] = stance;
      holdTired(drawn, look, stance, 0, 0);
      if (!drawn.headTouches()) continue;
      on++;
      for (const breath of LUNGS) {
        holdTired(drawn, look, stance, doing.kind === 'guard' ? GUARDED : 1, breath);
        if (drawn.headTouches()) continue;
        off.push(
          `breath ${breath.toFixed(2)}, ${gait.stride?.clip ?? 'still'} ${String(gait.time)}`,
        );
      }
    }
    // Or nothing was asked.
    expect(on).toBeGreaterThan(0);
    expect(off.length, `${String(off.length)} off\n${off.slice(0, 12).join('\n')}`).toBe(0);
  });
});
