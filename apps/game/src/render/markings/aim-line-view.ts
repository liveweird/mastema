// The line of an archer's draw on the floor. What it shows and how strongly is said in aim-line.ts.
import type { Sim, SimCharacter } from '@mastema/sim';
import * as pc from 'playcanvas';

import { yawDegrees } from '../characters/layout';
import { meshOf, setStrength, unlitMaterial } from '../flat';
import { AIM_PIECE, aimLengthOf, aimLineOf, createAimLine, type Drawn } from './aim-line';
import type { FlatGeometry } from './geometry';
import { OWN_WINDUP, ENEMY_WINDUP } from './look';

/** Above the floor, among the outlines of the markings, in metres. */
const HEIGHT = 0.028;
/** How wide the line is, in metres, with its soft sides. */
const WIDE = 0.13;

/** A strip from the origin 1 m along +z: full along its middle and nothing at its sides. */
function strip(): FlatGeometry {
  const positions: number[] = [];
  const alphas: number[] = [];
  for (const z of [0, 1]) {
    for (const across of [-0.5, 0, 0.5]) {
      positions.push(across * WIDE, 0, z);
      alphas.push(across === 0 ? 1 : 0);
    }
  }
  return { positions, alphas, indices: [0, 3, 4, 0, 4, 1, 1, 4, 5, 1, 5, 2] };
}

interface Piece {
  readonly entity: pc.Entity;
  readonly material: pc.StandardMaterial;
}

export interface AimLineView {
  /**
   * Draws the line of this attack, or none for `null` and for an attack that has none. `own` is the
   * player's; `share` is how much of the attacker is drawn; `endsAt` is where it ends, if not at
   * stone (`aimLineOf`).
   */
  draw(sim: Sim, attack: Drawn | null, own: boolean, share: number, endsAt?: number): void;
}

/**
 * Builds the line of one character, or returns `null` for one that aims along no line. `farthest`
 * is how far the line may run beyond what its skills state, as the player's does (`shot-sight.ts`).
 */
export function buildAimLine(
  app: pc.AppBase,
  archer: SimCharacter,
  farthest = 0,
): AimLineView | null {
  const stated = Math.max(0, ...archer.skills.map(({ id }) => aimLengthOf(archer, id)));
  if (stated === 0) return null;
  const longest = Math.max(stated, farthest);
  const mesh = meshOf(app.graphicsDevice, strip());
  const pieces: Piece[] = [];
  /** Whose colour the materials have. */
  let painted: boolean | undefined;
  const dye = (material: pc.StandardMaterial, own: boolean): void => {
    material.emissive.set(...(own ? OWN_WINDUP : ENEMY_WINDUP));
    material.update();
  };
  /** More are made only if a restart has made the line longer. */
  const piece = (place: number): Piece => {
    let found = pieces[place];
    if (found) return found;
    const material = unlitMaterial();
    if (painted !== undefined) dye(material, painted);
    const entity = new pc.Entity('aim line');
    const instance = new pc.MeshInstance(mesh, material);
    entity.addComponent('render', { meshInstances: [instance], castShadows: false });
    entity.enabled = false;
    app.root.addChild(entity);
    found = { entity, material };
    pieces[place] = found;
    return found;
  };
  for (let place = 0; place < Math.ceil(longest / AIM_PIECE); place++) piece(place);
  const line = createAimLine();
  const paint = (own: boolean): void => {
    if (painted === own) return;
    painted = own;
    for (const { material } of pieces) dye(material, own);
  };

  return {
    draw: (sim, attack, own, share, endsAt) => {
      const character = sim.characters[archer.id];
      line.count = 0;
      if (attack && character) aimLineOf(sim, character, attack, own, share, line, endsAt);
      if (line.count > 0) paint(own);
      const yaw = yawDegrees(line.dirX, line.dirZ);
      const count = Math.max(pieces.length, line.count);
      for (let place = 0; place < count; place++) {
        const strength = place < line.count ? (line.strengths[place] ?? 0) : 0;
        if (strength <= 0) {
          const drawn = pieces[place];
          if (drawn) drawn.entity.enabled = false;
          continue;
        }
        const { entity, material } = piece(place);
        const from = line.starts[place] ?? 0;
        entity.enabled = true;
        entity.setLocalPosition(
          line.x + line.dirX * from,
          line.y + HEIGHT,
          line.z + line.dirZ * from,
        );
        entity.setLocalEulerAngles(0, yaw, 0);
        entity.setLocalScale(1, 1, line.lengths[place] ?? 0);
        setStrength(material, strength);
      }
    },
  };
}
