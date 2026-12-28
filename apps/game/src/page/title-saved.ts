// How the title comes by what asks before a saved run is given up (saved-run.ts), which is fetched
// only once a run is saved: as the title opens, or as a start finds one that another tab has saved
// since. No DOM, so that tests run it in Node.

/** As the `SavedRunPanel` of saved-run.ts, which tests cannot import. */
export interface Asking {
  readonly beforeStart: (go: () => void) => void;
  readonly focus: () => void;
}

/**
 * Resolves to what the title is to ask before a start, or to `null` where a run is saved and its
 * panel cannot be fetched: a title would then start without asking. `failed` is told of each fetch
 * that fails.
 */
export async function savedRunOfTitle(
  isSaved: () => boolean,
  load: () => Promise<Asking>,
  failed: (error: unknown) => void,
): Promise<Asking | null> {
  let loaded: Promise<Asking> | undefined;
  const fetched = (): Promise<Asking> => (loaded ??= load());
  if (isSaved()) {
    try {
      return await fetched();
    } catch (error) {
      failed(error);
      return null;
    }
  }
  return {
    beforeStart: (go) => {
      if (loaded === undefined && !isSaved()) go();
      else {
        void fetched().then((panel) => {
          panel.beforeStart(go);
        }, failed);
      }
    },
    focus: () => undefined,
  };
}
