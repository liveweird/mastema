import type { Atmosphere } from '@mastema/contracts';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { ATMOSPHERES, BURNABLES, entry, FEEL, PIECES, ROOMS } from '../src/content';
import { createSwitches, FRAME_SWITCHES, type Switch } from '../src/debug/picture';
import { createDuel, type Duel } from '../src/duel';
import { BEAM_SHOWS, beamShare } from '../src/render/beam';
import {
  applyAtmosphere,
  applyWound,
  atlasSplit,
  type DrawnFrame,
  withSoftBeams,
  type WoundFrame,
} from '../src/render/frame';
import { buildBlind } from '../src/render/markings/blind';
import { buildCone } from '../src/render/view/cone';
import { depthOf, followWound } from '../src/render/wound';
import { boxesOf } from '../src/world/pieces';
import { headlessApp } from './headless';
import { strikeUntil, withBrute } from './rooms';

/** What the engine starts with, as far as an atmosphere sets it. */
function newFrame(): DrawnFrame {
  return {
    rendering: { toneMapping: pc.TONEMAP_LINEAR },
    bloom: { enabled: true, intensity: 0 },
    ssao: { enabled: true, type: pc.SSAOTYPE_NONE },
    volumetricFog: {
      enabled: false,
      density: 0.01,
      heightFalloff: 0.05,
      tint: new pc.Color(1, 1, 1),
      localIntensity: 1,
      localSteps: 12,
      scale: 0.5,
    },
    vignette: { enabled: true, intensity: 0 },
    grading: { enabled: false, saturation: 1, contrast: 1 },
  };
}

function drawn(atmosphere: Atmosphere, off: Parameters<typeof applyAtmosphere>[2] = []) {
  const frame = newFrame();
  applyAtmosphere(frame, atmosphere, off);
  return frame;
}

const named = (id: string): Atmosphere => entry(ATMOSPHERES, id);

describe('an atmosphere', () => {
  // The numbers of the first two milestones, which the two reference pictures are drawn with.
  it('is as before under plain', () => {
    expect(drawn(named('plain'))).toEqual({
      rendering: { toneMapping: pc.TONEMAP_ACES },
      bloom: { enabled: true, intensity: 0.01 },
      ssao: { enabled: true, type: pc.SSAOTYPE_LIGHTING },
      volumetricFog: {
        enabled: true,
        density: 0.04,
        heightFalloff: 0.25,
        tint: new pc.Color(1, 1, 1),
        localIntensity: 0.5,
        localSteps: 12,
        scale: 0.5,
      },
      vignette: { enabled: true, intensity: 0 },
      // Off, for even a grading that changes nothing goes through the shader.
      grading: { enabled: false, saturation: 1, contrast: 1 },
    });
    expect(named('plain')).toMatchObject({
      ambient: [0.004, 0.0045, 0.006],
      exposure: 1,
      shadows: { atlas: 2048 },
    });
  });

  it('lays nothing over the light under calibration', () => {
    const frame = drawn(named('calibration'));

    expect(named('calibration').exposure).toBe(0.5);
    expect(frame.rendering.toneMapping).toBe(pc.TONEMAP_LINEAR);
    expect(frame.volumetricFog.enabled).toBe(false);
    expect(frame.bloom.intensity).toBe(0);
    expect(frame.ssao.type).toBe(pc.SSAOTYPE_NONE);
    expect(frame.vignette.intensity).toBe(0);
    expect(frame.grading.enabled).toBe(false);
  });

  // The engine adds contrast to the light itself: `0.5 + (light - 0.5) * contrast`. Above 1 that
  // cuts what is dim off to black, though the light level is not 0, and below 1 it greys the dark.
  it.each(Object.values(ATMOSPHERES))('$id leaves the dark as it is', ({ contrast }) => {
    expect(contrast).toBe(1);
  });

  it('gives the catacomb its tint, its vignette and its colours', () => {
    // Read from content, for these numbers are tuned.
    const { fog, vignette, saturation, contrast } = named('catacomb');
    const frame = drawn(named('catacomb'));
    const { tint } = frame.volumetricFog;

    expect([tint.r, tint.g, tint.b]).toEqual(fog.tint);
    expect(frame.vignette).toEqual({ enabled: true, intensity: vignette });
    expect(frame.grading).toEqual({ enabled: true, saturation, contrast });
  });
});

