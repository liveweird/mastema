# Mastema backlog

Updated 2026-12-31. This file holds every idea for the game that is not built yet. Finished items are removed; git history keeps them.

**Status tags.** Every top-level item under a `##` section opens with one tag:
- `[next]`: what comes next;
- `[todo]`: confirmed, to do;
- `[new]`: proposed, not yet confirmed. Agents add items only as `[new]`, and only the user promotes them;
- `[parked]`: deliberately set aside until a trigger;
- `[blocked]`: waiting on someone or something else.

Sections marked "0.1" hold what the first playable version left open. "Later" sections come after it. [A draft](docs/after-0.1.md) proposes an order.

## The next session

In the order that is proposed. The steps are those of [M8](docs/milestones/m8.md#6-steps).

- [new] **Finish the shorter stagger and the guard that costs energy.** Built on the branch `feat/parry-and-guard`, and the user approved both. An enemy's parry staggers for 0.9 s, and a held guard costs 5 energy a second. The orc warrior is tuned to it. Open: the goblin. It beats one who only Cleaves in 19 of 40 fights, where `tests/goblin-duel.test.ts` asks for 24, and the Rogue caught by one wins 84.5 %, where his band is 70 to 80 %. Its counter after a parry probably comes too late now, as the orc's did, so tune that first and not the Rogue. Then record the kept fights again with `DUEL=changed`, which the user allowed, review, measure and merge.
- [new] **Finish fire step 4: creatures burn.** Built on the branch `feat/creatures-burn`, and checked only in part. Left: look at its pictures, put it on master with the next `RULES_VERSION`, record the kept fights again, run every check (the whole of the unit tests, the cost and `e2e/built.spec.ts` have not run), review it, measure the difficulty, merge.
- [new] **Fire step 5: fire in dungeons.** Templates say where a barrel or a crate may stand, the generator draws which, and "How to play" names setting alight.
- [new] **Release `v0.3.0-alpha.1`** after step 5. Its notes also name the shorter stagger after an enemy's parry and the guard that costs energy.
- [new] **Fire steps 6 to 12,** from goblins that fear fire to the release candidate.
- [new] **The user's part:** the playtest sheet of [0.2](docs/playtests/m7.md), on which `v0.2.0` waits, and frame times on a real graphics card ([ADR 0007](docs/adr/0007-the-picture-budget.md)).

## Combat (0.1)

- [new] **Aiming at a place on another floor.** The aim lies on the plane at the player's feet, so a place on another floor is missed by 0.67 m along x and 0.88 m along z for each metre of height. A cursor on a [flame](docs/design/combat.md#quenching) or on an enemy's [figure](docs/design/combat.md#the-mark) takes its place; a place with nothing on it, such as where an Overhead Smash should land, does not.
- [new] **Two enemies one above the other.** When both stand at the same place seen from above, as at a ledge, and the archer has a clear line to both, a shot is meant for the lower one, even with the cursor on the upper. The aim is a point of the floor and says nothing of height.
- [new] **Markings that follow treads and rims.** They lie level: on a stair they cut into it, and at a rim they hang over it.
- [new] **A picture of a fall.** It shows the pose of a stagger. The galleries and the pits make falls common.
- [new] **The sight cone lies over rims.**
- [new] **A blow from behind that counts, for every class.** Only the Rogue's Backstab and the Hunter's Quick Shot and Aimed Shot can land unheard. Any other attack is heard from its windup, and the foe has turned before the blow lands.
- [new] **A fight that neither side ends.** With 1 health left, the bot's Hunter and an archer on a stair kept each other going for five minutes, the archer after an arrow and the Hunter in and out of its sight (`?class=hunter&dungeon=142`).
- [new] **A blow that gives an arm wound.** The wound is in `content/effects/` and no skill gives it.
- [new] **An enemy that has to catch its breath.** Now a tired one still strikes into every opening, and is without the energy for a blow only 2 to 11 % of a fight. A real pause would move the bands.

## Classes (0.1)

- [new] **Maces for the Warrior,** beside his sword and his axe.
- [new] **Weapons for the Rogue and the Hunter.** They find none ([M7 4f](docs/milestones/m7.md#4f-step-9-the-warriors-axe-l)).
- [new] **The weapon that is not in the hand, on the body.** Now it is not drawn.
- [new] **A sound and clips of the axe's own.** It sounds as a find does and moves with borrowed clips.

## Light and atmosphere (0.1)

- [new] **Enemies that carry torches.**
- [new] **Shadows of the still world for lights beyond the 8** that may cast at once. A fire that stands could also keep its shadow until something in its reach moves ([slice 21](docs/milestones/m4-near.md), 21e).

## Senses (0.1)

Senses matter a great deal in this game and apply to the player and to enemies alike.

- [new] **A shout that tells where the foe is,** not only where the caller stands.

## World and enemies (0.1)

- [new] **A post that states which way its guard faces** (template schema and tool). Now a guard faces its room's lit fire, or else a door.
- [new] **Groups drawn from a pool by depth,** instead of one group for each hall.
- [new] **One that fights, or has a bow, trembles in a narrow passage:** where both ways round are shut it turns to the other on every tick. Those who wait behind a friend with a blade are cured. An archer held to the same rule found its line of fire half as often. To let it stand instead, as before an edge, makes the goblin weaker: it then beats one who only Cleaves in 19 of 40 fights, where `tests/goblin-duel.test.ts` asks for 24.
- [new] **Brains without a bow look less far behind them than they walk.** Their walk turns off 0.9 to 1.2 m before a wall and they count as cornered at 0.6 m. No fight is known in which it holds one up. To look as far moves the orc brute's rate and a test of the duel.
- [new] **A blow all round heeds only the chosen foe.** Only the line to him is asked: the blow is refused when he is screened, though it would hit two others, and `caughtBy` counts bodies behind things. It touches only one with several foes, today the bot.

## Look and feel (0.1)

- [new] **Loose and breakable things,** and bodies that fall like bodies. The physics engine now answers only whether a line is clear.
- [new] **Dim the room outside the sight cone** at all times, not only with a head wound.
- [new] **A living enemy on a cut floor stands in the air.** He stays drawn, for the player has to see a danger that his character sees ([ADR 0012](docs/adr/0012-the-cut.md)).
- [new] **Show from across a room where a door is** in a wall that faded: until he stands within reach nothing of it can be seen.
- [new] **A reliquary is not solid either,** so one can stand inside it.
- [new] **Rock beyond the outer walls of a dungeon,** so that past a rim there is no black.

## Engineering

- [new] **Lint with TypeScript 7** once its checker supports typed lint rules. Until then lint parses with TypeScript 6 (ADR 0002).
- [new] **Mutation testing in the nightly job.** It changes the rules a little and sees whether a test notices. Stryker 10.2.0 would work with our Vitest.
- [new] **The difficulty measure on pull requests** that change `content/` or `packages/sim`. Now it runs at night and by hand.
- [new] **KayKit 2.0** with its separate animation pack: more clips to choose from, perhaps a parry.
- [new] **Snapshots of the simulation,** so that a long run continues at once and not after up to 10 s.
- [new] **Runs in one page,** with no loading between the title and a dungeon.
- [new] **KTX2 textures,** which take less memory on the graphics card.
- [new] **One material a piece.** A piece is two or three draws in each of the camera's passes.
- [new] **No depth pass before the picture.** Occlusion with 4 samples needs it, and it draws every solid thing a second time.
- [new] **Two loads of a dungeon draw alike.** Things are drawn in the order of the ids of their materials, which go by which file came first. Where two pieces lie in one plane, 3 pixels then differ.
- [new] **The bench walks any dungeon** along its main path.

## Later: fire and light

- [new] **Setting things on fire.** The player, and perhaps enemies, can ignite objects and creatures.
- [new] **Immolating arrows.** Special ammunition that sets its target on fire. Needs "Setting things on fire".
- [new] **Fire that spreads by creatures.** Fire moves to and from creatures that burn. Between things it spreads already ([light](docs/design/light.md#things-that-burn)).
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
- [todo] **Spider webs.** Missing still: webs **for the gloom alone,** between pillars. Those across ways, over things, in corners and against piers hang already.
- [new] **Spiders, an enemy that goes with the webs.** An unbroken web across a way says that nobody has gone there for long, or that what lives behind it needs no door. Open: how they fight, and whether they feel it when a web is cut.
- [new] **Doors that can be destroyed.**
- [new] **A bridge:** a passage that leads over another.
- [new] **A second kind of dungeon** from the same generator as the catacombs.
- [new] **More enemy types.**
- [new] **Enemies that are afraid of fire, or even of light.** They avoid it. Near it they are slower, less accurate and of poorer morale, and a new source of light may even make them flee. Only some kinds: goblins now try to put out your torch, and orcs walk towards it.
- [new] **Bosses.**
- [new] **Traps.**
- [new] **A minimap.**
- [new] **A tutorial** that is played, beside "How to play".

## Later: progression

- [new] **Character progression.** Now a character ends a run as it began. To decide first: does it grow within one run, or does something outlast death?

## Later: around the game

- [new] **A gamepad.**
- [new] **Brightness** as a setting, once the user has approved the look.
- [new] **Other languages.**

## Later: sound

- [new] **Music.** The user may prepare some later. No priority for now.

## Later: items

- [new] **Deep, complex inventory system.** Many item types, including weapons.
- [new] **Loot mechanics.** What else drops, from whom and how often: today only healing potions and elixirs do ([drops](docs/design/combat.md#drops)). Expect a lot of tweaking.
- [new] **Consumables.** Antidotes.
- [new] **Food system.**
- [new] **Debuffs from what you find,** such as a bad draught. No enemy strengthens itself or another.
- [new] **Varied loot and treasure.** Every treasure looks the same, and its worth goes by its guard alone: treasure of more kinds is open.
