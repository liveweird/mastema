import { describe, expect, it } from 'vitest';

import { createReadout } from '../src/debug/readout';

describe('the readout', () => {
  it('writes the tick and the mean time of a frame, four times a second', () => {
    const element = { textContent: null as string | null };
    const readout = createReadout(element);

    for (let tick = 1; tick <= 12; tick++) readout(0.02, tick);
    expect(element.textContent).toBeNull();

    readout(0.02, 13);
    expect(element.textContent).toBe('tick 13 | 20.0 ms a frame');

    // The mean starts again.
    for (let tick = 14; tick <= 18; tick++) readout(0.05, tick);
    expect(element.textContent).toBe('tick 18 | 50.0 ms a frame');
  });
});
