# M4, slice 21: only what is near

Plan of 2026-12-27, written against master `1388555`. `12eaa48` (slice 20c) came while it was written and changes no file that is cited here. Every `file:line` of the game was read there. Every `file:line` of the engine is under `node_modules/playcanvas/build/playcanvas/src` (PlayCanvas 2.25.0). Every number under "Measured" was counted or timed in a container, in a throwaway worktree, with SwiftShader at 640x360, on a machine at a load of 40 to 50 with 4 processors.

Slice 21 of [m4.md](m4.md) reads: "Drawing by room, the lights' budget, the measure in Chrome, the rows of ADR 0007."

The owner played `?dungeon=1` and said: "It doesn't run perfectly smooth - it may be because I run several agents in parallel. Do you optimize rendering for just the closest vicinity?"

**The answer today: only in part.**

- The engine leaves out what lies outside the camera's picture, thing by thing. It draws the shadows only of lights whose reach touches the picture, 8 at the most.
- But every box within such a light's reach is drawn into its shadow by itself, into every face that sees it: about 33 draw calls a face. Shadows are half of all draw calls of a frame.
- What the cut takes away is still sent to the graphics card, and every pixel of it is thrown away there.
- Nothing is built ahead. The first blow of a session builds 18 pipelines in its frame.

**The plan in one line:** one shadow mesh for each area, nothing of what is cut, everything built before a run begins, and a readout and a bench that tell the truth. A frame of dungeon 1 then takes 434 to 1,526 draw calls, against 1,157 to 2,546 now. Drawing by room is not built: section 4, question 2.

## 1. Decisions for the owner

Each has a default. Work goes on with the defaults. A later "no" costs one small pull request.

**1. Rooms two doorways away.** The camera shows every room in its picture, whether the Warrior could see into it or not.

- **A (default). Draw them, as now.** Nothing of the look changes.
- B. Do not draw an area that lies two or more doorways from his. It saves nothing at a start, 20 to 31 % of what the camera draws in the halls of dungeon 1, and 44 % on a gallery of dungeon 886 (220 of 495 things). The room beyond the next room is then black, and comes as he steps through a doorway. It would end "a wall of a dark room far off catches the torch and seems to float" (`m4-rooms.md`, section 9).
- C. As B, from three doorways. 0 to 19 %: too little.

**2. More than 8 lights that cast.** A dungeon as generated has at most 7 lit lights that cast, so the budget never binds. It binds only when he lights the unlit torches: slice 20 counts up to 11 lights, lit or not, within one sight, and more than 7 in 435 of 1,000 seeds. A light beyond the budget shines through walls.

- **A (default). Stay at 8.** ADR 0007 stands.
- B. Nine. The shadow texture of a dungeon already has nine places (`atlasSplit`, `apps/game/src/render/frame.ts:123`), so no shadow gets coarser. After 21a a ninth light costs about 30 draw calls where it is in sight. The tenth to the twelfth are still left.
- C. Sixteen places. Every shadow face shrinks from 455 to 341 pixels: a change of the look in every room with more than 9 lights that cast.

**3. The ceiling of the new gate.** `e2e/near.spec.ts` counts the draw calls of a frame at named shots. Like the 1,000 µs of a tick, only the owner raises its number.

- **A (default). 2,000 draw calls a frame.** The dearest shot takes 1,526 after 21a and 21b (`dungeon-rim`), and 2,546 now. A figure in sight adds about 26, and up to 13 in each shadow face that sees it.
- B. 1,845: what `?room=catacomb` drew when ADR 0007 found it within the budget on the Mac. It leaves room for a fight of four at the rim, and little more.
- C. No ceiling. The test only prints.

**Decided from the code, not asked:**

| Decision | Why |
|---|---|
| Drawing by room is not built | The engine already leaves out what the camera does not see, thing by thing (`scene/renderer/culler.js:23`, `scene/mesh-instance.js:506`). Of 1,599 to 2,398 things, 147 to 666 are drawn. What a rule of rooms could add is decision 1 |
| The shadow proxies of an area are one mesh | 40 to 55 % of all draw calls of a dungeon's frame. The picture is the same, pixel for pixel |
| What is fully cut and casts nothing is not drawn | ADR 0012 ruled `visible` out because a box of stone casts by what is drawn of it. A piece casts nothing (`apps/game/src/scene/pieces.ts:74`): its proxy does. So the rule asks the mesh whether it casts |
| Everything is built before the first frame, by the engine's own `precompile` | It walks the whole scene without drawing, with the camera's culling off, and builds pipelines off the main thread (`framework/app-base.js:540-628`). Measured: nothing is left to build |
| Each saving has a switch: `merged`, `skipped` | ADR 0007: "Every effect has a switch". The owner can measure each in his own Chrome, and a test holds the picture equal with and without |
| A picture is compared within one load | Two loads of a dungeon differed in 3 pixels in 3 of 12 tries (section 3.6) |
| No gate on time | Time is not the same twice on a shared machine. Draw calls are. The tick keeps its own gate |
| The bench walks the way of a shot | A shot is a walk by commands (`apps/game/src/debug/shots.ts:20-36`), the same in every run. So two runs can be compared |
| Fires that stand keep their shadows only if Chrome asks for it | After 21a it saves at most about 150 draw calls and 24 shadow faces, and nothing in a fight at a fire. A stale shadow is the dearest fault this slice could make |
| Instancing is not built | It could cut the camera's passes to about a quarter. But every thing fades by itself, with a material of its own. BACKLOG |

## 2. Context

### 2.1 The problem

| What a frame pays for | Today | Read at |
|---|---|---|
| What lies outside the picture | Left out by the engine, thing by thing | `scene/renderer/culler.js:23-48` |
| Lights whose reach misses the picture | No shadow drawn | `scene/renderer/culler.js:49-75` |
| Shadows | One draw call for each box, in each face that sees it. Nothing is joined | `scene/renderer/shadow-renderer.js:124-217`, `:263-334` |
| Every solid thing | Drawn twice: occlusion needs a depth pass first, for 4 samples rule out the picture's own depth | `extras/render-passes/render-pass-prepass.js:64-84`, `extras/render-passes/frame-pass-camera-frame.js:141-143` |
| What the cut takes away | Drawn with its dithered twin at a share of 0: the draw call stays, and every pixel is thrown away | `apps/game/src/scene/pieces.ts:57-64` |
| Pieces that repeat | One draw call each, and one for each of their two or three materials | `scene/renderer/forward-renderer.js:152-236` |
| Shaders and pipelines | Built when a thing is first drawn | `platform/graphics/webgpu/webgpu-graphics-device.js:727-789` |

