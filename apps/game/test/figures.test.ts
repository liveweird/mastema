import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it, vi } from 'vitest';

import { BURNABLES, entry, FEEL, PIECES, ROOMS } from '../src/content';
import { createDuel, playerOf } from '../src/duel';
import { type Figure, followFigures } from '../src/render/characters/figures';
import { glint } from '../src/render/characters/glow';
import { buildCharacters } from '../src/render/characters';
import { createPosed } from '../src/render/characters/posed';
import type { Posed } from '../src/render/characters/stance';
import { Hands } from '../src/render/characters/torch';
import { setStrength } from '../src/render/flat';
import { createPlayerView } from '../src/render/view';
import { boxesOf } from '../src/world/pieces';
import { headlessApp } from './headless';
import { withoutBrains } from './rooms';

const WARRIOR = 0;
const GOBLIN = 1;

/** Stands for the entity of a figure, which is on by its own word alone: it is in no scene. */
class Root extends pc.GraphNode {
  private shows = true;
  override get enabled(): boolean {
    return this.shows;
  }
  override set enabled(shows: boolean) {
    this.shows = shows;
  }
}

/** The fight of a room with a figure of nothing for each of the two. */
function rig(name: 'duel' | 'practice', more: Partial<Figure> = {}) {
  const room = entry(ROOMS, name);
  const duel = createDuel({
    room,
    seed: 1,
    world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)),
  });
  const view = createPlayerView(duel, playerOf(room), entry(FEEL, 'standard').view);
  const figures = duel.sim.characters.map((): Figure => ({
    root: new Root(),
    materials: [new pc.StandardMaterial()],
    glowing: [],
    eyes: null,
    hold: () => undefined,
    ...more,
  }));
  const characters = followFigures(duel, view, figures);
  return { duel, view, figures, characters };
}

describe('the figures', () => {
  // For the build before the run.
  it('all stand at a place while they are warmed, with nothing of the unseen', () => {
    const { duel, figures, characters } = rig('duel');
    const unseen = figures[GOBLIN];

    const warmed = characters.warm({ x: 3, y: 1, z: -2 });
    characters.draw(1);
    duel.tick();
    characters.draw(0.5);
    expect(unseen?.root.enabled).toBe(true);
    expect(unseen?.materials[0]?.opacityDither).toBe(pc.DITHER_BAYER8);
    expect(unseen?.materials[0]?.alphaDither).toBe(0);
    for (const { root } of figures) {
      expect(root.getLocalPosition()).toMatchObject({ x: 3, y: 1, z: -2 });
    }
    expect(characters.drawn(GOBLIN)).toBe(0);
    expect(characters.placeOf(GOBLIN)).toBeNull();

    warmed();
    characters.draw(1);
    expect(unseen?.root.enabled).toBe(false);
    expect(figures[WARRIOR]?.root.getLocalPosition()).toMatchObject({
      x: duel.sim.characters[WARRIOR]?.position.x,
    });
  });

  it('are drawn where they are seen, by the share that is seen', () => {
    const { duel, characters } = rig('practice');
    for (let i = 0; i < 3; i++) duel.tick();

    characters.draw(1);

    expect(characters.drawn(GOBLIN)).toBeCloseTo(1 / 3, 9);
    expect(characters.placeOf(GOBLIN)).toEqual({ ...duel.sim.characters[GOBLIN]?.position });
    expect(characters.drawn(WARRIOR)).toBe(1);
  });
});

describe('a figure that another than the fight poses', () => {
  /** The fight of the practice room and a reader that says of everyone the same. */
  const given = () => {
    const room = entry(ROOMS, 'practice');
    const duel = createDuel({
      room,
      seed: 1,
      world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)),
    });
    const view = createPlayerView(duel, playerOf(room), entry(FEEL, 'standard').view);
    const his = createPosed();
    const posed = vi.fn<(id: number, part: number) => Posed>(() => his);
    // After the view, which follows the fight whoever poses the figures.
    return { duel, view, his, posed, listen: vi.spyOn(duel, 'listen') };
  };

  it('holds itself as the reader says, and nothing follows the fight for it', () => {
    const { duel, view, his, posed, listen } = given();
    const held: Posed[] = [];
    const figures = duel.sim.characters.map((): Figure => ({
      root: new Root(),
      materials: [new pc.StandardMaterial()],
      glowing: [],
      eyes: null,
      hold: (doing) => held.push(doing),
    }));
    const characters = followFigures(duel, view, figures, undefined, undefined, undefined, posed);

    characters.draw(0.5);

    expect(posed).toHaveBeenCalledWith(WARRIOR, 0.5);
    expect(held[WARRIOR]).toBe(his);
    expect(listen).not.toHaveBeenCalled();
  });

  it('is asked for by the fight that the figures are built for', async () => {
    const { duel, view, posed, listen } = given();
    const characters = await buildCharacters(
      {
        app: headlessApp(),
        duel,
        view,
        glow: 0.1,
        casts: false,
        hands: new Hands(),
        fires: { give: () => undefined, follow: () => undefined },
        isOn: () => true,
        posed,
      },
      'shapes',
    );

    characters.draw(0.5);

    expect(posed).toHaveBeenCalledWith(WARRIOR, 0.5);
    expect(listen).not.toHaveBeenCalled();
  });
});