describe('a switch of the picture', () => {
  const effects = (frame: DrawnFrame) => ({
    fog: frame.volumetricFog.enabled,
    bloom: frame.bloom.enabled,
    occlusion: frame.ssao.enabled,
    vignette: frame.vignette.enabled,
    grading: frame.grading.enabled,
  });

  it('is there for every effect', () => {
    expect(Object.keys(effects(newFrame())).sort()).toEqual([...FRAME_SWITCHES].sort());
  });

  it.each(FRAME_SWITCHES)('turns %s off and leaves the others on', (name) => {
    const all = effects(drawn(named('catacomb')));

    expect(Object.values(all)).toEqual(FRAME_SWITCHES.map(() => true));
    expect(effects(drawn(named('catacomb'), [name]))).toEqual({ ...all, [name]: false });
  });
});

describe('the texture of the shadows', () => {
  it.each([
    [0, 1],
    [1, 1],
    [2, 2],
    [4, 2],
    [5, 3],
    [8, 3],
    // More lights than may cast at once need no more room.
    [30, 3],
  ])('has room for %i lights with %i fields along each side', (casters, split) => {
    expect(atlasSplit(casters, 8)).toBe(split);
  });
});

describe('the beam of a shaft', () => {
  it('comes out of the dark below its light and is whole well above a head', () => {
    expect(beamShare(0)).toBe(0);
    expect(beamShare(BEAM_SHOWS.from)).toBe(0);
    expect(beamShare(BEAM_SHOWS.whole)).toBe(1);
    for (let along = 0; along < 5; along += 0.1) {
      expect(beamShare(along + 0.1)).toBeGreaterThanOrEqual(beamShare(along));
    }
    // A shaft hangs 6.5 m up.
    expect(6.5 - BEAM_SHOWS.whole).toBeGreaterThan(2);
  });

  it('is drawn so by the shader of the engine, and only for a light with a cone', () => {
    const cone =
      'atten = atten * getSpotEffect(uniform.uVolLightDir.xyz, uniform.uVolLightSpot.x, uniform.uVolLightSpot.y, lightDirNorm);';
    const chunk = `before\nif (spot) {\n${cone}\n}\nafter`;

    const soft = withSoftBeams(chunk);

    expect(soft).toMatch(/^before\nif \(spot\) \{/);
    expect(soft).toMatch(
      /atten = atten \* smoothstep\(0\.600, 3\.400, dot\(lightVec, .*\)\);\n\}\nafter$/,
    );
    // Once, however often the fog is set anew.
    expect(withSoftBeams(soft)).toBe(soft);
  });

  it.each([undefined, 'another shader'])('stops the game when the engine has %s', (chunk) => {
    expect(() => withSoftBeams(chunk)).toThrow('beam');
  });
});

const WOUND = entry(FEEL, 'standard').view.lostSight;

const newWoundFrame = (): WoundFrame => ({
  ...newFrame(),
  dof: {
    enabled: false,
    nearBlur: false,
    highQuality: true,
    focusDistance: 100,
    focusRange: 10,
    blurRadius: 3,
  },
});

function wounded(
  atmosphere: string,
  hurt: boolean,
  off: readonly Switch[] = [],
  warm = false,
): WoundFrame {
  const frame = newWoundFrame();
  applyAtmosphere(frame, named(atmosphere), off);
  applyWound(frame, named(atmosphere), WOUND, { hurt, warm }, off);
  return frame;
}

/** How far out of focus the engine draws what is so deep in the picture: 0 for sharp, 1 at most. */
function blurAt({ focusDistance, focusRange }: WoundFrame['dof'], depth: number): number {
  const off = Math.abs(depth - focusDistance) - focusRange / 2;
  return Math.min(1, Math.max(0, off / focusRange));
}

