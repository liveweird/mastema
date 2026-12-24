# The brain

What decides the commands of a character that no player controls. The code is in `packages/sim/src/brain/`. How a brain fights is a personality, in `content/personalities/`. Below, a tick is 1/60 of a second.

The goblin should fight like a cautious duellist. It keeps out of reach, circles, waits for an opening, tries a feint, answers what it sees coming, and backs off to win back its energy.

## It does not cheat

A brain is handed a view (`view.ts`) and never the simulation. The view holds:

- its own body, as it is now: place, health, energy, what it is doing;
- what its senses showed **one reaction ago** (`recall`, see [senses](senses.md)), and nothing newer;
- the skills and the size of each kind of enemy, which every fighter knows before the fight;
- the world query, for walls. It holds no characters.

It acts through the same five commands as the player, and pays the same prices.

Three tests hold this. *Blindfold*: what it neither sees nor hears changes nothing about it. *Late news*: whatever happens changes none of its commands before one reaction has passed, unless it touches its body. *Boundary*: `tests/architecture.test.ts` lists what the folder may import, and every single use that its door, `index.ts`, makes of the simulation.

## By stage

| Stage | What it does |
|---|---|
| Unaware | Stands at its post. |
| Suspicious | Turns to the place it noticed. After 1 s it walks there. |
| Alerted | Fights: it scores its options. |
| Searching | Goes to the last place it noticed, and there turns to look about. |
| Gave up | Walks back to its post. |

The stage too is one reaction old. With several enemies it attends to one: the highest stage first, then the freshest contact, then the nearest.

## Options

It scores nine options. The score is what speaks for the option, from 0 to 1, times its weight in the personality. It then picks at random among those within `randomness` of the best.

| Option | What it does | What speaks for it |
|---|---|---|
| `approach` | Comes to the distance it keeps. | The enemy is far away, or out of sight. |
| `circle` | Goes round at that distance. | It stands at about that distance. |
| `retreat` | Backs away. | It can walk out of reach of a blow. It is resting. The enemy is too near. It fears for its life. |
| `attack` | Its quickest skill. | An opening, or a long wait. |
| `heavyAttack` | Its hardest other skill. | The same, but it risks a long recovery less gladly. |
| `interrupt` | A skill that interrupts. | It would land before the enemy's blow. |
| `feint` | Starts its quickest skill and drops it. | Its attacks have failed. |
| `block` | Raises its guard. | A blow is coming, and it can pay for the block or still parry. |
| `dodge` | Dodges. | A blow is coming, more so if it would break the guard. |

A skill is named by what it is for, so a new enemy needs data only. An attack that starts too far away begins by stepping in.

**When an attack is good.** It works out on which tick its blow would land.

- *Before the enemy is committed*, or while he recovers or staggers: very good.
- *While a blow is coming at it*: never.
- *Into a raised guard*: nearly never. That changes when he has hidden for some 3 s, or when a feint has just drawn the guard out, for then he cannot parry.
- *When his back is turned*, or his guard faces another way: very good.
- *Otherwise* it grows with the time since its last attack. So it does not circle for ever.

**What failure teaches.** An attack that a guard stops, or that meets nothing, counts as a failure, and a parry counts for three. One that breaks the guard changes nothing. One that gets past it, from the side or from behind, is a hit. The more failures, the more it feints and the less it risks a long recovery. A hit wipes them out, a feint takes one off, and so do 3 s.

**Rest.** It rests from when it has too little energy for its quickest skill and a dodge until it has three quarters of it again. While it rests it attacks only into openings.

## When it decides

- Every `decideEvery`, offset by its id, so that not all brains think on the same tick.
- At once when a blow first shows, when its own action ends and when a planned answer is over.

It asks for a skill once for each choice. If that is refused, because the enemy is no longer there, it waits for the next.

## Answers

It learns of a windup one reaction late. As it knows the skill, it then knows to the tick when the blow lands, and plans its answer for a tick. A windup that it first sees part-way, say because he steps out from behind a pillar, it takes to have just begun. So it answers that one too late.

- **Block**: as soon as it can.
- **Parry**: 2 ticks before the blow. It does this for `parryShare` of its blocks, and whenever a block would break its guard. If it cannot parry then either, because its guard has only just come down or it is winding up an attack, it leaves the guard down.
- **Dodge**: also 2 ticks before the blow, to the side or back, wherever there is room.

Each is off by up to `timingError`, so some parries and dodges come too late. For a share of the blows, `lapses`, it does nothing. If the enemy drops the attack, it drops the answer.

A windup of its own that is not committed can still be dropped for an answer. Raising the guard then is a feint, so that guard only blocks.

## Finding its way

There is no pathfinding. It goes straight. If a wall is less than 1.2 m ahead, it takes the free way nearest to the straight one, and keeps to the side it has begun to go round. That is enough for pillars that stand alone, and not for a maze.

## A personality

| Key | What it changes |
|---|---|
| `weights` | How much each option counts. 0 rules it out. |
| `reaction` | How late it learns of everything. |
| `decideEvery` | How often it scores. |
| `randomness` | How far below the best it may choose. |
| `parryShare` | How many blocks it times as a parry. |
| `timingError` | How far off a planned answer may be. |
| `lapses` | The share of blows it does not answer. |
| `courage` | The share of health below which it starts to back away. |
| `keepDistance` | How far away it likes to stand. |

The goblin keeps 2.9 m away. A Cleave reaches it at 2.5 m, and its own Lunge carries further than that.

The numbers in the code (`options.ts`) say what a brain makes of a situation, and are the same for all. What makes one fighter differ from another belongs in its personality.

## Seeing what it thinks

`describeBrain(sim, id)` gives plain data: the stage as it knows it, the option chosen, when and why, every score with its reason, the planned answer, its failures, and whether it rests or lets a blow pass by a lapse. The overlay of the debug panel (`Backquote`) draws the scores as bars with the choice and its reason. In the browser console it is all in `__mastema.state()`.
