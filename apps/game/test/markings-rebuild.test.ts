// The meshes of the markings are made from the reach and the arc of each skill: at the load for every
// skill that a character can have in hand, and anew at a restart, a change of weapon or a saved run
// taken up, where the panel has changed those.
import type { Room } from '@mastema/contracts';
import type { Command } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, FEEL, PIECES, ROOMS, SKILLS } from '../src/content';
import { createDuel, type Duel } from '../src/duel';
import { buildMarkings } from '../src/render/markings';
import { createPlayerView } from '../src/render/view';
import { catchUp } from '../src/save/catch-up';
import { boxesOf } from '../src/world/pieces';
import { headlessApp } from './headless';
import { withFindsOf } from './rooms';

const room = entry(ROOMS, 'practice');
const WARRIOR = 0;
const OTHER = 1;

/** The fill of the marking of a skill, of whichever character has one first. */
function meshOf(marking: pc.GraphNode | null): pc.Mesh {
  const fill = marking?.children[0];
  const mesh = fill instanceof pc.Entity ? fill.render?.meshInstances[0]?.mesh : undefined;
  if (!mesh) throw new Error('There is no such marking');
  return mesh;
}

/** How far ahead of its origin the fill reaches, and how far to a side, in metres. */
function areaOf(marking: pc.GraphNode | null): { reach: number; side: number } {
  const { center, halfExtents } = meshOf(marking).aabb;
  return { reach: center.z + halfExtents.z, side: center.x + halfExtents.x };
}

/** What a cone of this skill of content covers, the same way. */
function stated(skill: string): { reach: number; side: number } {
  const { aim } = entry(SKILLS, skill);
  if (aim.kind !== 'cone') throw new Error(`${skill} is no cone`);
  return { reach: aim.reach, side: aim.reach * Math.sin((aim.arc * Math.PI) / 360) };
}

const near = (skill: string) => ({
  reach: expect.closeTo(stated(skill).reach, 1) as number,
  side: expect.closeTo(stated(skill).side, 1) as number,
});

/** A run with its markings, the number of which never changes, and what is drawn of them. */
function marked(of: Room) {
  const app = headlessApp();
  const duel = createDuel({
    room: of,
    seed: 1,
    world: new FakeWorld(boxesOf(of, PIECES, BURNABLES)),
  });
  const view = createPlayerView(duel, WARRIOR, entry(FEEL, 'standard').view);
  const draw = buildMarkings(app, duel, view);
  const built = app.root.children.length;
  return {
    app,
    duel,
    built,
    /** The markings of the areas that show now, each with its skill and its area. */
    shown: () => {
      draw(1);
      return app.root.children
        .filter((each) => each.enabled && each.children.length === 4)
        .map((each) => ({ skill: each.name, ...areaOf(each) }));
    },
  };
}

function run(duel: Duel, ticks: number, ...commands: Command[]): void {
  duel.play(commands);
  for (let tick = 0; tick < ticks; tick++) duel.tick();
}

const interact = (character: number): Command => ({ kind: 'interact', character });
const use = (skill: string, character = WARRIOR): Command => ({ kind: 'use', character, skill });
/** Into the windup of a blow, where its marking shows. */
const WINDING = 10;

/** The Warrior with the axe at his feet, and no brain at work. */
const lying = withFindsOf(room, ['axe']);

/** He takes the axe and changes to it. */
function arm(duel: Duel, character = WARRIOR): void {
  run(duel, 40, interact(character));
  run(duel, 60, use('axe', character));
}

describe('the marking of a blow', () => {
  it('is that of the skill in his hand, from the change on, and back', () => {
    const { duel, shown, app, built } = marked(lying);
    arm(duel);

    run(duel, WINDING, use('chop'));

    expect(shown()).toEqual([{ skill: 'chop', ...near('chop') }]);
    run(duel, 100);
    run(duel, 60, use('axe'));
    run(duel, WINDING, use('cleave'));
    expect(shown()).toEqual([{ skill: 'cleave', ...near('cleave') }]);
    // Every one of them was made at the load.
    expect(app.root.children).toHaveLength(built);
  });

  it('is that of the axe for one who is not the player too', () => {
    const [he, dummy] = lying.spawns;
    if (!he || !dummy) throw new Error('The practice room has two');
    const two = {
      ...lying,
      spawns: [he, { ...dummy, character: 'warrior' }],
      finds: [{ item: 'axe', position: { ...dummy.position }, heldBy: null }],
    };
    const { duel, shown } = marked(two);
    arm(duel, OTHER);

    run(duel, WINDING, use('sunder', OTHER));

    expect(shown()).toEqual([{ skill: 'sunder', ...near('sunder') }]);
  });

  it('is that of the axe in a saved run that is taken up with it in hand', async () => {
    const { duel, shown } = marked(lying);

    const wrong = await catchUp({
      duel,
      recording: {
        ticks: 110,
        commands: [
          { tick: 1, given: [interact(WARRIOR)] },
          { tick: 50, given: [use('axe')] },
        ],
        checkpoints: [],
      },
      now: () => 0,
      breathe: () => Promise.resolve(),
      progress: () => undefined,
    });
    run(duel, WINDING, use('hamstring'));

    expect(wrong).toBeNull();
    expect(shown()).toEqual([{ skill: 'hamstring', ...near('hamstring') }]);
  });
});

describe('the markings at a restart', () => {
  it('are built anew for a skill whose reach or arc has changed, and only for that', () => {
    const { app, duel, shown, built } = marked(lying);
    const reachOf = (skill: string) => areaOf(app.root.findByName(skill)).reach;
    const { aim } = entry(SKILLS, 'cleave');
    const { aim: chop } = entry(SKILLS, 'chop');
    const smash = app.root.findByName('overhead-smash');
    expect(reachOf('cleave')).toBeCloseTo(2.2, 1);
    Object.assign(aim, { reach: 3 });
    Object.assign(chop, { reach: 2.6 });
    try {
      // The fight that runs keeps its numbers, and so does its picture.
      duel.tick();
      expect(reachOf('cleave')).toBeCloseTo(2.2, 1);

      duel.restart();

      expect(reachOf('cleave')).toBeCloseTo(3, 1);
      expect(reachOf('chop')).toBeCloseTo(2.6, 1);
      expect(app.root.findByName('overhead-smash')).toBe(smash);
      expect(app.root.children).toHaveLength(built);
      arm(duel);
      run(duel, WINDING, use('chop'));
      expect(shown()).toEqual([{ skill: 'chop', ...near('chop') }]);
    } finally {
      Object.assign(aim, { reach: 2.2 });
      Object.assign(chop, { reach: 2 });
    }
  });
});
