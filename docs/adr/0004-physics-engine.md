# 4. Jolt answers the simulation's questions about the world

Date: 2026-12-23. Status: accepted.

## Context

The simulation asks the world whether one point can see another (`IWorldQuery.lineOfSight`). Movement will later need shape casts too. PlayCanvas bundles only an Ammo backend, which has ray casts but no shape casts, and ammo.js was last published in 2022.

## Decision

- **Jolt, `jolt-physics` 1.1.2,** in its default build: one thread, with the WebAssembly inside the JavaScript. `apps/game/src/world/jolt-world.ts` calls it directly. It imports no PlayCanvas, so Vitest runs it in Node.
- **Static boxes and one ray per question.** The first hit ends the ray. The ray objects are made once for each world, so a ray allocates nothing. A test casts 200,000 rays and finds Jolt's free memory and memory size unchanged.
- **Every face is pulled in by 1 mm.** Jolt counts a touch as a hit. At their true size, boxes would block a line that ends on the floor, runs along a wall or touches an edge. `FakeWorld` lets all of these pass.

The fallback in the M0 plan (Ammo through PlayCanvas) is not needed.

## Where Jolt and `FakeWorld` differ

Both block a line that starts or ends inside a box, and both let a line touch a box. The 1 mm makes these differences:

- A line that enters a box by less than 1 mm passes.
- A point less than 1 mm inside a box counts as on its surface.
- Where two boxes touch there is a seam 2 mm wide. A line passes only if it stays inside the seam through the whole box.

In both worlds a line can run exactly along the plane where two boxes touch. The 1 mm only widens that plane to the 2 mm seam. Torches and characters placed on a grid would hit it often: a line between two points at floor level would pass under every wall. So **blocks that meet must overlap**. The room's blocks overlap by 0.1 m and a test checks it. The level generator in M4 must keep to the same rule.

Each has a test. A property test compares the two over 10,000 random lines in the room. It leaves out a line when moving every face by 1 cm would change its answer.

## Moving characters: our own sweep, not Jolt's

Added 2026-12-24. The simulation also asks how far a character gets along a straight line (`IWorldQuery.sweep`). The plan was a shape cast in Jolt. It was built, tested and dropped. `packages/sim/src/sweep.ts` answers instead: an upright cylinder, seen from above as a circle, against the boxes, in exact arithmetic. The game and `FakeWorld` use the same code. `apps/game/src/world/world.ts` puts it together with Jolt's line of sight.

- **Jolt froze characters.** It counts a touch as a hit. A body that walked almost parallel to a wall, leaning in by a hundred-thousandth of a radian, crept up to it until every further sweep said it was stuck, even one straight away from the wall. In one trial that took about a quarter of such walks. No wall may do that to a player.
- **It needed four settings changed and three workarounds** before that. With the default settings, bodies stuck to walls at once, and some directions were 72 degrees off.
- **Our sweep is exact, small and faster.** It took 0.5 microseconds in a scene of 8 boxes, Jolt 3. It cannot freeze a body: how deep a move may take a body is ten times less than the depth that counts as inside. A property test walks bodies almost along a wall for 200 ticks at a time.
- **Replays gain.** Movement is plain arithmetic in the simulation, the same on every machine.

The price: it knows only upright boxes. Slopes or slanted walls would need new code, or Jolt again.

### Only the boxes that are near

Added 2026-12-26. The sweep and the ray looked at every box. In twelve catacombs side by side, 2,544 boxes, one sweep took 25 microseconds, and more than half of a tick went on sweeps.

`packages/sim/src/near.ts` is a grid of 2 m cells over x and z, built once from the boxes of a world. Each cell lists the boxes whose footprint touches it. A question finds those in the cells about the rectangle of the move, grown by the radius and a millimetre, and gives each box once. `createSweep` and `createRay` share one grid, in the game and in `FakeWorld` alike.

It changes no answer, to the last bit, so the rules version did not rise. The grid finds the boxes in the order of its cells, so of two that stop a move at the same moment, or that a body is equally deep in, the sweep takes the one that comes first in the list. The loop over all boxes is kept in `packages/sim/test/reference/` as the measure, and property tests hold the two together.

A sweep now costs by how much stands near it, not by how large the place is: about 1 microsecond in the twelve catacombs as the cost test times it, against 0.2 in the duel room, which has 7 boxes.

## Arrows: our own ray too

