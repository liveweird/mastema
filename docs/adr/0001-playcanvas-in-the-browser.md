# 1. PlayCanvas in the browser

Date: 2026-12-23. Status: accepted.

## Context

The game needs many shadow-casting flames and fog lit by them. Nothing may be installed on the developer's machine, and agents must be able to build, run and check the game without a visual editor.

## Decision

Build the game in TypeScript with PlayCanvas and run it in the browser through WebGPU. Godot 4.8 with C# was the fallback if the speed test failed.

- Babylon.js: its clustered lights can't cast shadows, and its volumetric lighting takes only directional light.
- Three.js: renders well, but is not a full game engine.
- Godot: higher graphics ceiling, but C# games can't be exported to the web.

## Speed test

Target: 60 fps at 2560x1440 with 8 shadow-casting flames, 18 small lights without shadows, lit fog, ambient occlusion, bloom and 4x antialiasing. Run with `make light-room`, then open http://localhost:5180.

Measured in Chrome 159 on an Apple M5 Max, on battery, 10 seconds after a 3-second warm-up:

- **Target case**, limited by the 120 Hz display: 120 fps, median frame 8.3 ms, 99th percentile 9.4 ms, worst 9.5 ms. The GPU finished 119.8 frames per second, so no frames piled up. Each of the six shadow faces per flame is about 455 pixels wide.
- **Headroom**, with the frame limit off and shadow faces fixed at about 341 pixels (`split=4`), in frames finished by the GPU per second:
  - 8 flames: 262 and 240 (two runs)
  - 16 flames: 188
  - 8 flames without fog: 324

## Consequences

- The target is met with room to spare on this machine. Slower machines were not tested.
- Fog costs about a quarter of the frame rate and doubling the flames about the same, so both need quality settings.
- The test room uses simple shapes and no animated characters. Measure again in M2 with real models.
- PlayCanvas's sum of GPU pass times is not usable on Apple GPUs, because passes overlap. Count finished frames instead.
