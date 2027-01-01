# 13. What is found and carried

Date: 2026-12-28. Status: **accepted** with [the plan of M7](../milestones/m7.md). The healing potion, the elixirs, the finds on the floor and the drops are built, and of [weapons](#weapons) the rules and the axe, in the practice room and in the dungeons.

## Context

A side room is to be worth its danger. What it holds is carried and used up, the healing potion first. Every run starts from nothing (but on Easy with two potions, [levels](../design/levels.md#what-the-player-gets)), and there is no bag. The keys ask for six skills, each class has six, and every kept fight and banded fight is to run as before.

## Options

1. **A skill,** as the bandage is, with a new key in `skill.schema.json`. No key is free for a seventh. A brain takes the first skill on itself that treats nothing for its buff, so the bots of two classes would begin to use it. And a new key of a skill moves every kept hash.
2. **An item,** with a kind of content, a key and a count of its own.

## Decision

Option 2.

- **Data:** a file in `content/items/` for each, with its own schema: its slot (`potion`, `elixir` or `weapon`), what one can carry of that slot, and either what drinking takes and gives, health, an effect or both, or the skills that a [weapon](#weapons) swaps. Only a run that has finds, or in which somebody carries an item, gets them, as `rules.items`: another keeps its setup, and so its hash. No item has the id of a skill.
- **One command:** `use` with the id of the item. A saved run packs a skill as text from a table, so its format stays.
- **Drinking is work of the free hand,** as leaving is, with the rules of [combat](../design/combat.md#potions).
- **What is carried is a part of the run of its own** (`sim.finds`, `finds.ts`), as a list of item ids for each character, with who took each find, `null` in a run without items or finds, which hashes nothing of it. It is on no fighter and in no character's supplies, for the hash walks both. A run without them has neither their rules nor a key for them in its setup, so it is as before, but for the rules version.
- **A find is not treasure:** a list of the room of its own, `finds`, on a mark of its own, `find`, so that no treasure moves and the end screen counts none. The rules of taking one are in [combat](../design/combat.md#finds).
- **A drop is a find that somebody holds** (`heldBy`), not a thing that comes into the run as he dies, which would have a place of its own in the hash for the same sight. Where it lies is worked out from the body of its holder and the world, by the rule of [combat](../design/combat.md#drops): beside what is drawn of the body and not under it, in the simulation, so that the hand and the picture agree.
- **What one carries at the start** (`carries` of a spawn) is given by the [level](../design/levels.md#what-the-player-gets), and by tests. Only Easy gives anything: on Normal and Hard the game leaves it out.
- **No brain drinks,** and no file of a brain changes.

## Oil

The [flask of oil](../design/combat.md#oil) is a third kind of item, by the plan of [M8](../milestones/m8.md): it has a slot of its own, `oil`, and `throw` where another has its `drink` or `wield`. What it leaves is a thing that burns, not a new kind of state. Nothing is made in a run, so a run has its pools from the start, one for each flask: each is nowhere until its flask breaks. What was thrown is a part of the run of its own (`flasks.ts`), `null` in a run without flasks, which hashes nothing of it. In a dungeon a fourth row of [finds](0010-the-generator.md#finds) lays one or two.

## Weapons

A second weapon is carried as a potion is, but it is changed to and back, not used up. Its skills could all be in the setup from the start, or take the places of the character's own while he holds it. All in the setup would have the bot ask for blows that it cannot strike, every foe reckon with them, and every kept hash move. So **a weapon swaps the skill at a place.**

- **It is an item** of the slot `weapon`, with `wield` for its `drink`: how long the change takes, and for each skill that it replaces the one that it gives. A run with items has the skills of its weapons too, as `rules.skills`. It fits one who has every skill that it replaces, and for another it is no find.
- **No new state.** What he holds is read from his skills, which the hash walks already. His own are kept beside the run, from the setup (`arms.ts`).
- **A brain knows what one holds** from the tick on which he holds it, and none changes weapon. The rules are in [combat](../design/combat.md#weapons).
