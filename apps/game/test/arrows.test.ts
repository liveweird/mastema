// The arrows in the picture: which are drawn, where and which way, and the faint line of an
// archer's draw.
import { arrowsIn, attackOf, type Command, lightLevelAt, seesPlace, type Sim } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { CLASSES } from '../src/classes';
import { BURNABLES, CHARACTERS, entry, FEEL, FIGHTS, PIECES, ROOMS, SKILLS } from '../src/content';
import { createDuel, type Duel, roomOf, withClass } from '../src/duel';
import {
  arrowGeometry,
  createArrowPool,
  createArrowReader,
  type DrawnArrow,
  isLoose,
} from '../src/render/arrows';
import { buildArrows } from '../src/render/arrow-view';
import { AIM_PIECE, type AimLine, aimLineOf, createAimLine } from '../src/render/markings/aim-line';
import { buildMarkings } from '../src/render/markings';
import { createPlayerView } from '../src/render/view';
import { boxesOf } from '../src/world/pieces';
import { headlessApp } from './headless';
import { NO_RISE, withoutBrains } from './rooms';

const WARRIOR = 0;
const ARCHER = 2;
const room = withoutBrains(roomOf(entry(FIGHTS, 'skirmisher-and-archer')));

const newDuel = (): Duel =>
  createDuel({ room, seed: 1, world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)) });

/** The north wall, by a torch: in his sight, 12 m from the Warrior. */
const LIT_WALL: readonly [number, number] = [-3, -7];
/** Behind the pier at −2, 3, as seen by the Warrior: the arrow sticks in its far face. */
const BEHIND_A_PIER: readonly [number, number] = [-2, 3];

/** The commands that have the archer loose at a point. */
const shootAt = ([x, z]: readonly [number, number]): Command[] => [
  { kind: 'aim', character: ARCHER, x, z },
  { kind: 'use', character: ARCHER, skill: 'goblin-shot' },
];

/** A shot takes 0.9 s to draw, and its cooldown is 1.5 s from commitment. */
const BETWEEN_SHOTS = 130;

/** Twelve shots, at these places in turn. `after` is told of every tick. */
function volley(
  duel: Duel,
  at: readonly (readonly [number, number])[],
  after: () => void = () => undefined,
): void {
  for (let shot = 0; shot < 12; shot++) {
    duel.play(shootAt(at[shot % at.length] ?? LIT_WALL));
    for (let tick = 0; tick < BETWEEN_SHOTS; tick++) {
      duel.tick();
      after();
    }
  }
}

const createDrawn = (): DrawnArrow => ({ x: 0, y: 0, z: 0, pitch: 0, yaw: 0 });

/** The places of the arrows that are drawn after the last tick. */
function drawnOf(duel: Duel, read: ReturnType<typeof createArrowReader>, part = 1): number[] {
  const out = createDrawn();
  return arrowsIn(duel.sim)
    .map((_, place) => place)
    .filter((place) => read(place, part, out));
}

const loose = (sim: Sim): number[] =>
  arrowsIn(sim).flatMap((arrow, place) => (isLoose(arrow) ? [place] : []));

/** Puts every light of the fight out, from the next tick on. */
function putOut(duel: Duel): void {
  for (const light of duel.sim.lights) Object.assign(light, { lit: false });
  duel.tick();
}

