# 5. Characters are KayKit models, posed from the tick

Date: 2026-12-24. Status: accepted for M1, until the user has judged the look.

## Context

Slices 3 to 9 of M1 drew the characters as capsules with a weapon and a shield. The timing of a fight has to be readable from the figures, and the picture may never disagree with the simulation. The trial asked whether free models can do that, and whether they suit a dark crypt.

## Decision

- **Models by default, shapes kept.** `figures=shapes` in the address draws the shapes.
- **KayKit Adventurers 1.0** (CC0): the knight for the Warrior, the hooded rogue for the goblin, with the knight's `Round_Shield` in its hand. The Warrior carries `Badge_Shield` instead of the `Round_Shield` of the plan, so that the two can be told apart. Source: the `addons/kaykit_character_pack_adventures` folder of KayKit's GitHub repository at commit `672074b73ba276876a19e8816ecdc5241817ab47`. `assets/LICENSES.md` has the hashes.
- **No clip plays.** Each frame sets the clip's time from the tick.
- **The engine's `AnimEvaluator` is used directly,** one for each clip and figure, all made at the start. The plan was a paused anim component. That component takes its clips out and puts them back at each change of state, which allocates in the middle of a fight, and it needs one more system in `boot.ts`. An evaluator poses the bones at once.
- **Our own colours.** The palette texture is painted from `content/looks/`. The texture inside the file is never decoded.

## What loaded

Both files load with meshopt and without a warning: 41 bones and 76 clips each. The engine builds only the clips and gear that a look names.

| Doing | Clip | Notes |
|---|---|---|
| Standing | `Idle` | by the tick alone |
| Sneaking, walking, running | `Walking_A`, `Running_B`, `Running_A` | by the distance covered |
| Sideways, at any speed | `Running_Strafe_Left`, `Running_Strafe_Right` | they go 60 degrees from ahead, not 90: the `root` turns, and the legs turn the rest in the hips |
| Backwards | the clips above, reversed | `Walking_Backwards` is `Walking_A` reversed |
| Cleave | `1H_Melee_Attack_Slice_Horizontal` | |
| Shield Bash | `Block_Attack` | |
| Overhead Smash | `1H_Melee_Attack_Chop` | |
| Goblin stab | `1H_Melee_Attack_Stab` | |
| Goblin lunge | `1H_Melee_Attack_Slice_Diagonal` | `Chop` lands 22 degrees to the side, outside the lunge's cone |
| Guard; parry window; blocked | `Block`; `Block_Attack`; `Block_Hit` | an enemy's parry window looks like its guard |
| Feint | `Dodge_Backward`, its start | |
| Short stagger; long stagger | `Hit_A`; `Hit_B` | |
| Dodge | `Dodge_Forward`, `_Backward`, `_Left`, `_Right` | the clips travel on the `root` bone and the `hips`; both are kept over the simulation's place |
| Death | `Death_A` | |

**Missing:** a sneaking clip (the knees and back are bent in code), true side steps, a goblin (the rogue is scaled to 0.58 and recoloured), and a shield in the rogue's own file.

## Measurements

In the arm64 container on an Apple M5 Max, with Chromium's software renderer and other work running. Four runs of each on the production build, in the practice room; the player walks for 60 frames.

| | Shapes | Models |
|---|---|---|
| Time to the first frame (s) | 2.2 to 3.0 | 3.6 to 4.4 |
| A frame at 320x180 (ms) | 17 to 29 | 29 to 35 |
| A frame at 1280x720 (ms) | 106 to 129 | 120 to 223 |
| Extra download | none | 5.95 MB of models, 26 KB of decoder |

These say what the tests pay. In Chrome on the Mac's own graphics card a duel with models ran at 8.3 ms a frame. That is 120 frames a second, so it may be the screen's rate and not the cost.

## Verdict on the look

Better than the shapes, and good enough for the playtest. From the game's camera the knight reads as a man in worn dark steel, and each phase of his attacks can be told apart. A head at 0.6 of its size takes away most of the toy. What stays wrong:

- The bodies are still stocky, with short legs and large hands. Close up they are figurines, not people.
- The goblin reads as a small hooded cutthroat. Its face hides under the hood, and its green shows only where light falls on it.
- With the light behind it, the goblin is nearly black, as the shape was. Its knife arm is then harder to read than the bright knife of the shape, and the marking on the floor carries the warning.

If the user finds this too cute, the next step is another set of models. Colours will not mend the proportions.

## Consequences

- Each file carried all 76 clips until 2026-12-28. `make assets` now keeps those that the looks name, 24 to 27 of them, and the three files went from 9.2 to 3.7 MB. Each still has a small texture that nobody uses.
- A new skill needs a clip and its four times in the look of whoever has it. A test says so.

## Slice 9 of M2: the same models, built anew

The proportions are mended after all, by data: the same two files and the same 76 clips.

- A look scales, stretches and leans single bones, leaves parts of the file out, and hangs simple shapes on the bones. The goblin has a skull, ears, a nose and a jagged blade of its own, and no hood.
- The Warrior has longer arms and legs and a smaller head. His fast run is `Running_B`, as his walk is: with longer legs, `Running_A` covers over 7 m in a round.
- The files gained a second set of texture coordinates in `make assets`, for the dirt. The palette still gives the colours.
- The shadows of the characters cost no more than the measurements scatter: 6.2 ms a frame with them and 6.1 ms without in the catacomb, 2.8 ms either way in the practice room (Chrome, 2560x1440, no frame limit, six runs of 3 s each, other work on the machine). In the catacomb only the Warrior cast one.
- Feet: at a walk and a run the standing foot keeps its place on the floor to within a tenth of the way covered. Sneaking slides by about a third, for the knees bend and the strides do not grow shorter with it.
- What stays wrong: the hands and trunks are still broad, and the faces are plain up close. The walk is a slow run, for one round of the walking clips covers about 1.2 m, and at 3 m/s the legs would whirl.

## Slice 4 of M3: two orcs and an archer

One new file of the same pack at the same commit, `Barbarian.glb` (CC0), and data. `assets/` went from 12.5 to 15.6 MB of 20.

| Who | From | What the look changes |
|---|---|---|
| Orc warrior | barbarian | No head, hat or cape of the file: a low skull, jaw, tusks, brow and a crest of our own. Long heavy arms, iron caps on the shoulders, a tall slab of a shield and a hooked chopper. |
| Orc brute | barbarian | The same head, wider. A hunched back under a pelt with spikes of bone, one great pauldron, a skull on a strap and a double axe. Greyer than the warrior. |
| Goblin archer | hooded rogue | The goblin's build and face under a cowl, the rogue's cape, a bow in the left hand, a quiver with red fletching, no shield. |

- **Told apart by outline:** big ears and a round shield; a hood and a bow; a tall broad figure with a slab of a shield; a hunched mass with horns; a helmet and a red mantle.
- **Green barbarian?** No: with the head of the file gone and the arms stretched, neither orc reads as one. That is our judgement, and the user's is still owed.
- **What stays wrong.** The trunks and legs are still those of a stocky figurine. In the catacomb, whose grade takes most colour, the three greens and browns are alike, so the outline does the work. The brute's axe is dark iron held low, and its head dips into the floor at the end of a Slam (0.5 m) and in a Backhand (0.2 m), and by 0.13 m when it stands. The shield of the orc warrior shows nearly edge-on from some facings. The bow is drawn with no string pulled and no arrow: `2H_Ranged_Shoot` is made for a crossbow, so the draw is hard to read. An arrow in flight comes with slice 12.
- **Legs take length, never scale.** A scaled leg holds the feet of a fallen body off the floor.
