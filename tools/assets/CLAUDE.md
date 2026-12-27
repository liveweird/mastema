# Rules for the assets

The boxes of a piece are content: `content/CLAUDE.md`.

- `assets/` is built by `make assets` and kept in Git LFS. Never edit it by hand: change `tools/assets/`, run `make assets` and commit both.
- A new source needs a URL (pinned to a commit where there is one), its SHA-256, its length, its author and a CC0 licence.
- Everything under `assets/` stays below 20 MB. Never raise that without asking.
- After adding a model, restart `make dev`, or the game does not find it.
