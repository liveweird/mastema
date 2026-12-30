import type { Settings } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { CAMERAS, entry } from '../src/content';
import type { Live } from '../src/page/game';
import { attachZoom, type Turned, turnedBy } from '../src/page/zoom';

const NOTCH = { deltaY: 100, deltaMode: 0 };
const { zoom } = entry(CAMERAS, 'standard');

/** A window with a wheel, and what the page did as it turned. */
function wheel(percent = 100) {
  let heard: (event: Event) => void = () => undefined;
  const stored: Partial<Settings>[] = [];
  const applied: Live[] = [];
  const halt = { is: false };
  const settings = {
    read: (): Settings => {
      throw new Error('The wheel asks for no setting');
    },
    change: (changed: Partial<Settings>) => {
      stored.push(changed);
      return true;
    },
  };
  attachZoom(
    {
      addEventListener: (type, listener) => {
        expect(type).toBe('wheel');
        heard = listener;
      },
    },
    percent,
    {
      settings,
      halted: () => halt.is,
      apply: (live) => {
        applied.push(live);
      },
    },
  );
  const turn = (event: Turned): void => {
    heard(event as unknown as Event);
  };
  return { turn, halt, stored, applied };
}

describe('a turn of the wheel', () => {
  it('up brings the camera closer, and down takes it as much further off', () => {
    expect(turnedBy({ ...NOTCH, deltaY: -100 })).toBeCloseTo(0.905, 3);
    expect(turnedBy(NOTCH) * turnedBy({ ...NOTCH, deltaY: -100 })).toBeCloseTo(1, 12);
  });

  it('counts lines as pixels, and a whole spin as two notches', () => {
    expect(turnedBy({ deltaY: 3, deltaMode: 1 })).toBeCloseTo(turnedBy(NOTCH), 2);
    expect(turnedBy({ deltaY: 1, deltaMode: 2 })).toBe(turnedBy({ ...NOTCH, deltaY: 200 }));
    expect(turnedBy({ ...NOTCH, deltaY: 5000 })).toBe(turnedBy({ ...NOTCH, deltaY: 200 }));
  });

  it('counts to the side with Shift, as a Mac tells it, and never without', () => {
    const aside = { deltaX: 100, deltaY: 0, deltaMode: 0 };

    expect(turnedBy({ ...aside, shiftKey: true })).toBe(turnedBy(NOTCH));
    expect(turnedBy(aside)).toBe(1);
  });

  it('is the browser’s own with Ctrl or Cmd, and with a pinch', () => {
    expect(turnedBy({ ...NOTCH, ctrlKey: true })).toBe(1);
    expect(turnedBy({ ...NOTCH, metaKey: true })).toBe(1);
  });
});

describe('the zoom of the page', () => {
  it('goes to the game and into the store, in whole percent', () => {
    const { turn, stored, applied } = wheel();

    turn({ ...NOTCH, deltaY: -100 });

    expect(applied).toEqual([{ zoom: 90 }]);
    expect(stored).toEqual(applied);
  });

  it('adds up a slow turn, and tells only what changes', () => {
    const { turn, applied } = wheel();

    for (let i = 0; i < 100; i++) turn({ ...NOTCH, deltaY: -1 });

    expect(applied.at(-1)).toEqual({ zoom: 90 });
    expect(applied).toHaveLength(10);
  });

  it('stays within what content allows, and turns back from there at once', () => {
    const { turn, applied } = wheel(150);
    for (let i = 0; i < 20; i++) turn({ ...NOTCH, deltaY: -200 });
    expect(applied.at(-1)).toEqual({ zoom: zoom.nearest * 100 });

    turn(NOTCH);
    expect(applied.at(-1)).toEqual({ zoom: Math.round(zoom.nearest * 110.5) });

    for (let i = 0; i < 20; i++) turn(NOTCH);
    expect(applied.at(-1)).toEqual({ zoom: zoom.farthest * 100 });
  });

  it('is left alone while the game is halted', () => {
    const { turn, halt, applied } = wheel();
    halt.is = true;

    turn(NOTCH);

    expect(applied).toEqual([]);
  });
});