The readout shows the mean time between frames. With the screen's limit that is the screen's interval whatever a frame costs, and a single slow frame is lost in the mean. `bench=1` walks a square of 4.5 m (`apps/game/src/debug/measure.ts:117-136`): in a dungeon it never leaves the entrance room.

### 2.2 The outcome

- A frame of a dungeon takes about half the draw calls. Shadows, light and picture are the same.
- Nothing is built once a run has begun. The first blow costs what the hundredth costs.
- The owner reads in his own Chrome what a frame costs: a readout while he plays, and one URL that walks a dungeon and measures.
- ADR 0007 has rows for the dungeon.

### 2.3 Locked

- The simulation does not change: no file of `packages/`, no `RULES_VERSION`, no `GENERATOR_VERSION`, no checkpoint of `e2e/fights/`, no hash of `apps/game/test/kept/`. If one moves, stop.
- `content/` does not change. `plain` is not tuned. No reference picture is drawn again: if one needs `make e2e-update`, stop.
- What casts is what cast. The light level and the picture agree as before.
- At most 8 lights cast at once (decision 2). The shadow texture stays 4096 pixels.
- No threshold moves: 1,000 µs a tick, 20 MB of assets, 16.7 ms and the aim of 11 ms of ADR 0007.
- What runs every frame allocates nothing.
- An enemy that he does not see shows nothing new: no shadow, no mark, no sound.

## 3. Measured

Method: the production build in headless Chrome. A script in the page wraps WebGPU itself and counts each draw and its triangles for each pass (section 5.4). Its sums agreed with the engine's own in every frame checked. The counts do not turn on the size of the picture. `atlas=2048&off=soft`, as the dungeon's browser tests have it.

A dungeon over 1,000 seeds: 506 solid boxes in the median (688 at the most, seed 886), 749 pieces (1,048), 10 lights of which 6 are lit, 20 templates. No dungeon has a box of stone: every box casts through a proxy.

### 3.1 What a frame draws

Three dungeons, the Warrior set down at a place, tick 91. Draw calls.

| Dungeon | Place | Shadows (faces) | Depth pass | Scene | After | All | Triangles | All, after 21a and 21b |
|---|---|---|---|---|---|---|---|---|
| 1 | start | 583 (18) | 274 | 279 | 21 | 1,157 | 424,000 | 434 |
| 1 | hall | 1,052 (30) | 414 | 419 | 23 | 1,908 | 663,000 | 1,003 |
| 1 | gallery | 1,040 (30) | 259 | 264 | 23 | 1,586 | 403,000 | 691 |
| 1 | pit | 1,185 (36) | 464 | 469 | 24 | 2,142 | 773,000 | 1,102 |
| 1 | nave | 922 (30) | 394 | 399 | 23 | 1,738 | 589,000 | 963 |
| 21 | start | 56 (6) | 147 | 152 | 19 | 374 | 218,000 | 331 |
| 21 | hall | 467 (18) | 374 | 379 | 21 | 1,241 | 602,000 | 855 |
| 21 | gallery | 334 (12) | 412 | 417 | 20 | 1,183 | 661,000 | 914 |
| 21 | pit | 762 (30) | 349 | 354 | 23 | 1,488 | 533,000 | 828 |
| 886 | start | 233 (12) | 222 | 227 | 20 | 702 | 366,000 | 504 |
| 886 | hall | 563 (18) | 376 | 381 | 21 | 1,341 | 593,000 | 848 |
| 886 | gallery | 793 (24) | 492 | 497 | 22 | 1,804 | 727,000 | 1,117 |
| 886 | pit | 957 (30) | 354 | 359 | 23 | 1,693 | 549,000 | 824 |
| 886 | nave | 778 (24) | 322 | 327 | 22 | 1,449 | 491,000 | 794 |

- Shadows are 15 to 66 % of all draw calls, 50 % in the median.
- The size of the dungeon does not make a frame dearer. What is near does.
- A frame has 23 passes: one for all shadows, one for depth, the scene, and about 18 after it with one draw each.

The named shots, which the gate uses:

| Shot | All, now | Shadows, now | Shadows, merged | All after 21a | All after 21b too |
|---|---|---|---|---|---|
| `dungeon-start` | 1,157 | 583 | 84 | 658 | 434 |
| `dungeon-stair` | 1,626 | 889 | 129 | 866 | 840 |
| `dungeon-under-gallery` | 1,565 | 999 | 132 | 698 | 516 |
| `dungeon-rim` | 2,546 | 1,195 | 175 | 1,526 | 1,526 |
| `dungeon-pit` | 2,134 | 1,177 | 156 | 1,113 | 1,091 |
| `dungeon-nave` | 1,739 | 921 | 147 | 965 | 965 |
| `dungeon-chapel` (seed 47) | 1,654 | 910 | 126 | 870 | 870 |
| `dungeon-door` (seed 12) | 1,449 | 784 | 115 | 780 | 780 |
| `?room=catacomb` | 1,845 | 1,024 | 218 | 1,039 | 1,039 |
| `?room=bay` | 364 | 144 | 48 | 268 | 268 |

The rim draws 1,039,000 triangles, the most of all.

### 3.2 The three savings, tried in the page

