// What the crash screen saves: the error, where it happened and the run, as one file for whoever
// looks into it. It names no server, folder or extension, and nothing of the browser's store but the
// run. No DOM, so that tests run it in Node.
import { OPTION_KEYS } from '../options';

export interface ReportedError {
  readonly message: string;
  readonly stack: string | null;
  readonly cause?: ReportedError;
}

/** What is known of the game that failed: nothing on the title. */
export interface Facts {
  readonly class?: string;
  readonly dungeon?: number;
  readonly level?: string;
  readonly tick?: number;
}

export interface Report extends Facts {
  readonly version: string;
  /** The options of the address alone. */
  readonly address: string;
  readonly userAgent: string;
  readonly error: ReportedError;
  /** The run as a file (contracts/schemas/save.schema.json), where there is one. */
  readonly run?: unknown;
}

/** So many causes, one behind another, are told: a cause may name itself. */
const CAUSES = 4;

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Takes the server and the folder out of a text, and the names of extensions. */
function hidden(text: string, href: string): string {
  const { origin } = new URL(href);
  const folder = new URL('.', href).href;
  return text
    .replaceAll(folder, './')
    .replaceAll(origin, '')
    .replace(/[a-z-]+-extension:\/\/[^/\s)]+/g, 'extension:');
}

function errorOf(error: unknown, href: string, causes = CAUSES): ReportedError {
  const stack = error instanceof Error && error.stack ? hidden(error.stack, href) : null;
  const cause = error instanceof Error && causes > 0 ? error.cause : undefined;
  return {
    message: hidden(messageOf(error), href),
    stack,
    ...(cause !== undefined && { cause: errorOf(cause, href, causes - 1) }),
  };
}

function optionsOf(href: string): string {
  const all = new URL(href).searchParams;
  const kept = [...all].filter(([key]) => (OPTION_KEYS as readonly string[]).includes(key));
  return kept.length === 0 ? '' : `?${new URLSearchParams(kept).toString()}`;
}

export function reportOf({
  error,
  version,
  href,
  userAgent,
  facts,
  run,
}: {
  readonly error: unknown;
  readonly version: string;
  readonly href: string;
  readonly userAgent: string;
  readonly facts: Facts;
  /** `null` where there is none. */
  readonly run: unknown;
}): Report {
  return {
    version,
    address: optionsOf(href),
    userAgent,
    ...facts,
    error: errorOf(error, href),
    ...(run !== null && { run }),
  };
}