describe('the frame for a head wound', () => {
  it.each(['plain', 'catacomb'])('blurs and darkens the edge under %s', (atmosphere) => {
    const frame = wounded(atmosphere, true);

    expect(frame.dof).toMatchObject({
      enabled: true,
      nearBlur: true,
      focusRange: WOUND.sharp,
      blurRadius: WOUND.blur,
    });
    expect(frame.vignette.intensity).toBeCloseTo(named(atmosphere).vignette + WOUND.darken, 9);
  });

  it.each(['plain', 'catacomb'])('is as before under %s without a wound', (atmosphere) => {
    const frame = wounded(atmosphere, false);

    expect(frame).toEqual({ ...drawn(named(atmosphere)), dof: newWoundFrame().dof });
  });

  it('is as before with `off=blur,blind`', () => {
    expect(wounded('plain', true, ['blur', 'blind'])).toEqual(
      wounded('plain', false, ['blur', 'blind']),
    );
  });

  it('blurs what is nearer and farther than he is, and not him', () => {
    const { dof } = wounded('plain', true);
    dof.focusDistance = 23;

    expect(blurAt(dof, 23)).toBe(0);
    expect(blurAt(dof, 15)).toBeGreaterThan(0.5);
    expect(blurAt(dof, 31)).toBeGreaterThan(0.5);
    expect(dof.highQuality).toBe(false);
  });

  it('can warm the blur without showing any of it', () => {
    const frame = wounded('plain', false, [], true);

    expect(frame.dof.enabled).toBe(true);
    for (const depth of [1, 23, 60]) expect(blurAt(frame.dof, depth)).toBe(0);
    expect(frame.vignette.intensity).toBeCloseTo(named('plain').vignette, 4);
    expect(wounded('plain', false, ['blur'], true).dof.enabled).toBe(false);
  });

  it('takes the depth of a point along the line of the camera', () => {
    const view = { eye: { x: 0, y: 3, z: 4 }, target: { x: 0, y: 0, z: 0 } };

    expect(depthOf(view, view.target)).toBeCloseTo(5, 9);
    // Across the line it is no farther.
    expect(depthOf(view, { x: 7, y: 0, z: 0 })).toBeCloseTo(5, 9);
    expect(depthOf(view, { x: 0, y: 0, z: -5 })).toBeCloseTo(9, 9);
  });
});

/** The practice room with a brute, everyone commanded by the test, and its picture without pixels. */
function wounds() {
  const room = withBrute(entry(ROOMS, 'practice'));
  const duel = createDuel({
    room,
    seed: 1,
    world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)),
  });
  const switches = createSwitches([], () => undefined);
  return { duel, switches, app: headlessApp() };
}

const slam = (duel: Duel): void => {
  strikeUntil(duel, 1, 'brute-slam', 'head-wound');
};
const smash = (duel: Duel): void => {
  strikeUntil(duel, 0, 'overhead-smash', 'head-wound');
};

/** The degrees from straight ahead, the widest and the narrowest, at which a flat shape shows. */
function spread(app: pc.AppBase, name: string): { widest: number; narrowest: number } {
  const entity = app.root.findByName(name) as pc.Entity;
  const [instance] = entity.render?.meshInstances ?? [];
  const positions: number[] = [];
  instance?.mesh?.getPositions(positions);
  const colours: number[] = [];
  instance?.mesh?.getColors(colours);
  const stride = colours.length / (positions.length / 3);
  const angles: number[] = [];
  for (let i = 0; i < positions.length / 3; i++) {
    const [x = 0, z = 0] = [positions[3 * i], positions[3 * i + 2]];
    if ((colours[stride * i + 3] ?? 0) > 0)
      angles.push(Math.abs(Math.atan2(x, z)) * (180 / Math.PI));
  }
  return { widest: Math.max(...angles), narrowest: Math.min(...angles) };
}

const shows = (app: pc.AppBase, name: string): boolean =>
  app.root.findByName(name)?.enabled === true;

