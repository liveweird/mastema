# After 0.1: a draft

**Direction A was chosen on 2026-12-28,** and that every run starts from nothing: the [plan of M7](milestones/m7.md) holds what is decided. C followed as version 0.3 ([plan](milestones/m8.md)), and B is version 0.4 ([plan](milestones/m9.md)). The rest is still a proposal. Every idea stays `[new]` in the [backlog](../BACKLOG.md) until then. The milestone that is chosen gets a plan of its own in `docs/milestones/`.

## Where 0.1 leaves the game

- **What is there:** three classes, four greenskins, catacombs from a seed, light and senses that matter, a save, three levels of difficulty.
- **What a run lacks:** a reason to look into a side room. A treasure is only counted, and nothing found in a dungeon changes what you can do.
- **Nothing gives health back.** So every mistake lasts to the end of the run. The bot gets out of 2 to 3 dungeons of 100 on Normal.
- **One place and four enemies.** After a few runs you have seen all of it.
- **No person has judged it yet.** The [playtest](playtests/m6.md) can overturn the order below.

## First, whatever comes after

1. **What the playtest of 0.1 finds.** If the dungeons are hopeless even on Easy, make them easier first ([the levers](milestones/m6.md#28-hardness-levers-of-a-dungeon-not-chosen-and-not-built)).
2. **The frame time in Chrome.** If High misses 16.7 ms, the drawing comes before anything that adds to the picture: "Draw pieces that repeat as one call" and "Rooms two doorways away are not drawn".

## Four directions

Sizes are of the whole direction, against a milestone such as M5.

| Direction | What the player gets | What it needs | Main risk | Size |
|---|---|---|---|---|
| **A. What you find** | Potions, treasure with a worth, other weapons: a reason to explore, and a run that differs from the last | Items as data, drops by chance of the rules, the hand, the HUD. Few new models. | Health that comes back changes how hard a dungeon is | About M5 |
| **B. Another place** | Mines or a temple, new enemies, a boss before the exit, traps | A second kind of dungeon, which the generator takes as data, but also new pieces, rooms, looks and brains | Most of it is art, and free models are few | Larger than M5 |
| **C. Fire** | Set things on fire, burning arrows, fire that spreads, enemies that fear it | Rules for what burns, and shadows and fog for more flames | The picture: 8 shadows at once is the limit now | About M5 |
| **D. Finish** | No flaws at rims and cut floors, a gamepad, brightness, a tutorial | Many small slices, each by itself | None, but no new reason to play | As much as you like |

**Not proposed for 0.2:** magic and more classes. Each class needs its own difficulty targets, and items decide what a class is, so they should come first.

## Proposed: A, then B, then C

**The user chose C as version 0.3** on 2026-12-30, before B: [its plan](milestones/m8.md).

A comes first because it answers what 0.1 lacks most, with the least new art. It also makes B worth more: a second place needs something in it to find. C is the most striking, and it gains from both: burning arrows are an item, and mines hold things that burn. D runs beside all three, a slice whenever the playtest names a flaw.

### 0.2, "What you find", in rough slices

1. **A healing potion** that you carry and drink as you use a bandage, found at set places. The smallest step, and it can be judged by playing alone.
2. **Drops.** Defeated enemies sometimes leave something, by a table in `content/` for each kind. An archer leaves the arrows that he did not shoot.
3. **Treasure with a worth,** more of it behind harder guards, so that a side room is a choice.
4. **A second weapon for each class,** found and not given: an axe or a mace for the Warrior first. One weapon in use, one carried.
5. **Elixirs and antidotes,** if potions are fun.
6. **The measure:** whole dungeons with the bot before and after, for each class.

No fight in a single room changes, so no difficulty target should have to move. The rules version goes up, so a run saved with 0.1 cannot be continued.

The deep inventory with many kinds of items comes after this, once a few items have shown what is fun.

## What only the user can decide

1. **Which direction?** Proposed: A.
2. **Does anything outlast a run?** Now death ends everything ([roadmap](roadmap.md), decision 1). Proposed: it stays so, and only the record of runs grows.
3. **How rare is health?** Proposed: one or two potions in a dungeon, so that a mistake can be mended once and not always.
4. **How big is what you carry?** Proposed for 0.2: a few slots and no bag to sort.
5. **Should whole dungeons get a target for the bot,** as single fights have? Today they are only watched. Proposed: yes, once you have said which level feels right.
