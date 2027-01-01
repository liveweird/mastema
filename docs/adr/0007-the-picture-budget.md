# 7. What the picture may cost

Date: 2026-12-24. Status: accepted for the limit; the tone curve is the user's choice.

## Context

The catacomb wants fog, soft corners, fire and many shadows at once. M3 and M4 will add characters and rooms. So each effect has to show what it costs, and there is a limit for all of them.

## Decision

- **At 2560x1440 in Chrome on the Mac, 99 of 100 frames take at most 16.7 ms** with everything on. The aim is 11 ms.
- **At most 8 lights cast shadows at once**, the player's torch and the nearest ([the look](../design/look.md#shadows)). The shadow texture stays 4096 pixels wide.
- **A frame takes at most 2,000 draw calls** at the shots that `e2e/near.spec.ts` names, counted from WebGPU itself (`e2e/draws.ts`). Time is not the same twice on a shared machine; draw calls are. Only the user raises it.
- **No tick of a fight in a dungeon takes more than 8 ms** of a frame's 16.7. `check:cost` holds it in one fight, beside the mean of 1,000 µs.
- **Every effect has a switch** for `off=`, so it can be measured alone, and so has every saving. A new one gets a row below.

## Measurements

On 2026-12-24: Apple M5 Max with 40 GPU cores, Chrome 159, a visible window, the picture drawn at 2560x1440. Other programs kept the processor busy (a load of 12 to 20).

The room is `bay` with six more torches, so eight, all casting. The Warrior carries a ninth to and fro past them, so one shadow is always given up and shadows change hands as he walks. No such room is in the repository.

To make it again, change `content/rooms/bay.json` for the time of the measurement and keep its two torches:

| Added | Where (x, y, z), in metres |
|---|---|
| 2 lit torches, mount `wall` | (1.2, 2.2, -1.1), (10.6, 2.2, -1.1) |
| 4 lit torches, mount `stand` | (-6.2, 1.7, 7.6), (-1, 1.7, 6), (3, 1.7, 6.6), (8.5, 1.7, 5.6) |
| 1 lit torch, mount `hand`, `carriedBy` 0 | Anywhere |
| The only spawn: `warrior`, control `player`, facing 0 | (-5, 0, 4.6) |

Open `?room=bay&seed=1&width=2560&height=1440` with the `off=` of the row. Walk him along x with `window.__mastema.play`, and turn him past x = 7 and past x = -5. To take the limit off, start Chrome with `--disable-frame-rate-limit --disable-gpu-vsync`.

As for ADR 0001: 3 s to warm up, then 10 s, counting the frames that the GPU finished.

**At the rate of the screen (120 Hz), everything on.** Two runs: median 8.3 and 8.3 ms, 99th percentile 10.9 and 12.9 ms, longest 11.5 and 17.3 ms, 120 frames finished a second in both. The limit is met. The aim is met in one run of the two.

**With the limit off**, each effect switched off in turn. Two runs each:

| | Frames the GPU finished in a second | Milliseconds each | Saved | Frame time, median | 99th percentile |
|---|---|---|---|---|---|
| Everything on | 167, 172 | 5.9 | | 5.9, 5.8 | 7.8, 7.9 |
| Without shadows | 225, 229 | 4.4 | **1.5** | 3.8, 2.8 | 12.4, 16.8 |
| Without occlusion | 224, 217 | 4.5 | **1.4** | 4.4, 4.5 | 5.9, 6.1 |
| Without fog | 176, 192 | 5.4 | **0.5** | 5.7, 5.1 | 7.4, 7.0 |
| Without bloom | 173, 172 | 5.8 | 0.1 | 5.8, 5.8 | 8.5, 8.5 |
| Without flames | 171, 171 | 5.8 | 0.1 | 5.6, 5.8 | 9.3, 7.8 |
| Without embers | 169, 172 | 5.9 | 0 | 5.9, 5.7 | 8.9, 8.1 |
| Without grain | 168, 171 | 5.9 | 0 | 5.8, 5.8 | 9.7, 8.0 |
| Without vignette and colours | 167, 167 | 6.0 | 0 | 6.0, 6.0 | 7.9, 8.0 |
| Without all of these | 1020 (one run) | 1.0 | 4.9 | 0.9 | 3.1 |

- A difference under 0.3 ms is within what two runs differ by.
- Read the frames that the GPU finished first. With the limit off the page can hand over frames faster than the GPU draws them. It then waits now and then, and those waits are the high percentiles.
- The parts do not add up to the whole: without all of them the engine also drops passes that several effects share.
- **What takes long is what covers the screen and what draws the room again,** not fire or embers.
- With all torches standing and nobody in the room the fog cost 1.2 ms, occlusion 1.6 and shadows 1.4.
- Runs in which every row fell by a third at once were thrown away and repeated, for another program had taken the GPU.
- `bay` holds no shaft, so neither its beam nor the dust in it is in this table. No machine other than this one was measured.

