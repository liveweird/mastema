# Mastema backlog

Updated 2026-12-27. This file holds every idea for the game that is not built yet. Finished items are removed; git history keeps them.

**Status tags.** Every top-level item under a `##` section opens with one tag:
- `[next]`: what comes next;
- `[todo]`: confirmed, to do;
- `[new]`: proposed, not yet confirmed. Agents add items only as `[new]`, and only the user promotes them;
- `[parked]`: deliberately set aside until a trigger;
- `[blocked]`: waiting on someone or something else.

Sections marked "0.1" belong to the first playable version. "Later" sections come after it.

## Combat (0.1)

- [new] **Cautious, tactical combat.** One enemy is a challenge and each additional one is a deadly threat. Bravado ends badly, as in Dark Souls.
- [new] **Dodge, parry, block and feint.** Movement and timing decide fights. Enemies feint too.
- [new] **Wildstar-style skills.** Some hit the current target automatically, others a ground area: cone, circle around the character, line.
- [new] **Skill timing.** Immediate, channelled (breaks on movement or interrupt) and delayed.
- [new] **Damage types.** Direct, critical and damage over time.
- [new] **Buffs and debuffs.**
- [new] **Wounds with consequences.** They slow you down, impair vision, poison you and so on.
- [new] **Two resources: health and energy.**
- [new] **Realistic ammunition.** Arrows and bolts are counted and run out. Some can be recovered, some break, and enemy archers run out too.
- [new] **Aiming at a place on another floor.** The aim lies on the plane at the player's feet, so a place on another floor is missed by 0.67 m along x and 0.88 m along z for each metre of height. A cursor on a [flame](docs/design/combat.md#quenching) or on an enemy's [figure](docs/design/combat.md#the-mark) takes its place; a place with nothing on it, such as where an Overhead Smash should land, does not.
- [new] **Two enemies one above the other.** When both stand at the same place seen from above, as at a ledge, and the archer has a clear line to both, a shot is meant for the lower one, even with the cursor on the upper. The aim is a point of the floor and says nothing of height.
- [new] **Markings that follow treads and rims.** They lie level: on a stair they cut into it, and at a rim they hang over it.
- [new] **A picture of a fall.** It shows the pose of a stagger. The galleries and the pits make falls common.
- [new] **The sight cone lies over rims.**

- [new] **A blow from behind that counts, for every class.** Only the Rogue's Backstab does now: any other attack is heard from its windup, and the foe has turned before the blow lands.
- [new] **A fight that neither side ends.** With 1 health left, the bot's Hunter and an archer on a stair kept each other going for five minutes, the archer after an arrow and the Hunter in and out of its sight (`?class=hunter&dungeon=142`).

## Classes (0.1)

- [new] **Warrior.** Swords, axes and maces; direct face-to-face combat; its own skill set.
- [new] **Rogue.** Daggers, sneaking and attacks from behind; its own skill set.
- [new] **Hunter.** Bows and crossbows; distance combat; its own skill set.

## Light and atmosphere (0.1)

- [new] **Light matters.** Without light the player sees very little. The mood is dark and hopeless.
- [new] **Player's torch**, if equipped.
- [new] **Torches and braziers in the dungeon.**
- [new] **Things already on fire** as light sources, where a level has any.
- [new] **Occasional small shafts** that let in some light.
- [new] **Glowing dungeon elements**, such as fungus.
- [new] **Magical runes and inscriptions** that give off light.
- [new] **Enemies that carry torches.**
- [new] **Shadows of the still world for lights beyond the 8** that may cast at once. A fire that stands could also keep its shadow until something in its reach moves ([slice 21](docs/milestones/m4-near.md), 21e).

## Senses (0.1)

Senses matter a great deal in this game and apply to the player and to enemies alike.

- [new] **Range of sight.** What a character can see, limited by terrain, obstacles and the direction the character faces.
- [new] **Range of hearing.** How far a character can hear, limited by terrain and obstacles.
- [new] **No reaction without noticing.** Enemies do not react to a character they neither see nor hear.
- [new] **Different senses per enemy type.** Each has its own sight and hearing.
- [new] **Signs that you were noticed.** A guard starts as it notices you, and a threat mark over each enemy that you see tells whether it is unaware, suspicious or hunting you ([M6](docs/milestones/m6.md)).
- [new] **A shout that tells where the foe is,** not only where the caller stands.

## World and enemies (0.1)

- [new] **Difficulty levels,** from several numbers of the enemies such as health, stamina, reflexes and morale ([M6](docs/milestones/m6.md)).
- [new] **Random dungeons.** Generated underground levels where you search for treasure and glory.
- [new] **Death ends the run.** The player then restarts the same dungeon or enters a new one.
- [new] **Cathedral catacombs**, the first location.
- [new] **Levels with real height.** Full 3D spaces that use all three dimensions.
- [new] **Greenskins: goblins and orcs**, the first enemies.
- [new] **A sculpted orc,** if the reshaped Barbarian of M3 reads as a green barbarian.
- [new] **A post that states which way its guard faces** (template schema and tool). Now a guard faces its room's lit fire, or else a door.
- [new] **A guard that turns back to its facing at its post,** after it has been away.
- [new] **Groups drawn from a pool by depth,** instead of one group for each hall.
- [new] **A cornered archer with a friend in the line does nothing:** it neither shoots nor uses its knife until the friend is gone.
- [new] **Brains without a bow look less far behind them than they walk.** Their walk turns off 0.9 to 1.2 m before a wall and they count as cornered at 0.6 m. No fight is known in which it holds one up. To look as far moves the orc brute's rate and a test of the duel.
- [new] **A goblin that stands and does nothing in the nave.** It starts at (13.5, 6), the Warrior stands at (7, 9.5), and it stays at (13.29, 6.11) for the whole minute without a swing: 1 fight of 21,717 in a sweep every half metre.
- [new] **A blow all round heeds only the chosen foe.** Only the line to him is asked: the blow is refused when he is screened, though it would hit two others, and `caughtBy` counts bodies behind things. It touches only one with several foes, today the bot.

## Look and feel (0.1)

- [new] **Slightly isometric camera**, as in Diablo and Diablo 2.
- [new] **Distinct, slightly simplified art style.** Attractive rather than photorealistic; enemies and surroundings are easy to tell apart.
- [new] **Very good physics** and a realistic feel.
- [new] **Dim the room outside the sight cone** at all times, not only with a head wound.
- [new] **A sculpted goblin,** if the one reshaped from the free model is not good enough.
- [new] **What stands or lies on a cut floor** (an enemy, an arrow, a dropped torch) **is drawn in the air.**
- [new] **Show from across a room where a door is** in a wall that faded: until he stands within reach nothing of it can be seen.
- [new] **An exit that says more that it is one.** Its grate reads as bars before a stair down, half hidden by the wall beside it.
- [new] **A torch that lies on a reliquary vanishes inside it** until the treasure is taken: its light is there and its flame is not. A reliquary is not solid either, so one can stand inside it.
- [new] **Lit edges hang in the dark beside a cut upper room.** From under an upper hall that is cut, the room beyond it stays, for it hides nothing (`?dungeon=40`, at the start). Perhaps cut what a cut area opens into as well.
- [new] **Rooms two doorways away are not drawn.** It saves 20 to 31 % of what the camera draws in the halls of a dungeon, and such a room is then black until he steps through a doorway ([slice 21](docs/milestones/m4-near.md), decision 1). It could go with the lit edges above.
- [new] **Rock beyond the outer walls of a dungeon,** so that past a rim there is no black.
- [new] **Fungus and runes in dungeons.** A light without a shadow shines through a floor, so a room needs a rule for one under and over a floor before it takes such a light.

## Engineering

- [new] **Lint with TypeScript 7** once its checker supports typed lint rules. Until then lint parses with TypeScript 6 (ADR 0002).
- [new] **Cache npm and the image in CI.** Each run downloads both again.
- [new] **Mutation testing in the nightly job.** It changes the rules a little and sees whether a test notices. Stryker 10.2.0 would work with our Vitest.
- [new] **The difficulty measure on pull requests** that change `content/` or `packages/sim`. Now it runs at night and by hand.
- [new] **KayKit 2.0** with its separate animation pack: more clips to choose from, perhaps a parry.
- [new] **A browser test that fails on a busy machine.** `e2e/torch.spec.ts`, "names what F would do while the game runs", gives the game 5 s of the clock to pick up the torch, and fails about once in five there.
- [new] **Trim the character models.** Each file carries 76 clips and the game uses about a dozen.
- [new] **One far route a tick.** A route across a dungeon costs 4 to 6 ms, and two can fall on one tick.
- [new] **A cheaper hash of a run.** It grows with the square of the characters, and the game takes it once a second.
- [new] **KTX2 textures,** which take less memory on the graphics card.
- [new] **Draw pieces that repeat as one call.** 52 to 93 kinds of part make the 147 to 497 draws of a camera pass in a dungeon, floors over half. Each thing fades by itself, so its share has to go with each instance.
- [new] **One material a piece.** A piece is two or three draws in each of the camera's passes.
- [new] **No depth pass before the picture.** Occlusion with 4 samples needs it, and it draws every solid thing a second time.
- [new] **Two loads of a dungeon draw alike.** Things are drawn in the order of the ids of their materials, which go by which file came first. Where two pieces lie in one plane, 3 pixels then differ.
- [new] **The bench walks any dungeon** along its main path.

## Later: fire and light

- [new] **Setting things on fire.** The player, and perhaps enemies, can ignite objects and creatures.
- [new] **Immolating arrows.** Special ammunition that sets its target on fire. Needs "Setting things on fire".
- [new] **Realistic fire spread.** Fire moves between flammable objects and creatures. Needs "Setting things on fire".
- [new] **A more dramatic fade of light.** A brighter pool near the flame and deeper gloom further out. It must change in the rules and in the picture together.
- [new] **More light sources.** Lanterns, more kinds of torches, magical light orbs and others.

## Later: combat

- [new] **Magic, druidic powers, witchery and holy power.**
- [new] **Secondary resources**, such as mana.
- [new] **Weapon-specific skills.**
- [new] **Skill combos.**
- [new] **Landing on an enemy** as a blow, from a ledge or a gallery.
- [new] **Stepping off a low ledge** by walking. In M4 every edge stops a walk.
- [new] **More classes.**
- [new] **A bow held drawn,** at the cost of energy, let go when the shot is right (M5, decision 3).
- [new] **Caltrops** for the Hunter (M5, decision 5).
- [new] **A push** that moves an enemy, over an edge too (M5, decision 5).
- [new] **Arrows from a fallen archer's quiver.**
- [new] **An arrow on the string** while a bow is drawn: neither the Hunter's bow nor the goblin archer's shows one.

## Later: world and enemies

- [new] **More underground locations.** Mines, dungeons, underground temples of dark forces, with their own architecture.
- [new] **Shallow water.** Small springs and pools that can be crossed but slow the character down.
- [new] **Deep water.** Too deep to go through, so it blocks the way and has to be walked around.
- [new] **Locks and keys** of different kinds, for the doors that M4 brings.
- [new] **Doors that can be destroyed.**
- [new] **A bridge:** a passage that leads over another.
- [new] **A second kind of dungeon** from the same generator as the catacombs.
- [new] **More enemy types.**
- [new] **Enemies that are afraid of fire, or even of light.** They avoid it. Near it they are slower, less accurate and of poorer morale, and a new source of light may even make them flee. Only some kinds: goblins now try to put out your torch, and orcs walk towards it.
- [new] **Bosses.**
- [new] **Traps.**
- [new] **A minimap.**

## Later: sound

- [new] **Music.** The user may prepare some later. No priority for now.

## Later: items

- [new] **Deep, complex inventory system.** Many item types, including weapons.
- [new] **Loot mechanics.** What drops, from whom and how often. Expect a lot of tweaking.
- [new] **Consumables.** Potions, elixirs and antidotes.
- [new] **Healing potions as drops.** Defeated enemies sometimes leave one. Until then nothing gives health back: there is no resting at a brazier and no slow healing out of a fight.
- [new] **Food system.**
- [new] **Varied loot and treasure.**
