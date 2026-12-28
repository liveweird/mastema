# Brief for whoever makes models and textures

For a person or an agent that makes graphics for Mastema outside this repository. It says what to deliver. How the game uses it is in [look.md](look.md). What we do with a character that arrives is there too, under [A model that somebody hands in](look.md#a-model-that-somebody-hands-in).

## The look

Dark fantasy in a crypt, lit by fire alone. Stylised and a little simplified, not photorealistic, and not cute. Everything original: no copies of the characters, symbols or names of other games.

- **The camera** looks down at a slant, from far off. On a screen of 1080 lines a figure is only about 120 lines high. The silhouette and the colours of head, shoulders and weapon do the work, and fine detail is lost.
- **Figures** have pale and cold, or green, upper surfaces and are darker below, so that they stand out from the brown floor.
- **Metal** is mostly rough. There is nothing in the room for it to mirror.

## The files

| What | How |
| --- | --- |
| Model | glTF 2.0 binary, `.glb`. Metres, y up. Triangles, with normals and UVs |
| Compression | None. The repository's own build compresses with meshopt |
| Place | Stands on y = 0, centred on x and z, its front towards +z |
| Materials | Metallic-roughness. Opaque: no glass and no blending. Hair and cloth with cut-out edges only. One material for a model where that can be: each is one more draw call in each of the camera's two passes |
| Textures | Colour, normal (OpenGL: green is up) and one with occlusion in red, roughness in green, metal in blue. 1024 × 1024, PNG or WebP. One set for each model |
| Light in textures | None: no baked shadows and no highlights |
| Fire | None in the model. The game draws flames and lights itself |

## Characters

The best thing is a new body on the skeleton we have. The animations we use then work at once. **Deliver the body with all 76 animations of the source in its file, under their names:** the easiest way is to open the source's file and put the new meshes in the place of its own. Our build keeps those that the game shows and drops the rest. New animations are welcome too, but no joint may change its size in them.

- **Skeleton:** the one of KayKit Adventurers 1.0 (CC0), as in `assets/characters/knight.glb`: 41 joints. Keep their names, their order and their rest pose. The source is pinned in `tools/assets/sources.json`. The files under `assets/` are compressed, so start from the source, which has all its animations as well.
- **Skinning:** at most 4 joints for a point.
- **Weapons, shields, hoods and capes** are meshes of their own, so that the game can leave them out. A weapon hangs on `handslot.r`, a shield or a bow on `handslot.l`.
- **At most 10,000 triangles** with everything it carries.

| Who | Height | Width of the body | What it is |
| --- | --- | --- | --- |
| Goblin skirmisher | 1.2 m | 0.6 m | Bent, long arms, short legs, big ears and nose. A short blade, sometimes a small shield |
| Goblin archer | 1.2 m | 0.6 m | The same people, leaner, a hood, a short bow and a quiver |
| Orc warrior | 1.9 m | 0.9 m | Broad and scarred, pieces of armour, one-handed axe and shield |
| Orc brute | 2.1 m | 1.1 m | Huge shoulders, small head, a two-handed weapon |
| Warrior | 1.8 m | 0.8 m | The player: worn plate, a closed helmet, sword and shield |
| Rogue | 1.8 m | 0.8 m | The player: slim, dark leather and cloth, a hood and a short cape, a dagger in each hand |
| Hunter | 1.8 m | 0.8 m | The player: leather, bare head, a pale capelet with its hood down. A bow in the left hand, a quiver, a crossbow for the back and a knife for the hip |

The heights are fixed, for the rules of the fight go by them.

**Every part needs a material with all three textures,** or our build refuses the file, as it does one that blends. The game adds no dirt and no wear, so they belong in the textures. It adds its light and a faint glow in the dark, and may make a weapon or a shield a little brighter or darker as a whole.

## Things for the rooms

- **At most 5,000 triangles** for each thing.
- **Wanted first:** a better reliquary than the one that `make assets` builds, about 0.8 m long with its step, which is the treasure of the side rooms. Then coffins, urns, statues of saints, candle stands, chains, broken furniture, cobwebs, and skulls and bones in heaps.
- **Say its size.** What is solid gets boxes, written by hand in `content/pieces/`. So upright, simple outlines are easier than leaning ones.
- **A brazier or a torch** stands without its flame. Say where the flame belongs.

## Textures of stone, wood and iron

Seamless on all sides, 1024 × 1024, in the three pictures named above. Say how many metres one copy spans; 2 m is usual here. Wanted: crypt flagstones, worn blocks, damp and mossy stone, old oak, rusted iron.

## What comes with each

A folder with a name in small letters and hyphens, such as `goblin-skirmisher`, and in it:

- the `.glb`, or the three pictures;
- `preview.png`: from the front, and from above at a slant, by warm light on a dark ground;
- `about.md`: the author or the tool, the date, the size in metres, the number of triangles and the licence;
- the source file or the script that made it, if there is one.

**The licence** must be CC0, or it is our own work given under the repository's MIT licence. This repository is public. Whatever a generator makes must be free to share and to change by its terms: name the generator and link the terms.

**The room for files is small.** Everything the game loads stays under 20 MB, and 11 MB are used. A character of 10,000 triangles with its three textures takes about 2 MB.

**Begin with one,** the goblin skirmisher, and show it in the game before the rest is made. The game can draw a file in its own textures, but so far only a stand-in has been tried.
