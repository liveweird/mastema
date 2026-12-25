// The blind fan: a faint dark patch on the floor over the part of his sight that a wound has taken
// from the player's character, on each side from the new edge of his cone to the old one. It lies on
// the floor as a marking does.
import type { Feel } from '@mastema/contracts';
import * as pc from 'playcanvas';

import type { Switches } from '../../debug/picture';
import type { Duel, Pose } from '../../duel';
import { createFlatShape, layAt, setStrength, unlitMaterial } from '../flat';
import { blindGeometry } from './geometry';

/** Where it begins, beside his body, in metres. */
const FROM = 0.7;
/** Above the floor, under the edges of the cone and the markings of attacks, in metres. */
const HEIGHT = 0.012;

/**
 * Returns a function that lays the fan by him, `part` of the way through the last tick, while his
 * cone is narrower than it was and the switch `blind` is on. It runs every frame.
 */
export function buildBlind(
  app: pc.AppBase,
  duel: Duel,
  player: number,
  numbers: Feel['view']['lostSight'],
  isOn: Switches['isOn'],
): (part: number) => void {
  const material = unlitMaterial();
  const { entity, reshape } = createFlatShape(app, 'blind fan', material);
  entity.enabled = false;
  const pose: Pose = { x: 0, y: 0, z: 0, facingX: 0, facingZ: 1 };
  /** What its mesh was made for. */
  const made = { full: 0, now: 0, reach: 0 };
  return (part) => {
    const who = duel.sim.characters[player];
    const full = who?.base.sight.cone ?? 0;
    const now = who?.stats.sight.cone ?? 0;
    entity.enabled = isOn('blind') && who?.dead === false && now < full;
    if (!entity.enabled) return;
    const { fanReach: reach, fanOpacity } = numbers;
    if (full !== made.full || now !== made.now || reach !== made.reach) {
      Object.assign(made, { full, now, reach });
      reshape(blindGeometry(full, now, { from: FROM, to: reach }));
    }
    setStrength(material, fanOpacity);
    duel.poseBetween(player, part, pose);
    layAt(entity, pose, HEIGHT);
  };
}
