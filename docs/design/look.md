# The look

What makes the picture is content. The code that reads it holds only what is true in every room.

| Folder of `content/` | What | Read by |
|---|---|---|
| `atmospheres/` | Ambient light, exposure, tone, bloom, occlusion, fog, vignette, colours, shadows. A room names one. | `render/frame.ts` |
| `cameras/` | The angle of the camera, and its fixed place in a room without a player. | `render/camera.ts` |
| `pieces/` | A model, whether it may fade, and its boxes. | `world/pieces.ts` |
| `materials/` | What a surface is made of. The models name them. | `tools/assets/` for the span of `blocks`; the game once it draws pieces |

- `plain` is the picture of the first two milestones, and the two reference pictures are drawn with it. `calibration` lays nothing over the light, for measuring. `catacomb` is the look that M2 works towards.
- `lookAhead` and `halfLife` of the camera, `view` in `content/feel`, and `lights` and `swapMargin` of an atmosphere have no reader yet, nor have `model` and `fades` of a piece: later slices of [M2](../milestones/m2.md) bring them. Until then a piece put into a room is solid and cannot be seen.
- `off=fog,bloom` in the URL turns effects off, by the names in `apps/game/src/debug/picture.ts`. `atlas=1024` sets the side of the shadow texture.

## Rooms of pieces

A room lists its pieces with a place and a turn of 0, 90, 180 or 270 degrees. The turn counts as a facing does: at 90, what pointed along +x points along +z. The engine counts the other way round, so a model is turned by minus that angle.

`boxesOf(room, pieces)` gives every solid box of a room: its own, then those of its pieces. Physics and picture ask it, and so must whatever else needs to know what is solid: `room.boxes` alone lacks the pieces.

A box with the stone `none` is solid and is not drawn. `stone` says only how a box is drawn: a floor is any box whose top is at height 0. Those of pieces are, for the model draws them.

## Assets

`assets/` holds the models and textures of the game. `make assets` builds all of it from `tools/assets/`, and the result is committed through Git LFS. Nobody needs to run it to play or to test. `assets/LICENSES.md` is written by the same run. Do not edit anything under `assets/` by hand.

| Folder | What | Made from |
|---|---|---|
| `textures/` | 1k WebP: `colour`, `normal` (OpenGL style) and `arm` (occlusion in red, roughness in green, metal in blue). `props/colour.webp` is the grim atlas of the KayKit props. | Poly Haven, KayKit |
| `pieces/` | Our own pieces, as meshopt GLB. | `tools/assets/pieces/` |
| `props/` | KayKit props, as meshopt GLB. | KayKit Dungeon Remastered 1.0 |
| `characters/` | The knight and the hooded rogue, with every clip. | KayKit Adventurers 1.0 |

## Pieces

- Metres, y up. A piece stands on y = 0, centred on x and z. A wall faces along z, and its ends are at x = ±1.
- UVs are in metres. A material says how many metres its textures span.
- The GLB holds no textures. Each primitive's material has only a name, which is the id of a material in `content/materials/`.
- Positions, normals and tangents are stored as whole numbers. The model's node carries the scale and the offset, so place a copy by moving a parent of it.
- The boxes are in `content/pieces/`, written by hand: `make assets` builds the model alone. They are what blocks bodies, sight and light, and what casts shadows. Walls reach 5 cm past their module, so that neighbours overlap. `tests/pieces-fit.test.ts` holds every piece and prop with boxes to this:
  - No point of the model is more than 5 cm from the nearest box.
  - The boxes together reach at most 5 cm past the model's bounds.
  - Each side of each box has some of the model within 5 cm of it.
  - Two boxes of a piece overlap by 5 cm or more, or are at least 5 cm apart. So a bar of the gate ends 5 cm inside the stone above it, and each step of the arch covers a bar's box wholly or stands clear of it.