**The catacomb itself**, with everything on: `?room=catacomb&bench=1&seed=1&width=2560&height=1440`, in which the Warrior walks with his torch. It has 8 lit lights that cast, two shafts and their dust. The processor was busy (a load of about 10).

| | Runs | Median | 99th percentile | Longest | Frames the GPU finished in a second |
|---|---|---|---|---|---|
| At the rate of the screen (120 Hz) | 4 | 8.3 | 10.6 to 15.1 | 11 to 24.2 | 117 to 120 |
| With the limit off | 4 | 6.5 to 7.8 | 13.7 to 19.4 | 20 to 28.1 | 119 to 145 |

The limit is met in all four runs at the rate of the screen, and the aim in two of them. The same setup ran 10 to 30 % apart from run to run, so measure again on a quiet machine before spending what is left.

**Soft shadows** came after these tables. They were measured the same day in `?room=catacomb&bench=1&seed=1&width=2560&height=1440`, with a processor load of 5 to 10:

| | Runs | Median | 99th percentile | Longest | Frames the GPU finished in a second |
|---|---|---|---|---|---|
| Everything on, at 120 Hz | 2 | 8.3, 8.3 | 10.3, 10.3 | 11.1, 11.4 | 120, 120 |
| `off=soft`, at 120 Hz | 2 | 8.3, 8.3 | 10.4, 10.3 | 13.1, 11.2 | 120, 120 |
| Everything on, limit off | 4 | 4, 4.3, 5.8, 6.1 | 7.2, 6.8, 9.6, 11.6 | 10.8 to 15.1 | 232, 223, 169, 153 |
| `off=soft`, limit off | 4 | 5.7, 4.3, 5.2, 5.4 | 8.3, 5.7, 6.5, 6.8 | 10 to 16.8 | 172, 233, 192, 184 |

At the rate of the screen they cost nothing that can be seen, and the aim is met. With the limit off the runs of one setup differ by more than the two setups do, so the cost is not known better than "about 1 ms or less". On SwiftShader they are dear: 1149 ms a frame against 749 at 640x360, one run each on a busy machine. A later run on a quieter one took 273 ms with them.

All eight runs had the colour of fire (below) in them. They were made before the search for what is in the way also asked in the middle, nine places instead of eight; that was not measured by itself.

**The colour of fire** (`off=fire-colour`) is one more step in the last pass, and it needs an alpha in the picture. So where the grading takes colour away, as in the catacomb, the picture is `RGBA16F` and not `RG11B10F`: 8 bytes a pixel and not 4. By sum, not measured: at 2560x1440 with 4 samples that is 118 MB and not 59, and 29 MB and not 15 for the copy without samples. The smaller pictures of the bloom double too. Same room and size, limit off, soft shadows on, a load of about 4:

| | Runs | Median | 99th percentile | Longest | Frames the GPU finished in a second |
|---|---|---|---|---|---|
| Everything on | 3 | 3.9, 5, 5 | 6.8, 7.7, 7.1 | 11.8 to 14.3 | 249, 200, 194 |
| `off=fire-colour` | 3 | 4.3, 4.7, 4.7 | 7.2, 7.7, 7.5 | 10.3 to 15.9 | 221, 201, 208 |

The time cannot be told from the noise. The price is memory, which a small graphics card may feel.

**Characters that cast shadows** came last. With everything on, them too, the same bench at the rate of the screen (120 Hz), a load of about 5, two runs: median 8.3 and 8.3 ms, 99th percentile 10.4 and 10.5 ms, longest 10.9 and 11 ms, 120 frames finished a second in both. The limit and the aim are met. What their shadows cost by themselves was not measured.

**When a shadow changes hands**, the engine compiles no shader and makes no texture: counted over a walk past eleven torches.

**A head wound** adds two things, each only while the player's own sight is narrowed.

| Switch | What | Cost |
|---|---|---|
| `off=blur` | The engine's depth of field (`CameraFrame.dof`, not high quality) and a darker vignette | **Not measured.** |
| `off=blind` | One flat mesh of two parts on the floor, and the edges of the sight cone rebuilt once | Not measured |