- **One mesh for each area** (16 meshes in dungeon 1, 19 in dungeon 21, 27 in dungeon 47; by squares of 8 m, 9 in the catacomb and 7 in the bay). Shadow draws fall to 13 to 33 % of what they were: 4 to 6 a face, against 28 to 40. The triangles of the shadow pass rise two to threefold, to 96,000 at the most.
- **Nothing of what is cut.** 151 things at the start of dungeon 1, 112 of them in the picture: the camera's passes fall from 274 and 279 to 162 and 167. 94 under the gallery, 13 on the stair, 38 at each pit (11 in the picture), none elsewhere. No shadow draw changes.
- **Fires that stand**, tried as an upper bound, with every fixed light held still: 13 to 24 shadow draws in 6 faces are left, those of the torch. By the rule of section 5.6, the 0 to 4 fires in the picture that have nobody in reach are 57 draws and 18 faces on the gallery of dungeon 1, about 110 and 24 at its pit, and nothing at a start.

**The picture is the same.** At the start, the pit and the hall of dungeon 1, with fog, bloom and occlusion on: the same tick drawn twice, then without what is cut, then with merged proxies. 0 of 230,400 pixels differ each time.

### 3.3 Where the page's own time goes

Headless Chrome in the container. Read these as orders of size only.

| | Now | After 21a and 21b |
|---|---|---|
| The engine's `render()`, the least of 8 to 12 frames | 1.8 to 5.8 ms | 1.4 to 3.4 ms |
| The same, the median | 2.1 to 8.4 ms | 1.7 to 4.5 ms |
| Of it: culling, over all things of the room | 0.3 to 0.7 ms | the same |
| Of it: shadows | 0.5 to 1.4 ms | 0.1 to 0.3 ms |
| Of it: the depth pass and the scene | 0.7 to 1.9 ms | less where much is cut |
| Of it: the lights' clusters | 0.1 to 0.4 ms | the same |
| The game's own drawing step | 0.04 to 0.17 ms | the same |
| A tick of dungeon 1, the Warrior alone | 0.10 ms in the mean | |
| The tick with the recorder's hash, once a second | 0.2 to 0.9 ms | |

### 3.4 What is built, and when

| | Dungeon 1 | Dungeon 886 | The fight `warband` |
|---|---|---|---|
| Pipelines until the first frame is done | 52 | 47 | 108 |
| In the next frame | 9 | 12 | 14 |
| In 38 more frames, standing | 0 | 0 | |
| With everything drawn at once | 4 more | 2 more | |
| Buffers and bind groups made then, one of each for each thing not yet drawn | 1,575 | 2,265 | |

A load of dungeon 1, three times: 0.8 to 2.8 s until the first frame is asked for (the dungeon generated in 17 to 23 ms, the room built in 0.5 to 1.8 s, the characters in 0.1 to 0.4 s). Then the first frame: 12 to 33 s here. `m4.md` has 5.4 to 6.4 s for the whole on a quieter machine.

Every picture is sent to the graphics card before the first frame, used or not: the engine sends all that wait at the start of any pass (`platform/graphics/webgpu/webgpu-graphics-device.js:892-899`). So no picture comes late.

**What `warband` builds late**, a frame every 5 ticks to tick 600:

| Tick | What happened | Built in that frame |
|---|---|---|
| 237 | The first mark of one heard | 1 pipeline |
| 267, 367 | The first sight of the second and the third figure | 1 texture, for the bones, and 15 bind groups. No pipeline |
| 352, 427 | The first skill of two kinds | 2 pipelines each: its marking |
| 387 | **The first blow** | **18 pipelines, 4 shaders:** the flash, whose material is made at the blow (`apps/game/src/feel/view.ts:44-46`) |
| 532 | The archer steps into a shaft of light | 4 pipelines, 2 shaders: a figure's shadow for a cone of light |
| 592 | Not named | 1 pipeline |

That frame at tick 387 took 3.2 s here, the others about 1 s.

**The first sight of an enemy builds no pipeline.** The game already draws everyone once in the first frame, at the player's place, with none of their pixels (`apps/game/src/render/characters/figures.ts:80-110`).

**The engine's `precompile`, tried:**

- Dungeon 1, twice before the first frame, once with every thing's other twin and once as it is: 53 and 14 pipelines, built off the main thread, in 2.4 s here. Then nothing: frame 1, frame 2, 89 ticks on, and a frame of everything made no shader and no pipeline.
- A pass with little left to build took 0.07 to 0.6 s.
- `warband`, one pass with all 336 switched-off entities switched on: 23 pipelines. To tick 400 only the 18 of the flash were then built late.
- By itself, without switching anything on, it changes nothing in a fight: all of the table above stayed.

### 3.5 By doorways, and by kind

- Of what the camera draws, the share that lies two or more doorways from his area: 0 to 4 % at the starts, 20 to 31 % in the hall, the pit and the nave of dungeon 1, 44 % on a gallery of dungeon 886.
- 52 to 93 pairs of mesh and material make the 147 to 497 draws of a camera pass. Floors are about 58 % of them. A piece is two or three draws, one for each material.

### 3.6 From load to load

Twelve pictures of one tick from as many loads were compared. Nine were the same to the last byte. Three differed in the same 3 pixels, by 1, 1 and 8 of 255, at a rim of the pit where two pieces lie in one plane. All three had run the precompile; whether that or the order of loading did it was not settled. The engine draws solid things in the order of the ids of their materials and then of their meshes (`scene/mesh-instance.js:515-518`, `scene/renderer/mesh-instance-sorter.js:7-20`). Those ids go by which file came first (`apps/game/src/scene/pieces.ts:104-113`), and they went by another order in every load.

## 4. The five questions

**1. Where does a frame's time go?**

- *Draw calls:* half for shadows, the rest in two equal passes of the camera, 19 to 26 after them.
- *After the scene:* about 18 passes of one draw each. Their cost is pixels, which SwiftShader cannot tell. On the Mac, in `bay`, ADR 0007 has 1.4 ms for occlusion, 1.5 for shadows, 0.5 for fog and 0.1 for bloom of 5.9 ms.
- *Scripts:* the game's drawing step is 0.04 to 0.17 ms, a tick 0.10 ms. The engine's own work for a frame is 1.8 to 5.8 ms here.
- *Not measurable here:* section 12.
- *A hint, not a measure:* the catacomb drew 1,845 calls when ADR 0007 measured it at 6.5 to 7.8 ms with the limit off. The dearest frames of a dungeon draw 2,134 to 2,546, and twice the triangles. On a screen of 120 Hz a frame has 8.3 ms.

