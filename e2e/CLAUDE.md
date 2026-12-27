# Rules for the browser tests

The hook `window.__mastema` is described in `apps/game/CLAUDE.md`.

- `e2e/` draws the production build with WebGPU on SwiftShader at 640x360 (ADR 0003). Failures leave traces in `test-results/`.
- No retries and no sleeps. Open the game with `paused=1` and draw with `window.__mastema.frame(tick)`.
- `calibration=1` draws for measuring: plain stone, no fog, bloom or tone curve. `e2e/light-kinds.spec.ts` holds the picture to the light level with it.
- A browser test cannot import a module that imports content. Ask the hook, such as `screenOf`.
- Every test fails on a console error or a page error.
- A browser test that compares pixels around a faded piece turns off fog, bloom and occlusion.