describe('which arrows are drawn', () => {
  it('is none in a quiver, and none that is broken', () => {
    const duel = newDuel();
    const read = createArrowReader(duel, undefined, NO_RISE);
    duel.tick();
    expect(drawnOf(duel, read)).toEqual([]);

    volley(duel, [LIT_WALL]);

    const states = arrowsIn(duel.sim).map(({ state }) => state);
    expect(states).toContain('broken');
    expect(states).toContain('stuck');
    expect(drawnOf(duel, read)).toEqual(
      states.flatMap((state, place) => (state === 'stuck' || state === 'lying' ? [place] : [])),
    );
  });

  it('is never one at a place that the Warrior does not see, between ticks or on them', () => {
    const duel = newDuel();
    const read = createArrowReader(duel, WARRIOR, NO_RISE);
    const out = createDrawn();
    const met = { drawn: 0, hidden: 0 };
    volley(duel, [LIT_WALL, BEHIND_A_PIER, [-9, 6], [6, 6.5]], () => {
      for (const place of loose(duel.sim)) {
        for (const part of [0, 0.5, 1]) {
          if (!read(place, part, out)) {
            met.hidden++;
            continue;
          }
          met.drawn++;
          // Compared first: an expect on every tick is slow.
          if (!seesPlace(duel.sim, WARRIOR, out)) {
            expect({ tick: duel.sim.tick, place, part, ...out }).toBe('seen');
          }
        }
      }
    });

    expect(met.drawn).toBeGreaterThan(100);
    expect(met.hidden).toBeGreaterThan(100);
  });

  it('leaves out one stuck on the far side of a pier, which is there all the same', () => {
    const duel = newDuel();
    const read = createArrowReader(duel, WARRIOR, NO_RISE);

    volley(duel, [BEHIND_A_PIER]);

    expect(loose(duel.sim).length).toBeGreaterThan(0);
    expect(drawnOf(duel, read)).toEqual([]);
  });

  it('loses the one in the wall when the light goes out', () => {
    const duel = newDuel();
    const read = createArrowReader(duel, WARRIOR, NO_RISE);
    volley(duel, [LIT_WALL]);
    const lit = drawnOf(duel, read);
    expect(lit.length).toBeGreaterThan(0);

    putOut(duel);

    expect(loose(duel.sim)).toEqual(lit);
    expect(drawnOf(duel, read)).toEqual([]);
  });

  it('is every loose one once the Warrior is dead, as the view has everyone then', () => {
    const duel = newDuel();
    const read = createArrowReader(duel, WARRIOR, NO_RISE);
    volley(duel, [BEHIND_A_PIER]);
    Object.assign(duel.sim.characters[WARRIOR] ?? {}, { dead: true });

    expect(drawnOf(duel, read)).toEqual(loose(duel.sim));
  });
});