describe('the start of a figure', () => {
  /** Draws the goblin of the practice room, who becomes alerted to him in sight, for so long. */
  const watch = (startles: () => boolean) => {
    const posed: number[] = [];
    const room = entry(ROOMS, 'practice');
    const duel = createDuel({
      room,
      seed: 1,
      world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)),
    });
    const view = createPlayerView(duel, playerOf(room), entry(FEEL, 'standard').view);
    const figures = duel.sim.characters.map(({ id }): Figure => ({
      root: new Root(),
      materials: [new pc.StandardMaterial()],
      glowing: [],
      eyes: null,
      hold: (_doing, _stance, _part, start) => {
        if (id === GOBLIN) posed.push(start);
      },
    }));
    const characters = followFigures(duel, view, figures, startles);
    const root = figures[GOBLIN]?.root;
    if (!root) throw new Error('There is no goblin');
    const drawn: { lifted: number; tall: number; wide: number }[] = [];
    for (let tick = 0; tick < 90; tick++) {
      duel.tick();
      characters.draw(1);
      const at = duel.sim.characters[GOBLIN]?.position.y ?? 0;
      const { x, y } = root.getLocalScale();
      drawn.push({ lifted: root.getLocalPosition().y - at, tall: y, wide: x });
    }
    return { drawn, posed };
  };

  it('lifts and stretches it for a moment, and leaves it as it was', () => {
    const { drawn, posed } = watch(() => true);
    const started = drawn.filter(({ lifted }) => lifted > 0);

    expect(started.length).toBeGreaterThan(10);
    expect(started.length).toBeLessThan(30);
    expect(Math.max(...started.map(({ tall }) => tall))).toBeGreaterThan(1.05);
    expect(Math.min(...started.map(({ wide }) => wide))).toBeLessThan(1);
    expect(Math.max(...posed)).toBeGreaterThan(0.9);
    expect(drawn.at(-1)).toEqual({ lifted: 0, tall: 1, wide: 1 });
    expect(posed.at(-1)).toBe(0);
  });

  it('is none while it is switched off', () => {
    const { drawn, posed } = watch(() => false);

    expect(drawn.every(({ lifted, tall }) => lifted === 0 && tall === 1)).toBe(true);
    expect(posed.every((start) => start === 0)).toBe(true);
  });
});

describe('the breath of a figure', () => {
  /** How far out of breath the goblin is held to be once it has spent itself. */
  const spent = (pants: () => boolean, start = 0): number => {
    const room = withoutBrains(entry(ROOMS, 'practice'));
    const duel = createDuel({
      room,
      seed: 1,
      world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)),
    });
    const view = createPlayerView(duel, playerOf(room), entry(FEEL, 'standard').view);
    vi.spyOn(view.threats, 'start').mockReturnValue(start);
    let held = 0;
    const figures = duel.sim.characters.map(({ id }): Figure => ({
      root: new Root(),
      materials: [new pc.StandardMaterial()],
      glowing: [],
      eyes: null,
      hold: (doing) => {
        if (id === GOBLIN) held = doing.spent;
      },
    }));
    const characters = followFigures(duel, view, figures, () => true, pants);
    // Out of his view it would be held as he saw it last, so it dodges towards nothing.
    for (const [command, ticks] of [
      [{ kind: 'dodge', character: GOBLIN }, 40],
      [{ kind: 'use', character: GOBLIN, skill: 'goblin-lunge' }, 100],
    ] as const) {
      duel.play([command]);
      for (let tick = 0; tick < ticks; tick++) duel.tick();
    }
    characters.draw(1);
    return held;
  };

  it('is told to its figure', () => {
    expect(spent(() => true)).toBe(1);
  });

  it('is taken away by a start at noticing him, for as far as that goes', () => {
    expect(spent(() => true, 1)).toBe(0);
    expect(spent(() => true, 0.25)).toBe(0.75);
  });

  it('is none while it is switched off', () => {
    expect(spent(() => false)).toBe(0);
  });
});

