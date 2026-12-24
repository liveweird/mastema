# 6. What the dungeon is built from

Date: 2026-12-24. Status: **accepted** by the user the same day. This settles the style of the stone; the look as a whole is still to be judged with the [sheet of M2](../playtests/m2.md).

## Context

The game wants a dark, realistic, grim catacomb under a cathedral. The style is the largest risk of [M2](../milestones/m2.md), so both ways to build a room stand side by side in one: `content/rooms/bay.json`, with the camera, the fog and the kind of torch the same for both.

| | Our own pieces | KayKit |
|---|---|---|
| What | Walls, niche, pier, slabs, sarcophagus, brazier and rubble, built by scripts in `tools/assets/pieces/` | Wall, floor tile and decorated pillar of Dungeon Remastered 1.0 |
| Surface | Stone from photographs, with a normal map | One flat colour for each part, from a grim atlas that we made of KayKit's |
| Models in the bay | 687 KB | 68 KB |
| Textures in the bay | 3,818 KB, of which 3,030 KB are normal maps | 10 KB |

## Decision

**Build the room from our own pieces. Keep KayKit for small props whose outline matters more than their surface**, such as candles and rubble.

- **Torchlight needs a surface.** On our wall the light rakes across the stones and every joint holds a shadow. KayKit's wall is a flat face that takes a smooth gradient, with a few blocks stuck on.
- **Ours reads as old masonry.** KayKit's reads as a toy, and darker colours do not change that: the big bevels and thick shapes do it.
- **The sizes fit.** Our pieces are made for a man of 1.8 m. KayKit's are not: its large barrel is 2 m tall. A prop needs a scale first, which `content/pieces/` cannot say yet.
- **The cost is small.** See the figures below.

What speaks against it:

- Every new shape of ours is a script to write. KayKit has hundreds of props ready.
- In torchlight our stone is nearly one brown. Colour must come from cloth, bone, moss and other lights.
- Close up, the normal map of `blocks` looks a little noisy. `normal` in `content/materials/blocks.json` tones it down.
- Props with flat colours will stand out beside our stone. Keep them small and few, or give them our materials.

The flames are the same on both sides.

If KayKit is ever chosen after all, the loader, the shadows and the materials stay as they are. The rooms change, and `content/pieces/` needs a scale, for the walls and props are too large for a man of 1.8 m.

## Sources

All that comes from others is CC0. Our own pieces are MIT, as the rest of our work. `assets/LICENSES.md` lists every file with its hash.

| Source | Author | Used for |
|---|---|---|
| Poly Haven `medieval_blocks_03` | Rob Tuytel | `blocks`: walls, piers, sarcophagi |
| Poly Haven `castle_brick_01` | Rob Tuytel | `brick`: the arch of the niche |
| Poly Haven `monastery_stone_floor` | Amal Kumar | `flags`: the floor |
| KayKit Dungeon Remastered 1.0 | Kay Lousberg | The props and their atlas |

## Measurements

On 2026-12-24, on an Apple M5 Max in Chrome, with other work running.

**Sizes.** All our pieces are 1,160 KB, their three sets of textures 3,818 KB, all KayKit props 160 KB. `assets/` is 11 MB with the characters, of the 20 MB allowed. The decoder of the models adds 26 KB, fetched only by a room that has models.

**Load time**, from opening the page to the first frame, production build served from the same machine, five fresh starts of the browser each:

| Room | Milliseconds |
|---|---|
| `bay`, with both styles | 393 to 580 |
| `torch-room`, without models | 318 to 508 |

A real network was not measured. At 20 Mbit/s the 4.5 MB of our half take about 1.8 s by calculation, KayKit's 0.1 s.

**Frame time** at 2560x1440. On a 120 Hz screen the overlay shows 8.3 ms for `bay` and for `duel`: both keep up. With the limit off, it shows 3.6 to 4.0 ms for `bay` and 2.5 to 2.8 ms for `duel`. The two halves were not measured apart.

## Consequences

- `catacomb` was tuned on this picture: more exposure, less saturation, no added contrast. Contrast crushed the dark, which hid light that counts, and turned the edge of the light red ([dark and light](../design/look.md#dark-and-light)).
- The boxes cast the shadows, not the models ([the look](../design/look.md)). So KayKit's shield throws the shadow of its pillar's box.
