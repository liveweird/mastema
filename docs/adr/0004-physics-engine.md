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

## Sweeps

Added 2026-12-24. `IWorldQuery.sweep` moves an upright cylinder level along a straight line. Jolt answers with `NarrowPhaseQuery.CastShape` and the closest-hit collector, `FakeWorld` with a swept circle against the footprint of every box at the body's height. The cylinder begins `STEP`, 0.3 m, above the ground and ends at the top of the body's head.

### Settings

The plan was to cast with Jolt's default settings. They did not do.

| Setting | Default | Now | What the default did |
|---|---|---|---|
| `mUseShrunkenShapeAndConvexRadius` | off | on | Bodies stuck where the sweep had stopped them, and normals up to 72 degrees off |
| `mBackFaceModeConvex` | ignore | collide | Passed over what a body moves away from, so a body inside a box was told that its way out was clear |
| `mReturnDeepestPoint` | off | on | Gave a body inside a box the way out of any point of the overlap |
| `mCollisionTolerance` | 0.1 mm | 0.01 mm | 11 of 51,585 contacts had a normal more than 3 degrees off; now one, in an inside corner |

With shrunken shapes the cylinder's rim is rounded by 5 cm. The boxes have no rounding, so seen from above their corners stay sharp. Rays ignore both.

### Three things Jolt does

- **A cast cannot be moved.** `RShapeCast` works out where its shape is when it is made, and nothing updates that. A cast moved afterwards finds nothing. So each sweep makes a cast and destroys it. That is one allocation in Jolt's memory for a sweep, where a ray has none; 200,000 sweeps leave the memory as it was. The other way is to write into Jolt's memory at places found by hand, which saves about 0.5 microseconds.
- **The way out of a low box is up.** For a body inside one, Jolt's shortest way out is vertical, which a level move cannot take. The level way is then worked out from the box.
- **It counts a touch as a hit.** A body left where Jolt says the contact is could often not leave: 1,098 of 16,736 in one trial. So a sweep holds the body 0.2 mm short of the contact, measured square to the surface. That takes at most 1 cm off a move, for one that meets a surface almost side on.

### What the 1 mm does

Jolt's boxes are still 1 mm smaller on every side.

- A body that touches a true face is 1 mm clear of Jolt's, so it slides along the face and leaves it.
- A body moving into a face stops 0.8 mm inside the true box, where `FakeWorld` stops it on the face.
- A body less than about 1 mm inside a face is not inside for Jolt, and can leave. `FakeWorld` calls a body inside from 1 nanometre, which is only its allowance for rounding.

### Where the two worlds differ

- The 1 mm, as above. At a glancing angle it comes to more: in 100,000 random sweeps, 3 distances differed by 5.2 to 5.8 mm.
- **A box whose top is less than 5 cm above the step.** The rounded rim lets the body go further in, by about 4 cm for a top 1 cm above the step. A top less than 1 mm above the step is passed over. Rooms have nothing of either height.
- Where two answers are equally good, each world may give its own: the two walls of an inside corner met at the same moment, or a body in the very middle of a wall.

The way out for a body inside a box is straight out from the nearest face, or from the corner beside which it stands.

A test asks both worlds 10,000 random sweeps. Distances agree within 5 mm and normals within 3 degrees. It leaves out a sweep when 1 cm more or less of radius would change whether something stops the body, or move the stop by more than 10 cm, as when one radius grazes a corner and the other goes on to a wall.

Jolt works in single precision. It is right 500 m from the origin, which a test checks. In a trial at 4 km, 130 of 51,581 stopped bodies could not leave again, so a level must stay near the origin.

### For movement

- **A body that starts inside a box gets a fraction of 0 whatever its move.** So movement must never leave one inside.
- **Stay clear square to the surface, not along the move.** At a glancing angle, 1 cm back along the move is next to nothing off the wall.
- A normal can be a degree or two off, so a slide straight along it can lean into the wall.

### Cost

`apps/game/test/jolt-sweep.test.ts` prints these, for 100,000 sweeps in a scene of 8 boxes, on the machine below. The counts of stuck bodies and wrong normals above came from throwaway scripts that are not kept.

| Microseconds per sweep, in Node | A 5 cm step | A move of up to 6 m |
|---|---|---|
| Jolt, that test alone, three runs | 2.2 to 2.4 | 2.9 to 3.1 |
| Jolt, with other tests running | 3.5 to 5.5 | 4.7 to 8.9 |
| `FakeWorld`, alone | 0.40 to 0.45 | 0.48 to 0.54 |

A sweep was not timed in Chromium.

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

`FakeWorld` is test code and was not written for speed. It is here to show how the cost grows with the number of boxes.

## Consequences

- A thousand rays a tick cost about 1 ms in a large world, out of a tick of 16.7 ms.
- Loading Jolt is asynchronous, so building a world is too. The game must wait for it before the first tick.
- **Jolt has 128 MB of memory, which does not grow.** A world takes about 10 MB, and little of that depends on the number of boxes. With Jolt's default settings it took 19 MB, so only six fitted. Destroy a world before building the next, or Jolt aborts when the memory runs out.
- The world is never stepped, so its buffers for a step are as small as they can sensibly be. A slice that steps it must raise `STEP_BUFFER`.
- Jolt frees nothing by itself. Whatever is made with `new` must be destroyed or kept for reuse.
