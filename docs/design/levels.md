# Levels

How hard a run is: Easy, Normal or Hard. A level is one file of `content/levels/`: factors, and what the player carries at the start. They are put on the characters as the game makes the setup of a run (`setupOf`, with `apps/game/src/level-factors.ts`). The simulation knows of no level.

**Normal** is every factor 1: the game as it was made, and the only level for which `make difficulty` has bands.

Six of the factors are on the enemies. Of the player a level changes two things, and only Easy does: [what a blow takes from him and what he carries](#what-the-player-gets). No level changes the personality of his bot, the dungeon (the same rooms with the same foes in the same places), light or the senses.

## What it changes of the enemies

An enemy is a character of the side `greenskins`. Each factor multiplies one number of it, within the bounds that the number's schema gives. A factor of 1 leaves it as it is, and a number that is 0 stays 0.

| Factor | The number | Bounds | Easy | Hard |
|---|---|---|---|---|
| `health` | `health` of the character, whole | 1 to 1,000 | 1 | 1 |
| `energy` | `energy` of the character, whole | 1 to 1,000 | 0.85 | 1.1 |
| `reaction` | `reaction` of the personality | 1 tick to 2 s | 1 | 0.8 |
| `timingError` | `timingError` of the personality | 0 to 1 | 2 | 0.75 |
| `lapses` | `lapses` of the personality | 0 to 1 | 2 | 0.7 |
| `courage` | `courage` of the personality | 0 to 1 | 0.8 | 1.15 |

Nothing else of a foe changes, for the rest is what a foe is and not how good it is: its skills, their windups and damage, its speed, its senses, and what it prefers to do.

**Health is 1 on every level.** A goblin that takes twice as many blows is duller, not harder, and health moves which blows kill. A skirmisher's 60 is one Backstab from the dark or three Cleaves: above it they no longer kill, and at 56 or less one Aimed Shot does.

**Easy leaves the reaction.** Every attack can be answered ([combat](combat.md#what-the-numbers-keep)), and two numbers stand at that limit: a skirmisher reacts after 12 ticks to the 15 of a Shield Bash, and a brute after 21 to the 24 of a Cleave. `tests/combat-invariants.test.ts` holds this for every level.

## What the player gets

| Field | What it says | Easy | Normal | Hard |
|---|---|---|---|---|
| `harmTaken` | Multiplies the `resists` (slash, pierce, blunt) of the player and of his allies, within 0 to 10 | 0.5 | 1 | 1 |
| `carries` | The items that the player carries as a run begins | two [healing potions](combat.md#potions) | nothing | nothing |

Easy was made easier so on 2026-12-28, for the user found its enemies merciless.

- **Half of every blow and arrow.** The damage goes through what he resists, not through the enemies' skills and ammunition: the goblin archer and the Hunter loose the same `arrow`, so a weaker arrow would have weakened the Hunter too.
- **What does not go through the resists is as on Normal:** what an [effect](combat.md#effects) takes, such as bleeding, poison or a fire's burn, and what a [fall](combat.md#falls) takes. A blocked blow takes the same energy.
- **The potions are the player's alone,** and his bot's where it stands in his place. Where the list is empty the setup has no key for it, so a run on Normal or Hard is made as before. `R` gives them again. A run in which somebody carries an item has the rules of items, finds or none.
- **No level gives or takes a weapon:** the [axe](combat.md#weapons) lies in the dungeons of all three.

## Choosing one

On the title, Normal unless you choose another, or with `level=easy|normal|hard` in the address. Any other name is Normal. A run keeps its level: `R`, "This dungeon again", `N`, "Begin its dungeon again" and "Again" in the list of runs begin on it.

The saved run, the record and the export say the level only where it is not Normal. So all that was stored before there were levels reads as Normal. The fingerprint of a save covers the numbers that the level made, so a change to the file of a level refuses the saved runs of that level alone.

## Measured

What the bot ([ai](ai.md#the-bot)) wins, in percent, all measured on 2027-01-01 with the rules of version 58 and the dungeons of version 18. The fights are the kinds of `make difficulty` that have a band on Normal, 2,000 of each, which is exact to about 2 points. The way out is 400 whole dungeons, exact to about 2 points where so few get out and to about 4 on Easy. On Easy the bot starts with two potions and drinks between its fights, as a person could; its ways out drink 1.0 of them a run for the Warrior, 0.4 for the Rogue and 0.3 for the Hunter.

| | Easy | Normal | Hard |
|---|---|---|---|
| Warrior, one goblin | 99.4 | 80.2 | 62.1 |
| Warrior, two goblins | 86.8 | 45.1 | 30.9 |
| Warrior, way out | 22.3 | 0.8 | 0.8 |
| Rogue, one goblin, face to face | 99.5 | 77.3 | 56.1 |
| Rogue, two goblins, opened from the dark | 96.1 | 71.5 | 60.3 |
| Rogue, way out | 9.8 | 3.0 | 1.5 |
| Hunter, one goblin, face to face | 98.6 | 74.8 | 61.8 |
| Hunter, two goblins, face to face | 74.3 | 53.3 | 42.9 |
| Hunter, way out | 12.0 | 2.3 | 2.3 |

The duel on Normal stands at the lower end of its band of 80 to 90. Since the table of 2026-12-28 nearly every fight has become harder for the bot, by up to 5.5 points. In that time a guard held up came to cost energy and the goblin came to parry more; which change did how much was not measured. The bot sets nothing alight, so **no number here says what fire is worth to a player.**

`make difficulty` watches the same for Easy and Hard with 400 fights a kind, exact to about 5 points, and 100 dungeons (`level-easy.measure.ts`, `level-hard.measure.ts`). None can fail the run.

**What potions move.** The same 400 dungeons on Normal, those who got out, in percent ([how](ai.md#the-bot)). `make difficulty` watches the last column on 100 of them only:

| | Way out | With two potions from the start | By the potions' side rooms |
|---|---|---|---|
| Warrior | 0.8 | 2.3 | 0.3 |
| Rogue | 3.0 | 3.0 | 0.0 |
| Hunter | 2.3 | 2.8 | 0.3 |

So two potions help the Warrior and the Hunter a little and the Rogue not at all, by less than these numbers are exact to. The bot falls mostly within one fight, in which it never drinks: of its two potions the Warrior drinks 0.7 in the mean, the Rogue 0.3 and the Hunter 0.1. And the way to a potion costs it far more than the potion gives, for it goes into the side room as into any fight: it finds one in about one run of seven. This says that potions make the game no easier than it was for the bot, and little of what they are worth to a person.

**What moves the bot.** The Warrior against one goblin and against two, one number changed at a time, 400 fights each, from 82 % and 48 % on Normal:

| Changed | One goblin | Two goblins |
|---|---|---|
| Reaction × 0.75 | 71 | 40 |
| Timing error × 0.5 | 71 | 35 |
| Timing error × 3 | 91 | 64 |
| Lapses × 0.2 | 78 | 45 |
| Lapses × 4 | 91 | 62 |
| Energy × 0.7 | 89 | 58 |
| Energy × 1.3 | 79 | 47 |
| Health × 0.85 | 86 | 51 |
| Health × 1.15 | 72 | 36 |
| Courage × 0.6 | 82 | 41 |
| Courage × 1.4 | 82 | 53 |

Courage does not move the duel, and two braver goblins are if anything easier for the bot. It decides when a foe falls back or flees, which shows in play: on Easy they break sooner, and on Hard later. The brute's courage comes to 1 on Hard, so it never falls back or flees there.
