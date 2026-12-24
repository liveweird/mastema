# 3. Browser tests render WebGPU on SwiftShader

Date: 2026-12-23. Status: accepted.

## Context

The containers have no GPU, on the Mac and in CI alike. The browser tests must still draw the real game, because the game supports only WebGPU.

## Decision

- **WebGPU on SwiftShader**, in Playwright's headless Chromium, at 640x360, with these flags: `--enable-unsafe-webgpu --enable-features=Vulkan --use-vulkan=swiftshader --use-angle=swiftshader --use-webgpu-adapter=swiftshader`. Without `--use-vulkan=swiftshader` there is an adapter, but the canvas never shows anything.
- **Tests draw frames one at a time.** With `paused=1`, `window.__mastema.frame(tick)` brings the simulation to that tick, draws one frame and waits until the GPU has finished it. A run only goes forward: an earlier tick is refused. There are no sleeps and no retries.
- **GPU errors reach the console.** The engine's release build drops them, so the game listens for them and logs each one. The browser tests fail on any console error.
- **CI runs on `ubuntu-24.04-arm`**, the architecture of the Mac's containers.

## Measurements

The smoke test prints one line with the adapter and both times. The first frame is counted from the start of the page load. The time per frame is the mean of 10 frames drawn one after another, and includes the wait for the browser's next animation frame.

| | Container on the Mac (Apple M5 Max) | CI (`ubuntu-24.04-arm`) |
|---|---|---|
| Chromium | 161.0.8219.4 | 161.0.8219.4 (same image) |
| Adapter | vendor `google`, architecture `swiftshader` | the same |
| First frame | 2.5 to 5.1 s | 4.0 s |
| Time per frame | 38 to 85 ms | 152 ms |
| Time per frame of `?room=catacomb` | 364 to 679 ms | not measured yet |

The CI figures are from one run. The Mac figures are the range of six runs on 2026-12-23, some while the machine was busy with other work. The catacomb, with 8 lights that cast shadows, was measured in two runs on 2026-12-24, both beside other work; `e2e/catacomb.spec.ts` prints its time. Soft shadows came later the same day: one busy run took 1149 ms a frame with them and one 749 ms without, and a run on a quieter machine 273 ms with them ([ADR 0007](0007-the-picture-budget.md)). `make e2e` passed three times in a row, taking 8 to 10 s each.

The first and the 21st frame of one run gave byte-identical screenshots. On the Mac, five runs of the finished torch-lit room gave the same pixels as the reference picture.

## Consequences

- Some tests compare the whole picture with a reference, the first of them `e2e/torch-room.spec.ts`. A pixel counts as different at a colour threshold of 0.02, and at most 10 pixels may differ. Playwright's default threshold of 0.2 let a torch twice as bright pass, because the picture is nearly all dark. At 0.02 the test catches a torch 10 % brighter, but not 5 %. A share of the picture would be too coarse a limit: only 43 pixels differ when the flame is missing.
- A flame, its shadow and lit fog draw correctly without a GPU.
- SwiftShader says nothing about speed on real hardware. Frame rate is measured only in Chrome on the Mac.
- Fog adds no light of its own (`ambientIntensity` 0). With the engine's default it turns the darkness grey.