**2. What is worth most, and safest?**

| What | Worth | Risk | Verdict |
|---|---|---|---|
| One shadow mesh for each area | 40 to 55 % of all draws | The same triangles at the same places | 21a |
| Nothing of what is cut | 0 to 34 % of what is left, and no pixel shaded for nothing | None for shadows: only what casts nothing | 21b |
| Everything built before a run | 28 pipelines out of one fight's frames, 18 of them out of one | A longer load by a second or two | 21c |
| Fires that stand | 0 to about 150 draws, up to 24 faces | A stale shadow | 21e, only if Chrome asks |
| By the camera's footprint | Nothing: the engine does it | | Ruled out |
| By the area's joins | 0 to 44 % of the camera's draws | Rooms in sight go black | Decision 1 |
| Fewer casters a face | The merge is that | | Done by 21a |
| Instancing | About three quarters of the camera's draws | The fade is by thing and by material | BACKLOG |
| Static batching | The same | It bakes one mesh for a group, and no thing could fade (`scene/batching/batch-manager.js:261-300`) | Ruled out |
| No depth pass | Half of the camera's draws | Occlusion or the 4 samples would go: a change of the look | BACKLOG |

**3. How is it held?**

- A gate on draw calls at named shots, counted in the page, from WebGPU itself: 2,000 a frame (decision 3).
- For each saving, a test that the same tick drawn with and without it is the same picture, byte for byte, within one load.
- A test that no shader and no pipeline is made after the first frames of a fight and of a walk through a dungeon.
- The reference pictures, which must not need drawing again.

**4. Load time, and the first sight of a new kind of enemy.**

- The load is the first frame. All before it is 0.8 to 2.8 s here.
- The first sight builds no pipeline today. The first blow builds 18, the first skill 2, the first mark 1, the first figure in a shaft 4, and a walk through dungeon 1 somewhere 4.
- 21c builds them all before the run begins.

**5. A number that the owner can read.**

- *Today:* the readout shows the screen's interval and hides a hitch. `bench=1` stays in the entrance room.
- *After 21d, while he plays:* `tick 1234 | 8.3 ms a frame, 9.1 the longest | 2.4 ms of work, 4.1 the longest, 0.3 the longest tick | 1,091 draws`.
  - "A frame" is the screen's interval: 8.3 at 120 Hz, 16.7 at 60 Hz.
  - "The longest" is over the last second. Over 16.7 is a frame that he saw stumble.
  - "Work" is what the page itself does for a frame. Near the interval, the page is the brake. Low, with long frames, it is the graphics card or another program.
  - "Draws" should read 430 to 1,530 in dungeon 1.
- *To measure:* `?shot=dungeon-nave&bench=1`. The Warrior walks from the start up the stair and through the hall with the gallery, the same way each time. ADR 0007 says what it should read: 99 of 100 frames at most 16.7 ms, and 11 ms as the aim.

## 5. The design, stated once

### 5.1 One shadow mesh for each area

- A box with the stone `none` belongs to the area that holds its middle (`createAreaAt` of the simulation, as `createPlacing` asks it: `apps/game/src/render/cut.ts:59`). In no area, it belongs to its square of 8 m on x and z. So a room without areas works by the same rule.
- Each group is one mesh at the origin, with the proxies' one material and their layer. Its triangles are those of `proxyGeometry` (`apps/game/src/scene/shadow-proxies.ts:47`), box after box.
- **Each corner is `fround(fround(corner) + fround(centre))`.** The old proxy held `fround(corner)` and stood at `fround(centre)`, and the graphics card added the two in one rounding. So the merged corner is the same number to the last bit, and the shadow cannot move.
- What comes and goes keeps a proxy of its own: a door (`apps/game/src/scene/doors.ts:128`, `:164`), a figure's copies.
- `castingBoxes` still answers box by box. For a merged mesh it reads the corners back out of the mesh, by where each box begins. So the browser tests that hold the casters to the boxes stay as they are.
- The switch `merged`. Off, every box casts by itself as today. Those proxies are made when it is first switched off: built at the load they would be a second mesh for every box, for a switch that few turn. Each set hangs from one entity, so the set that is off costs a frame nothing.

### 5.2 Nothing of what is cut

- In `fadeParts` (`apps/game/src/scene/pieces.ts:57`): a part is drawn while its share is above 0, or while it casts. One line.
- A piece, a door's leaf and what stands at a light cast nothing, so at a share of 0 they are not drawn. A box of stone casts, so it goes by the dither as before.
- This changes point 5 of ADR 0012 and what it ruled out, for the reason that it gave.
- The switch `skipped`. Off, what is cut is drawn again with none of its pixels.

### 5.3 Built before it begins

`apps/game/src/render/built.ts`, new:

- A **state** is a function that puts the picture into a state and returns how to take it out. The fade's `warm` is one already (`apps/game/src/render/wall-fade.ts:247`).
- For each state in turn: enter it, call the game's drawing step, **switch on every entity that is off** but for lights and cameras, `await app.precompile()`, switch them off again, leave it. Then once more as the picture is.
- The states:
  1. *The other twin:* every thing with its dithered twin, and the blur of a wound.
  2. *At each place to stand:* everyone stands there, once as they are and once lit by the flash at a share of nothing. A place is the first light that casts of each shape (`source.shape.kind`), or the player's place in a room where no light casts. So a figure's shadow is built for a ball of light and for a cone.
- A dungeon has four passes, the catacomb six.
- Nothing is shown meanwhile: the engine draws into nothing (`platform/graphics/webgpu/webgpu-graphics-device.js:700-722`). So what is switched on need not be hidden.
- The game's own update is attached only when the build is done, or its drawing step would switch things off again between two passes.
- Then the first frames, as now (`apps/game/src/boot.ts:442-449`), and the run begins.
- **The rule that follows:** a material is made when its view is made, never at an event. What swaps a material at an event is a state.

### 5.4 The counter and the gates

`e2e/draws.ts`, new. A script added before the game loads wraps:

