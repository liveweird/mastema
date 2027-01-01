// The lights of a whole room as the engine gets them.
import type { Room } from '@mastema/contracts';
import type { Command } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it, vi } from 'vitest';

import { ATMOSPHERES, BURNABLES, entry, PIECES, ROOMS } from '../src/content';
import type { Switch } from '../src/debug/picture';
import { createDuel } from '../src/duel';
import { NUMBERS } from '../src/render/cards';
import { Hands } from '../src/render/characters/torch';
import { FADE_TICKS } from '../src/render/shadow-budget';
import { createRise } from '../src/scene/drawn-stone';
import { lookOf } from '../src/scene/light-looks';
import { buildLights } from '../src/scene/lights';
import { CARRIED_LAYERS, LIT_LAYERS } from '../src/scene/shadow-proxies';
import { boxesOf } from '../src/world/pieces';
import { headlessApp } from './headless';
import { withoutBrains } from './rooms';

const { shadows } = entry(ATMOSPHERES, 'catacomb');
const plain = withoutBrains(entry(ROOMS, 'duel'));

type Light = Room['lights'][number];

const [torch] = plain.lights;
const [first] = plain.spawns;
if (!torch || !first) throw new Error('The duel room has no light or nobody in it');

const player = { ...first, position: { x: -6, y: 0, z: 0 } };

/** So many torches in a row beside the player. */
const row = (count: number): Light[] =>
  Array.from({ length: count }, (_, i) => ({
    ...torch,
    mount: 'stand',
    position: { x: 1.2 * i - 6, y: 1.7, z: 2 },
  }));

/** The duel room with these lights and the player alone, and what is drawn of them. */
function draw(
  lights: Light[],
  off: Switch[] = ['flames', 'specks'],
  treasures: Room['treasures'] = [],
) {
  const room: Room = { ...plain, spawns: [player], lights, treasures };
  const app = headlessApp();
  const boxes = boxesOf(room, PIECES, BURNABLES);
  const duel = createDuel({ room, seed: 1, world: new FakeWorld(boxes) });
  const hands = new Hands();
  const { follow, looks, loose, drawn, warm } = buildLights(app, room, boxes, duel, {
    shadows,
    hands,
    isOn: (name) => !off.includes(name),
    rise: createRise(room, duel),
  });
  follow(1);
  /** How strong the shadow of each light is, as the engine draws it. */
  const strengths = (): number[] =>
    app.root
      .findComponents('light')
      .map(({ castShadows, shadowIntensity }) => (castShadows ? shadowIntensity : 0));
  return {
    app,
    hands,
    duel,
    follow,
    looks,
    loose,
    drawn,
    warm,
    strengths,
    casting: (): number[] => strengths().flatMap((strength, i) => (strength > 0 ? [i] : [])),
  };
}

