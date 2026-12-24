// The door of the debug tools: the panel and the overlay. The game loads it on the first press of
// their key, so lil-gui, the schemas and all of this stay out of the game until then.
import { CONTENT } from '../content';
import type { Duel } from '../duel';
import type { CameraView } from '../render/camera';
import type { Restart } from '../restart';
import { createPanelModel } from './model';
import { createOverlay } from './overlay';
import { createPanel } from './panel';
import { saveChanged } from './save';
import { SCHEMAS } from './schemas';
import { tryDraft } from './trial';

export interface DebugToolsOptions {
  readonly duel: Duel;
  /** The camera's view, which follows the player, and the shape of the picture. */
  readonly view: CameraView;
  readonly aspect: number;
  /** Starts a new fight at once, and shows it. Returns why it could not, or `null`. */
  readonly restart: (kind: Restart) => string | null;
  /** Takes the numbers of content/feel anew. */
  readonly retune: () => void;
  readonly releaseKeys: () => void;
  /** Whether a key is that of the panel. */
  readonly closes: (code: string) => boolean;
  /** Whether there is a dev server to save to. */
  readonly canSave: boolean;
}

export interface DebugTools {
  /** Hides the tools, or shows them again. */
  toggle(): void;
  /** Call after each frame's camera is in place. Nothing while the tools are hidden. */
  draw(part: number): void;
}

/** Opens the panel and the overlay. */
export function openDebugTools(options: DebugToolsOptions): DebugTools {
  const { duel, view, aspect, restart, retune, releaseKeys, closes, canSave } = options;
  const sections = createPanelModel({ content: CONTENT, schemas: SCHEMAS, atOnce: retune });
  const overlay = createOverlay({ duel, view, aspect });
  let shown = true;
  const toggle = (): void => {
    shown = !shown;
    panel.show(shown);
    overlay.show(shown);
    overlay.draw(1);
  };
  const panel = createPanel({
    sections,
    restart,
    save: canSave ? () => saveChanged(sections, tryDraft) : undefined,
    closes,
    close: toggle,
    releaseKeys,
  });
  overlay.show(shown);
  overlay.draw(1);
  return { toggle, draw: overlay.draw };
}
