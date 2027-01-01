# Mastema: rules for agents

A dark fantasy dungeon crawler for the browser, built with PlayCanvas and TypeScript. The plan is in `docs/roadmap.md`, the current milestone in `docs/milestones/`, decisions in `docs/adr/`, the words we use in `docs/glossary.md`.

## Nothing on the host
Never install anything on the machine. Node, npm, `tsc`, ESLint and every other tool run in the `dev` container. You need only Docker, Make and Git LFS. The host Make is 3.81, so keep the `Makefile` simple.

## Rules by folder
Each folder has its rules in a `CLAUDE.md` of its own. **Before you read or change files under a folder, read its file and those of the folders above it.** They do not load by themselves when a file is read through a shell.

- `packages/CLAUDE.md`: what a package may import and use
- `packages/sim/CLAUDE.md`: the simulation
- `packages/sim/src/brain/CLAUDE.md`: the brains
- `packages/dungeon-gen/CLAUDE.md`: the generator of dungeons
- `contracts/CLAUDE.md`: the schemas
- `content/CLAUDE.md`: the data, rooms and pieces
- `tools/templates/CLAUDE.md`: the room templates
- `tools/assets/CLAUDE.md`: models and textures
- `apps/game/CLAUDE.md`: the game, its feel, sound and physics
- `apps/game/src/render/CLAUDE.md`: the picture
- `apps/game/src/scene/CLAUDE.md`: what stands in a room
- `apps/game/src/debug/CLAUDE.md`: the debug panel, the shots and the bench
- `e2e/CLAUDE.md`: the browser tests

A new rule goes into the file of the narrowest folder that it holds for, and is stated once. Only what holds everywhere stands here.

## Make targets
- `make check`: every check, in parallel, and then `check:cost` alone, for beside the others it times them too. Run it before each commit. CI runs the same checks, shared out over twelve machines.
- `check:cost`, a part of `make check`, times the two measuring dungeons, twelve catacombs and twelve rooms with doors, and dungeon 1, without coverage and fails at 1,000 µs a tick (`apps/game/test/twelve-catacombs.cost.ts`). It fails too when one tick of the fight in the third hall of dungeon 1, checkpoint and all, takes 8 ms (`apps/game/test/dearest.ts`). Never raise either without asking.
- `check:dungeons`, a part of `make check`, asks the paths about the dungeons of 1,000 seeds, the rules of a room about the first 20, of some of them whether everyone can stand where he is put, and of all 1,000 whether nobody notices the player for 5 s, with every wooden door whole and cold at the end (`tests/proof/`). In 100 dungeons it sets every wooden door alight: all are open once they have burnt, and no guard dies or stands 5 s in flames (`tests/proof/piles.ts`). It also takes a Warrior who cannot die through every room of 80 dungeons and out, with everyone awake, and through 20 of them once more with every pile burnt out (`tests/proof/way.ts`). A failure names its seed and its URL.
- `make check-no-browser`: all but the browser tests and the thousand dungeons. `make check-dungeons`: these alone. CI splits the first in two: `make check-whole` runs the tests in `tests/`, `make check-parts` the rest, with the coverage. So the lines of a package are covered by its own tests and the game's.
- `make test`: unit tests only.
- `make dev`: the game at http://localhost:5180. `make build`: its production build.
- `make e2e`: the browser tests, or some of them with `ARGS=e2e/duel.spec.ts`.
- `make e2e-update SPEC=duel`: redraw one reference screenshot after an intended change to the look. Look at the new picture and give the reason in the pull request.
- `make gallery`: draw every named shot into `reports/gallery/`. Look at the pictures after a change to the look.
- `make ui-pictures`: take the pictures of the interface again, into `docs/design/ui/`, or some of them with `ARGS="-g 'the loading'"`. It is no check. After a change of the interface, look at them and change [ui](docs/design/ui.md) with it.
- `make difficulty`: the bot fights 2,000 fights of each kind in `apps/game/test/difficulty/kinds.ts`. `ARGS=--shard=1/2` runs a half of it, as each of the two nightly machines does. Each kind has a band there, 80 % to 90 % for the duel, and a rate outside its band fails. It also runs the bot through the halls of the dungeon's table with one health (`difficulty/run.ts`) and through whole dungeons (`difficulty/whole.ts`), which are only watched, as are the lines of Easy and Hard ([levels](docs/design/levels.md#measured)) ([ai](docs/design/ai.md#the-bot)). Run it before a pull request that changes `content/` or `packages/sim`, and put its lines in the text.
- `make fights-update`: record `e2e/fights/` and the hashes of the measuring dungeon (`apps/game/test/kept/`) again, after raising `RULES_VERSION`. It refuses while the rules have changed and the version has not. It also refuses to give `duel-1` or `duel-2` other commands or another length: add `DUEL=changed` when that is meant. After a change of `content/` alone, the dungeon's hashes are recorded again without a new version.
- `make release VERSION=v0.1.0-alpha.2`: the zip of a release in `reports/release/`, opened in Chromium from a folder of a server. It publishes nothing. `.github/workflows/release.yml` does the same on a tag `v*` and publishes it: put a tag only on a commit of master that has passed the checks.
- `make format`: reformat code, JSON and YAML.
- `make contracts`: regenerate the types from the schemas.
- `make templates`: rebuild `content/templates/` from `tools/templates/`. Commit the result.
- `make assets`: rebuild `assets/` from `tools/assets/`. Commit the result.
- `make install`: bring `package-lock.json` up to date after editing a `package.json`. Add a package with `make install ARGS="-DE name@1.2.3"`.
- `make shell`: a shell in the container.
- `make stop`: stop this project's containers, including the light room.
- `make clean`: also remove this project's volume, built images and reports.
- `make light-room`, `make light-room-stop`: the frozen speed test.