describe('the torch of a figure', () => {
  /** Whether the figures hold theirs, in the order of the calls. */
  const torches = (name: 'duel' | 'practice') => {
    const held: boolean[] = [];
    const holdTorch = (is: boolean) => held.push(is);
    return { ...rig(name, { holdTorch }), held };
  };

  it('is in the hand of one who is seen, and not of one who is not', () => {
    const { characters, held } = torches('duel');
    characters.draw(1);
    expect(held).toEqual([true, false]);
  });

  it('leaves the hand of one who is seen no more, though the figure still fades', () => {
    const { duel, view, characters, held } = torches('practice');
    for (let i = 0; i < 30; i++) duel.tick();
    characters.draw(1);
    expect(held).toEqual([true, true]);

    held.length = 0;
    vi.spyOn(view, 'live').mockImplementation((id) => id === WARRIOR);
    characters.draw(1);
    expect(characters.drawn(GOBLIN)).toBe(1);
    expect(held).toEqual([true, false]);
  });

  it('leaves the hand of the dead', () => {
    const { duel, characters, held } = torches('practice');
    const warrior = duel.sim.characters[WARRIOR];
    if (!warrior) throw new Error('There is no Warrior');
    Object.assign(warrior, { dead: true });
    duel.tick();
    characters.draw(1);
    expect(held[WARRIOR]).toBe(false);
  });
});

describe('what a frame gives a material', () => {
  it('is the same whatever the frame before it gave', () => {
    const eyes = { entity: new pc.GraphNode(), material: new pc.StandardMaterial() };
    glint(eyes, 0.5);
    glint(eyes, 0.501);
    const again = { entity: new pc.GraphNode(), material: new pc.StandardMaterial() };
    glint(again, 0.501);
    expect(eyes.material.emissiveIntensity).toBe(again.material.emissiveIntensity);

    const flat = new pc.StandardMaterial();
    setStrength(flat, 0.5);
    setStrength(flat, 0.501);
    expect(flat.opacity).toBe(0.501);
  });
});

describe('the shield and the shadow of a figure', () => {
  it('go by whether its character holds a torch, on every frame', () => {
    const slung: boolean[] = [];
    const carried: boolean[] = [];
    const room = entry(ROOMS, 'catacomb');
    const duel = createDuel({
      room,
      seed: 1,
      world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)),
    });
    const view = createPlayerView(duel, playerOf(room), entry(FEEL, 'standard').view);
    const figures = duel.sim.characters.map(({ id }): Figure => ({
      root: new Root(),
      materials: [new pc.StandardMaterial()],
      glowing: [],
      eyes: null,
      hold: () => undefined,
      ...(id === WARRIOR && {
        arm: (doing: { readonly torch: boolean }) => slung.push(doing.torch),
        carry: (is: boolean) => carried.push(is),
      }),
    }));
    const characters = followFigures(duel, view, figures);

    characters.draw(1);
    expect(slung.at(-1)).toBe(true);
    expect(carried.at(-1)).toBe(true);

    duel.play([{ kind: 'drop', character: WARRIOR }]);
    duel.tick();
    characters.draw(1);
    expect(slung.at(-1)).toBe(false);
    expect(carried.at(-1)).toBe(false);
  });

  // For the cut (render/loose.ts): the living stay, the dead go with the floor under them.
  it('are loose once they are dead, all but the player, and then drawn as the cut leaves them', () => {
    const { duel, characters, figures } = rig('practice');
    for (let i = 0; i < 40; i++) duel.tick();
    const goblin = duel.sim.characters[GOBLIN];
    if (!goblin) throw new Error('There is no goblin');
    const under = { x: 0, y: 0, z: 0 };
    const [one, ...others] = characters.loose;

    expect(others).toEqual([]);
    expect(one?.where(duel.sim, under)).toBe('free');

    Object.assign(goblin, { dead: true });
    expect(one?.where(duel.sim, under)).toBe('lies');
    expect(under).toEqual(goblin.position);

    // One who dies in the air falls on, and is drawn until he lies.
    const fighter = (duel.sim as unknown as { combat: { action: string }[] }).combat[GOBLIN];
    if (!fighter) throw new Error('The goblin does not fight');
    fighter.action = 'fall';
    expect(one?.where(duel.sim, under)).toBe('free');
    fighter.action = 'free';

    one?.setOpacity(0.5);
    duel.tick();
    characters.draw(1);
    expect(characters.drawn(GOBLIN)).toBeCloseTo(0.5, 9);

    one?.setOpacity(0);
    characters.draw(1);
    expect(figures[GOBLIN]?.root.enabled).toBe(false);
    expect(characters.drawn(WARRIOR)).toBe(1);
  });
});
