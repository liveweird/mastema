// What lies on the floor for the player to know of those he does not see: a ring where one is heard,
// a broken one where one he saw was noticed last. They give their own faint light and light nothing.
import { lightLevelAt } from '@mastema/sim';
import * as pc from 'playcanvas';

import type { Duel } from '../../duel';
import { meshOf, setStrength, unlitMaterial, type Under } from '../flat';
import { arcsGeometry, type MarkLook, rememberedLook, ringLook } from './floor-marks';
import type { PlayerView } from './index';
import type { FloorMark } from './limited-view';

/** Ash: neither the blood of an enemy's marking nor the bone and iron of the player's. */
const COLOUR = new pc.Color(0.55, 0.62, 0.7);
/** Above the floor and above the markings of attacks, in metres. */
const HEIGHT = 0.038;

interface Drawn {
  readonly entity: pc.Entity;
  readonly material: pc.StandardMaterial;
}

/** What stands for one character. */
interface Marks {
  readonly rings: readonly Drawn[];
  readonly remembered: Drawn;
}

export interface MarksView {
  /** Brings the marks up to the fight, `part` of the way through its last tick. */
  readonly draw: (part: number) => void;
  /** The mark that is drawn for a character, as the engine has it. */
  readonly drawn: (id: number) => 'heard' | 'remembered' | null;
}

export function buildMarks(app: Under, duel: Duel, view: PlayerView): MarksView {
  // Both are drawn at a radius of 1 and scaled.
  const ring = meshOf(app.graphicsDevice, arcsGeometry(1, 0.14, 1, 360));
  const broken = meshOf(app.graphicsDevice, arcsGeometry(1, 0.28, 4, 58));
  const add = (name: string, mesh: pc.Mesh): Drawn => {
    const material = unlitMaterial();
    material.emissive = COLOUR;
    material.update();
    const entity = new pc.Entity(name);
    const instance = new pc.MeshInstance(mesh, material);
    entity.addComponent('render', { meshInstances: [instance], castShadows: false });
    entity.enabled = false;
    app.root.addChild(entity);
    return { entity, material };
  };
  const all: Marks[] = duel.sim.characters.map(() => ({
    rings: Array.from({ length: view.ringSlots }, () => add('heard', ring)),
    remembered: add('remembered', broken),
  }));

  const mark: FloorMark = { x: 0, y: 0, z: 0, age: 0, strength: 0 };
  const look: MarkLook = { size: 0, alpha: 0 };
  /** Puts one where `mark` says, as `look` says. */
  const place = ({ entity, material }: Drawn): void => {
    entity.setLocalPosition(mark.x, mark.y + HEIGHT, mark.z);
    entity.setLocalScale(look.size, 1, look.size);
    setStrength(material, look.alpha);
  };

  return {
    draw: (part) => {
      for (let id = 0; id < all.length; id++) {
        const marks = all[id];
        if (!marks) continue;
        for (let slot = 0; slot < marks.rings.length; slot++) {
          const drawn = marks.rings[slot];
          if (!drawn) continue;
          drawn.entity.enabled = view.ring(id, slot, part, mark);
          if (!drawn.entity.enabled) continue;
          ringLook(mark, look);
          place(drawn);
        }
        const { remembered } = marks;
        remembered.entity.enabled = view.remembered(id, part, mark);
        if (!remembered.entity.enabled) continue;
        rememberedLook(mark, lightLevelAt(duel.sim, mark), look);
        place(remembered);
      }
    },
    drawn: (id) => {
      const marks = all[id];
      if (marks?.rings.some(({ entity }) => entity.enabled)) return 'heard';
      return marks?.remembered.entity.enabled ? 'remembered' : null;
    },
  };
}
