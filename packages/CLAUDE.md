# Rules for the packages

For both packages. `packages/sim` and `packages/dungeon-gen` have a file of their own as well.

Code in `packages/*` imports only relative paths and `@mastema/contracts`. It never imports an app, PlayCanvas, Jolt or a `node:` module. It compiles with `"lib": ["ES2023"]` and `"types": []`, so `document` and `window` do not exist there. It does not use `Math.random`, `Date` or `performance`: a run must replay from its seed and inputs. Simulation time is whole ticks, 60 a second.

## Code and tests

- `packages/*/src` uses no `**` and no `Math` function whose last bits differ between engines, such as sine, `atan2`, `hypot` or `pow`. Use `angles.ts` and `Math.sqrt`. Lint enforces this.
- A package's tests may not read `content/`. A test of the rules with the real content goes in `tests/`.
- `tests/architecture.test.ts` guards what a package imports, depends on and compiles against. Only a package's `test/` may also use `vitest` and `fast-check`. No `eslint-disable` or `@ts-` comment.
- `fc.assert` returns a promise: `await` it.