`node_modules` lives in a named volume. The entrypoint runs `npm ci` only when the manifests or the installed packages have changed.

## Layout and imports
- `packages/sim`: the rules of the game. No engine, browser or Node.
- `packages/dungeon-gen`: makes a dungeon from a seed, a kind of dungeon and room templates. It has a generator of chance of its own: never share the simulation's.
- `apps/game`: the PlayCanvas app. May import packages, contracts and content.
- `contracts/`: JSON Schemas with generated types.
- `content/`: JSON data only.
- `spikes/`: frozen. Do not change `spikes/`, `docker/spike.Dockerfile` or ADR 0001.

Every package has a `typecheck` script and its own `tsconfig.json` covering `src`. The root `tsconfig.json` covers the tests. A test folder it does not list fails lint. `content` holds no TypeScript, so its `typecheck` script only says so.

## TypeScript is installed twice, on purpose
In `package.json`, `typescript` is an alias for TypeScript 6 and `@typescript/native` is TypeScript 7. `tsc` is TypeScript 7 and compiles. ESLint needs the compiler API, which TypeScript 7 no longer ships, so it parses with TypeScript 6. Do not "fix" the alias, merge the two or upgrade one alone. See ADR 0002.

## Versions
Every dependency is pinned to an exact version. The image is pinned by tag and digest.

## Ports
The game and the light room share http://localhost:5180, so `make dev` and `make light-room` stop each other.

## Quality
- Write tests first.
- One responsibility per module. State each fact and rule once and refer to it. Depend on small interfaces, such as `IWorldQuery`, and add no abstraction before it has two users.
- Write documents for agents and people alike: short, plain, and changed together with the code.
- Lint findings are errors. Fix the code rather than switch a rule off.
- Line coverage of `packages/*/src` is at least 90 %.
- Never lower a threshold or a difficulty target without asking.
- The bot, `content/personalities/average-player.json`, is frozen and a test pins its hash. Tune the goblin to it, never it to the goblin. A change of the brain changes both, so measure again.

## Backlog
Record every new idea from the user in `BACKLOG.md` as `[new]` in the same session. Only the user promotes items. Remove an item when it is done.

The [Nagare](http://127.0.0.1:8076) board `mastema` mirrors `BACKLOG.md`, on trial since 2027-01-01. The file comes first. While the `nagare` tools are there, change the card in the same session as the item:
- A section is a lane. `[new]` is New, `[todo]` Accepted, `[next]` Ready, `[parked]` and `[blocked]` On Hold, the last with the tag `blocked`. A card's external id is `backlog:` and its first title in kebab case, and stays when the title changes.
- At the start of work on the backlog, read what the user did on the board. A card that they moved, added or commented on is their word: bring it into the file.
- Work on an item moves its card to In Progress, and to Feedback once it is merged, with a comment that names the pull request. Only the user takes a card out of New or Feedback. Archive the card of an item that is dropped.