Added 2026-12-25. An arrow is stopped by `ray` (`packages/sim/src/ray.ts`), for the reasons of the sweep: a hit has to come out the same on every machine, and in the tests as in the game. `FakeWorld` answers `lineOfSight` with it as well. In the game Jolt still answers that, so a line may be free for the eye and not for an arrow, or the other way round, within the 1 mm above.

Jolt keeps line of sight, and later loose and breakable things. It holds no door: those are the package's own arithmetic over either world ([ADR 0011](0011-doors.md)).

## Measurements

`apps/game/scripts/measure-physics.mjs` makes every figure here. It takes about 15 s:

    docker compose run --build --rm dev node apps/game/scripts/measure-physics.mjs

Machine: Apple M5 Max, in the arm64 container (Node 26.15.1, Chromium 161.0.8219.4), on 2026-12-23. Other work was running. The times below come from three runs of the script. CI was not measured.

### Bundle size

The script builds the game with an empty stand-in for Jolt, then as it is. The figures below are from before the game itself used Jolt, when the script added it instead. Gzip is Node's, at its default level.

| Bytes | Raw | Gzip |
|---|---|---|
| The game without Jolt | 1,305,443 | 331,338 |
| The game with Jolt | 4,887,008 | 1,278,799 |
| **Added** | **3,581,565** | **947,461** |

This is the main cost. Jolt is larger than the rest of the game, PlayCanvas included.

The package holds its WebAssembly as a binary string, not as base64 as its README says. Vite's minifier escapes many of those bytes, so the built code is larger than the package's own file (3,235,858 bytes).

The other build, `jolt-physics/wasm`, keeps the WebAssembly in its own file. Its two files are 2,997,926 bytes, and 893,934 gzipped, as published. That is too small a saving to leave the default.

### Start-up

Each run takes 10 fresh starts: a new Node process, or a new Chromium. "Load" is the import of the code and the start of Jolt. In Chromium it includes the fetch from a local server. "World" is building the room and casting one ray. Each figure is the lowest and highest median of the three runs, then the fastest and slowest single start.

| Milliseconds | Load | World | In all |
|---|---|---|---|
| Node, medians | 103 to 136 | 3.3 to 4.7 | 106 to 141 |
| Node, single starts | 101 to 149 | 2.9 to 5.2 | 104 to 154 |
| Chromium, medians | 83 to 90 | 2.4 to 2.6 | 86 to 93 |
| Chromium, single starts | 82 to 98 | 2.2 to 3.3 | 85 to 101 |

An earlier run, at a busier moment, gave a median of 125 ms in all for Chromium (107 to 168).

### Rays

Each run takes 20 batches after a warm-up. In the room a line joins two random points. In the hall, of 1,000 pillars, a line is at most 10 m long along x and along z. Each figure is the lowest and highest median of the three runs, then the fastest and slowest batch.

| Microseconds per ray | Node | Chromium |
|---|---|---|
| Jolt, room of 4 boxes | 0.21 to 0.33 (0.20 to 0.53) | 0.19 (0.17 to 0.30) |
| Jolt, hall of 1,000 boxes | 0.77 to 1.12 (0.73 to 1.30) | 0.69 to 0.75 (0.65 to 0.90) |
| `FakeWorld`, room | 0.68 to 0.85 (0.61 to 0.98) | 0.39 to 0.41 (0.38 to 0.47) |
| `FakeWorld`, hall | 83 to 111 (76 to 118) | 56 to 64 (55 to 73) |

Node and Chromium blocked the same share of Jolt's lines: 14.8 % in the room and 76.6 % in the hall.

`FakeWorld` is test code and was not written for speed. It is here to show how the cost grows with the number of boxes, without a grid. It has the near grid [since](#only-the-boxes-that-are-near).

## Consequences

- A thousand rays a tick cost about 1 ms in a large world, out of a tick of 16.7 ms.
- Loading Jolt is asynchronous, so building a world is too. The game must wait for it before the first tick.
- **Jolt has 128 MB of memory, which does not grow.** A world takes about 10 MB, and little of that depends on the number of boxes. With Jolt's default settings it took 19 MB, so only six fitted. Destroy a world before building the next, or Jolt aborts when the memory runs out.
- The world is never stepped, so its buffers for a step are as small as they can sensibly be. A slice that steps it must raise `STEP_BUFFER`.
- Jolt frees nothing by itself. Whatever is made with `new` must be destroyed or kept for reuse.
