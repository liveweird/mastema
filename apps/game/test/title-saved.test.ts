// How the title comes by its saved run (`src/page/title-saved.ts`).
import { describe, expect, it } from 'vitest';

import { type Asking, savedRunOfTitle } from '../src/page/title-saved';

/** A title over a store that holds a run or not, and what its parts have been asked. */
function title(saved: boolean, broken = false) {
  const state = { saved, loads: 0, shows: 0, asks: 0, starts: 0, failures: [] as unknown[] };
  const panel: Asking = {
    show: () => {
      state.shows += 1;
    },
    beforeStart: () => {
      state.asks += 1;
    },
    focus: () => undefined,
  };
  const opened = savedRunOfTitle(
    () => state.saved,
    () => {
      state.loads += 1;
      return broken ? Promise.reject(new Error('no chunk')) : Promise.resolve(panel);
    },
    (error) => state.failures.push(error),
  );
  const start = (): void => {
    state.starts += 1;
  };
  return { state, panel, opened, start };
}

/** Lets what was fetched arrive. */
const settled = () => new Promise((resolve) => setTimeout(resolve));

describe('the title', () => {
  it('fetches the panel of the saved run as it opens', async () => {
    const { state, panel, opened } = title(true);

    expect(await opened).toBe(panel);
    expect(state.loads).toBe(1);
  });

  it('starts at once, and fetches nothing, where nothing is saved', async () => {
    const { state, opened, start } = title(false);

    (await opened)?.beforeStart(start);

    expect(state).toMatchObject({ loads: 0, starts: 1 });
  });

  it('asks before a start where another tab has saved a run since it opened', async () => {
    const { state, opened, start } = title(false);
    const asking = await opened;
    state.saved = true;

    asking?.beforeStart(start);
    await settled();
    asking?.beforeStart(start);
    await settled();

    expect(state).toMatchObject({ loads: 1, asks: 2, starts: 0 });
  });

  it('shows the run that an import has brought, and nothing while there is none', async () => {
    const { state, opened } = title(false);
    const asking = await opened;

    asking?.show();
    await settled();
    expect(state).toMatchObject({ loads: 0, shows: 0 });
    state.saved = true;
    asking?.show();
    await settled();

    expect(state).toMatchObject({ loads: 1, shows: 1 });
  });

  it('is not shown where the panel cannot be fetched, for it would start unasked', async () => {
    const { state, opened } = title(true, true);

    expect(await opened).toBeNull();
    expect(state.failures).toEqual([new Error('no chunk')]);
  });

  it('does not start where the panel that a later save needs cannot be fetched', async () => {
    const { state, opened, start } = title(false, true);
    const asking = await opened;
    state.saved = true;

    asking?.beforeStart(start);
    await settled();

    expect(state).toMatchObject({ starts: 0, failures: [new Error('no chunk')] });
  });
});
