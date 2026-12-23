# Mastema: rules for agents

A dark fantasy dungeon crawler for the browser, built with PlayCanvas and TypeScript. The plan is in `docs/roadmap.md`, the current milestone in `docs/milestones/`, decisions in `docs/adr/`.

## Nothing on the host
Never install anything on the machine. Node, npm, `tsc`, ESLint and every other tool run in the `dev` container. You need only Docker and Make. The host Make is 3.81, so keep the `Makefile` simple.

## Make targets
- `make check`: every check, in parallel. Run it before each commit. CI runs the same target.
- `make test`: unit tests only.
- `make format`: reformat code, JSON and YAML.
- `make shell`: a shell in the container. Add or change a dependency here with `npm install`.
- `make stop`: stop this project's containers, including the light room.
- `make clean`: also remove this project's volume, built images and reports.
- `make light-room`, `make light-room-stop`: the frozen speed test.

`node_modules` lives in a named volume. The entrypoint runs `npm ci` only when the manifests or the installed packages have changed.

## Layout and imports
- `packages/sim`: the rules of the game. No engine, browser or Node.
- `apps/game` (not built yet): the PlayCanvas app. May import packages, contracts and content.
- `contracts/`, `content/` (not built yet): JSON Schemas with generated types, and JSON data.
- `spikes/`: frozen. Do not change `spikes/`, `docker/spike.Dockerfile` or ADR 0001.

Code in `packages/*` imports only relative paths and `@mastema/contracts`. It never imports an app, PlayCanvas, Jolt or a `node:` module. It compiles with `"lib": ["ES2023"]` and `"types": []`, so `document` and `window` do not exist there. It does not use `Math.random`, `Date` or `performance`: a run must replay from its seed and inputs. Simulation time is whole ticks, 60 a second.

Every package has a `typecheck` script and its own `tsconfig.json` covering `src`. The root `tsconfig.json` covers the tests. A test folder it does not list fails lint.

## TypeScript is installed twice, on purpose
In `package.json`, `typescript` is an alias for TypeScript 6 and `@typescript/native` is TypeScript 7. `tsc` is TypeScript 7 and compiles. ESLint needs the compiler API, which TypeScript 7 no longer ships, so it parses with TypeScript 6. Do not "fix" the alias, merge the two or upgrade one alone. See ADR 0002.

## Versions
Every dependency is pinned to an exact version. The image is pinned by tag and digest.

## Ports
The light room, and later the game, is served at http://localhost:5180.

## Quality
- Write tests first.
- Lint findings are errors. Fix the code rather than switch a rule off.
- Line coverage of `packages/*/src` is at least 90 %.
- Never lower a threshold or a difficulty target without asking.

## Backlog
Record every new idea from the user in `BACKLOG.md` as `[new]` in the same session. Only the user promotes items. Remove an item when it is done.