- `GPUTexture.prototype.createView`, to remember the texture of each view;
- `GPUCommandEncoder.prototype.beginRenderPass`, to open a record for the pass: the format of its first colour target, and whether it has a depth target;
- `draw` and `drawIndexed` of `GPURenderPassEncoder.prototype`: one draw, and a third of the count times the instances as triangles; and `setViewport`, which counts the faces of a shadow pass, and one more for the pass itself.

A pass is told by what it draws into. No colour target: shadows. `r32float` with depth: the depth pass. Another colour with depth: the scene. The rest come after it. `start()` clears, `stop()` gives the sums. It asks nothing of the engine, so it holds through an upgrade.

A second script, for `e2e/built.spec.ts`, counts `createRenderPipeline`, `createRenderPipelineAsync` and `createShaderModule` of `GPUDevice.prototype`.

### 5.5 The readout and the bench

- The readout reads `app.stats.drawCalls.total`, which the released engine keeps (`framework/app-stats.js:163`). It is the frame before's, copied at the start of each tick of the engine.
- Work is the time from the engine's `frameupdate` to its `frameend`.
- The longest tick is taken around `duel.tick()` (`apps/game/src/boot.ts:412-414`).
- `bench=1` with a `shot=`: the game runs, and the shot's script is its tick (`scripted`, `apps/game/src/debug/shots.ts:606`), in place of the square. Without a shot the bench is as it was.

### 5.6 Fires that stand (21e, if built)

- A light that is carried or in flight draws its shadow every frame, as now.
- A light that stands draws it anew only on a frame when: its place, reach or shadow changed; a figure that is drawn stands within its reach and 1.5 m, or did when it last drew; a door within its reach opened or shut; a switch changed; a fight restarted.
- Then its `shadowUpdateMode` is set to "this frame", and the engine holds the map until the next time (`scene/renderer/culler.js:97-117`). The engine draws anew by itself when a light gets another place in the texture (`scene/renderer/culler.js:204-206`).
- The switch `still`.

## 6. Starting numbers

| Number | Value | Where | Why |
|---|---|---|---|
| The side of a square, for a box in no area | 8 m | `scene/shadow-proxies.ts` | Two cells of a template. 9 meshes in the catacomb, 7 in the bay |
| The ceiling of a frame | 2,000 draw calls | `e2e/near.spec.ts` | Decision 3 |
| Shadow draws with `merged` on, against off | a third or less | `e2e/near.spec.ts` | 13 % at the pit |
| The longest frame of the readout | over the last second | `debug/readout.ts` | A hitch stays long enough to read |
| Frames on the walk of the built gate | every 60 ticks | `e2e/built.spec.ts` | 19 frames to the nave |
| Frames in the fight of the built gate | every 5 ticks to 600, and each of the 5 after a `hit` | `e2e/built.spec.ts` | The flash is short |
| A figure near a fire that stands | reach and 1.5 m | `render/still-shadows.ts` | An arm's length past the reach |
| The dearest tick (21f) | 8 ms | `check:cost` | ADR 0007: "about 8 ms of the 16.7 are left" |

## 7. The slices

One pull request each, in this order. 21d can be built beside 21a: nothing waits for it. Every one runs `make check` before its commit, changes its documents in the same commit, and writes its "As built" into `m4.md`.

### 21a. One shadow mesh for each area (about 3 h)

- **Files.**
  - `apps/game/src/scene/{shadow-proxies.ts, room.ts}`, `apps/game/src/debug/picture.ts`, `apps/game/src/boot.ts`.
  - `apps/game/test/{shadow-proxies.test.ts, casting.test.ts}`.
  - `e2e/{draws.ts (new), panel.ts (new), panel.spec.ts, near.spec.ts (new)}`.
  - `docs/design/look.md`, `docs/adr/0007-the-picture-budget.md`, `docs/glossary.md`, `CLAUDE.md`, `BACKLOG.md`.
- **Do.**
  - `mergedGeometry(boxes)`, no engine in it: the corners by the rule of 5.1, the triangles, and where each box begins.
  - `addShadowProxies(app, boxes, areas)` groups and builds (`scene/shadow-proxies.ts:104`); `buildRoom` passes `room.areas` (`scene/room.ts:42`) and gives back how to switch.
  - `castingBoxes` (`:119`) by 5.1.
  - `'merged'` in `SWITCHES` (`debug/picture.ts:7`), and one line in the switches' callback (`boot.ts:286-291`).
  - `e2e/panel.ts` takes `openPanel`, `open` and `canvasOf` out of `e2e/panel.spec.ts:18-30`. `openPanel` draws tick 1, which a shot is past: give it the tick.
- **Reuse.** `proxyGeometry` (`:47`), `proxyMaterial` (`:68`), `createProxy` (`:79`, for the set that is off, and for doors), `createAreaAt`, the test's `volume` (`apps/game/test/shadow-proxies.test.ts:7`), the panel's way of flipping a switch in a paused picture (`e2e/panel.spec.ts:247-291`).
- **Tests first, in Node.**
  - Each merged corner is `fround(fround(corner) + fround(centre))`, to the bit. Break it once, as `fround(corner + centre)`, and see it fail.
  - The volume of a merged mesh is the sum of its boxes'.
  - One mesh for each area with such a box. A box in no area goes by its square. A room without areas has one mesh for each square.
  - No box of stone and no door is in a mesh.
  - `castingBoxes` gives every box back, to the millimetre, merged and not.
  - Switched off, each box casts by itself and no mesh does; switched on again, the other way.
- **Tests first, in the browser** (`e2e/near.spec.ts`).
  - *Casts the same shadows from one mesh for each area:* `shot=dungeon-pit`. Draw its tick; keep the canvas and the counts. Uncheck `merged` in the panel. Draw the tick again: the same bytes, three times the shadow draws or more, and `hook.casting()` the same.
  - *Draws no frame of a dungeon with more than 2,000 calls:* `shot=dungeon-rim`, `shot=dungeon-chapel`, `room=catacomb`. Print the table of passes.