- The plan keeps the depth of field only if it costs under 1 ms in Chrome on the Mac. Nobody has measured it there. If it costs more, `fringing` with the vignette takes its place; that is not built.
- The engine builds the passes of the frame anew when the blur comes and when it goes. How long that frame takes is not measured either. The [build before a run](../design/look.md#built-before-the-run) builds every state with the blur and without, so that its shaders are ready.
- Where occlusion and fog are off, as at low quality, the blur brings the depth pass, and all that is drawn needs a second set of shaders and one more for that pass. So by `ready` low quality makes 424 shaders and 212 pipelines in `fight=orc-brute` (352 and 176 before this was done), 640 and 320 in `dungeon=1` (504 and 252), and 356 and 178 in `room=practice` (296 and 148). High and medium have the depth pass already and make as many as before: 306 and 153 in that fight at high. Counted on 2026-12-29 on SwiftShader at 640x360, with the switches of each quality and `off=soft`.
- The blur is made from the picture as it is before `fire-colour`. So where the grading is pale, as in `catacomb`, a fire or a figure out of focus loses its colour. No fight wounds a head there yet.
- While a wound lasts, only the focus is written each frame (`dof.update`); the frame is not rebuilt.

**Arrows** add two things.

| Switch | What | Cost |
|---|---|---|
| `off=arrows` | One small lit mesh for each arrow of the run, drawn only when it shows: 24 in a fight with two quivers, without shadows | **Not measured** |
| `off=aim` | Up to 16 flat strips for each archer, only during a draw | **Not measured** |

Chrome on the Mac was not connected. Each arrow and each piece of a line is a draw call of its own.

**The signs that he was noticed** ([senses](../design/senses.md#that-he-was-noticed)) add one thing.

| Switch | What | Cost |
|---|---|---|
| `off=noticed` | The threat marks: two triangles for each, all in one draw call after the frame's picture, without depth, light or shadow. The start of a figure is the figure drawn elsewhere | 1 draw while any mark shows, none otherwise. **The time was not measured** |

**A tired enemy** ([look](../design/look.md#tired-enemies)) adds one thing.

| Switch | What | Cost |
|---|---|---|
| `off=tired` | The bones of an enemy that is low on energy are bent after its clip, and it is drawn as before | No draw call. On the CPU, for each such figure in a frame: a few quaternions, and at most three passes over the points of what each hand holds, to keep it out of the floor: 70 to 150 of them for today's looks. **The time was not measured** |

**A door** adds what is below. It is a thing of the room, so it has no switch.

| What | Cost |
|---|---|
| A shut door on the screen: two leaves, each of wood and iron | 4 draws, and 4 more in the depth pass before them. One pair of meshes and materials would make it 2 and 2: our pieces have one mesh for each material, and the atlas of the props holds one gloss and one metalness, so iron would not be iron |
| Its shadow: a proxy of 24 triangles | 1 draw in each face of the shadow of a light that casts on it: 5 in `doors`, with its two lights |
| An open door | Nothing |

Draws counted on 2026-12-26 in `?room=doors` without its goblin, `off=soft`, on SwiftShader, one frame at tick 30: 111 with colour and 78 into shadow maps with the door shut, 103 and 73 with it open or with no door there. **The time was not measured.**

**A door that burns** ([look](../design/look.md#a-door-that-burns)) adds no draw and no shader: its leaves are drawn as they were, its flames and embers are cards of the calls that all flames have, and its light is one of the three spare ones.

| Switch | What | Cost |
|---|---|---|
| `off=flames` | 24 cards among those of all flames, 6 at each of two places along each face | 48 triangles and no draw of their own |
| `off=specks` | 14 embers, or 16 as it warms, among all specks | No draw of their own |
| `off=char` | The patch as it warms, on both leaves | As on a thing that warms |

While it burns its shadow proxy is off, and once it is burnt its two stumps are drawn as the leaves were. A frame of a dungeon with a door and a pile alight takes 535 draw calls (`dungeon-pile` at the farthest zoom, `off=soft`, on SwiftShader at 640x360, 2027-01-01; `e2e/near.spec.ts` holds it under 2,000). **The time on a real card was not measured.**

**A web over a thing** ([look](../design/look.md#webs)) is a thing of the room as well. Its flames have a switch.

| Switch | What | Cost |
|---|---|---|
| None | The web, whole or in tatters: silk and threads, about 1,700 triangles, without a shadow | 2 draws, and 2 more in the depth pass before them. A dungeon has two or three, and one in sight at most as a rule |
| `off=blaze` | The flames of a web that burns, for 0.6 s: 5 or 6 cards among those of all flames | 10 or 12 triangles and no draw of their own, nor any light |

Draws counted on 2026-12-30 with and without webs over things, `off=soft`, on SwiftShader at 640x360: `web-over-things`, with three in sight, 218 and 206. `dungeon-rim`, `dungeon-chapel` and `dungeon-nave` have none in sight and stay at 570, 356 and 448. **The time was not measured.**

**A thing that warms** ([look](../design/look.md#things-that-burn)) chars from the side of the fire, by numbers of its own materials.

| Switch | What | Cost |
|---|---|---|
| `off=char` | The patch of char and embers | No draw, light or material more. For each pixel of a thing that warms, two noises. Any other pixel of its materials branches past them |

**The time on a real card was not measured.**

**One who burns** ([look](../design/look.md#creatures-that-burn)) is in the picture only while he does.

| Switch | What | Cost |
|---|---|---|
| `off=flames` | The flames on him: 10 cards among those of all flames | 20 triangles and no draw of their own |
| `off=specks` | His embers: 8 among all specks | 16 triangles and no draw of their own |
| None | His light, one of the 3 that are lent | What a [fire that arises in play](#fires-that-arise-in-play) costs, and it is one of the same three |

Room for them all is made at the load: 10 cards and 8 specks for each character of a room with a fire. **The time was not measured.**

**An arrow that burns** ([look](../design/look.md#arrows)), and one that is lit.

| Switch | What | Cost |
|---|---|---|
| `off=flames` | A card at each burning arrow, at most 4, and one at the hand of the player while his arrow is lit, among those of all flames | 10 triangles at the most, and no draw of their own, nor any light |

Room for the 5 cards is made at the load in a room with a fire. No shader is new (`e2e/built.spec.ts`). **The time was not measured.**

**A flint** ([look](../design/look.md#the-flint)) strikes sparks while it is at work.

| Switch | What | Cost |
|---|---|---|
| `off=specks` | A burst of 14 specks among all specks, for 0.3 s at each strike | 28 triangles at the most and no light. No draw of their own while any other speck shows |

Room for them is made at the load, in every room. No shader is new (`e2e/built.spec.ts`). **The time was not measured.**

**A flask of oil** ([look](../design/look.md#the-flask-of-oil)) and its pool, for each flask of a run.

| Switch | What | Cost |
|---|---|---|
| None | The jug in the air, and a dark or burning pool: one flat mesh of 32 triangles, or two for a scorch mark. What the pool shows is play, so no switch takes it away | 1 draw call in the camera's passes for a pool, 2 for a scorch mark, and those of the jug while it flies |
| `off=flames`, `off=specks` | The fire of a pool: cards among those of all flames, and embers among all specks | No draw of their own |

Room for them all is made at the load, and nothing is built late (`e2e/built.spec.ts`). **The time was not measured.**

**The cut** ([ADR 0012](0012-the-cut.md)) is what is not drawn for being in the way.

| Switch | What | Cost |
|---|---|---|
| `off=cut` | A step over every thing of the room. What is faint is drawn with its dithered twin. What is cut to nothing is not drawn at all, but for what casts a shadow (`off=skipped`, below) | A step: 2.2 to 2.6 µs over the 240 things of the dungeon of seed 1. **The frame was not measured** |

The step was timed on 2026-12-26 in Node in the `dev` container, at a load of about 3.5, the fastest of 40 rounds of 500 steps, over 17 places of the dungeon. The wall fade's own step took 5.3 to 5.8 µs without it and 7.0 to 7.8 µs with it.

**The far rooms** ([ADR 0012](0012-the-cut.md), point 9): rooms two doorways or more from his that he does not see into are not drawn.

| Switch | What | Cost |
|---|---|---|
| `off=far` | A saving that changes the picture: without it the far rooms are drawn. A step over the areas and doorways, with one line of sight for each doorway with a far end | The draw calls below, in the depth pass and the scene alike. No shadow draw changes. A far light scatters nothing, so the fog draws nothing for it. **The time was not measured** |

The camera's two passes and the triangles of the whole frame, with the far rooms drawn and then left out, counted on 2026-12-30 on SwiftShader at 640x360, `off=soft`, at the tick of each shot:

| Shot | The camera's two passes | The whole frame | Triangles of the whole frame |
|---|---|---|---|
| `dungeon-start` | 213 to 171 | 333 to 290 | 645,000 to 330,000 |
| `dungeon-stair` | 407 to 231 | 567 to 390 | 1,260,000 to 741,000 |
| `dungeon-under-gallery` | 115 to 95 | 287 to 264 | 552,000 to 423,000 |
| `dungeon-rim` | 572 to 302 | 791 to 517 | 1,912,000 to 879,000 |
| `dungeon-pit` | 344 to 178 | 540 to 370 | 1,241,000 to 648,000 |
| `dungeon-chapel` | 370 to 214 | 543 to 384 | 1,334,000 to 542,000 |
| `dungeon-door` | 313 to 273 | 459 to 416 | 748,000 to 578,000 |
| `dungeon-nave` | 366 to 240 | 544 to 415 | 1,073,000 to 628,000 |

While a room comes or goes, each of its parts is drawn by itself. Over the 72 ticks after one doorway on the way of `dungeon-nave`, with the guards awake, a frame took 510 to 736 calls (`e2e/near.spec.ts`).

**The shadow meshes** ([slice 21](../milestones/m4-near.md)): the shadow proxies of an area are one mesh, in place of one for each box.

| Switch | What | Cost |
|---|---|---|
| `off=merged` | A saving: without it every box casts by itself. The picture is the same, byte for byte | The draw calls below. The shadow pass draws two to three and a half times the triangles, 110,000 at the rim. **The time was not measured** |

**Nothing of what is cut** ([slice 21](../milestones/m4-near.md)): what is cut to nothing and casts no shadow is not drawn at all.

| Switch | What | Cost |
|---|---|---|
| `off=skipped` | A saving: without it what is cut is drawn with none of its pixels. The picture is the same, byte for byte | The draw calls below, in the depth pass and the scene alike. No shadow draw changes. **The time was not measured** |

Draw calls of a whole frame at the named shots with both savings, counted on 2026-12-27 on SwiftShader at 640x360, `off=soft`, with the guards at their posts and the doors of the halls shut. The counts do not turn on the size of the picture.

| Shot | Neither, `off=merged,skipped` | Merged, `off=skipped` | Both | Of which shadows, by `merged` | Of which the camera's two passes, by `skipped` |
|---|---|---|---|---|---|
| `dungeon-start` | 1,174 | 675 | 451 | 600 to 101 | 553 to 329 |
| `dungeon-stair` | 1,676 | 916 | 890 | 915 to 155 | 739 to 713 |
| `dungeon-under-gallery` | 1,590 | 723 | 541 | 1,024 to 157 | 543 to 361 |
| `dungeon-rim` | 2,698 | 1,678 | 1,678 | 1,257 to 237 | 1,417 to 1,417 |
| `dungeon-pit` | 2,185 | 1,164 | 1,130 | 1,201 to 180 | 960 to 926 |
| `dungeon-chapel` | 1,787 | 1,003 | 1,003 | 987 to 203 | 777 to 777 |
| `dungeon-door` | 1,474 | 805 | 805 | 801 to 132 | 651 to 651 |
| `dungeon-nave` | 1,833 | 1,059 | 1,059 | 973 to 199 | 837 to 837 |
| `?room=catacomb`, tick 120 | 1,845 | 1,039 | 1,039 | 1,024 to 218 | 795 to 795 |
| `?room=bay`, tick 120 | 364 | 268 | 268 | 144 to 48 | 200 to 200 |

**Pieces that repeat** are one call: the parts of one mesh and material in one area, or square of the floor, are instances while they are drawn whole ([the look](../design/look.md#in-playcanvas)).

| Switch | What | Cost |
|---|---|---|
| `off=instanced` | A saving: without it each part is drawn by itself. The picture is the same, byte for byte | The draw calls below, in the depth pass and the scene alike. No shadow draw changes. The camera draws more triangles, for a group is left out of the picture only as a whole. Buffers are written only as a part joins or leaves its group. **The time was not measured** |

With the savings above on, without it and with it, counted on 2026-12-29 as above:

| Shot | The camera's two passes | The whole frame | Triangles of the whole frame |
|---|---|---|---|
| `dungeon-start` | 367 to 229 | 495 to 357 | 341,000 to 626,000 |
| `dungeon-stair` | 713 to 423 | 890 to 600 | 631,000 to 1,243,000 |
| `dungeon-under-gallery` | 361 to 131 | 541 to 311 | 363,000 to 539,000 |
| `dungeon-rim` | 1,418 to 618 | 1,679 to 879 | 1,193,000 to 1,852,000 |
| `dungeon-pit` | 936 to 360 | 1,140 to 564 | 839,000 to 1,228,000 |
| `dungeon-chapel` | 778 to 404 | 1,004 to 630 | 663,000 to 1,275,000 |
| `dungeon-door` | 665 to 321 | 819 to 475 | 599,000 to 734,000 |
| `dungeon-nave` | 838 to 400 | 1,060 to 622 | 687,000 to 1,014,000 |
| `?room=catacomb`, tick 120 | 795 to 587 | 1,039 to 831 | 564,000 to 586,000 |
| `?room=bay`, tick 120 | 200 to 112 | 268 to 180 | 127,000 to 134,000 |

Groups cut further, by squares of 8 m within an area, drew less in vain, with 8 to 19 % more triangles in five shots in place of 46 to 97 %. They saved only 22 to 45 % of the camera's draws there, against 38 to 62 %, so they are not used.

**Built before the run** ([slice 21](../milestones/m4-near.md)): every shader and pipeline that the picture can need is made before the first frame ([the look](../design/look.md#built-before-the-run)). It has no switch, for no frame pays for it and the picture is the same. Before it, the fights and walks of `e2e/built.spec.ts` made 20 to 43 pipelines each during play, and none since.

Time from the start of the page to `ready`, in ms: the median of 5 loads, before and after turn about, on SwiftShader at 640x360 on 2026-12-27, in the `dev` container on 5 CPUs of a busy machine.

| | Running, before | Running, after | Paused, before | Paused, after | Of which the build, running and paused |
|---|---|---|---|---|---|
| `?dungeon=1` | 13,539 | 9,932 | 13,780 | 11,068 | 1,526 and 1,780 |
| `?room=catacomb` | 18,587 | 11,738 | 15,201 | 14,533 | 1,609 and 2,128 |
| `?room=duel` | 7,747 | 5,463 | 9,054 | 7,271 | 1,216 and 1,385 |

The load got shorter. The likely reason, not checked: the first frame made its pipelines one after another as it drew, and the build asks for them all at once, off the main thread. On a graphics card nothing was measured.

**A torch that leaves the hand** adds nothing that is drawn anew: its flame and embers are those it had, and it keeps its place among the 8. Two things happen on the tick it leaves a hand or comes into one, and not on others: the engine sorts its casters into that light's shadow again, and the copies of its carrier's parts change their layer. While it is out of the hand its shadow draws one figure more, the one who carried it. **Not measured.** The line of `F` in the HUD asks `handOf` on every frame while the game runs, which casts one ray for each arrow and light within reach.

**A fight of several** is measured with `?fight=ambush&bench=1&seed=1&width=2560&height=1440`, which has 4 figures, and with `?fight=lair&crowd=8` and the same rest, which has 8.

| Figures | Median | 99th percentile |
|---|---|---|
| 4 | Not measured yet | Not measured yet |
| 8 | Not measured yet | Not measured yet |

The Warrior only walks, so they kill him before the 13 s are over: with seed 1 after about 9 s. From then on everyone shows, and they stand or go back to their posts.

**A dungeon in Chrome** ([slice 21](../milestones/m4-near.md)) is measured with `?shot=dungeon-nave&bench=1&width=2560&height=1440`. The Warrior walks the way of the shot, the same in every run: from the start of dungeon 1 up the stair, through the gallery hall and towards the pit. The 13 s end before the nave, for the way is 19 s long. The guards stand at their posts with no brain at work, so it is no fight. It is within the limit with 99 of 100 frames at most 16.7 ms, and at the aim with 11. The frames are timed from when the run begins, so that the walk and the 3 s of warm-up start together. The tables above were timed from the first frame, before the run began.

| Run | Median | 99th percentile | Longest | Finished a second |
|---|---|---|---|---|
| At the rate of the screen, twice | Not measured yet | Not measured yet | Not measured yet | Not measured yet |
| Limit off | Not measured yet | Not measured yet | Not measured yet | Not measured yet |
| `off=merged`, limit off | Not measured yet | Not measured yet | Not measured yet | Not measured yet |
| `off=skipped`, limit off | Not measured yet | Not measured yet | Not measured yet | Not measured yet |
| `off=instanced`, limit off | Not measured yet | Not measured yet | Not measured yet | Not measured yet |
| `off=shadows`, limit off | Not measured yet | Not measured yet | Not measured yet | Not measured yet |
| `off=occlusion`, limit off | Not measured yet | Not measured yet | Not measured yet | Not measured yet |
| `off=soft`, limit off | Not measured yet | Not measured yet | Not measured yet | Not measured yet |

Fires that keep their shadows (21e) are built only if `off=shadows` saves more than 1 ms a frame there, with the limit off.

With `readout=1`, the frame-time line of the settings or `bench=1`, the line top left of a running game says the mean frame and the longest of the last second, what the page itself does for a frame (from the engine's `frameupdate` to its `frameend`) in the mean and at the longest, the longest tick, and the draw calls of the frame before, as the engine counts them (`app.stats.drawCalls.total`).

**The dearest tick** of the simulation ([slice 21](../milestones/m4-near.md)) is the game's whole tick but for the picture, with its recorder. `check:cost` takes the fight in the third hall of a dungeon, 600 ticks, and for each tick the fastest of 9 runs. Measured on 2026-12-27 in the `dev` container on the same Mac:

| Dungeon | Dearest tick | One `hashSim` | Held |
|---|---|---|---|
| 1 | 2.3 to 2.4 ms, to 3.7 ms beside other work | 1.8 to 2.7 ms | 8 ms |
| 12 | 1.6 to 2.6 ms | 1.5 to 2.2 ms | Printed only |
| 47 | 2.0 to 3.3 ms, once 4.8 ms | 1.8 to 2.7 ms | Printed only |

- The dearest tick is one with a checkpoint, which the recorder takes once a second. Its `hashSim` is most of it. On 2026-12-28 the hash was made more than twice as fast ([m6](../milestones/m6.md), slice 7), and the table is from before.
- On CI's ARM runners it is 3.3 ms in dungeon 1, 2.3 ms in 12 and 2.9 ms in 47, by the first run there.
- Whole runs were timed once by the same method, with a script that is not kept: a Warrior who cannot die walks to the exit of 14 dungeons, and up to 7 know of him at once. The first tick, which asks a route, took 1.8 to 7.4 ms. No later tick took more than 3.7 ms.
- "One far route a tick" would hardly help: of the six dearest ticks of each of these runs, only one asked a second route, and it took 2.1 ms. It is not built.
- The longest tick in Chrome is not measured yet. The readout shows it.

## Fires that arise in play

The trial of [step 1 of M8](../milestones/m8.md), on 2026-12-30: what three more fires in the picture cost, before any rule of fire exists.

`fires=3` adds three spare lights to the run, last in the list of lights, so no other light's flicker moves. Each is a brazier's light and waits dark. `__mastema.fire(spare, {x, y, z})` lights one at a place and `null` puts it out, as do two buttons of the debug panel. Its flames are a brazier's, its embers end lower. Without the option there is no spare light, and the picture and the kept hashes are as before.

**Draw calls.** Counted by `e2e/draws.ts` on SwiftShader at 640x360, `zoom=130&atlas=2048&off=soft`, with the fires 2 to 4 m about the Warrior and 1.25 m over his floor: without them at the tick of each shot, with them 20 ticks after each was lit. At `dungeon-rim` the picture itself changes in those ticks, by up to 29 calls of the camera's passes; elsewhere it stands. A fourth was counted too.

| Place | Without the option | None lit | 1 | 2 | 3 | 4 |
|---|---|---|---|---|---|---|
| `dungeon-start` | 300 | 300 | 326 | 363 | 396 | 424 |
| `dungeon-edges` | 390 | 390 | 418 | 450 | 479 | 513 |
| `dungeon-stair` | 501 | 501 | 535 | 572 | No free place | |
| `dungeon-under-gallery` | 325 | 325 | 353 | 382 | 375 | 373 |
| `dungeon-rim` | 582 | 582 | 658 | 636 | 675 | 694 |
| `dungeon-pit` | 453 | 453 | 481 | 490 | 518 | 531 |
| `dungeon-chapel` | 400 | 400 | 434 | 455 | 488 | 500 |
| `dungeon-pyre` | 578 | 578 | 619 | 670 | 711 | 746 |
| `dungeon-nave` | 522 | 522 | 543 | 576 | 585 | 596 |
| `dungeon-exit` | 261 | 261 | 282 | 303 | 324 | 350 |
| `dungeon-door` | 424 | 424 | 451 | 483 | 509 | 536 |
| `dungeon-treasure` | 273 | 273 | 300 | 327 | 355 | 386 |
| `dungeon-find` | 277 | 277 | 307 | 336 | 369 | 400 |
| `dungeon-drop` | 320 | 320 | 346 | 375 | 403 | 430 |
| `?room=catacomb`, tick 120 | 993 | 993 | 995 | 1,003 | 1,035 | 1,031 |

- Three fires add at most 133 calls, nearly all of them into shadow maps, and one for each fire after the picture. The number of passes does not change. The dearest frame counted, 1,144 behind the doorway below, stays 856 under the 2,000.
- A count can fall with one fire more, for the light that loses its shadow had more to draw than the fire.
- Over the 72 ticks after the doorway of `dungeon-nave`, with the guards awake, a frame took 696 to 1,037 calls with none lit and 805 to 1,144 with three.
- `e2e/near.spec.ts` holds `dungeon-rim` with three fires under the gate: 713 calls with its places.

**Shadows that change hands.** The 8 stay 8. Three fires near the Warrior take 3 of them, and the standing lights farthest from him lose theirs.

- At the 14 shots of a dungeon, none to two lights that are in sight by [the rule of 7](../design/look.md#shadows) lose their shadow, the nearest of them 22 m from him.
- A walk of 105 m through dungeon 1, 2,474 ticks, with three fires beside the way at all times: they held 3 places on 2,314 ticks and 2 on the rest. On 1,739 ticks (70 %) a light in sight had a weaker shadow than without them or none. On 621 (25 %) such a lamp stood within what the screen shows at its farthest. The nearest was 15.2 m from him, the median 27 m.
- **It hardly shows.** Six views, with and without the fires, were compared with the same views where 11 lights may cast, at one size of the shadow fields. Of the twelve pairs only one differs: a far room behind a doorway, where one light now reaches a little through a wall. 0.1 % of the pixels differ by more than 8 of 255, none by more than 24. The pictures stood still; a shadow that goes in 0.3 s may catch the eye more.
- **Three close together are too much light.** In `dungeon-nave` and `dungeon-chapel`, each with a brazier's light 2 to 4 m from the Warrior, the floor glares and the figures turn nearly white.
- In a room with fewer than 5 lights that cast, the spare lights make the fields of the shadow texture smaller, so its shadows are less sharp with the option. A dungeon has more.

**The generator**, over seeds 1 to 1,000, standing lit lights that cast, without the torch, seen from the marks, spawns, doorways and lights of each dungeon (99,408 places):

| In sight | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|---|
| Places | 405 | 5,392 | 14,099 | 21,756 | 24,720 | 19,719 | 10,966 | 2,351 |

- A third of the places have more than 4. So have some places of 947 dungeons: at most 5 in 323, 6 in 450 and 7 in 174.
- "A thing that burns stands only where at most 4 are in sight", asked at the thing's own place on a grid of 2 m, leaves 2,029 of 8,325 rooms (24 %) no place for one. 722 dungeons have such a room, and 1 has no other.
- That does not give what the rule is for, since whoever sees the fire may stand where he sees more lamps. Asked of every place that sees it, the rule leaves 7,438 rooms (89 %) no place, and 679 dungeons none at all.

**No shader late.** Three spare fires lit one after another and put out make no shader and no pipeline, at high quality and at low (`e2e/built.spec.ts`). Under one in `light-kinds` the floor looks as bright for the same light level as under the brazier, 1.4 % apart, and dark once it is out (`e2e/light-kinds.spec.ts`).

**Work on the CPU.** The page's script time for a frame (`ScriptDuration`, SwiftShader at 160x90, the median of 5 turns of 20 frames), with none and three lit: 3.2 and 3.3 ms at `dungeon-rim`, 2.8 and 3.2 at `dungeon-nave`, 2.8 and 3.1 at `dungeon-chapel`. So about 0.1 ms a fire, where single turns of one setup ran from 2.4 to 4.7 ms.

**The frame time was not measured.** To measure it, open `?shot=dungeon-nave&bench=1&fires=3&width=2560&height=1440` in Chrome, the console undocked, and paste this while the warm-up runs:

```js
[[22.64, -2.34], [18.55, -4.92], [20.8, -0.65]].forEach(([x, z], i) =>
  window.__mastema.fire(i, { x, y: 4.25, z }),
);
```

The line low on the left then says the median and the 99th percentile. The same address without the paste is the run with none lit. The Warrior passes the three fires from about the 7th second.

| Run | Median | 99th percentile | Longest | Finished a second |
|---|---|---|---|---|
| None lit, at the rate of the screen | Not measured yet | Not measured yet | Not measured yet | Not measured yet |
| Three lit, at the rate of the screen | Not measured yet | Not measured yet | Not measured yet | Not measured yet |
| None lit, limit off | Not measured yet | Not measured yet | Not measured yet | Not measured yet |
| Three lit, limit off | Not measured yet | Not measured yet | Not measured yet | Not measured yet |

**What follows.** Three spare lights hold as they are. The rule of 4 is not worth its price: the light that loses its shadow is far, and the loss hardly shows. A fourth spare light would take a fourth shadow from the standing lights and is not wanted. Look again if light through a far wall is seen in play. For that, open `?dungeon=1&fires=3&readout=1` and light them by the panel (Backquote, "Trial fires"), away from guards: they take a lit one for a brazier and put it out.

## Goblins with torches

[Step 11 of M8](../milestones/m8.md). A torch in a goblin's hand is a lit light that casts, and asks for one of the 8 shadows by how near it is, as any. In 351 of the dungeons of 1,000 seeds there is a place from which more than 7 lit lights are within sight with the [bearers](0010-the-generator.md#bearers) where they begin, so there, with yours, the farthest goes without its shadow. The 7 of the [rules of a dungeon's lights](../design/look.md#shadows) count those that stand. No shader is new, and the frame time of a bearer was not measured. What a tick costs with bearers and dark lights `check:cost` holds.

## The tone curve

`catacomb` draws with ACES. AgX was put beside it with the same exposure. AgX is flatter: fire turns pink and pale, stone grey, and the fog lifts what should be dark. ACES keeps the dark black and the fire yellow, so it stays until the user says otherwise. To try the other, set `toneMapping` in `content/atmospheres/catacomb.json` to `agx`.

## Consequences

- In the catacomb a frame takes the GPU 7 to 8.5 ms with the limit off, so about 8 ms of the 16.7 are left on this machine. A slower one has less: cut occlusion or shadows first. A tick takes its share of them, 8 ms at the most.
- A room may hold more than 8 torches, but those without a shadow shine through walls.
