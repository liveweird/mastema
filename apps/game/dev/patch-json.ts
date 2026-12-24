// Writes new values into the text of a JSON file and keeps its layout, so that a diff shows only
// what changed. Prettier keeps an object open or closed as it finds it, so it could not do this.

/** One value that is written anew: where it was, and what stands there now. */
interface Change {
  readonly from: number;
  readonly to: number;
  readonly text: string;
}

const SPACE = /\s*/y;
/** A string, a number, `true`, `false` or `null`. */
const ATOM = /"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/y;

/** Reads through valid JSON beside the new value, and writes down where they differ. */
class Walk {
  readonly changes: Change[] = [];
  private at = 0;

  constructor(private readonly text: string) {}

  private match(pattern: RegExp): string {
    pattern.lastIndex = this.at;
    const [found = ''] = pattern.exec(this.text) ?? [];
    this.at += found.length;
    return found;
  }

  /** The next character that is no space, which is passed over. */
  private next(): string {
    this.match(SPACE);
    const found = this.text[this.at] ?? '';
    this.at += 1;
    return found;
  }

  private peek(): string {
    this.match(SPACE);
    return this.text[this.at] ?? '';
  }

  /** Whether the value that starts here has the shape of `value`. */
  value(value: unknown): boolean {
    const first = this.peek();
    if (first === '{') return this.object(value);
    if (first === '[') return this.list(value);
    if (typeof value === 'object' && value !== null) return false;
    const from = this.at;
    const found = this.match(ATOM);
    if (JSON.parse(found) !== value) {
      this.changes.push({ from, to: this.at, text: JSON.stringify(value) });
    }
    return true;
  }

  private object(value: unknown): boolean {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
    this.next();
    let keys = 0;
    while (this.peek() !== '}') {
      const key = JSON.parse(this.match(ATOM)) as string;
      this.next();
      if (!Object.hasOwn(value, key)) return false;
      if (!this.value((value as Record<string, unknown>)[key])) return false;
      keys += 1;
      if (this.peek() === ',') this.next();
    }
    this.next();
    return keys === Object.keys(value).length;
  }

  private list(value: unknown): boolean {
    if (!Array.isArray(value)) return false;
    this.next();
    let length = 0;
    while (this.peek() !== ']') {
      if (length >= value.length || !this.value(value[length])) return false;
      length += 1;
      if (this.peek() === ',') this.next();
    }
    this.next();
    return length === value.length;
  }
}

/**
 * `original`, which is valid JSON, with each value that `value` holds differently written anew.
 * `null` when the two are not of one shape: other keys, or a list of another length.
 */
export function patchJson(original: string, value: unknown): string | null {
  const walk = new Walk(original);
  if (!walk.value(value)) return null;
  return walk.changes.reduceRight(
    (text, { from, to, text: written }) => text.slice(0, from) + written + text.slice(to),
    original,
  );
}