describe('where an arrow is drawn', () => {
  it('is between where it was and where it is, while it flies and as it strikes', () => {
    const duel = newDuel();
    const read = createArrowReader(duel, undefined, NO_RISE);
    duel.play(shootAt(LIT_WALL));
    while (arrowsIn(duel.sim)[0]?.state !== 'flight' && duel.sim.tick < 100) duel.tick();
    const arrow = arrowsIn(duel.sim)[0];
    if (!arrow) throw new Error('No arrow');
    const out = createDrawn();
    const at = (part: number) => {
      expect(read(0, part, out)).toBe(true);
      return { ...out };
    };
    const step = 22 / 60;

    // On the tick that it leaves, it comes from the eye of the archer.
    const eye = { x: -8, y: 1.05, z: 0 };
    expect(at(0).x).toBeCloseTo(eye.x, 6);
    expect(at(0).z).toBeCloseTo(eye.z, 6);
    expect(at(1)).toMatchObject({ ...arrow.position });

    let before = { ...arrow.position };
    let flew = 0;
    for (;;) {
      duel.tick();
      const now = arrowsIn(duel.sim)[0];
      if (!now || (now.state !== 'flight' && now.state !== 'stuck')) break;
      const half = at(0.5);
      expect(half.x).toBeCloseTo((before.x + now.position.x) / 2, 9);
      expect(half.z).toBeCloseTo((before.z + now.position.z) / 2, 9);
      expect(Math.hypot(now.position.x - before.x, now.position.z - before.z)).toBeLessThanOrEqual(
        step + 1e-9,
      );
      before = { ...now.position };
      flew++;
      if (now.state === 'stuck') break;
    }
    expect(flew).toBeGreaterThan(20);
    // At rest it stays put between ticks.
    duel.tick();
    expect(at(0)).toEqual(at(1));
  });

  it('is on top of the stone that is only drawn once it rests in it, and not while it flies', () => {
    const duel = newDuel();
    /** How far under an arrow reaches, as the reader asks. */
    const asked = new Set<number>();
    const read = createArrowReader(duel, undefined, (_, under) => {
      asked.add(under);
      return 5;
    });
    const out = createDrawn();
    const met = new Set<string>();
    volley(duel, [LIT_WALL], () => {
      for (const place of loose(duel.sim)) {
        const arrow = arrowsIn(duel.sim)[place];
        if (!arrow || !read(place, 1, out)) continue;
        met.add(arrow.state);
        const raised = arrow.state === 'flight' ? 0 : 5;
        // Compared first: an expect on every tick is slow.
        if (Math.abs(out.y - arrow.position.y - raised) > 1e-9) {
          expect({ state: arrow.state, y: out.y }).toBe(arrow.position.y + raised);
        }
      }
    });

    expect([...met].sort()).toEqual(expect.arrayContaining(['flight', 'stuck']));
    // Its head, the widest of it that could be under it.
    expect([...asked]).toEqual([0.05]);
  });

  // For the cut (render/loose.ts): one at rest goes with the floor that it lies on.
  it('is loose, lies once it is at rest, and can then be drawn at no share', () => {
    const duel = newDuel();
    const app = headlessApp();
    const view = buildArrows(app, duel, undefined, () => true, NO_RISE);
    const loose = view.loose();
    const under = { x: 0, y: 0, z: 0 };
    const [one] = loose;
    expect(loose).toHaveLength(arrowsIn(duel.sim).length);
    expect(one?.where(duel.sim, under)).toBe('free');

    duel.play(shootAt(LIT_WALL));
    while (arrowsIn(duel.sim)[0]?.state !== 'flight' && duel.sim.tick < 100) duel.tick();
    expect(one?.where(duel.sim, under)).toBe('free');
    for (let tick = 0; tick < BETWEEN_SHOTS; tick++) duel.tick();

    expect(one?.where(duel.sim, under)).toBe('lies');
    const head = arrowsIn(duel.sim)[0]?.position;
    expect(under.x).toBeCloseTo(head?.x ?? NaN, 9);
    expect(under.y).toBeCloseTo((head?.y ?? NaN) - 0.05, 9);
    view.draw(1);
    one?.setOpacity(0);
    const [mesh] = app.root.findComponents('render').flatMap((render) => render.meshInstances);
    expect(mesh?.visible).toBe(false);
    one?.setOpacity(1);
    expect(mesh?.visible).toBe(true);
    // The list is the same one until the number of arrows changes.
    duel.restart();
    expect(view.loose()).toBe(loose);
  });

  it('starts from the bow again after a restart', () => {
    const duel = newDuel();
    const read = createArrowReader(duel, undefined, NO_RISE);
    volley(duel, [LIT_WALL]);
    duel.restart();
    duel.tick();

    expect(drawnOf(duel, read)).toEqual([]);
    duel.play(shootAt(LIT_WALL));
    while (arrowsIn(duel.sim)[0]?.state !== 'flight' && duel.sim.tick < 100) duel.tick();
    const out = createDrawn();
    expect(read(0, 0, out)).toBe(true);
    expect(out.x).toBeCloseTo(-8, 6);
  });
});

describe('the pool of shapes', () => {
  it('is made once, and anew only for another number', () => {
    let made = 0;
    let dropped = 0;
    const fit = createArrowPool(
      () => ++made,
      () => dropped++,
    );

    const first = fit(3);
    expect([first.length, made, dropped]).toEqual([3, 3, 0]);
    expect(fit(3)).toBe(first);
    expect([made, dropped]).toEqual([3, 0]);
    expect(fit(5)).toHaveLength(5);
    expect([made, dropped]).toEqual([8, 3]);
    expect(fit(0)).toEqual([]);
    expect([made, dropped]).toEqual([8, 8]);
  });
});

