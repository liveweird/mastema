// A part of the page that is fetched when it is first asked for. No DOM, so that tests run it in Node.

/**
 * Fetches it once, for all who ask. One that has failed, as with the network gone, is fetched again at
 * the next asking: else its button would be dead until a reload.
 */
export function fetchedOnce<Part>(load: () => Promise<Part>): () => Promise<Part> {
  let part: Promise<Part> | undefined;
  return () => {
    part ??= load().catch((error: unknown) => {
      part = undefined;
      throw error;
    });
    return part;
  };
}