- **Verify.** `make check`. `make e2e ARGS="e2e/near.spec.ts e2e/bay.spec.ts e2e/catacomb.spec.ts e2e/cut.spec.ts e2e/doors.spec.ts e2e/camera.spec.ts"`: no picture may need `make e2e-update`. `make gallery`: look at the dungeon shots and the catacomb. `make dev`, `?dungeon=1`: flip `merged` in the panel and watch a shadow's edge.
- **Could go wrong.**
  - Another graphics card rounds otherwise: reasoned not to (one rounding either way), and the switch shows it in a second.
  - The catacomb's merge by squares was counted, not compared pixel for pixel: its reference pictures tell.
  - A hall's mesh reaches into many faces: 1 to 16 draws a face were seen.
  - `castingBoxes` answers in another order: `e2e/bay.spec.ts:51-61` does not go by order, and `e2e/cut.spec.ts:80` compares two loads of one build.
- **Not here.** Instancing. A door's proxy. A figure's copies. The budget. Anything of `packages/` or `content/`.

### 21b. Nothing of what is cut (about 1.5 h)

- **Files.**
  - `apps/game/src/scene/pieces.ts`, `apps/game/src/render/wall-fade.ts`, `apps/game/src/debug/picture.ts`, `apps/game/src/boot.ts`.
  - `apps/game/test/{drawn-pieces.test.ts, wall-fade.test.ts}`, `e2e/near.spec.ts`.
  - `docs/adr/0012-the-cut.md` (point 5, and what was ruled out), `docs/adr/0007-the-picture-budget.md` (the row of `off=cut` says "no draw call is saved"), `docs/design/look.md` ("What is in the way"), `docs/glossary.md` ("Cut"), `CLAUDE.md`.
- **Do.**
  - `fadeParts`: `mesh.visible = share > 0 || mesh.castShadows`, unless `skipped` is off. `Part.mesh` gains `visible` and `castShadows` (`scene/pieces.ts:51-54`).
  - `'skipped'` in `SWITCHES`. The wall fade tells a thing its share only when it changes (`render/wall-fade.ts:260`), so it gets a `refresh()` that forgets what it told, for the switch to call.
- **Reuse.** `fadeParts` is already the one place for pieces, boxes of stone (`scene/boxes.ts:54`) and what stands at a light (`scene/lights.ts:196`).
- **Tests first, in Node.**
  - A part that casts nothing is not drawn at 0, and is drawn again above it.
  - A part that casts is drawn at 0, with its dithered twin.
  - With the switch off both are drawn.
  - `refresh()` makes the next step tell every thing again, and allocates nothing.
- **Tests first, in the browser.** *Draws the same picture without what is fully cut:* `shot=dungeon-start`. The same bytes with `skipped` off; the scene and the depth pass each draw fewer with it on (167 and 162 against 279 and 274); `hook.casting()` the same.
- **Verify.** `make check`. `make e2e ARGS="e2e/near.spec.ts e2e/cut.spec.ts e2e/camera.spec.ts e2e/catacomb.spec.ts"`. `make dev`, `?dungeon=1` and `?room=cut`: walk under a floor and out again; nothing pops.
- **Could go wrong.**
  - Something that casts is hidden: the rule asks the mesh itself, and `cut.spec.ts` holds the casters equal with the cut on and off.
  - A cut thing comes back in a frame that must first build its twin: the first frame builds the twins of what is in the picture, and 21c those of the rest.
- **Not here.** What is cut and by how much. `visible` for anything that casts. The stipple of a neighbour's wall.

### 21c. Built before it begins (about 4 h; after 20a where that can be)

- **Files.**
  - `apps/game/src/render/built.ts` (new), `apps/game/src/boot.ts`.
  - `apps/game/src/render/{frame.ts, arrow-view.ts}`, `apps/game/src/render/characters/figures.ts`, `apps/game/src/feel/{view.ts, attach.ts}`.
  - `apps/game/test/{built.test.ts (new), wall-fade.test.ts, feel-view tests, figures tests}`, `e2e/built.spec.ts` (new).
  - `docs/design/look.md` ("In PlayCanvas"), `docs/adr/0007-the-picture-budget.md`, `docs/glossary.md`, `CLAUDE.md`.
- **Do.**
  - `buildAll(app, states, draw)` by 5.3. `begin` awaits it before the first frame (`boot.ts:442`). The update is attached after it (`boot.ts:420`).
  - The warm states no longer end with the first `postrender` (`boot.ts:135`, `:319`, `figures.ts:85`, `frame.ts:262`): the build enters and leaves them.
  - `figures.ts`: `warm(place)` stands everyone at a place, in place of the flag of `:84`.
  - `feel/view.ts`: `warm()` lights every figure at a share of nothing and puts every material back. The flash's material is then made in the build, not at the blow (`:44-46`).
  - `arrow-view.ts`: its own trick goes (`:95-99`, `:112-117`): the build switches every arrow on.
  - `frame.ts`: the blur's `warm` is a state (`:240-266`).
- **Reuse.** `fade.warm` as it is. `renderFrame` and `createStart` as they are (`boot.ts:433`, `loop.ts:76`).
- **Tests first, in Node.**
  - `buildAll` enters and leaves each state in order, draws before each pass, switches on what was off and leaves it off again, lights and cameras untouched, and ends with a pass as the picture is.
  - The flash's `warm` leaves every mesh with the material that it had.
  - After `figures.warm(place)` ends, nobody who is not seen is drawn.
- **Tests first, in the browser** (`e2e/built.spec.ts`), counting pipelines and shader modules after ticks 1 and 2 are drawn.
  - `fight=warband`, a frame every 5 ticks to 600 and each of the 5 after a `hit`: none. Today 28.
  - `dungeon=1`: play the script of the shot `dungeon-nave` through `hook.play`, a frame every 60 ticks to its end: none.
