// What the page of the model browser can ask of its stage (models/handle.ts).
import { type DoorState, doorOf } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it, vi } from 'vitest';

import { BURNABLES, CAMERAS, entry, PIECES } from '../src/content';
import type { Switch } from '../src/debug/picture';
import { createDuel } from '../src/duel';
import { actsOf } from '../src/models/acts';
import { readModels } from '../src/models/address';
import { modelNamed, stateNamed } from '../src/models/catalogue';
import { createActClock } from '../src/models/clock';
import { createStageHandle, lastPerFrame, type Shown } from '../src/models/handle';
import { DEFAULT_LAMP, LAMP, presetNamed } from '../src/models/lighting';
import { adaptOf, stageOf } from '../src/models/stage';
import { createFreeCamera } from '../src/render/free-camera';
import { worldBoxesOf } from '../src/world/pieces';

/** The handle of a stage, the Warrior's unless said, on a page that has `bloom` off. */
function handle(query = '?models=warrior') {
  const shown: Shown = { ...readModels(query) };
  const model = modelNamed(shown.model);
  const room = stageOf(model);
  const duel = createDuel({
    room,
    seed: 1,
    world: new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES)),
    adapt: (setup) => adaptOf(model, shown)(setup),
  });
  const acts = model.kind === 'figure' ? actsOf(model.look, model.character) : [];
  const clock = acts[0] ? createActClock(acts[0]) : null;
  if (clock) duel.listen(clock);
  if (model.kind === 'thing') shown.clip = stateNamed(model, shown.clip);
  const { free, still } = entry(CAMERAS, 'models');
  const camera = createFreeCamera(free);
  camera.begin(still);
  const set = vi.fn<(off: readonly Switch[]) => void>();
  const redraw = vi.fn<() => void>();
  const made = createStageHandle({
    shown,
    model,
    acts,
    duel,
    clock,
    camera,
    still,
    frame: { set },
    off: ['bloom'],
    leftOut: presetNamed(shown.light).off,
    redraw,
  });
  const lit = () => duel.sim.lights.flatMap((light, at) => (light.lit ? [at] : []));
  const eye = () => ({ ...camera.view.eye });
  return { ...made, duel, clock: clock ?? undefined, set, redraw, lit, eye };
}

describe('the lights of the model browser', () => {
  it('begins a new run with those of the preset, and leaves out what the preset leaves out', () => {
    const { controls, duel, set, redraw, lit } = handle();
    for (let i = 0; i < 5; i++) duel.tick();

    controls.light('daylight');

    expect(duel.sim.tick).toBe(0);
    expect(lit()).toEqual([4, 6]);
    expect(set.mock.calls).toEqual([[['bloom', 'fog', 'vignette', 'grading']]]);
    expect(redraw).toHaveBeenCalledOnce();
    expect(controls.state().light).toBe('daylight');
  });

  it('puts back what the next preset does not leave out, and sets the frame only then', () => {
    const { controls, set } = handle();

    controls.light('gloom');
    expect(set).not.toHaveBeenCalled();
    controls.light('daylight');
    controls.light('brazier');

    expect(set.mock.lastCall).toEqual([['bloom']]);
  });

  // The page's address may name such a preset, and the frame is made with it.
  it('puts the effects back where it began under a preset that leaves some out', () => {
    const { controls, set } = handle('?models=warrior&light=daylight');

    controls.light('torch');

    expect(set.mock.calls).toEqual([[['bloom']]]);
  });

  it('takes a name that there is not for the first', () => {
    const { controls } = handle('?models=warrior&light=gloom');

    controls.light('sun');

    expect(controls.state().light).toBe('torch');
  });

  it('lights the lamp beside them, and puts it out', () => {
    const { controls, lit } = handle();

    controls.lamp(DEFAULT_LAMP);
    expect(lit()).toEqual([0, LAMP.at]);
    expect(controls.state().lamp).toEqual(DEFAULT_LAMP);

    controls.lamp(null);
    expect(lit()).toEqual([0]);
    expect(controls.state().lamp).toBeNull();
  });

  // For the build before the run, which draws each by itself.
  it('can be entered without a picture of it', () => {
    const { enter, redraw, lit } = handle();

    enter({ light: 'brazier', lamp: DEFAULT_LAMP, clip: 'idle' });

    expect(lit()).toEqual([1, LAMP.at]);
    expect(redraw).not.toHaveBeenCalled();
  });
});