describe('the arrows in the scene', () => {
  const named = (app: pc.AppBase, name: string): pc.Entity[] =>
    app.root.children.flatMap((child) =>
      child instanceof pc.Entity && child.name === name ? [child] : [],
    );
  const shapes = (app: pc.AppBase): pc.Entity[] => named(app, 'arrow');

  function built(off = new Set<string>(), among = room) {
    const app = headlessApp();
    const duel = createDuel({
      room: among,
      seed: 1,
      world: new FakeWorld(boxesOf(among, PIECES, BURNABLES)),
    });
    const view = buildArrows(app, duel, undefined, (name) => !off.has(name), NO_RISE);
    return { app, duel, view, off };
  }

  it('are as many as the arrows of the run, from first to last: the pool never grows', () => {
    const { app, duel, view } = built();
    const made = shapes(app);
    expect(made).toHaveLength(arrowsIn(duel.sim).length);
    expect(made).toHaveLength(12);

    volley(duel, [LIT_WALL, BEHIND_A_PIER], () => {
      view.draw(0.5);
    });
    duel.restart();
    view.draw(1);

    expect(shapes(app)).toEqual(made);
    expect(app.root.children).toHaveLength(12);
  });

  it('are made anew for a fight with another number of arrows', () => {
    const { app, duel, view } = built();
    const { supplies } = entry(CHARACTERS, 'goblin-archer');
    const { ammunition } = supplies;
    Object.assign(supplies, { ammunition: [{ kind: 'arrow', count: 5, most: 100 }] });
    try {
      duel.restart();
      view.draw(1);

      expect(shapes(app)).toHaveLength(5);
      expect(app.root.children).toHaveLength(5);
    } finally {
      Object.assign(supplies, { ammunition });
    }
  });

  it('show those that are drawn, each along its way, and none with the switch off', () => {
    const { app, duel, view, off } = built();
    volley(duel, [LIT_WALL]);
    view.draw(1);
    const enabled = () => shapes(app).map((shape) => shape.enabled);

    expect(enabled()).toEqual(arrowsIn(duel.sim).map(isLoose));
    expect(view.shown().map(({ drawn }) => drawn)).toEqual(enabled());
    const place = loose(duel.sim)[0] ?? -1;
    const arrow = arrowsIn(duel.sim)[place];
    const shape = shapes(app)[place];
    if (!arrow || !shape) throw new Error('No arrow');
    const along = shape.getRotation().transformVector(new pc.Vec3(0, 0, 1), new pc.Vec3());
    expect(along.x).toBeCloseTo(arrow.way.x, 4);
    expect(along.y).toBeCloseTo(arrow.way.y, 4);
    expect(along.z).toBeCloseTo(arrow.way.z, 4);
    expect(shape.getPosition().x).toBeCloseTo(arrow.position.x, 4);

    off.add('arrows');
    view.draw(1);
    expect(enabled()).toEqual(arrowsIn(duel.sim).map(() => false));
    off.delete('arrows');
    view.draw(1);
    expect(enabled()).toEqual(arrowsIn(duel.sim).map(isLoose));
  });

  // One shape serves both, so a bolt is told from an arrow by its build.
  it('draws a bolt shorter and thicker than an arrow', () => {
    const hunters = withClass(entry(ROOMS, 'practice'), CLASSES.hunter);
    const { app, duel, view } = built(new Set(), hunters);
    view.draw(1);
    const kinds = arrowsIn(duel.sim).map(({ ammunition }) => ammunition);
    expect(new Set(kinds)).toEqual(new Set(['arrow', 'bolt']));

    shapes(app).forEach((shape, place) => {
      const { x, y, z } = shape.getLocalScale();
      if (kinds[place] === 'arrow') expect([x, y, z]).toEqual([1, 1, 1]);
      else {
        expect(x).toBeGreaterThan(1.4);
        expect(y).toBe(x);
        expect(z).toBeLessThan(0.75);
      }
    });
  });

  it('lies flat once it has fallen, however it flew', () => {
    // The Warrior 4 m before the archer, whose eyes are above his middle: the shot goes down.
    const spawns = room.spawns.map((spawn, id) =>
      id === WARRIOR ? { ...spawn, position: { x: -4, y: 0, z: 0 } } : spawn,
    );
    const { app, duel, view } = built(new Set(), { ...room, spawns });
    volley(duel, [[-4, 0]]);
    const lying = arrowsIn(duel.sim).findIndex(({ state }) => state === 'lying');
    expect(arrowsIn(duel.sim)[lying]?.way.y).toBeLessThan(-0.01);
    view.draw(1);

    const turned = shapes(app)[lying]?.getRotation();
    const along = turned?.transformVector(new pc.Vec3(0, 0, 1), new pc.Vec3());

    expect(along?.y).toBeCloseTo(0, 9);
    // Still the way that it flew, off by the scatter alone.
    expect(along?.x).toBeGreaterThan(0.99);
  });
});