describe('the lights of a room', () => {
  it('all cast while they are no more than the budget', () => {
    expect(draw(row(8)).casting()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('cast by the budget, which follows the player and starts again with the fight', () => {
    const { duel, follow, casting } = draw(row(11));
    const nearest = [0, 1, 2, 3, 4, 5, 6, 7];
    expect(casting()).toEqual(nearest);

    duel.play([{ kind: 'move', character: 0, x: 1, z: 0, pace: 'run' }]);
    for (let tick = 0; tick < 240; tick++) duel.tick();
    follow(1);
    expect(casting()).toHaveLength(8);
    expect(casting()).toContain(10);
    expect(casting()).not.toContain(0);

    duel.restart();
    follow(1);
    expect(casting()).toEqual(nearest);
  });

  // For the build before the run.
  it('have one cast that the budget gives no shadow, while it is warmed', () => {
    const { warm, follow, casting } = draw(row(11));

    const warmed = warm.warmCast(10);
    follow(1);
    expect(casting()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 10]);

    warmed();
    follow(1);
    expect(casting()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  // It is out as it is put away, so its flame and embers are gone anyway; the stick would be left.
  it('draw no stick of a torch that is put away, and draw it again in the hand', () => {
    const own: Light = { ...torch, mount: 'hand', carriedBy: 0 };
    const { app, duel, follow } = draw([own], []);
    const light = app.root.findComponent('light') as pc.LightComponent;
    const stick = light.entity.children[0] as pc.Entity;
    const swap = (): void => {
      duel.play([{ kind: 'swap', character: 0 }]);
      for (let tick = 0; tick < 60; tick++) duel.tick();
      follow(1);
    };
    expect(stick.enabled).toBe(true);

    swap();
    expect(duel.sim.lights[0]?.stowed).toBe(true);
    expect(stick.enabled).toBe(false);

    swap();
    expect(stick.enabled).toBe(true);
  });

  it('have a warmed one that is carried shine on who carries it, too', () => {
    const own: Light = { ...torch, mount: 'hand', carriedBy: 0 };
    const { app, warm, follow } = draw([own]);
    const component = app.root.findComponent('light') as pc.LightComponent;

    const warmed = warm.warmCast(0);
    follow(1);
    expect(component.layers).toEqual(LIT_LAYERS);

    warmed();
    follow(1);
    expect(component.layers).toEqual(CARRIED_LAYERS);
  });

  it('look as they do burning and out, whichever they are, while they are warmed', () => {
    const { app, warm, follow } = draw(
      row(2).map((light, i) => ({ ...light, lit: i > 0 })),
      ['flames', 'specks'],
    );
    const materials = () =>
      app.root
        .findComponents('render')
        .flatMap((render) => render.meshInstances.map(({ material }) => material));
    const asItIs = materials();
    const shown = (lit: boolean): ReturnType<typeof materials> => {
      const warmed = warm.warmSurfaces(lit);
      follow(1);
      const found = materials();
      warmed();
      return found;
    };

    const burning = shown(true);
    const out = shown(false);
    follow(1);

    expect(burning).not.toEqual(out);
    expect(materials()).toEqual(asItIs);
  });

  it('fade one shadow out and the next one in as the player walks', () => {
    const { duel, follow, strengths } = draw(row(9));
    const seen: number[][] = [];
    duel.play([{ kind: 'move', character: 0, x: 1, z: 0, pace: 'run' }]);
    for (let tick = 0; tick < 240; tick++) {
      duel.tick();
      follow(1);
      seen.push(strengths());
    }

    // The first and the last light change places, each through every step between.
    const between = (index: number): number[] =>
      seen.flatMap((now) => now[index] ?? []).filter((strength) => strength > 0 && strength < 1);
    const steps = Array.from({ length: FADE_TICKS - 1 }, (_, i) => (i + 1) / FADE_TICKS);
    expect(between(8)).toEqual(steps);
    expect(between(0)).toEqual(steps.toReversed());
    expect(seen.at(-1)).toEqual([0, 1, 1, 1, 1, 1, 1, 1, 1]);
  });

  it('always cast from the hand of the player, even with 8 nearer to its feet', () => {
    const near = row(8).map((light, i) => ({
      ...light,
      position: { x: 0.1 * i - 6.4, y: 0.1, z: 0 },
    }));
    const own: Light = { ...torch, mount: 'hand', carriedBy: 0 };
    const { duel, casting } = draw([...near, own]);
    const feet = duel.sim.characters[0]?.position ?? { x: NaN, y: NaN, z: NaN };
    const far = duel.sim.lights.map(({ position: { x, y, z } }) =>
      Math.hypot(x - feet.x, y - feet.y, z - feet.z),
    );
    expect(Math.max(...far.slice(0, 8))).toBeLessThan(far[8] ?? NaN);

    expect(casting()).toContain(8);
    expect(casting()).toHaveLength(8);
  });

  // For the cut (render/loose.ts): a torch goes with the floor that it lies on.
  it('are loose where a hand can carry them, and lie once no hand holds them', () => {
    const own: Light = { ...torch, mount: 'hand', carriedBy: 0 };
    const { duel, loose, drawn } = draw([...row(1), own]);
    const [one, ...others] = loose;
    const under = { x: 0, y: 0, z: 0 };
    const run = (ticks: number, command: Command) => {
      duel.play([command]);
      for (let tick = 0; tick < ticks; tick++) duel.tick();
      return one?.where(duel.sim, under);
    };
    // What stays where it is is a thing of the room.
    expect(others).toEqual([]);
    expect(one?.where(duel.sim, under)).toBe('free');

    expect(run(1, { kind: 'drop', character: 0 })).toBe('lies');
    // On the floor of the room, under its light.
    expect(under.y).toBeCloseTo(0, 9);
    expect(under.x).toBeCloseTo(duel.sim.lights[1]?.position.x ?? NaN, 9);
    one?.setOpacity(0);
    expect([drawn(0), drawn(1)]).toEqual([true, false]);
    one?.setOpacity(1);

    expect(run(60, { kind: 'interact', character: 0 })).toBe('free');
    expect(run(2, { kind: 'throw', character: 0 })).toBe('free');
    expect(run(60, { kind: 'move', character: 0, x: 0, z: 0, pace: 'walk' })).toBe('lies');
  });

  // For the aim on a flame: a flame that is cut takes no cursor.
  it('say of each whether anything of what is at it is drawn', () => {
    const { looks, drawn } = draw([
      { ...torch, source: 'brazier', mount: 'none', position: { x: 0, y: 1.25, z: 0 } },
      ...row(1),
    ]);
    expect([drawn(0), drawn(1), drawn(2)]).toEqual([true, true, false]);

    looks[0]?.setOpacity(0);
    expect([drawn(0), drawn(1)]).toEqual([false, true]);
    looks[0]?.setOpacity(0.05);
    expect(drawn(0)).toBe(true);
  });

  it('show flames and specks only while those are switched on', () => {
    const off: Switch[] = [];
    const { app, follow } = draw(row(2), off);
    const shown = (): boolean[] =>
      ['flames', 'specks'].map(
        (name) =>
          (app.root.findByName(name) as pc.Entity).render?.meshInstances[0]?.visible ?? false,
      );
    follow(1);
    expect(shown()).toEqual([true, true]);

    off.push('flames');
    follow(1);
    expect(shown()).toEqual([false, true]);

    off.splice(0, 1, 'specks');
    follow(1);
    expect(shown()).toEqual([true, false]);
  });

  it('leave a flame as it is when another light is out', () => {
    /** The numbers of the last card. */
    const lastCard = (lit: boolean): number[] => {
      const { app } = draw(
        row(2).map((light, i) => ({ ...light, lit: i > 0 || lit })),
        ['specks'],
      );
      const instance = (app.root.findByName('flames') as pc.Entity).render?.meshInstances[0];
      const numbers = instance?.instancingData?.vertexBuffer?.lock();
      if (!instance || !(numbers instanceof Float32Array)) throw new Error('There are no flames');
      const last = (instance.instancingCount - 1) * NUMBERS;
      return [...numbers.slice(last, last + NUMBERS)];
    };

    expect(lastCard(false)).toEqual(lastCard(true));
  });

  it('shine from their place, while a hand holds the torch and its flame', () => {
    const own: Light = { ...torch, mount: 'hand', carriedBy: 0 };
    const { app, duel, hands, follow } = draw([own], ['specks']);
    const light = app.root.findComponent('light')?.entity;
    const stick = light?.children[0];
    /** Where the first tongue burns, over the floor and sideways. */
    const flame = (): number[] => {
      const instance = (app.root.findByName('flames') as pc.Entity).render?.meshInstances[0];
      const numbers = instance?.instancingData?.vertexBuffer?.lock();
      if (!(numbers instanceof Float32Array)) throw new Error('There are no flames');
      return [...numbers.slice(0, 3)];
    };
    const at = duel.sim.lights[0]?.position ?? { x: NaN, y: NaN, z: NaN };
    follow(1);
    const free = flame();
    expect(stick?.getPosition().x).toBeCloseTo(at.x, 5);

    // A hand half a metre further on.
    const body = new pc.Entity();
    body.addChild(new pc.Entity('hand'));
    body.setLocalPosition(at.x + 0.5, at.y - 0.4, at.z);
    const grip = { bone: 'hand', at: { x: 0, y: 0, z: 0 }, above: 0.4, shield: null };
    const hold = hands.give(0, body, grip);
    hold(true);
    follow(1);
    expect(flame()[0]).toBeCloseTo((free[0] ?? NaN) + 0.5, 5);
    expect(flame()[1]).toBeCloseTo(free[1] ?? NaN, 5);
    expect(stick?.getPosition().x).toBeCloseTo(at.x + 0.5, 5);
    expect(light?.getPosition().x).toBeCloseTo(at.x, 5);

    hold(false);
    follow(1);
    expect(flame()).toEqual(free);
    expect(stick?.getPosition().x).toBeCloseTo(at.x, 5);
  });

  // The ridge of its roof is 0.68 m over its floor, and a torch lies 0.3 m over what it rests on.
  it.each([
    ['on the roof of the reliquary that it lies in', 0, 0.68],
    ['on the floor beside a reliquary', 1, 0],
  ])('draw a torch %s, and leave its light where it is', (_, aside, rise) => {
    const lying: Light = {
      ...torch,
      mount: 'hand',
      carriedBy: null,
      position: { x: 0, y: 0.3, z: 0 },
    };
    const treasure = { position: { x: aside, y: 0, z: 0 }, worth: 0 };
    const { app, follow } = draw([lying], ['specks'], [treasure]);
    follow(1);
    const light = (app.root.findComponent('light') as pc.LightComponent).entity;
    const body = light.children[0] as pc.Entity;
    const flames = app.root.findByName('flames') as pc.Entity;
    const numbers = flames.render?.meshInstances[0]?.instancingData?.vertexBuffer?.lock();
    if (!(numbers instanceof Float32Array)) throw new Error('There are no flames');

    expect(light.getPosition().y).toBeCloseTo(0.3, 5);
    // The stick lies flat, turned about its rag, which is 0.23 m under the light.
    expect(body.getPosition().y).toBeCloseTo(0.07 + rise, 5);
    // The foot of its flame.
    expect(numbers[1]).toBeCloseTo(0.08 + rise, 5);
  });

  /** The Warrior with his torch, and what tests ask of what is drawn of it. */
  const held = (off: Switch[] = ['specks']) => {
    const own: Light = { ...torch, mount: 'hand', carriedBy: 0 };
    const drawn = draw([own], off);
    const component = drawn.app.root.findComponent('light') as pc.LightComponent;
    /** The stick, the rag and the other shapes of the torch hang under this. */
    const body = component.entity.children[0] as pc.Entity;
    const light = () => {
      const found = drawn.duel.sim.lights[0];
      if (!found) throw new Error('There is no torch');
      return found;
    };
    /** The numbers of the cards of the flame, one tongue after another. */
    const cards = (): number[][] => {
      const found = drawn.app.root.findByName('flames') as pc.Entity;
      const instance = found.render?.meshInstances[0];
      if (!instance?.visible) return [];
      const numbers = instance.instancingData?.vertexBuffer?.lock();
      if (!(numbers instanceof Float32Array)) throw new Error('There are no flames');
      return Array.from({ length: instance.instancingCount }, (_, card) => [
        ...numbers.slice(card * NUMBERS, (card + 1) * NUMBERS),
      ]);
    };
    const run = (ticks: number, ...commands: Command[]): void => {
      drawn.duel.play(commands);
      for (let tick = 0; tick < ticks; tick++) drawn.duel.tick();
      drawn.follow(1);
    };
    /** How far what is drawn leans from upright, in degrees. */
    const lean = (): number => {
      const up = body.getRotation().transformVector(pc.Vec3.UP, new pc.Vec3());
      return (Math.acos(Math.min(1, up.y)) * 180) / Math.PI;
    };
    return { ...drawn, component, body, light, cards, run, lean };
  };

  const drop: Command = { kind: 'drop', character: 0 };
  const take: Command = { kind: 'interact', character: 0 };
  const toss: Command = { kind: 'throw', character: 0 };

  it('light as one that stays once it has left the hand, and as a carried one again in it', () => {
    const { component, run } = held();
    const set = vi.spyOn(component, 'layers', 'set');
    expect(component.layers).toEqual(CARRIED_LAYERS);

    run(1, drop);
    // Its carrier casts a shadow from it now.
    expect(component.layers).toEqual(LIT_LAYERS);

    run(60, take);
    expect(component.layers).toEqual(CARRIED_LAYERS);
    // Twice in all, and not once a frame.
    run(1);
    expect(set).toHaveBeenCalledTimes(2);
  });

  it('keep the shadow of the dropped torch, with nine lights nearer to the player', () => {
    const own: Light = { ...torch, mount: 'hand', carriedBy: 0 };
    const near = row(9);
    const { duel, follow, casting, strengths } = draw([...near, own]);
    duel.play([drop]);
    duel.tick();
    duel.play([{ kind: 'move', character: 0, x: 1, z: 0, pace: 'run' }]);
    for (let tick = 0; tick < 240; tick++) duel.tick();
    follow(1);
    expect(strengths()[9]).toBe(1);
    expect(casting()).toHaveLength(8);
  });

  it('lay a dropped torch flat, with a lower flame that leans', () => {
    const { run, cards, lean, light } = held();
    run(1);
    const upright = cards();
    expect(lean()).toBeCloseTo(0, 3);

    run(2, drop);

    expect(lean()).toBeCloseTo(90, 3);
    const lying = cards();
    expect(lying).toHaveLength(upright.length);
    // Its height, and where its tip is blown to.
    expect(lying[0]?.[5]).toBeLessThan((upright[0]?.[5] ?? 0) * 0.9);
    expect(lying[0]?.[6]).toBeLessThan(-0.05);
    expect(lying[0]?.[0]).toBeCloseTo(light().position.x, 5);
  });

  it('turn a thrown torch over, and trail its flame behind it', () => {
    const { run, cards, lean, light, duel, body } = held();
    run(1);
    const upright = cards();
    const from = { ...light().position };
    run(20, { kind: 'aim', character: 0, x: from.x - 8, z: from.z }, toss);
    const flames = cards();
    const at = light().position;

    expect(lean()).toBeGreaterThan(10);
    // It turns over about its rag, which flies 0.1 m below the light.
    const inHand: Light = { ...torch, mount: 'hand', carriedBy: 0 };
    const rag = lookOf(inHand, light().source, []).pivot ?? NaN;
    const turning = body.getWorldTransform().transformPoint(new pc.Vec3(0, rag, 0));
    expect(turning.x).toBeCloseTo(at.x, 4);
    expect(turning.y).toBeCloseTo(at.y - 0.1, 4);
    expect(turning.z).toBeCloseTo(at.z, 4);
    // It flies to the left of the picture, so its flame is blown to the right.
    expect((flames[0]?.[6] ?? 0) - (upright[0]?.[6] ?? 0)).toBeGreaterThan(0.1);
    // Thrown towards -x, the later tongues come behind it, towards +x.
    expect(flames[0]?.[0]).toBeCloseTo(at.x, 4);
    // Each as far again from the one before it as it stands from it in the hand.
    const apart = (of: typeof flames, place: number): number =>
      (of[place]?.[0] ?? 0) - (of[place - 1]?.[0] ?? 0);
    expect(apart(flames, 1) - apart(upright, 1)).toBeGreaterThan(0.1);
    expect(apart(flames, 2) - apart(upright, 2)).toBeGreaterThan(0.1);
    const half = lean();
    duel.tick();
    run(3);
    expect(lean()).not.toBeCloseTo(half, 0);
    run(60);
    expect(lean()).toBeCloseTo(90, 3);
  });

  it('show neither flame nor ember over a torch that is out, and both when it is lit', () => {
    const lights = row(2).map((light, i) => ({ ...light, lit: i === 0 }));
    const { app, duel, follow } = draw(lights, []);
    const shown = (name: string): number => {
      const instance = (app.root.findByName(name) as pc.Entity).render?.meshInstances[0];
      return instance?.visible ? instance.instancingCount : 0;
    };
    for (let tick = 0; tick < 60; tick++) duel.tick();
    follow(1);
    const one = shown('flames');
    const embers = shown('specks');
    const second = duel.sim.lights[1] as { lit: boolean; brightness: number };

    second.lit = true;
    second.brightness = 1;
    follow(1);
    expect(shown('flames')).toBe(2 * one);
    expect(shown('specks')).toBeGreaterThan(embers);

    second.lit = false;
    second.brightness = 0;
    follow(1);
    expect(shown('flames')).toBe(one);
    expect(shown('specks')).toBe(embers);
  });

  it('are things that can be drawn in part, but for what a hand can carry', () => {
    const own: Light = { ...torch, mount: 'hand', carriedBy: 0 };
    const { looks } = draw([own, ...row(1)]);

    const [stand, ...others] = looks;

    expect(others).toEqual([]);
    expect(stand?.mayHide).toBe(false);
    // From the foot of its stand, on the floor, to the tip of its flame.
    const [box] = stand?.boxes ?? [];
    expect((box?.centre.y ?? NaN) - (box?.size.y ?? NaN) / 2).toBeCloseTo(0, 6);
    expect((box?.centre.y ?? NaN) + (box?.size.y ?? NaN) / 2).toBeGreaterThan(1.9);
  });

  it('show neither flame nor ember over one that is drawn at nothing, and shine on', () => {
    const { app, follow, looks } = draw(row(2), []);
    const shown = (name: string): number => {
      const instance = (app.root.findByName(name) as pc.Entity).render?.meshInstances[0];
      return instance?.visible ? instance.instancingCount : 0;
    };
    follow(1);
    const [flames, embers] = [shown('flames'), shown('specks')];
    const lit = (): boolean[] => app.root.findComponents('light').map(({ enabled }) => enabled);
    const before = lit();

    looks[1]?.setOpacity(0.5);
    follow(1);
    expect(shown('flames')).toBe(flames);

    looks[1]?.setOpacity(0);
    follow(1);
    expect(shown('flames')).toBe(flames / 2);
    expect(shown('specks')).toBeLessThan(embers);
    expect(lit()).toEqual(before);

    looks[1]?.setOpacity(1);
    follow(1);
    expect(shown('flames')).toBe(flames);
  });

  it('light the fog as much as is drawn of them, and shine as before', () => {
    const { app, follow, looks, strengths } = draw(row(2));
    const lights = app.root.findComponents('light');
    const scatter = (): number[] => lights.map((light) => light.volumetricScattering);
    const shines = () => ({
      enabled: lights.map(({ enabled }) => enabled),
      intensity: lights.map(({ intensity }) => intensity),
      shadows: strengths(),
    });
    const before = shines();
    expect(scatter()).toEqual([1, 1]);

    // Every frame copies the light anew, so the share does not add up.
    looks[1]?.setOpacity(0.25);
    follow(1);
    follow(1);
    expect(scatter()).toEqual([1, 0.25]);

    looks[1]?.setOpacity(0);
    follow(1);
    expect(scatter()).toEqual([1, 0]);
    expect(shines()).toEqual(before);

    looks[1]?.setOpacity(1);
    follow(1);
    expect(scatter()).toEqual([1, 1]);
  });

  it('light the fog with a torch in a hand, and not with one that lies cut', () => {
    const own: Light = { ...torch, mount: 'hand', carriedBy: 0 };
    const { app, duel, follow, loose } = draw([own]);
    const component = app.root.findComponent('light') as pc.LightComponent;
    const held = component.volumetricScattering;
    expect(held).toBeGreaterThan(0);

    duel.play([{ kind: 'drop', character: 0 }]);
    duel.tick();
    follow(1);
    expect(component.volumetricScattering).toBeGreaterThan(held);

    loose[0]?.setOpacity(0);
    follow(1);
    expect(component.volumetricScattering).toBe(0);
  });

  it.each<[string, Switch[], boolean]>([
    ['is not drawn at all', [], false],
    ['is drawn all the same with the switch off', ['skipped'], true],
  ])('have a stand that casts nothing, which at nothing %s', (_, off, visible) => {
    const { app, looks } = draw(row(1), ['flames', 'specks', ...off]);
    const renders = app.root.findComponent('light')?.entity.findComponents('render') ?? [];
    const meshes = renders.flatMap((render) => render.meshInstances);
    expect(meshes).not.toEqual([]);

    looks[0]?.setOpacity(0);

    expect(meshes.map((mesh) => mesh.visible)).toEqual(meshes.map(() => visible));
  });

  it('show a flame and embers as faint as what they burn on', () => {
    const { app, follow, looks } = draw(row(1), []);
    /** The numbers of each card of a kind. */
    const cards = (name: string): number[][] => {
      const instance = (app.root.findByName(name) as pc.Entity).render?.meshInstances[0];
      const numbers = instance?.instancingData?.vertexBuffer?.lock();
      if (!instance || !(numbers instanceof Float32Array)) throw new Error(`There are no ${name}`);
      return Array.from({ length: instance.instancingCount }, (_, card) => [
        ...numbers.slice(card * NUMBERS, (card + 1) * NUMBERS),
      ]);
    };
    /** How much light each gives: a flame by its glow, a speck by its colour. */
    const given = (): number[] => [
      ...cards('flames').map((card) => card[7] ?? 0),
      ...cards('specks').flatMap((card) => card.slice(4, 7)),
    ];
    follow(1);
    const whole = given();
    expect(cards('specks')).not.toEqual([]);

    looks[0]?.setOpacity(0.25);
    follow(1);

    const faint = given();
    expect(faint).toHaveLength(whole.length);
    faint.forEach((light, i) => {
      expect(light).toBeCloseTo((whole[i] ?? NaN) / 4, 5);
    });
  });

  it('stay drawn in part while their light burns and once it is out', () => {
    const { app, duel, follow, looks } = draw(row(1));
    const renders = app.root.findComponent('light')?.entity.findComponents('render') ?? [];
    const meshes = renders.flatMap((render) => render.meshInstances);
    const drawn = () =>
      meshes.map((mesh) => ({
        dither: (mesh.material as pc.StandardMaterial).opacityDither,
        opacity: (mesh.getParameter('material_opacity') as { data: number } | undefined)?.data,
      }));
    const half = meshes.map(() => ({ dither: pc.DITHER_BAYER8, opacity: 0.5 }));
    expect(meshes).not.toEqual([]);

    looks[0]?.setOpacity(0.5);
    follow(1);
    expect(drawn()).toEqual(half);
    const burning = meshes.map((mesh) => mesh.material);

    const torch = duel.sim.lights[0] as { lit: boolean; brightness: number };
    torch.lit = false;
    torch.brightness = 0;
    follow(1);

    expect(drawn()).toEqual(half);
    // Something of it wears what is left of it now.
    expect(meshes.filter((mesh, i) => mesh.material !== burning[i])).not.toEqual([]);
  });
});
