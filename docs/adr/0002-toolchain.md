# 2. One container for every tool, and TypeScript twice

Date: 2026-12-23. Status: accepted.

## Context

Nothing may be installed on the developer's machine. The Mac and CI should run the same binaries. TypeScript 7.1.2 no longer ships the JavaScript compiler API that typed lint needs, and typescript-eslint 8.77.0 accepts only `typescript <6.1`.

## Decision

- **One image for every tool:** `mcr.microsoft.com/playwright:v1.66.1-noble`, pinned by digest. It brings Node, Chromium and SwiftShader. Its tag and `@playwright/test` change together.
- **One compose service, `dev`,** with `network_mode: bridge`, the repository at `/workspace` and `node_modules` in a named volume. The entrypoint runs `npm ci` when the manifests or the installed packages change.
- **`make check` is one container** that runs every check in parallel with `run-p`. Only `check:cost` comes after them, alone, since 2026-12-26: it times the game, and the thousand dungeons beside it kept every core busy. CI runs the same checks on `ubuntu-24.04-arm`, the architecture of the Mac's containers. Since 2026-12-24 it shares them out over four machines, for the browser tests alone had come to take 12 minutes, and since 2026-12-26 over five, one of them for the thousand dungeons. On 2026-12-27 the browser tests had come to take up to 13 of the 15 minutes that a machine is given, and got two more, which makes eight machines in all. The same day the unit tests had come to take up to 12.6 minutes beside the other checks, so those in `tests/` got a ninth.
- **TypeScript 7.1.2 compiles** (installed as `@typescript/native`, which owns `tsc`). **TypeScript 6 parses for ESLint** (installed under the name `typescript`). typescript-eslint supports this layout.
- **npm workspaces.** Packages export TypeScript source, so nothing is built between them.

## Versions in the image

- `node --version`: v26.15.1
- `npm --version`: 11.21.3
- `tsc --version`: 7.1.2

## Consequences

- Lint and compile use different compilers. A new TypeScript 7 feature may parse in `tsc` and fail in lint. The fallback is Biome, which needs no TypeScript package.
- `vite` is a root development dependency because Vitest needs it.
- The image is large (about 3.6 GB), so the first run is slow.
- Move typed lint to the TypeScript 7 backend once it is stable.
