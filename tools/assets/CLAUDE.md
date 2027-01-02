# Rules for the assets

The boxes of a piece are content: `content/CLAUDE.md`.

- `assets/` is built by `make assets` and kept in Git LFS. Never edit it by hand: change `tools/assets/`, run `make assets` and commit both.
- A prop of a pack that is not the size that the game needs states a `size` in `PROPS` (`kaykit.mjs`).
- A new source needs a URL (pinned to a commit where there is one), its SHA-256, its length, its author and a CC0 licence. The one exception is the fonts of the interface, under the SIL OFL 1.1 (`origins.mjs`).
- All of `ui/art/` goes into `assets/ui/` (`interface.mjs`), at most 600,000 bytes: put a picture there and run `make assets`.
- Everything under `assets/` stays below 32 MB. Never raise that without asking.
- A sculpt that the user supplied is kept in a folder of its own here and named in `SCULPTS` (`origins.mjs`). Commit one only after the user has confirmed that it may be passed on: the repository is public.
- A KayKit character of which the game draws nothing goes to `stock/`, not to `assets/` (`drawn`, `kaykit.mjs`): the tests and the fitting tools read it there.
- A character's file holds only the clips that `content/looks/` names. After naming a new one, run `make assets`.
- A character that somebody hands in goes through `deliveredCharacter` (`delivered.mjs`), which checks its textures.
- A piece whose id begins with `cobweb-` hangs on the stone that it meets, and fades and is cut with it (`scene/pieces.ts`). The id `web` stays free: a web across a way is `web-half`, and those over things are `web-chest`, `web-brazier` and `web-wall`.
- After adding a model, restart `make dev`, or the game does not find it.
- The mine's rock (`pieces/rock.mjs`) breaks less than `CORE_DEPTH` (0.15 m) into its filled boxes, or the picture blackens it. Flat shading costs a vertex for every corner of every triangle: keep the grid coarse.
