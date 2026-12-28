import { describe, expect, it } from 'vitest';

import { createHalt, listenForLeaving } from '../src/page/halt';

/** A game that runs, in a dungeon that has not ended, unless told otherwise. */
function halting(
  options: { paused?: boolean; bench?: boolean; dungeon?: number | null } = {},
  ended = false,
) {
  const changes: boolean[] = [];
  const halt = createHalt({
    paused: false,
    bench: false,
    dungeon: 1,
    ...options,
    ended: () => ended,
    changed: (halted) => changes.push(halted),
  });
  return { halt, changes };
}

/** A halt, the window and the document that it listens to. */
function listening(options?: Parameters<typeof halting>[0], ended?: boolean) {
  const made = halting(options, ended);
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), {
    hidden: false,
    fullscreenElement: null as object | null,
  });
  listenForLeaving(window, document, made.halt.leave);
  const causes = {
    blur: () => {
      window.dispatchEvent(new Event('blur'));
    },
    hidden: () => {
      document.hidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
    },
    fullscreen: () => {
      document.fullscreenElement = null;
      document.dispatchEvent(new Event('fullscreenchange'));
    },
  };
  return { ...made, window, document, causes };
}

const CAUSES = ['blur', 'hidden', 'fullscreen'] as const;

describe('a press of a key of the halt', () => {
  it('begins the halt, and the next one ends it', () => {
    const { halt, changes } = halting();

    halt.press();
    expect(halt.halted()).toBe(true);
    halt.press();

    expect(halt.halted()).toBe(false);
    expect(changes).toEqual([true, false]);
  });

  it.each([
    ['in practice, or a stranger could not get out', { dungeon: null }, false],
    ['on the end screen', {}, true],
  ])('works %s', (_where, options, ended) => {
    const { halt } = halting(options, ended);

    halt.press();

    expect(halt.halted()).toBe(true);
  });

  it.each([
    ['a paused game, as a shot is', { paused: true }],
    ['the benchmark', { bench: true }],
  ])('does nothing in %s', (_where, options) => {
    const { halt, changes, causes } = listening(options);

    halt.press();
    for (const cause of CAUSES) causes[cause]();

    expect(halt.halted()).toBe(false);
    expect(changes).toEqual([]);
  });
});

describe('a halt that begins by itself', () => {
  it.each(CAUSES)('begins at %s', (cause) => {
    const { halt, changes, causes } = listening();

    causes[cause]();

    expect(halt.halted()).toBe(true);
    expect(changes).toEqual([true]);
  });

  it.each(CAUSES)('does not end at %s, nor begin anew', (cause) => {
    const { halt, changes, causes } = listening();
    halt.press();

    causes[cause]();

    expect(changes).toEqual([true]);
  });

  it.each([
    ['in a room', { dungeon: null }, false],
    ['once the run has ended', {}, true],
  ])('does not %s', (_where, options, ended) => {
    const { halt, causes } = listening(options, ended);

    for (const cause of CAUSES) causes[cause]();

    expect(halt.halted()).toBe(false);
  });

  it('is not ended by the player coming back', () => {
    const { halt, window, document, causes } = listening();
    causes.hidden();

    document.hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
    document.fullscreenElement = {};
    document.dispatchEvent(new Event('fullscreenchange'));

    expect(halt.halted()).toBe(true);
  });

  it('does not begin as the tab is shown or full screen is entered', () => {
    const { halt, document } = listening();

    document.dispatchEvent(new Event('visibilitychange'));
    document.fullscreenElement = {};
    document.dispatchEvent(new Event('fullscreenchange'));

    expect(halt.halted()).toBe(false);
  });
});

describe('the end of a halt', () => {
  it('is told once, however often the player asks', () => {
    const { halt, changes } = halting();
    halt.press();

    halt.resume();
    halt.resume();

    expect(changes).toEqual([true, false]);
  });

  it.each([false, true])('is never for a game that has failed, halted before: %s', (before) => {
    const { halt, changes } = halting();
    if (before) halt.press();
    const told = [...changes];

    halt.fail();
    halt.press();
    halt.resume();
    halt.leave();

    expect([halt.halted(), changes]).toEqual([true, told]);
  });
});

describe('a halt while a saved run is run again', () => {
  function takingUp() {
    const changes: boolean[] = [];
    const halt = createHalt({
      paused: false,
      bench: false,
      dungeon: 1,
      ended: () => false,
      changed: (halted) => changes.push(halted),
      takingUp: true,
    });
    return { halt, changes };
  }

  it('holds the game, with no menu and deaf to its keys', () => {
    const { halt, changes } = takingUp();

    halt.press();
    halt.leave();
    halt.resume();

    expect(halt.halted()).toBe(true);
    expect(changes).toEqual([]);
  });

  it('shows the menu once the run is where it was, and only the player ends it', () => {
    const { halt, changes } = takingUp();

    halt.takenUp();
    halt.takenUp();
    expect([halt.halted(), changes]).toEqual([true, [true]]);
    halt.press();

    expect([halt.halted(), changes]).toEqual([false, [true, false]]);
  });

  it('holds a game that has failed on the way, whose run is not the saved one', () => {
    const { halt, changes } = takingUp();

    halt.fail();
    halt.takenUp();
    halt.press();

    expect([halt.halted(), changes]).toEqual([true, []]);
  });

  it('is nothing to a page that takes no run up', () => {
    const { halt, changes } = halting();

    halt.takenUp();

    expect([halt.halted(), changes]).toEqual([false, []]);
  });
});