describe('the shape of an arrow', () => {
  const { positions, normals, colours, indices } = arrowGeometry();
  const of = (axis: number): number[] => positions.filter((_, i) => i % 3 === axis);

  it('is thin, lies along +z and ends a little past its head, which sits at the origin', () => {
    const along = of(2);

    expect(Math.max(...along)).toBeGreaterThan(0.03);
    expect(Math.max(...along)).toBeLessThan(0.15);
    expect(Math.min(...along)).toBeLessThan(-0.5);
    expect(Math.min(...along)).toBeGreaterThan(-0.9);
    expect(Math.max(...[...of(0), ...of(1)].map(Math.abs))).toBeLessThan(0.1);
  });

  it('has a normal and a colour for each point, and triangles of these points', () => {
    const points = positions.length / 3;

    expect(normals).toHaveLength(positions.length);
    expect(colours).toHaveLength(points * 4);
    expect(indices.length % 3).toBe(0);
    expect(indices.every((i) => i >= 0 && i < points)).toBe(true);
  });
});

describe('the marking of an archer', () => {
  /** Long enough for him to have turned from where he faces to where he aims. */
  const TURNED = 20;

  /** The archer draws towards a point. Returns the duel so many ticks into the draw. */
  function drawing(ticks = TURNED): Duel {
    const duel = newDuel();
    duel.play(shootAt(LIT_WALL));
    for (let tick = 0; tick < ticks; tick++) duel.tick();
    return duel;
  }

  const lineOf = (duel: Duel, own = false, share = 1): AimLine => {
    const out = createAimLine();
    const archer = duel.sim.characters[ARCHER];
    const attack = attackOf(duel.sim, ARCHER);
    if (archer && attack) aimLineOf(duel.sim, archer, attack, own, share, out);
    return out;
  };
  const strengths = ({ count, strengths: all }: AimLine): number[] => all.slice(0, count);

  it('runs along its aim, in pieces, from just before the archer to where stone stops it', () => {
    const line = lineOf(drawing());
    const length = Math.hypot(LIT_WALL[0] + 8, LIT_WALL[1]);

    expect(line.dirX).toBeCloseTo((LIT_WALL[0] + 8) / length, 6);
    expect(line.dirZ).toBeCloseTo(LIT_WALL[1] / length, 6);
    expect(line.x).toBeCloseTo(-8, 9);
    expect(line.starts[0]).toBeGreaterThan(entry(CHARACTERS, 'goblin-archer').radius);
    const last = line.count - 1;
    const end = (line.starts[last] ?? 0) + (line.lengths[last] ?? 0);
    // The north wall's face, at z = −7.
    expect(line.z + line.dirZ * end).toBeCloseTo(-7, 6);
    for (let piece = 0; piece < line.count; piece++) {
      expect(line.lengths[piece]).toBeLessThanOrEqual(AIM_PIECE + 1e-9);
      expect(line.lengths[piece]).toBeGreaterThan(0);
    }
  });

  it('is scaled by the light on each piece, and absent in the dark', () => {
    const duel = drawing();
    const line = lineOf(duel);
    const levels = strengths(line).map((_, piece) => {
      const middle = (line.starts[piece] ?? 0) + (line.lengths[piece] ?? 0) / 2;
      return lightLevelAt(duel.sim, {
        x: line.x + line.dirX * middle,
        y: 0.05,
        z: line.z + line.dirZ * middle,
      });
    });
    const full = strengths(lineOf(duel, true));
    const faint = full[0] ?? 0;

    // Faint even at its clearest.
    expect(faint).toBeGreaterThan(0.2);
    expect(faint).toBeLessThan(0.8);
    expect(Math.max(...levels)).toBeGreaterThan(Math.min(...levels) + 0.1);
    for (const [piece, level] of levels.entries()) {
      expect(strengths(line)[piece]).toBeCloseTo(faint * level, 9);
    }
    for (const [piece, value] of strengths(lineOf(duel, false, 0.5)).entries()) {
      expect(value).toBeCloseTo((strengths(line)[piece] ?? 0) / 2, 9);
    }

    putOut(duel);
    expect(strengths(lineOf(duel)).every((strength) => strength === 0)).toBe(true);
  });

  it('shows no commitment: every tick of the draw looks the same for its light', () => {
    const duel = drawing(1);
    const seen = { before: 0, after: 0 };
    const whole = strengths(lineOf(duel, true))[0] ?? 0;
    for (;;) {
      const attack = attackOf(duel.sim, ARCHER);
      if (attack?.phase !== 'windup') break;
      const line = lineOf(duel);
      const archer = duel.sim.characters[ARCHER];
      if (!archer) break;
      const other = createAimLine();
      const turned = { ...attack, committed: !attack.committed };
      aimLineOf(duel.sim, archer, turned, false, 1, other);
      expect(other).toEqual(line);
      const middle = (line.starts[0] ?? 0) + (line.lengths[0] ?? 0) / 2;
      const level = lightLevelAt(duel.sim, {
        x: line.x + line.dirX * middle,
        y: 0.05,
        z: line.z + line.dirZ * middle,
      });
      expect(strengths(line)[0]).toBeCloseTo(whole * level, 9);
      seen[attack.committed ? 'after' : 'before']++;
      duel.tick();
    }

    expect(seen.before).toBeGreaterThan(20);
    expect(seen.after).toBeGreaterThan(10);
  });

  it('is gone once the arrow is loosed, and is none for a blow', () => {
    const duel = drawing();
    while (attackOf(duel.sim, ARCHER)?.phase === 'windup') duel.tick();
    expect(attackOf(duel.sim, ARCHER)?.phase).toBeDefined();
    expect(lineOf(duel).count).toBe(0);

    const stab = newDuel();
    stab.play([{ kind: 'use', character: ARCHER, skill: 'goblin-stab' }]);
    stab.tick();
    expect(attackOf(stab.sim, ARCHER)).not.toBeNull();
    expect(lineOf(stab).count).toBe(0);
  });

  /** The pieces of the line that the scene holds, and how strongly each shows. */
  function sceneOf({
    off = new Set<string>(),
    player = undefined as number | undefined,
    among = room,
  } = {}) {
    const app = headlessApp();
    const duel = createDuel({
      room: among,
      seed: 1,
      world: new FakeWorld(boxesOf(among, PIECES, BURNABLES)),
    });
    const view = createPlayerView(duel, player, entry(FEEL, 'standard').view);
    const draw = buildMarkings(app, duel, view, (name) => !off.has(name));
    const materials = (): pc.StandardMaterial[] =>
      app.root.children.flatMap((child) => {
        if (!(child instanceof pc.Entity) || child.name !== 'aim line' || !child.enabled) return [];
        const material = child.render?.meshInstances[0]?.material;
        return material instanceof pc.StandardMaterial ? [material] : [];
      });
    const shown = (): number[] => materials().map(({ opacity }) => opacity);
    return { duel, view, draw, materials, shown, off };
  }

  /**
   * The archer draws 5.7 m in front of the Warrior, nearer than the 6 m that he sees in the dark,
   * and the fight runs far enough into the draw for the Warrior to have seen it. Its line is lit.
   */
  function watched() {
    const spawns = room.spawns.map((spawn, id) =>
      id === ARCHER ? { ...spawn, position: { x: 3, y: 0, z: -4 } } : spawn,
    );
    const scene = sceneOf({ player: WARRIOR, among: { ...room, spawns } });
    scene.duel.play(shootAt(LIT_WALL));
    for (let tick = 0; tick < TURNED; tick++) scene.duel.tick();
    scene.draw(1);
    expect(scene.shown().length).toBeGreaterThan(3);
    return scene;
  }

  it('has no lit piece for an archer behind the back of the Warrior', () => {
    const { duel, view, draw, shown } = watched();

    duel.play([{ kind: 'aim', character: WARRIOR, x: 12, z: 0 }]);
    // Long enough to turn and to lose it. The markings keep what was last seen of its attack.
    for (let tick = 0; tick < 40; tick++) duel.tick();
    expect(view.share(ARCHER, 1)).toBe(0);
    draw(1);

    expect(shown()).toEqual([]);
  });

  it("is an enemy's, and shows nothing with the torches out, though he sees the archer", () => {
    const { duel, view, draw, shown } = watched();

    putOut(duel);
    expect(attackOf(duel.sim, ARCHER)?.phase).toBe('windup');
    expect(view.share(ARCHER, 1)).toBe(1);
    draw(1);

    expect(shown()).toEqual([]);
  });

  it('gives its colour to a piece that a restart has added', () => {
    const { aim } = entry(SKILLS, 'goblin-shot');
    if (aim.kind !== 'line') throw new Error('The shot is aimed along a line');
    const { length } = aim;
    Object.assign(aim, { length: 3 });
    try {
      const { duel, draw, materials } = sceneOf();
      const drawn = (): pc.StandardMaterial[] => {
        duel.play(shootAt(LIT_WALL));
        for (let tick = 0; tick < TURNED; tick++) duel.tick();
        draw(1);
        return materials();
      };
      const short = drawn();
      expect(short.length).toBeLessThanOrEqual(3);

      Object.assign(aim, { length });
      duel.restart();
      const long = drawn();

      expect(long.length).toBeGreaterThan(short.length);
      expect(long.map(({ emissive }) => emissive.r)).toEqual(long.map(() => short[0]?.emissive.r));
      expect(short[0]?.emissive.r).toBeGreaterThan(0);
    } finally {
      Object.assign(aim, { length });
    }
  });

  it('lies in the scene during the draw, and not with the switch off', () => {
    const { duel, draw, shown, off } = sceneOf();
    draw(1);
    expect(shown()).toEqual([]);

    duel.play(shootAt(LIT_WALL));
    for (let tick = 0; tick < TURNED; tick++) duel.tick();
    draw(1);
    const drawn = shown();
    expect(drawn.length).toBeGreaterThan(3);
    expect(drawn.every((opacity) => opacity > 0)).toBe(true);

    off.add('aim');
    draw(1);
    expect(shown()).toEqual([]);
    off.delete('aim');
    draw(1);
    expect(shown()).toEqual(drawn);

    for (let tick = 0; tick < 40; tick++) duel.tick();
    draw(1);
    expect(shown()).toEqual([]);
  });
});
