// The elements of index.html that the page's scripts work with.

/** The element that `selector` names below `root`, of the kind that is asked. Throws without one. */
export function find<T extends Element>(root: Element, selector: string, kind: new () => T): T {
  const found = root.querySelector(selector);
  if (!(found instanceof kind)) throw new Error(`The page is missing ${selector}`);
  return found;
}
