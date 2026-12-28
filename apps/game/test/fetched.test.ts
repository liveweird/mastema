import { expect, it, vi } from 'vitest';

import { fetchedOnce } from '../src/page/fetched';

it('fetches a part of the page once', async () => {
  const load = vi.fn(() => Promise.resolve('panel'));
  const panel = fetchedOnce(load);

  expect([await panel(), await panel()]).toEqual(['panel', 'panel']);
  expect(load).toHaveBeenCalledTimes(1);
});

it('fetches it again where that has failed', async () => {
  const load = vi.fn(() => Promise.resolve('panel'));
  load.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  const panel = fetchedOnce(load);

  await expect(panel()).rejects.toThrow('Failed to fetch');
  await expect(panel()).resolves.toBe('panel');
});
