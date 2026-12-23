import * as pc from 'playcanvas';
import { glowMaterial, seededRandom, stoneMaterial } from './materials';
import type { Options } from './options';

const HALF_WIDTH = 14;
const HALF_DEPTH = 10;
const FLAME_COLOUR = new pc.Color(1, 0.55, 0.22);

export interface Room {
  readonly update: (time: number) => void;
}

type Shape = 'box' | 'cylinder' | 'sphere' | 'capsule' | 'cone';

export function buildRoom(app: pc.AppBase, options: Options): Room {
  const random = seededRandom(7);
  const floorStone = stoneMaterial(app.graphicsDevice, [0.82, 0.8, 0.78], 11);
  const wallStone = stoneMaterial(app.graphicsDevice, [0.74, 0.72, 0.74], 23);
  const bone = stoneMaterial(app.graphicsDevice, [1, 0.92, 0.76], 37);
  const hide = stoneMaterial(app.graphicsDevice, [0.55, 0.78, 0.42], 41);

  const add = (shape: Shape, material: pc.Material, position: pc.Vec3, scale: pc.Vec3, turn = 0): pc.Entity => {
    const entity = new pc.Entity();
    entity.addComponent('render', { type: shape, material, castShadows: true, receiveShadows: true });
    entity.setLocalPosition(position);
    entity.setLocalScale(scale);
    entity.setLocalEulerAngles(0, turn, 0);
    app.root.addChild(entity);
    return entity;
  };

  // Uneven flagstones, about 560 separate pieces.
  for (let x = -HALF_WIDTH; x < HALF_WIDTH; x++) {
    for (let z = -HALF_DEPTH; z < HALF_DEPTH; z++) {
      const lift = random() * 0.05;
      add('box', floorStone, new pc.Vec3(x + 0.5, -0.15 + lift, z + 0.5), new pc.Vec3(0.97, 0.3, 0.97), Math.floor(random() * 4) * 90);
    }
  }
  // Two far walls in large blocks; the near sides stay open to the camera.
  for (let row = 0; row < 5; row++) {
    for (let x = -HALF_WIDTH; x < HALF_WIDTH; x += 2) {
      add('box', wallStone, new pc.Vec3(x + 1, row * 0.9 + 0.45, -HALF_DEPTH - 0.5 + random() * 0.08), new pc.Vec3(1.96, 0.87, 1));
    }
    for (let z = -HALF_DEPTH; z < HALF_DEPTH; z += 2) {
      add('box', wallStone, new pc.Vec3(-HALF_WIDTH - 0.5 + random() * 0.08, row * 0.9 + 0.45, z + 1), new pc.Vec3(1, 0.87, 1.96));
    }
  }
  // Pillars, sarcophagi and scattered bones.
  for (const x of [-9, -3, 3, 9]) {
    for (const z of [-5, 4]) {
      add('box', wallStone, new pc.Vec3(x, 0.25, z), new pc.Vec3(1.5, 0.5, 1.5));
      add('cylinder', wallStone, new pc.Vec3(x, 2.3, z), new pc.Vec3(1, 3.8, 1));
      add('box', wallStone, new pc.Vec3(x, 4.35, z), new pc.Vec3(1.5, 0.4, 1.5));
    }
  }
  for (const x of [-6, 0, 6]) {
    add('box', wallStone, new pc.Vec3(x, 0.45, -8), new pc.Vec3(1.2, 0.9, 2.4));
    add('box', bone, new pc.Vec3(x + 0.12, 0.98, -8), new pc.Vec3(1.3, 0.16, 2.5), 6);
  }
  for (let i = 0; i < 120; i++) {
    const shape: Shape = i % 3 === 0 ? 'sphere' : 'capsule';
    const size = 0.12 + random() * 0.14;
    const place = new pc.Vec3((random() * 2 - 1) * 13, 0.12, (random() * 2 - 1) * 9);
    const piece = add(shape, bone, place, new pc.Vec3(size, size * (shape === 'sphere' ? 1 : 1.6), size));
    piece.setLocalEulerAngles(90, random() * 360, 0);
  }

  // Eight simple figures that keep every shadow map changing.
  const figures = Array.from({ length: 8 }, (_, i) => {
    const figure = new pc.Entity();
    const part = (shape: Shape, y: number, scale: pc.Vec3): void => {
      const entity = new pc.Entity();
      entity.addComponent('render', { type: shape, material: i === 0 ? bone : hide, castShadows: true });
      entity.setLocalPosition(0, y, 0);
      entity.setLocalScale(scale);
      figure.addChild(entity);
    };
    part('capsule', 0.9, new pc.Vec3(0.55, 0.85, 0.4));
    part('sphere', 1.65, new pc.Vec3(0.36, 0.4, 0.36));
    part('box', 1.0, new pc.Vec3(1.1, 0.14, 0.14));
    app.root.addChild(figure);
    return figure;
  });

  // Flames: number 0 is the player's torch and moves; the rest are braziers.
  const brazierSpots: readonly (readonly [number, number])[] = [
    [-12, -8], [12, -8], [-6, -2], [6, -2], [-12, 7], [0, 7], [12, 6], [0, -6], [-9, 2], [9, 2], [3, 1],
    [-3, -8], [6, 8], [-6, 6], [11, -1],
  ];
  const flameGlow = glowMaterial(FLAME_COLOUR, 14);
  const flames = Array.from({ length: options.flames }, (_, i) => {
    const flame = new pc.Entity();
    flame.addComponent('light', {
      type: 'omni', color: FLAME_COLOUR, intensity: 3.2, range: 10,
      castShadows: true, shadowBias: 0.2, normalOffsetBias: 0.05,
      falloffMode: pc.LIGHTFALLOFF_INVERSESQUARED,
    });
    const core = new pc.Entity();
    core.addComponent('render', { type: 'cone', material: flameGlow, castShadows: false });
    core.setLocalScale(0.2, 0.42, 0.2);
    flame.addChild(core);
    const spot = brazierSpots[(i - 1 + brazierSpots.length) % brazierSpots.length] ?? [0, 0];
    if (i > 0) {
      flame.setLocalPosition(spot[0], 1.55, spot[1]);
      add('cylinder', wallStone, new pc.Vec3(spot[0], 0.55, spot[1]), new pc.Vec3(0.35, 1.1, 0.35));
    }
    app.root.addChild(flame);
    return flame;
  });

  // Fungus and runes: many dim lights without shadows.
  const fungus = new pc.Color(0.2, 0.9, 0.7);
  const rune = new pc.Color(0.6, 0.15, 0.95);
  const fungusGlow = glowMaterial(fungus, 2.5);
  const runeGlow = glowMaterial(rune, 4);
  for (let i = 0; i < options.glows; i++) {
    const isRune = i % 3 === 0;
    const x = (random() * 2 - 1) * 13;
    const glow = new pc.Entity();
    glow.addComponent('light', { type: 'omni', color: isRune ? rune : fungus, intensity: 0.7, range: 3, castShadows: false });
    glow.setLocalPosition(x, isRune ? 1.8 : 0.35, isRune ? -9.6 : (random() * 2 - 1) * 9);
    const core = new pc.Entity();
    core.addComponent('render', { type: isRune ? 'box' : 'sphere', material: isRune ? runeGlow : fungusGlow, castShadows: false });
    core.setLocalScale(isRune ? 0.3 : 0.16, isRune ? 0.6 : 0.1, isRune ? 0.04 : 0.16);
    if (isRune) core.setLocalPosition(0, 0, -0.32);
    glow.addChild(core);
    app.root.addChild(glow);
  }

  return {
    update(time) {
      figures.forEach((figure, i) => {
        const angle = time * (0.25 + i * 0.03) + i * 1.7;
        const reach = i === 0 ? 3 : 3 + i;
        figure.setLocalPosition(Math.cos(angle) * reach, 0, Math.sin(angle) * Math.min(reach, 7) * 0.8 + 1);
        figure.setLocalEulerAngles(0, (-angle * 180) / Math.PI, 0);
      });
      const player = figures[0]?.getLocalPosition();
      flames.forEach((flame, i) => {
        if (i === 0 && player) flame.setLocalPosition(player.x + 0.7, 1.7, player.z + 0.2);
        const flicker = 1 + 0.14 * Math.sin(time * 11 + i * 2.1) + 0.09 * Math.sin(time * 23.7 + i * 5.3);
        if (flame.light) flame.light.intensity = 3.2 * flicker;
      });
    },
  };
}