- That does not show that a box is full. A solid box over bars or thin parts passes, because something is drawn near each of its sides. Where an opening matters, name points in it under `openings` in the same test.
- The walls, the niche and the gate share their courses and the stones across their seams, so any of them may stand beside any other. A wall's stones are cut from single blocks of the `blocks` texture: `masonry.mjs` records where they are, so changing that texture means measuring it again.
- A body walks over a box whose top is under 0.3 m, the simulation's `STEP`. `rubble-a` stays under it; `rubble-b` does not.
- A light inside a box lights nothing: keep flames above the boxes of what holds them.
- A piece has fewer than 5,000 triangles.

## In PlayCanvas

- Call `pc.meshoptInitialize` with the decoder of the `meshoptimizer` package before loading any model. Import the decoder only when a model is needed: it starts WebAssembly at once.
- Load `colour` with `srgb: true`, the other textures without it, all with repeat.
- `metres` in a material is how far its textures span. `flags` spans 2 m by choice, to make the stones a little larger: Poly Haven gives its size as 1.8 m.
- To scale UVs in metres, set every map's tiling to `1 / metres` and its offset to `(0, 1 - 1 / metres)`. The engine counts v from the other end, and without the offset the texture slides off the stones.
- `arm`: `aoMap` reads `r`; `glossMap` reads `g` with `glossInvert`.

## Characters

`content/looks/` says how each character is drawn with a model: which one, its size, the size of its head, the gear that shows, its colours and its clips. `apps/game/src/render/characters/` does the rest. Add `figures=shapes` to the address for the plain shapes. ADR 0005 tells why both exist.

- **The tick sets the pose.** No clip plays. `clips.ts` turns what a character does into a clip and a time in it, with a hard cut from one clip to the next. The same tick is always the same picture.
- **A strike** has four times in its clip: `drawn`, where the windup holds; `contact`, on the first tick that can hit; `through`, on the last; and `end`, at the end of the recovery. The weapon leaves `drawn` three ticks before contact.
- **The simulation alone moves a body.** Clips travel by themselves, on the `root` bone and the `hips`. `rig.ts` keeps both over the simulation's place; the hips may sway 5 cm.
- **A new blow shows as a new blow:** the clip of a stagger starts again with each.
- **Feet follow the ground covered** (`gait.ts`). A stride says how many metres one round of its clip goes, before scaling, and which way. What lies between two ways, the legs turn in the hips. The spine and the chest share the turn back, so that the shield stays in front. While he guards or winds up, the legs walk and the rest keeps its pose. Sneaking bends the knees and the back.
- **Hands** may hold something from another model, for all have the same bones: the goblin's shield is the knight's. It takes the colours of the look that holds it.
- **Colours.** The texture inside a file is not used. It is a palette of 8 by 4 fields, and a look gives each used field a colour at its top and its bottom. A field left out would be white, and a test fails.
- **What a figure gives away.** Only the player's own glows, gleams, glints and pales (`glow.ts`). That changes its materials and never swaps them, for the flash of a hit does. An enemy gives off nothing.
- `tests/characters.test.ts` reads the real files and holds each look to them: clips, times, gear, colours, strides, and that a blow is inside its skill's area at contact.

**A new character:** write its look, then run `make test`. For a new weapon, measure its tip in `tests/characters.test.ts`.

## Adding an asset

**A piece of our own.** Write its builder in `tools/assets/pieces/`, add it to the list in its file, and run `make assets`. Then describe it in `content/pieces/` with its boxes, and import that file in `apps/game/src/content.ts`. If nothing should bump into it, give no boxes and name it in `tests/pieces-fit.test.ts`. Run `make check`. Look at it under one low light before you commit it.

**A source.** Add its set to `tools/assets/sources.json`: home, author, version, licence (CC0 only, so far), and each file's URL, SHA-256 and length. A GitHub URL names a commit. `fetch.mjs` allows two hosts: extend the list with the reason. Then say in `build.mjs` what to make of it, and in `origins.mjs` which files come from it.

A texture also needs an entry in `TEXTURES` in `origins.mjs` and a material in `content/materials/`.

All of `assets/` stays under 20 MB.
