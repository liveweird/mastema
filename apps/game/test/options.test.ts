import { describe, expect, it } from 'vitest';
import { readOptions } from '../src/options';

describe('readOptions', () => {
  it('draws at 1440p and runs when the URL says nothing', () => {
    expect(readOptions('')).toEqual({ width: 2560, height: 1440, paused: false });
  });

  it('takes the resolution and pause from the URL', () => {
    expect(readOptions('?width=640&height=360&paused=1')).toEqual({
      width: 640,
      height: 360,
      paused: true,
    });
  });

  it.each(['0', '-640', '640.5', 'wide', ''])('ignores a width of "%s"', (width) => {
    expect(readOptions(`?width=${width}`).width).toBe(2560);
  });

  it('stays running unless paused is 1', () => {
    expect(readOptions('?paused=0').paused).toBe(false);
  });
});
