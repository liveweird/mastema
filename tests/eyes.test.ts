// In the dark its eyes are how the player knows where an enemy is and which way it faces: what the
// camera sees of them as it is, it sees all through every breath of one who is tired.
import { describe, expect, it } from 'vitest';

import { GUARDED } from '../apps/game/src/render/characters/tired';
import { ENEMIES, holdTired, LUNGS, readDrawn, stancesOf } from './drawn';

/** This much of an eye is seen, at the least, when it is seen: two of the nine points of it. */
const SEEN = 0.2;
/** How far it faces from the camera, in degrees: to either side, and at it. */
const TURNED = [-60, -30, 0, 30, 60];

describe.each(ENEMIES)('the eyes of $id when it is tired', (look) => {
  it.each(stancesOf(look))('are seen while it is %s, if they are seen without', async (_, all) => {
    const drawn = await readDrawn(look);
    const { eyesSeen } = drawn;
    const lost: string[] = [];
    let seen = 0;
    for (const stance of all) {
      const [gait, doing] = stance;
      holdTired(drawn, look, stance, 0, 0);
      const fresh = TURNED.map((turned) => eyesSeen(turned));
      seen += fresh.flat().filter((part) => part >= SEEN).length;
      for (const breath of LUNGS) {
        holdTired(drawn, look, stance, doing.kind === 'guard' ? GUARDED : 1, breath);
        TURNED.forEach((turned, i) => {
          eyesSeen(turned).forEach((part, eye) => {
            if (part >= SEEN || (fresh[i]?.[eye] ?? 0) < SEEN) return;
            lost.push(
              `eye ${String(eye)} at ${String(turned)}, breath ${breath.toFixed(2)}, ` +
                `${gait.stride?.clip ?? 'still'} ${gait.time.toFixed(2)}`,
            );
          });
        });
      }
    }
    // Or nothing was asked.
    expect(seen).toBeGreaterThan(0);
    expect(lost.length, `${String(lost.length)} lost\n${lost.slice(0, 12).join('\n')}`).toBe(0);
  });
});