- **Verify.** `make check`. Time `make e2e` before and after. `e2e/picture.spec.ts:35` must still hold: two loads of the torch room are the same bytes. No reference picture may move. `make dev`: `?fight=warband`, take the first blow; `?dungeon=1`, open the first door.
- **Could go wrong.**
  - **A picture moves.** After a precompile three loads differed from a plain one in 3 pixels (section 3.6). If `picture.spec.ts:35` or a reference picture fails, stop and report: do not draw it again.
  - The flash as a state, and the sweep past tick 400, were not run: the gate tells.
  - Switching everything on wakes something that should sleep: lights and cameras are left out; the browser tests fail on any console error.
  - The browser tests slow down: a pass took 0.07 to 0.6 s here, and what it builds the first frame no longer has to.
  - A restart makes its markings anew. The engine keeps shaders by what they are, so nothing should be built: not checked.
- **Not here.** A bar that shows the load. The first frame itself. Sounds.

### 21d. A number to read (about 2.5 h, and a session in Chrome)

- **Files.**
  - `apps/game/src/debug/{readout.ts, bench.ts}`, `apps/game/src/{boot.ts, options.ts}`.
  - `apps/game/test/{readout.test.ts, bench.test.ts, options test}`.
  - `docs/adr/0007-the-picture-budget.md`, `CLAUDE.md`, `README` where it names `bench=1`.
- **Do.**
  - The readout of 5.5: `createReadout` takes the frame's seconds, the tick, the work, the longest tick and the draws (`debug/readout.ts:11`, `boot.ts:174-186`).
  - `options.ts:69-70`: `bench` no longer yields to a shot; with both the game runs.
  - `boot.ts`: with a shot and the bench, the update's tick is `scripted(duel, shot)` (`:412`), the shot is not stepped ahead (`:485`), and the bench gets no player to walk (`:428`).
- **Reuse.** `createRecorder`, `lineOf` (`debug/measure.ts:44`, `:107`), `scripted` (`debug/shots.ts:606`).
- **Tests first, in Node.**
  - The readout writes the mean, the longest frame of the last second, the work, the longest tick and the draws, four times a second, and allocates nothing between.
  - A slow frame stays in "the longest" for a second and is gone after.
  - `shot=dungeon-nave&bench=1` runs unpaused, in the shot's dungeon, with its seed.
  - The bench with a shot gives the script's commands at their ticks and walks no square.
- **Then measure,** in Chrome on the Mac, a visible window, 2560x1440, the machine quiet, and write the rows into ADR 0007:
  - `?shot=dungeon-nave&bench=1` at the rate of the screen, twice.
  - The same with the limit off (`--disable-frame-rate-limit --disable-gpu-vsync`, in a profile of its own), and with `off=merged`, `off=skipped`, `off=shadows`, `off=occlusion`, `off=soft` in turn.
  - `?fight=ambush&bench=1` and `?fight=lair&bench=1&crowd=8`: the two rows that say "Not measured yet".
  - `?fight=warband`, played: the longest frame at the first blow, before and after 21c.
- **Could go wrong.** With guards in the dungeon the walk meets a fight and the Warrior may fall: the frames still count, and every run is the same.
- **Not here.** A walk for any seed. A graph. Numbers on the page of a release.

### 21e. Fires that stand (about 4 h; only if 21d asks)

- **Build it only if** `off=shadows` saves more than 1 ms a frame in the dungeon's bench with the limit off, after 21a. Else its line goes to the backlog and this slice is closed.
- **Files.** `apps/game/src/render/still-shadows.ts` (new, no engine), `apps/game/src/scene/lights.ts`, `apps/game/src/render/lights.ts`, `apps/game/src/debug/picture.ts`, tests, `e2e/near.spec.ts`, ADR 0007.
- **Do.** The rule of 5.6, asked once a frame in `follow` (`scene/lights.ts:497-517`), with places that allocate nothing.
- **Tests first.**
  - In Node, each cause of 5.6 by itself draws anew, and nothing else does. A mark set while the light is out of the picture holds until it is drawn.
  - In the browser: on a walk past three fires, with a door opened and a figure crossing a fire's reach, every frame is the same bytes with `still` off.
- **Could go wrong.** A stale shadow where he sees it. That is why it is last, has a switch, and may not be built.

### 21f. The dearest tick (about 2 h; after slice 20 is merged)

- Slice 20 prints the dearest tick and one `hashSim` in `check:cost` and leaves the gate to this slice. Its own plan measured 7 to 45 ms in the worst case, a hash of up to 5 ms with 11 who have noticed him, and 4 to 6 ms for a far route.
- **Do.**
  1. Read "the longest tick" of the readout in Chrome, in the fight of the third hall.
  2. Gate the dearest tick of that line in `check:cost` at 8 ms, by the fastest of 9 runs, as the mean is held.
  3. If it fails by the hash: the game's recorder keeps only the last checkpoint in a dungeon, as slice 20's plan foresees.
  4. If it still fails by the routes: stop and ask. "One far route a tick" is a rule and a version, and every fight is recorded again.
- **Not here.** Any change of a rule without the owner.

## 8. Verification

- **Before each commit:** `make check`.
- **The gates of this slice:** `make e2e ARGS="e2e/near.spec.ts e2e/built.spec.ts"`.
- **After a change to the look's code:** `make gallery`, and look.
- **By hand, in `make dev`:** `?dungeon=1`, `?dungeon=47`, `?dungeon=12`, `?room=catacomb`, `?fight=warband`. Flip `merged` and `skipped` in the panel: nothing moves. Take the first blow: no stumble.
- **Done means:**
  - 21a to 21d are merged and `make check` is green;
  - the table of `near.spec.ts` shows no shot over 2,000;
  - `built.spec.ts` finds nothing built late;
  - no reference picture was drawn again, and no checkpoint or hash moved;
  - ADR 0007 has the dungeon's rows from Chrome on the Mac, and says whether 21e is built;
  - the backlog holds what was left.

## 9. Where it meets slice 20

