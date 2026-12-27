import type * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { attachReadout, createReadout } from '../src/debug/readout';
import type { Duel } from '../src/duel';

/** An element that notes each text that is written into it. */
function element() {
  const written: string[] = [];
  return {
    written,
    set textContent(text: string) {
      written.push(text);
    },
    get textContent(): string {
      return written.at(-1) ?? '';
    },
  };
}

/** The parts of the line that tell of the longest frame, the longest work and the longest tick. */
const longest = (text: string): string | undefined => /([\d.]+) the longest \|/.exec(text)?.[1];
const longestWork = (text: string): string | undefined => /([\d.]+) the longest,/.exec(text)?.[1];
const longestTick = (text: string): string | undefined =>
  /([\d.]+) the longest tick/.exec(text)?.[1];

describe('the readout', () => {
  it('writes what a frame takes and costs, four times a second', () => {
    const line = element();
    const readout = createReadout(line);

    for (let tick = 1; tick <= 12; tick++) readout(0.02, tick, 2.4, 0.3, 1091);
    expect(line.written).toEqual([]);

    readout(0.02, 13, 2.4, 0.3, 1091);
    expect(line.written).toEqual([
      'tick 13 | 20.0 ms a frame, 20.0 the longest | 2.4 ms of work, 2.4 the longest, 0.3 the longest tick | 1,091 draws',
    ]);
  });

  it('gives the mean of a frame and of its work, and the longest of each and of a tick', () => {
    const line = element();
    const readout = createReadout(line);

    readout(0.05, 1, 1, 0.1, 400);
    readout(0.15, 2, 4, 0.7, 400);
    readout(0.1, 3, 4, 0.2, 434);

    expect(line.textContent).toBe(
      'tick 3 | 100.0 ms a frame, 150.0 the longest | 3.0 ms of work, 4.0 the longest, 0.7 the longest tick | 434 draws',
    );
  });

  it('holds a slow frame, its work and a slow tick in the longest for a second, and no longer', () => {
    const line = element();
    const readout = createReadout(line);
    /** A quarter of a second of frames, of which one is as given. */
    const quarter = (seconds: number, work: number, tick: number): void => {
      readout(seconds, 1, work, tick, 1);
      for (let spent = seconds; spent < 0.25 - 1e-9; spent += 0.01) readout(0.01, 1, 1, 0.1, 1);
    };

    quarter(0.1, 30, 9);
    for (let i = 0; i < 3; i++) quarter(0.01, 1, 0.1);
    expect(line.written.map(longest)).toEqual(['100.0', '100.0', '100.0', '100.0']);
    expect(line.written.map(longestWork)).toEqual(['30.0', '30.0', '30.0', '30.0']);
    expect(line.written.map(longestTick)).toEqual(['9.0', '9.0', '9.0', '9.0']);

    quarter(0.01, 1, 0.1);
    expect([longest, longestWork, longestTick].map((part) => part(line.textContent))).toEqual([
      '10.0',
      '1.0',
      '0.1',
    ]);
  });
});

describe('the readout in the running game', () => {
  /** A clock that a test moves, an app of the engine that it drives, and the line. */
  function running(tick: (clock: { now: number }) => void) {
    const listeners = new Map<string, () => void>();
    const stats = { drawCalls: { total: 0 } };
    const app = {
      on: (name: string, listener: () => void) => {
        listeners.set(name, listener);
      },
      stats,
    } as unknown as pc.AppBase;
    const clock = { now: 1000 };
    const sim = { tick: 0 };
    const line = element();
    const timed = attachReadout(
      line,
      app,
      { sim } as unknown as Duel,
      () => {
        sim.tick += 1;
        tick(clock);
      },
      () => clock.now,
    );
    /** One frame of the engine: its ticks, which the game runs in its update, and its picture. */
    const frame = (ticks: number, picture: number, draws: number): void => {
      stats.drawCalls.total = draws;
      listeners.get('frameupdate')?.();
      for (let i = 0; i < ticks; i++) timed();
      clock.now += picture;
      listeners.get('frameend')?.();
    };
    return { clock, line, frame };
  }

  it('times the work of a frame and its longest tick, and tells what the engine drew', () => {
    const costs = [0.5, 3, 1];
    const { clock, line, frame } = running((time) => {
      time.now += costs.shift() ?? 0;
    });
    clock.now += 300;

    frame(3, 2, 1091);

    expect(line.textContent).toBe(
      'tick 3 | 300.0 ms a frame, 300.0 the longest | 6.5 ms of work, 6.5 the longest, 3.0 the longest tick | 1,091 draws',
    );
  });

  it('counts the time of a frame from the one before it, and each tick in its own frame', () => {
    let cost = 4;
    const { clock, line, frame } = running((time) => {
      time.now += cost;
    });
    clock.now += 300;
    frame(1, 0, 1);

    // What is left of the second after the frame's own work.
    cost = 1;
    for (let i = 0; i < 4; i++) {
      clock.now += 296;
      frame(1, 0, 1);
      clock.now -= 1;
    }

    expect(line.textContent).toContain('1.0 ms of work, 1.0 the longest, 1.0 the longest tick');
    expect(line.textContent).toContain('300.0 the longest |');
  });
});