describe('the act on the model browser', () => {
  it('is the one asked for, from its start, or idle where there is none', () => {
    const { controls, clock } = handle();

    controls.act('walk');
    expect([clock?.act.id, clock?.at, controls.state().clip]).toEqual(['walk', 0, 'walk']);
    controls.act('brute-slam');
    expect(controls.state().clip).toBe('idle');
  });

  it('plays, stands and steps', () => {
    const { controls, duel, redraw } = handle();
    for (let i = 0; i < 3; i++) duel.tick();

    controls.pause();
    duel.tick();
    expect([controls.playing(), controls.at()]).toEqual([false, 3]);

    controls.step(-1);
    expect(controls.at()).toBe(2);
    expect(redraw).toHaveBeenCalled();

    controls.play();
    duel.tick();
    expect([controls.playing(), controls.at()]).toEqual([true, 3]);
  });
});

describe('the state of a thing on the model browser', () => {
  const shut = (duel: ReturnType<typeof handle>['duel']): boolean => {
    const state: DoorState = { shut: false, since: 0, web: false, burned: false, thing: -1 };
    doorOf(duel.sim, 0, state);
    return state.shut;
  };

  it('is the one asked for, or the first, and its run begins anew with it', () => {
    const { controls, duel, redraw } = handle('?models=door&clip=walk');
    expect(controls.states.map(({ id }) => id)).toEqual([
      'shut',
      'open',
      'burning',
      'charred',
      'burnt',
    ]);
    expect([controls.state().clip, shut(duel)]).toEqual(['shut', true]);
    for (let i = 0; i < 3; i++) duel.tick();

    controls.act('open');

    expect([controls.state().clip, shut(duel), duel.sim.tick]).toEqual(['open', false, 0]);
    expect(redraw).toHaveBeenCalledOnce();
    controls.act('sun');
    expect([controls.state().clip, shut(duel)]).toEqual(['shut', true]);
  });

  it('stays as the lights change', () => {
    const { controls, duel } = handle('?models=door&clip=open');

    controls.light('gloom');
    controls.lamp(DEFAULT_LAMP);

    expect([controls.state().clip, shut(duel)]).toEqual(['open', false]);
  });

  it('has nothing to play or to step', () => {
    const { controls } = handle('?models=barrel&clip=burning');

    controls.play();
    controls.step(1);
    controls.pause();

    expect([controls.acts, controls.playing(), controls.at()]).toEqual([[], false, 0]);
    expect(controls.state().clip).toBe('burning');
  });

  it('leaves the act in the address of a thing without states as it was', () => {
    const { controls } = handle('?models=pier-a&clip=death');

    controls.light('gloom');

    expect([controls.states, controls.state().clip]).toEqual([[], 'death']);
  });
});

describe('the camera of the model browser', () => {
  it('turns and comes closer, and goes back to where it began', () => {
    const { controls, eye, redraw } = handle();
    const begun = eye();

    controls.turn(0.5, 0);
    expect(eye().x).not.toBeCloseTo(begun.x, 1);
    controls.reset();
    expect(eye().x).toBeCloseTo(begun.x, 9);
    controls.zoom(0.5);
    expect(eye().z).toBeLessThan(begun.z - 1);
    controls.reset();

    expect(eye().z).toBeCloseTo(begun.z, 9);
    expect(redraw).toHaveBeenCalledTimes(4);
  });

  it('turns by itself as time passes, while it is told to', () => {
    const { controls, passed, eye } = handle();
    const begun = eye();

    passed(1);
    expect(eye()).toEqual(begun);
    controls.turntable(true);
    expect(controls.turning()).toBe(true);
    passed(1);
    expect(eye().x).not.toBeCloseTo(begun.x, 1);
    const turned = eye();
    controls.turntable(false);
    passed(1);

    expect(eye()).toEqual(turned);
  });

  // The free camera and the hook reckon with the field of view of the game's camera.
  it('has the field of view of the standard camera', () => {
    expect(entry(CAMERAS, 'models').fieldOfView).toBe(entry(CAMERAS, 'standard').fieldOfView);
  });
});

describe('what a slider changes', () => {
  it('is taken once a frame, as it was last set', () => {
    const frames: (() => void)[] = [];
    const taken: number[] = [];
    const set = lastPerFrame<number>(
      (value) => taken.push(value),
      (run) => frames.push(run),
    );

    set(1);
    set(2);
    expect([taken, frames.length]).toEqual([[], 1]);
    frames.shift()?.();
    set(3);
    frames.shift()?.();

    expect([taken, frames.length]).toEqual([[2, 3], 0]);
  });
});