describe('the sight that a head wound takes, on the floor', () => {
  const cone = () => {
    const rig = wounds();
    const { app, duel, switches } = rig;
    const drawCone = buildCone(app, duel, 0, switches.isOn);
    const drawBlind = buildBlind(app, duel, 0, WOUND, switches.isOn);
    const draw = (): void => {
      drawCone(1);
      drawBlind(1);
    };
    return { ...rig, draw };
  };

  it('is not drawn while he is whole, and the edges of his cone stand 60° to each side', () => {
    const { app, duel, draw } = cone();
    duel.tick();

    draw();

    expect(shows(app, 'blind fan')).toBe(false);
    expect(spread(app, 'sight cone').widest).toBeCloseTo(60, 0);
  });

  it('is a fan from the new edge of his sight to the old one, and the edges move in', () => {
    const { app, duel, draw } = cone();
    draw();

    slam(duel);
    draw();

    expect(shows(app, 'blind fan')).toBe(true);
    // 120° × 0.6 = 72°: blind from 36° to 60° on each side.
    expect(spread(app, 'blind fan').narrowest).toBeCloseTo(36, 3);
    expect(spread(app, 'blind fan').widest).toBeCloseTo(60, 3);
    expect(spread(app, 'sight cone').widest).toBeCloseTo(36, 0);
  });

  it('is not for the head wound of another', () => {
    const { app, duel, draw } = cone();

    smash(duel);
    draw();

    expect(shows(app, 'blind fan')).toBe(false);
    expect(spread(app, 'sight cone').widest).toBeCloseTo(60, 0);
  });

  it('is as before with `off=blind`, also when switched while the game runs', () => {
    const { app, duel, switches, draw } = cone();
    slam(duel);
    draw();

    switches.set('blind', false);
    draw();
    expect(shows(app, 'blind fan')).toBe(false);
    expect(spread(app, 'sight cone').widest).toBeCloseTo(60, 0);

    switches.set('blind', true);
    draw();
    expect(shows(app, 'blind fan')).toBe(true);
    expect(spread(app, 'sight cone').widest).toBeCloseTo(36, 0);
  });

  it('goes with the restart', () => {
    const { app, duel, draw } = cone();
    slam(duel);
    draw();

    duel.restart();
    draw();

    expect(shows(app, 'blind fan')).toBe(false);
    expect(spread(app, 'sight cone').widest).toBeCloseTo(60, 0);
  });
});

describe('the blur of a head wound while the game runs', () => {
  const view = { eye: { x: 10, y: 15, z: 14 }, target: { x: 0, y: 0, z: 0 } };

  function followed() {
    const rig = wounds();
    const told: (boolean | number)[] = [];
    const focus: number[] = [];
    const draw = followWound(
      rig.duel,
      0,
      {
        wounded: (hurt) => told.push(hurt),
        focus: (depth) => focus.push(depth),
      },
      view,
      rig.switches.isOn,
    );
    return { ...rig, told, focus, draw };
  }

  it('says nothing while he is whole', () => {
    const { duel, told, focus, draw } = followed();
    duel.tick();

    draw(1);
    draw(1);

    expect(told).toEqual([]);
    expect(focus).toEqual([]);
  });

  it('tells the frame once of his wound, and keeps him in focus', () => {
    const { duel, told, focus, draw } = followed();
    slam(duel);

    draw(1);
    draw(1);

    expect(told).toEqual([true]);
    const warrior = duel.sim.characters[0]?.position ?? { x: 0, y: 0, z: 0 };
    expect(focus).toHaveLength(2);
    expect(focus[0]).toBeCloseTo(depthOf(view, { ...warrior, y: 0.9 }), 6);
  });

  it('says nothing of the head wound of another', () => {
    const { duel, told, draw } = followed();
    smash(duel);

    draw(1);

    expect(told).toEqual([]);
  });

  it('follows the switch and the restart', () => {
    const { duel, switches, told, draw } = followed();
    slam(duel);
    draw(1);

    switches.set('blur', false);
    draw(1);
    switches.set('blur', true);
    draw(1);
    duel.restart();
    draw(1);

    expect(told).toEqual([true, false, true, false]);
  });
});