| Slice 20 | Here | What to do |
|---|---|---|
| 20a, guards: `boot.ts`, `dungeon.ts`, `restart.ts` | 21c and 21d change `boot.ts` at `begin`, the warm lines, the readout and the bench. 21a and 21b add one line each to the switches' callback | Who merges second rebases. The changes do not meet in meaning. 21c is best built after 20a: its gate then walks past real guards |
| 20a: "The first enemy to come into sight stalls a frame" | It does not (section 3.4). The first blow does | 20a need not look for it in Chrome |
| 20b, doors into the halls: 11 to 18 a dungeon | A shut door in the picture is 8 draws, and one in each shadow face that sees it. Its proxy stays its own | The counts of the gate rise by tens |
| 20f the exit, 20g treasure: new things of `scene/` | A new thing casts nothing, or is a box with the stone `none`, which 21a merges. It joins `things`, so the cut and 21b take it. Its materials are made with its view | One line in each, or in the one that comes second |
| 20h, lights within sight, and its tally of "lit or not" | Decision 2 | |
| Decision 8 of slice 20, the dearest tick | 21f | After slice 20 is merged |
| The shots of dungeons, once guards stand in them | The gate and the bench use them. The tests compare within one load and hold a ceiling, so they stand | Nothing here pins a shot's tick |

## 10. Risks and fallbacks

| Risk | Found by | Fallback |
|---|---|---|
| A shadow moves by a pixel on a real graphics card | The switch `merged`, by eye | Group, but keep each proxy's own place: one mesh for each box is what we have |
| A reference picture moves after the build | `e2e/picture.spec.ts:35`, the reference pictures | Stop. Then try drawing the first frames with the camera's culling off in place of `precompile`: it builds the same, and costs 2 to 5 s more a load on SwiftShader |
| The browser tests take much longer | Timing `make e2e` before and after 21c | One pass, as the picture is, where the game is paused |
| The engine changes how it draws at an upgrade | `near.spec.ts`, `built.spec.ts` | A line in `CLAUDE.md` names both |
| The ceiling is met by slice 20's people | The printed table | Decision 3 |
| The Mac shows that draw calls were never the brake | 21d | The rows say what is: occlusion, shadows and fog are the ones to cut, as ADR 0007 has it |
| Two branches change `boot.ts` | Git | Section 9 |

## 11. Documents

**Glossary** (`docs/glossary.md`):

| Term | Meaning |
|---|---|
| **Shadow mesh** | The one hidden mesh that holds the shadow proxies of all still boxes of an area |
| **The build** | What is done before the first frame: every shader and pipeline that the picture can need |

Change "Shadow proxy" (one for each box that comes and goes; the still ones are in a shadow mesh) and "Cut" (what casts nothing is then not drawn at all).

**`CLAUDE.md`, under "The game":**

- Replace the sentence "It is drawn at a share of 0 through the fade and never by `visible`: its shadow stays." by: "What casts nothing is then not drawn at all (`fadeParts`). A box of stone casts, so it is drawn at a share of 0 through the fade, never by `visible`."
- "The still boxes of a room cast as one mesh for each area (`scene/shadow-proxies.ts`). Each corner is `fround(fround(corner) + fround(centre))`, or the shadow moves by a bit. What comes and goes, as a door, keeps a proxy of its own."
- "All that the picture can need is built before the first frame (`render/built.ts`), once for each state, with everything that is switched off switched on. Make a material when its view is made, never at an event. What swaps a material at an event, as the flash does, is a state there."
- "`e2e/built.spec.ts` fails on a shader or pipeline made after a run began. `e2e/near.spec.ts` holds a frame of a dungeon to 2,000 draw calls: never raise that without asking."
- "A saving of the picture gets a switch, and a test that the same tick is the same bytes without it, within one load: two loads may differ in a few pixels."
- "`bench=1` with a `shot=` walks the shot's way. `?shot=dungeon-nave&bench=1` measures a dungeon."
- To the line on upgrades of PlayCanvas: "and run `e2e/near.spec.ts` and `e2e/built.spec.ts`."

**ADR 0007:** the ceiling under "Decision"; rows for `off=merged`, `off=skipped` and the build; the dungeon's table from 21d; the row of `off=cut` corrected.

**ADR 0012:** point 5 and "Hide what is cut" under what was ruled out, both by 5.2.

**`docs/design/look.md`:** "Shadows", "What is in the way", "In PlayCanvas".

**`docs/design/asset-brief.md`:** "One material for a model where that can be. Each material is one more draw call in each of the camera's two passes."

**`BACKLOG.md`, all `[new]`:**

- Engineering: **Draw pieces that repeat as one call.** 52 to 93 kinds of part make the 147 to 497 draws of a camera pass, floors over half. Each thing fades by itself, so its share has to go with each instance.
- Engineering: **One material a piece.** A piece is two or three draws in each of the camera's passes.
- Engineering: **No depth pass before the picture.** Occlusion with 4 samples needs it, and it draws every solid thing a second time.
- Engineering: **Two loads of a dungeon draw alike.** Things are drawn in the order of the ids of their materials, which go by which file came first. Where two pieces lie in one plane, 3 pixels then differ.
- Engineering: **The bench walks any dungeon** along its main path.
- Look and feel: **Rooms two doorways away are not drawn** (decision 1, if A stands). Join it to "Lit edges hang in the dark beside a cut upper room".
- Light and atmosphere, added to "Shadows of the still world for lights beyond the 8": a fire that stands could keep its shadow until something in its reach moves (21e, if it is not built).

**`m4.md`:** "As built" under step 21, slice by slice.

## 12. Not measured

- **The time of a frame on a graphics card,** at any size. What 4 samples and the depth pass cost at 2560x1440.
- **What a draw call costs** in Chrome on Metal. So what halving them gives, in milliseconds.
- **How long a pipeline takes to build on Metal.** So how long the first blow stalls today. Here it was 2 s for 18.
- **Whether not shading what is cut helps an Apple graphics card.** It should, for such a card cannot skip a surface whose pixels may be thrown away. Reasoned, not measured.
- **The page's own times on a quiet machine.** All of section 3.3 was taken at a load of 40 to 50.
- **Why it did not run smooth for the owner:** the page, the graphics card, or the other programs. The readout of 21d tells.
- **A dungeon with its people.** Master has none: every count here has the Warrior alone.
- **The catacomb merged by squares,** pixel for pixel. **The flash as a state of the build.** **The sweep past tick 400** of `warband`. **A restart** after the build.
- **Whether the precompile moves 3 pixels,** or the order of loading does (section 3.6).
- **Fires that stand by the rule of 5.6.** Only its upper bound was tried.
