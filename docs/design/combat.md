# Combat

How a fight is decided. The code is in `packages/sim/src/combat`. The numbers are in `content/`: a skill in `content/skills`, a fighter in `content/characters`, and what holds for everyone in `content/combat/rules.json`. Below, a tick is 1/60 of a second.

The idea is a slow, readable, committed fight. An attack takes time, past a point it cannot be taken back, and what you see on the floor is what hits.

## An attack

An attack has three parts.

| Part | What happens |
|---|---|
| **Windup** | It cannot hit yet. The attacker is loud, unless the skill is [quiet](#noise). |
| **Active phase** | It hits whatever enemy is in its area, and with a reckless skill whoever is. |
| **Recovery** | It cannot hit, and the attacker is not yet free. |

**Commitment** comes 60 % of the way through the windup, to the nearest tick. A Cleave winds up for 24 ticks and is committed 14 ticks after it starts.

Before commitment the attacker still turns towards where it aims, at its turning speed, and may feint or dodge. On commitment four things happen at once: the energy is paid, the facing is locked until the recovery ends, the cooldown starts, and the attack can no longer be dropped.

All through the attack the attacker walks no faster than the skill's share of its walking speed, and no faster than the pace it chose. It cannot run. It has no guard.

**A leap.** A skill with a leap, such as the goblin's Lunge, throws the attacker forward along its facing, an equal part on each active tick. It never passes a wall, and it ends at a body that it goes straight at ([simulation](simulation.md)). It goes over an edge ([falls](#falls)).

## A channelled skill

Whirlwind and the bandage go on working after their windup. Such a skill **works** at its interval, the first time one interval after the windup, until its active time is over. The end of that time counts.

- It is committed and paid for as any skill, and each time that it works costs its own energy on top. Whirlwind costs 15 and then 8 for each of its 4 strikes.
- **He stands still** for as long as it works, whatever he holds, and does not turn.
- **What is new breaks it off:** a wish to walk, a press of the guard, or a dodge that he could make. What he held when he began the skill does not, as long as he goes on holding it. Letting go of a key is no new wish, nor is a turn of 45 degrees or less. A key let go and pressed again is new. One pressed in the windup breaks the skill off as soon as that ends.
- **Any blow that staggers breaks it**, also one that a committed attack would trade.
- Too little energy for the next time breaks it, before it works.
- One who breaks it off himself goes through the recovery of the skill. Then the guard that he still holds comes up. A dodge waits for 12 ticks, as always: so it comes after a bandage, whose recovery is that short, and not after Whirlwind, whose recovery is 36.

**Whirlwind** strikes everyone within 2.6 m, all round, 4 times, 0.4 s apart: each time each of them once. Each time is a blow of its own, to block, parry or dodge.

**The bandage** works once, after 2.5 s, and then takes away every effect that says that a bandage treats it. It gives back no health. It is spent when it works, so one that is broken off is kept, and so is one whose bleeding has stopped by itself meanwhile. The Warrior carries 3, the Rogue and the Hunter 2.

**Hold Ground** is no channel: it gives its user an effect for 4 s, under which no blow staggers him, so none breaks a Whirlwind. He cannot dodge, and a parry or a broken guard still staggers him.

## What stops what

| The one who is hit is | An ordinary hit | A hit that interrupts |
|---|---|---|
| free, dodging or staggered | staggers | staggers |
| winding up, not committed | staggers | staggers |
| winding up, committed, or in the active phase | only hurts | staggers |
| in a channel that works | staggers | staggers |
| in recovery, or in a feint's recovery | staggers | staggers |
| falling | only hurts, as a hit on one who is staggered | only hurts |

So two committed fighters trade blows. The one who strikes into a windup stops it, the one who strikes too late takes the blow he did not stop. Death stops everything.

A blow that meets a guard is another matter (below), and one that meets a dodge in its first ticks is no blow at all.

## Guard

One button. The guard goes up at once when a free character wants it, and covers an arc in front of it: 150 degrees for the Warrior, 90 for the Rogue, 60 for the Hunter, 120 for a goblin. A held button raises it as soon as the character is free.

A raised guard stays up for at least 12 ticks, whatever the button does. A skill or a dodge asked for in those ticks waits for them to end. Only a stagger or death takes it down sooner.

With the guard up a character walks at 0.6 of its walking speed, cannot run and turns as usual.

**Holding it costs.** While a guard is up no energy returns, and from its 13th tick on it costs 5 a second (`guard.drain`), an enemy's as well. So a parry is free, and who only holds his guard up loses it in the end. That is no spending: energy begins to return as soon as the guard is down. A guard outlasts the energy, but then the next blow that costs it anything breaks it.

**Block.** A hit that meets the guard takes no health and does not stagger. It takes energy: the skill's guard cost times the defender's factor (a goblin's is 0.5, the Rogue's 1.6, the Hunter's 2). It is heard like any blow, and the one who blocked knows who struck.

**Broken guard.** A block that empties the energy, or that finds it empty, breaks the guard: a stagger of 72 ticks. That blow still takes no health. A block that costs nothing breaks nothing.

**Parry.** A hit in the first 12 ticks of a fresh guard costs nothing and staggers the attacker, whatever it was doing and whatever the skill: for 72 ticks if one of the player's classes parries, and for 54 if an enemy does (`guard.parryStagger` of the one who parries). The player's has to leave room for his slowest blow, and theirs are quicker. So a parry stops an interrupting skill too. Every hit in those ticks is parried: two attackers who strike on one tick are both staggered.

A guard is fresh, and has that window, when both of these hold:

- **It was down for 45 ticks.** Tapping earns one window and no more.
- **A new press raised it.** That is a press on the tick it goes up, or no more than 12 ticks before. A button held through an attack, a dodge or a stagger raises a guard that only blocks. So does a press that was spent on a feint.

So a tap is a parry attempt and a hold is a block. A guard raised on the tick of a hit still counts.

**Past the guard.** A hit from outside the arc is an ordinary hit. A hit from the rear is never blocked, however wide the guard.

## Dodge

A dodge costs 25 energy, paid at once, the Rogue 20 and a goblin skirmisher 40. It goes 3 m in 18 ticks (the Rogue 4 m, the skirmisher 2 m, the archer 2.5 m) the way the character is moving, or backwards when it stands. The way is fixed when it starts. It slides along walls and goes over edges ([falls](#falls)). It ends at a body that it goes straight at, so nobody dodges through an enemy to reach its back; one that only grazes a body slides past ([simulation](simulation.md)).

No hit lands in its first 15 ticks. A blow that is still active after them can still hit. After the movement come 9 ticks of recovery, and 18 for the skirmisher. All of it is committed: no turning, no walking, no guard, no skill. It is as loud as running while it moves, by the character's [tread](#noise).

It can start when the character is free, when it guards, and in an uncommitted windup, which it drops: nothing is paid but the dodge. So a dodge is the dearer, safer way out of an attack, and a feint the cheaper one.

It also rolls out the flames on one who [burns](light.md#creatures-that-burn), on its first tick and for no more than its energy. In its harmless ticks flames do not catch.

## Falls

A walk stops at an edge ([simulation](simulation.md#what-carries-a-body)). A dodge and a leap go over it. A [door](#doors) that opens takes the floor from whoever stands on it. While the body's disc still reaches something within a step, they go on at the height they had, and one that ends there leaves its body on the rim, to walk back. At the first place of the way where the disc reaches nothing, the move ends and the fall begins. So nobody dodges across a pit that is 1 cm or more wider than its swept body, which is its width and 1 cm on each side. A narrower one is often crossed, for the way is looked at every 1 cm. Where there is nothing lower to come down on, a dodge stops at the edge as a walk does.

- **Straight down.** It is `gravity × t² / 2` below where it began, at 20 m/s², and the tick on which it lands is known from the start: 3 m take 33 ticks. The dodge or the blow that carried it is over, and with a dodge its ticks without harm. What was paid stays paid.
- **In the air** it cannot turn, walk, guard, use a skill, dodge or work with its hand. A wish to do so waits as [any does](#asking-too-early). A torch stays in the hand, and one to be let go is let go after the landing. It can be hit, by one whose [blow reaches](#height) as high as it is just then. A hit on it counts as one on a staggered character, so it is critical, but it does not stagger.
- **Landing** is on the highest thing under the disc, or with nothing there on the lowest top of the room (`sim.bottom`). A fall of more than 1 m takes 15 health for each metre beyond, through `damage()`, by nobody: no guard, side or resistance has a say. Once the fight is over it takes none, as harm over time takes none. It staggers for 24 ticks, whatever the poise, and is heard 14 m. A shallower one takes nothing, does not stagger and is as loud as running, whatever the [tread](#noise).
- **Death.** A fall can take the last health: `died` by nobody, and no stagger. One who dies in the air falls on, and lets go of its torch where it lands. A body that comes down is heard, also by those who did not see it, though the dead are otherwise not noticed.

The numbers are `fall` in `content/combat/rules.json`. The events are `fell` and `landed`.

## Feint

Raising the guard during an uncommitted windup drops the attack. It costs 10 energy and 9 ticks, and nothing else: no cooldown starts. Only a new press counts. A guard that was held when the attack started does nothing, so let go and press again. Without 10 energy there is no feint and the attack goes on. A dodge asked for on the same tick goes instead.

## Stagger

A staggered character cannot act, move or turn, and has no guard. It lasts for as many ticks after the hit as its cause says: the skill, a parry or a broken guard.

- **Poise** is a character's say in the stagger of a blow. A skill whose own stagger is shorter than the character's least does not stagger it at all. Any other staggers for its own time times the factor. So a brute (factor 0.4, least 0.3 s) shrugs off a Cleave (0.25 s), and a Shield Bash (0.6 s) staggers him for 0.24 s. Poise has no say in a parry or a broken guard.
- A Shield Bash interrupts, so it breaks off even a committed Slam, the brute's too: that is the tool against the slow. The Rogue's Throw Sand interrupts too, from 3 m, and a guard stops it. So does the Hunter's Kick, within 1.4 m.
- A new stagger moves the end later. It never adds to what is left.
- A hit never frees anyone sooner from a recovery or a dodge. A short stagger on a long recovery lasts as long as the recovery would have.
- A hit on an uncommitted attack drops it. Nothing was paid, and nothing is owed.
- An interrupted committed attack keeps what it paid: the energy is gone and the cooldown runs.

## Asking too early

A skill or a dodge that cannot start yet waits for up to 12 ticks and starts on the first tick it can. Only one waits, and a newer one takes its place. It lives in the simulation, so a brain and a replay get the same help as the player.

- Being busy is what makes it wait: an attack, a feint, a dodge, a fall, a stagger, or the first 12 ticks of a guard. A dodge does not wait for an uncommitted windup.
- When it could start and may not, it is refused and gone. It does not wait for energy or a cooldown.
- Older than 12 ticks, it is dropped without a word.
- The guard does not wait like this: it is a button that is down or not.

When several are due on one tick, the dodge goes first, then a feint, then a skill or a hand's work, then the guard. So a skill and a guard pressed together give the skill.

## Where a skill lands

Each skill has an area on the floor, and one function gives it, both to the rules and to the picture.

- **A cone** starts at the attacker and lies along its facing. It follows the attacker as it walks, and its facing until commitment.
- **A target skill** is a cone too. The attacker turns to its target by itself until commitment, but no faster than it can turn: a Shield Bash turns 108 degrees before it is committed. A target that is no longer seen or heard is not followed.
- **A line** has no area: the skill looses an arrow along it ([arrows](#arrows)).
- **A circle** lies at the point aimed at, pulled in to the skill's range. A delayed circle is fixed on the first tick. An instant one follows the aim until commitment. One who has not aimed strikes straight ahead, at full range.

The target of a target skill is the enemy the attacker sees or hears now that is nearest the point aimed at, within 3 m of it. It is chosen when the skill starts and kept.

## Hits

On each active tick the skill hits every enemy whose body reaches into the area, that is [at the height](#height) of the blow, and that the attacker has a clear line to. A **reckless** skill, such as the brute's Slam or Sweep, hits allies in its area too, though never its own user. To touch the edge is enough. Each use hits each enemy once at most, and a channelled one once each time that it works.

**Things.** A blow that does damage and looses nothing also fells the [webs](#webs) that it reaches, and [scatters](light.md#a-blow-that-scatters) a barrel or a crate that burns, both once every hit of the tick is dealt.

**No blow.** A skill that harms nobody, gives nothing and looses no arrow hits nobody, whoever stands in its area, and so makes no noise and alerts nobody. One that only [quenches](#quenching) is such a skill. A brain does not [count it](ai.md#a-personality) among its skills.

The line runs from the middle of one body to the middle of the other. So a parapet 1 m high stops a blow, and a kerb does not.

A hit takes health: the skill's damage, times the target's **resistance** to its kind of harm (slash, pierce or blunt). From the rear 120 degrees it takes 1.5 times as much. Where the attacker stands decides this, also for a circle. A hit on one who is staggered is multiplied by a number of its own, now 1; from behind, both apply.

**Ambush.** A skill states `ambush`, a factor on its damage for one who has not been alerted to the attacker: 1 for no difference. In `content/` the Rogue's Backstab states 2.5, the Hunter's Aimed Shot 2 and every other skill 1. It counts when the [stage](senses.md#stages) of the one hit towards the attacker is not alerted as the blow lands: unaware, suspicious, searching or gave up. It is the stage from before the blow, so the hit that alerts him still counts. All blows of a tick are judged before any of them alerts, so a second one on that tick counts as well. What he knows of others has no say, and every character has stages, the player's and a dummy too. It multiplies with the factors for the rear and for stagger: a skill of 24 damage and factor 2.5 takes 60, from behind 90, and from behind on one who is alerted 36. It changes damage alone: a blocked blow costs the same, and it makes no hit critical. The event `hit` says whether it counted, with `ambush`.

A hit is **critical** when its target could not have guarded it: from the rear, or on one who is staggered. No dice decide it. It is what cuts and wounds.

Whoever is hit and lives is alerted at once and knows where the blow came from (see [senses](senses.md)). One who is seen shows which skill it uses and which part of it, a feint or a stagger. Commitment does not show.

**All hits of a tick are found first and dealt together.** Commands come before hits, so a guard raised or a dodge started on the tick of a hit counts: a tie goes to the defender. Two who strike each other on one tick both land. Who is listed first makes no difference: the blows on one target are dealt in the order of where their attackers stand, by x, then z, then height, and that says which of two blows took the last health or broke the guard. Health is taken by `damage()` alone (`combat/damage.ts`) and never goes below 0. Whoever is left with none dies when the dead are counted, after the hits and the effects.

The fight is over when no two sides both have someone alive. If the last of both fall on one tick, nobody has won, and for the player that is a loss. A run with a way out [ends by other rules](simulation.md#leaving).

### Height

The area is flat and lies at the height of the attacker's feet. A blow lands only on one whose feet are no more than 1.2 m above or below it (`blowHeight` in `content/combat/rules.json`): a tread up or down is within that, from a gallery onto the floor or into a pit of 2 m is not. It is the same both ways. The height alone promises no hit across a ledge: the line from middle to middle must be clear too, and it can meet the edge. A circle that has been laid stays at the height at which it was laid. A target skill picks only one whom a blow reaches by the height, or one who is in a fall and so may come to it. Arrows are not blows: they fly and hit where they are.

## Arrows

The code is in `packages/sim/src/projectiles`. **All arrows of a run are there from the start**, each in a quiver, in flight, stuck in stone, lying or broken. None is made and none is lost, and the hash covers them.

- **The shot.** A skill with an `ammunition` looses one arrow on the tick on which its windup ends. The archer turns with its aim until commitment and no more after it. So whoever moves aside gets away: the archer does not lead a target. A draw that is dropped or broken off costs no arrow. A skill looses its own ammunition alone, and with none of it left it is refused.
- **The flight.** Straight, from the archer's eyes, along its facing and off by up to the scatter of the skill, a key of its line aim: 0 flies straight. It is sloped to the middle of its [mark](#the-mark), or level when there is none. After its range it comes down on whatever lies under it, over a pit on the floor of the pit, and with nothing there on the lowest top of the room (`sim.bottom`).
- **What it meets.** The first thing on its way, whichever of stone and bodies that is, friend or foe, but never its own archer. At the lowest top of the room it lies; into anything higher, a floor as much as a tomb or a wall, it sticks. It passes one who is dodging and flies on. How far a line gets through the boxes is `ray` (`ray.ts`), plain arithmetic and the same in the game and in tests ([ADR 0004](../adr/0004-physics-engine.md)).
- **Its numbers** are those of the arrow and of the skill that loosed it, added: damage, guard cost and stagger. It gives what both give, the skill's first. All of its damage is of the arrow's kind of harm. A skill that states 0 and gives nothing leaves the arrow as it is. The arrow, `arrow` in `content/ammunition`, is anybody's, and gives a leg wound on a critical hit. What is the goblins' own is in their shot, `goblin-shot`: it poisons and scatters 2.5°. The `bolt` of the Hunter's crossbow is faster and goes further, 34 m/s and 24 m, does 18, and wounds the leg on any hit. His Aimed Shot adds 16 to an arrow, and Quick Shot and Crippling Bolt add nothing to theirs. The sum is `shotHarm` (`projectiles/ammunition.ts`), which the [brains](ai.md#options) ask too.
- **The hit** is dealt with the blows of the tick and is one of them. It has the [ambush](#hits) of the skill that loosed it, which it keeps when its archer has died, and it stops no committed attack. Where it comes from is the way that it flew: from there a guard stops it, or it is a hit from behind. To parry it costs nothing, and the archer does not stagger, for he stands out of reach. It is loud where it strikes, as a blow is ([noise](#noise)), and not where it was loosed.
- **After it.** Half of those that hit a body can be used again, and a quarter of those that hit stone. The generator for rules decides. One that struck a body lies at its feet.
- **A burning arrow.** An arrow that was lit at a fire ([the free hand](#the-free-hand)) is the next one that he looses, of either kind, within the 10 s of the effect `lit-arrow`. A dropped draw, a feint, a stagger and a dodge leave it lit, and a torch that fills his hand refuses the shot as ever. Loosed, it burns in the air. Whom it gets through to burns at once, besides what the shot takes; one who blocks, parries or dodges gets nothing of it. Where it comes to rest it is always lost, with no chance drawn, and burns on for 5 s (`fire.arrow.burns`). It [sets alight](light.md#things-that-burn) the thing that it sticks in or lies by. A door or a web that goes lets it down, and it sets alight what it then lies by. It leaves a web whole. It gives no light. The code is `projectiles/alight.ts`, and `arrowFlame` says how long one burns on.
- **Quivers.** A character states `supplies.ammunition`, one entry for each kind that he can carry: the ammunition, how many of it he has at the start and the most. The arrows of a run are made from these lists, and each kind is counted apart. In `content/` the Hunter has 20 arrows and 10 bolts, and can carry no more of either. The goblin archer has 12 arrows and can carry 100, more than he ever comes by. Every other character carries none.
- **Picking up** is work of [the free hand](#the-free-hand). An arrow is taken only by one who has a skill that looses its kind and fewer of it than he can carry. For any other hand it is not there: it is not offered, it stays where it is, and the hand takes what lies further off instead.
- What a fallen archer has left stays in its quiver.

They fly in the order of their places, by x and then z, for they draw on chance and the list must decide nothing.

### The mark

The mark of a shot is the enemy that it is meant for. It is, of the enemies that the archer has noticed and whose middle he has a clear line to from his eyes, the one nearest to the point aimed at, within 3 m of it; of two as near, the first by its place. So one below a floor, behind a wall or behind a shut door is never it, however near to the aim, and neither is one whose middle a tomb hides. It is taken as the arrow leaves, so one who has stepped behind cover during the draw is not it either. A shot without a mark flies level, along the facing.

**A burning shot at a thing.** A shot that will burn is also meant for a whole thing that burns and lies ahead of the archer. Where one whose top he has a clear line to is nearer to the point aimed at than its mark, within 3 m of it, the arrow is sloped to the middle of the thing. A shot that does not burn flies as it would without the thing.

**Asked before it is loosed.** `foreseeShot` (`projectiles/foresee.ts`) says what a shot would meet if all stood as they stand: how far out it ends and whom it meets first. It goes by the rules that loose and fly the arrow (`projectiles/course.ts`), out to the range of the ammunition and not the length of the skill's line, writes nothing and draws no chance. A shot is **sure** when it meets the same one, or nobody, at both ends of its scatter, at the middle and halfway to each end. Movement, a guard and a dodge are not guessed at: one who is dodging counts as a body. The asker names whom it may be told of, and the others are left out, as bodies and as the mark. The player's [line and ring](look.md#arrows) show the answer.

So a shot that has a mark is sloped down to him also when it is aimed past him, and then it ends on the floor a little beyond him.

**The aim on a figure.** The aim is a point of the floor that the archer stands on, so a cursor on a figure points behind it, and the further the higher it stands. So a cursor on the figure of an enemy aims at that enemy's place, for a skill that looses a shot and for one with a [target](#where-a-skill-lands) (`input/things.ts`). It does so while the player places the skill, while it waits for him to be free and, for a shot, while he draws, until the arrow has left. A figure is the upright line from its feet to its head in the picture, and the cursor is on it within `aim.near` of `content/feel`, of two the nearer one. It takes only an enemy that lives, that is drawn as he is now and that the player's eyes have a clear line to: not one who is remembered, heard or not drawn, so the cursor tells nothing of him. Else the cursor aims at the floor. This is the game's doing alone: the commands say a point of the floor as ever. Of two enemies of whom one stands straight above the other, the aim says the same point, and the [mark](#the-mark) decides. While his arrow is lit, a cursor on a whole thing that burns aims at its place in the same way, and of an enemy and a thing it takes the nearer.

## The free hand

`interact` works at one thing (`combat/hand.ts`): an arrow at rest, a torch on the floor, a [light](light.md#lighting-and-putting-out), a [door](#doors), a [treasure](#treasure), a [find](#finds), a [web over a thing](#webs-over-things), a [thing that burns](#things-that-burn) or a [way out](simulation.md#leaving). With nothing of these in reach and no flame, it strikes its [flint](light.md#the-flint). An arrow is one only for whom it says [above](#arrows). It must be within 1.5 m seen from above, no more than 2.5 m above the feet and no more than 0.5 m below them, in the 120 degrees ahead or at one's feet (a treasure, a find and a thing that burns, other than a door, need [no facing](#treasure)), with nothing solid between. So an arrow stuck high in a wall or lying in a pit of 2 m is out of reach from above. Of several it is the one nearest to the point aimed at.

- Picking up takes 0.6 s and is silent. Lighting and putting out take the times of the light source, and are heard all the while. The [flint](light.md#the-flint) takes 3 s and is heard 6 m.
- **Lighting an arrow** takes 0.6 s and is heard 2 m all the while (`fire.arrow.kindle` of `content/combat/rules.json`). It is offered at a brazier, a wall torch, a pyre or a thing that burns, to one whom no brain commands, who has a free hand, an arrow or a bolt that a skill of his looses, and none lit yet. It goes before putting the fire out: with his arrow lit, the hand puts it out as before. With a dark torch in hand he lights that instead. Only a run with the rules of fire has it: one with a thing that burns or a light that does, and `duel` and `watch` have neither. What it does is [under arrows](#arrows).
- It is done standing still. A stagger or a dodge ends it. Work at a light, a door, a web, a thing that burns or a way out is also dropped by a new wish to walk or to guard, as a channel is.
- Leaving takes 2 s, is heard 6 m all the while, and ends the run when it is done (`exit` in `content/combat/rules.json`). Only one of the exit's side finds it, and none whom a brain commands. What is reached is the face, towards him, of what closes the way, such as the grate of the well: the place of it nearest to him, at the height of his eyes (`exitHandle`). So one who stands anywhere before the grate and looks at it finds it. A blow or an arrow that gets through to his body breaks it off, whether it staggers him or not, so holding his ground does not let him out under blows.
- Of two whose hands are done with one thing on the same tick, the nearer has it. All exits of a run are one thing here.
- A torch that another lets go of is not there for a hand until the next tick, so that it does not matter who is listed first.
- `handOf` says what the hand would do now, and `workOf` what it is at, for the picture.

### The second hand

The hand of the shield and the bow, and of the Rogue's second dagger, holds one of two things: the usual one, which is the shield, the bow or that dagger, or the torch. `swap` changes between them: one wish for both ways. It is for one who has a torch, in the hand or put away, and each has one at most. No brain does it.

- **It is work of [the free hand](#the-free-hand),** by the rules of [drinking](#potions): he stands still, makes no noise and lowers his guard, and a dodge, a stagger or a new wish to walk or to guard ends it with nothing changed. It takes `torch.swap` of `content/combat/rules.json`, 0.5 s, and he is free at once. One who already walks as he presses stands for that long and walks on. Asked in the middle of an action it [waits](#asking-too-early).
- **A torch that is put away goes out** on the tick on which the work ends. So it has to be [lit again](light.md#lighting-and-putting-out), at a fire or by the [flint](light.md#the-flint). A lit arrow stays lit.
- **It is not in the hand** ([light](light.md#carried-lights)): he guards, parries and uses every skill that needs the hand, he sets nothing alight with it, and `drop` and `throw` are refused as `nothing`.
- The event is `swapped`, with whether he put it away and whether that put it out. `torchOf` says what is in the hand.
- **One torch each.** A torch from the floor is picked up into the hand, and by one who has put his own away it is not: for him it is not there.

### Treasure

A room's `treasures` are places, and may be left out. One who stands before one takes it: that is picking up, 0.6 s and silent. It is then gone for everyone, `sim.treasures` keeps who took it, and the event is `took` with `treasure`, which the player [hears](feel.md#the-table) when it is his. It has no weight and buys nothing. It states a [worth](../glossary.md), which is higher behind a harder guard ([ADR 0010](../adr/0010-the-generator.md#treasure)): the line of the hand names it, and the end screen and the list of runs say how many were taken and what they are worth together. While he plays no sum shows.

- No brain's hand finds a treasure. Anyone else's does, of any side.
- It needs no facing: one within reach finds it whichever way one faces. A reliquary stands up from its floor, so the floor under a cursor that rests on it lies behind it, and behind the back of one who stands close by on the far side.
- It goes before every light that stays where it is, whichever is nearer to the aim: a wall torch behind a reliquary is nearer to the floor under a cursor on its roof than the reliquary is. Among arrows, torches on the floor, doors, finds, [things that burn](#things-that-burn) and a treasure the nearest to the aim is taken, so a treasure beside one can come before a thing behind one's back.
- What is reached is the point 1 cm over its place. A torch that lies on it lies higher, so of the two the treasure is found first where one aims at both, and the torch after it.
- A run with treasure has it in its setup and its hash, and a run without any is as it was before there was treasure.
- `treasureOf` says who took each, for the picture and the end screen, and `worthOf` what each is worth. No rule reads the worth, and it is not in the hash.

### Things that burn

With a lit torch in hand, `interact` at a [thing that burns](light.md#things-that-burn) that is whole sets it alight: it takes 1 s and is heard 4 m, by the `kindle` of its kind. At one that burns, `interact` lights a dark torch, as at any fire (`relightAt`), or with a free hand [the next arrow](#the-free-hand) of one who has an arrow for it (`lightArrowAt`). Else the hand has nothing to do there. The hand of no brain does either, though a brain that lets a lit torch fall beside a whole one kindles it as anyone does. It is reached at its top, and in the order of choosing it goes with what lies, before a light that stays where it is. A torch that is let fall or goes out before the hand is done ends the work, though one that is let fall beside it [sets it alight](light.md#things-that-burn), as one that is thrown does. A press on the tick on which it catches is spent without a word. The event is `ignited`.

### Doors

Anyone alive, of any side, opens or shuts a door: 0.5 s, heard 6 m all the while, and all or nothing at the end (`door` in `content/combat/rules.json`). The door then stands open or shut on that tick, before anyone moves, and the event is `opened` or `shut`, with how far the work was heard. A web is cut or burnt instead ([webs](#webs)).

- **One who sneaks is quiet and slow at it:** 1.2 s, heard 2 m, to open and to shut (`door.quiet`). His [pace](../glossary.md) as the work begins settles both, the pace that he holds whether or not he walks. A change of pace after that changes neither the time nor the noise, so nobody begins quietly and is done as fast as the loud way. A press that waits for a free hand goes by the pace at which the work then begins. It is for everyone, but no brain sneaks.
- **The handle** is where the hand works it, and what it reaches and sees: on the face of the door towards the worker, 1 cm off, in the middle of its long side, at the height of his eyes and no higher or lower than the door (`handleOf`). So one who stands on a door can open it under his own feet.
- **He must face it,** to open it and to shut it, unlike a [treasure](#treasure): nobody shuts a door behind him as he runs. The user decided it on 2026-12-27. It has a price: one who comes to a door towards the camera with the cursor on its upper part is offered nothing, for the floor under that cursor lies behind him.
- **To shut,** nothing may be in the way: a living body that the door's box would leave no room, or a torch that nobody carries and that lies in the box or flies through it. It is asked when the hand begins and again when it is done, and the refusal is `blocked`. When the hand begins, a torch that was let go or thrown on that very tick does not count yet. One who falls counts with all the way that he has still to go down, or he would land inside. One who dies in the air holds the door for the torch in his hand until he has landed. The other dead and arrows do not hold it.
- **Nothing is begun** at a door on the tick on which it changed, so who pressed to open it does not shut it instead. A press that finds only such a door is spent without a word: no refusal, for there is something there.
- **No brain shuts a door:** the hand of a character that a brain commands finds no work at an open one.
- **What a door held up comes down as it opens.** An arrow stuck in it, or lying on its top, lies at its foot, and no chance is drawn. Who stood on it falls, the dead too, and who was falling onto it falls on from the same height. A torch that lies on top of it comes down on what is under it, as one that is let go does, and is [heard to land](light.md#carried-lights) as a thrown one is.
- **What is on the way meets the new door.** An arrow in the air inside a door that shuts sticks there. A thrown torch keeps the way that the throw gave it. If that ends on the top of a door which is open by then, the torch comes down from there on that tick.
- Every hand that is done on a tick meets the doors, and what lies in them, as they stood: the doors are judged first and changed last. Of two who are done with one door the nearer to its middle has done it.
- **Every wooden door burns** ([light](light.md#doors-that-burn)). With a lit torch in hand, and the guard key down as the work begins, `interact` at a shut one sets it alight instead of opening it: 1 s, heard 4 m, by the `kindle` of its kind, and no brain does it. Letting the key go after that changes nothing. While it burns it stands shut: it stops bodies, blows, arrows and the sight of a body, and muffles sound. No hand opens or shuts it, and a work begun before it caught comes to nothing at its end. The only work there is to light a dark torch. On the tick on which a hand sets it alight, another's opening of it comes to nothing, untold. A door that a hand opens on a tick is open before heat, torch or arrow are asked, so it does not catch on that tick.
- **It burns through.** On the tick on which its fuel ends, after all have moved and every hit and arrow of the tick is dealt, it opens for good: nothing is hit through it on that tick, and no hand finds work there again. It is told as `burntThrough`, with no noise, and what it held up comes down as when a door opens.

#### Webs

A [web](../glossary.md) is a door that is whole at the start, is cut or [burnt](#burning) once and never closes again. Whole, it stops bodies, arrows, sight and light as a shut door does. It muffles no sound ([senses](senses.md#doors)).

- **A hand cuts it** as it opens a door, anyone's, with the time and the noise of that. It takes no stamina and no arrow. With a lit torch in hand it [burns](#burning) it instead.
- **A blow fells it at once:** that of a skill that does damage and looses nothing, whose area takes in any of the web's face on his side, at a slant too. It reaches no further up or down than a blow does. Nothing solid may stand between him and the face, which is asked at a few places of it: the nearest to him, or to the middle of a circle, and where the middle and the two edges of a cone meet it.
- **An arrow does not,** nor a dodge, nor a torch that lies or flies there. An arrow sticks in it, and lies at its foot once it is cut.
- **A skill with a target aim** fells it only in passing: without an enemy to go for it is [refused](#refusals).
- **It falls when every hit of the tick is dealt,** so nobody behind it is hit on that tick. A swing that is still at work on a later one may hit him.
- **A blow only cuts:** it burns nothing, whatever the striker holds.
- **It is as loud as what cut it:** the hand's work as above, a swing as it is anyway, and a [quiet](#noise) one not at all.
- **In a dungeon** a web hangs only across a [loop](../glossary.md), one on each that has a doorway for it (none that has a door, and none of the entrance or a stair), so it can always be gone round ([ADR 0010](../adr/0010-the-generator.md#webs)).

#### Webs over things

A web also hangs over a [treasure](#treasure), or over a [light](light.md#lighting-and-putting-out) that is unlit and can be lit, where the room says so (`webs`, `webbed.ts`). In a dungeon they hang over half the treasures and unlit lights of the side rooms ([ADR 0010](../adr/0010-the-generator.md#webs)), and `?room=web` has three.

- **It has no box:** it stops no body, arrow, sight, light or sound.
- **It stands in the thing's place for the hand,** which finds the web where, and by the rules by which, it would find the thing. So the treasure cannot be taken and the light cannot be lit while the web is whole. No brain's hand finds one.
- **The hand cuts it** with the time and the noise of a door, quiet for one who sneaks, or [burns](#burning) it.
- **Nothing is begun** by a hand at it on the tick on which the web goes, as at a [door](#doors): not at the thing, and not at another beside it. So who presses twice to cut it does not take or light what is under it, nor the wall torch behind it, with the second press, which is spent without a word.
- **A blow fells it** as one across a way. The skill's area takes in some of the circle of `web.radius` about the thing, the floor under the thing, on which what holds it stands, is within the height of a blow, and nothing solid stands between the striker and the near side of the web, or between that side and the thing. So what holds a flame up does not hide the web over it.
- It is told as `bared`, with whether fire took it and how far it was heard.

#### Burning

One with a lit torch in hand does not cut a web with it: he burns it, across a way or over a thing. It takes 0.3 s and is heard 2 m, at any pace (`web.burn` in `content/combat/rules.json`), so it is quicker than any cut, and as quiet as a sneaking one. A torch that is let fall or goes out before it is done leaves the web whole. The torch burns on.

- **The torch flares:** from that tick nobody [reckons with it](senses.md#unexpected-lights), so it is news again to whoever sees its flame. It gives no more light than before.
- A web across a way that was burnt is told as `burned`.

## Potions

A potion is an [item](../glossary.md), not a skill (`content/items/`, [ADR 0013](../adr/0013-what-is-found-and-carried.md)). `use` with its id drinks it. The healing potion takes 1 s and gives back 40 of health. What follows holds for an [elixir](#elixirs) too, but for the health.

- **Drinking is work of [the free hand](#the-free-hand).** He stands still, makes no noise and lowers his guard. A torch in that hand does not hinder it.
- **A dodge or a stagger ends it,** and so does a new wish to walk or to guard. A blow that does not stagger does not.
- **It is spent as it finishes,** so one that is broken off is kept. He is then free at once, with no recovery.
- **It gives back what is missing and no more.** Nothing else in a run gives health back.
- **It is [refused](#refusals)** with none left, and in full health.
- A run without finds, in which nobody carries an item, has no rules of items and no count, so `use` of their ids is `unknown` there. The [HUD](look.md#wounds) words that as none left.
- In the game an item is [found](#finds), some of them [on the dead](#drops): nobody begins with one. No brain drinks.

### Elixirs

An elixir is drunk in 1 s and gives an [effect](#effects) for a time, and no health: the elixir of swiftness gives Swiftness, that of owl's eyes Owl's eyes, that of stoneskin Stoneskin.

- **He carries one,** of whichever kind.
- **It may be drunk in full health.** It is refused only with none left.
- **The same one drunk again starts its time anew.** Effects of different elixirs are at work side by side.

### Finds

A room's `finds` are items, each with its place, and may be left out. They lie on its floors but for those that somebody [holds](#drops). A dungeon has 1 or 2 healing potions, 1 or 2 elixirs, two of them different, one [axe](#weapons) and 1 or 2 [flasks of oil](#oil), lying in its side rooms ([ADR 0010](../adr/0010-the-generator.md#finds)). The hand takes one as it does a [treasure](#treasure): 0.6 s, silent, for anyone whom no brain commands, with no facing, from the point 1 cm over its place, and before every light that stays where it is. Among finds, treasures and what else is left the nearest to the aim is taken. It is then gone for everyone, `sim.finds` keeps who took it, and the event is `took` with `find`.

- **He carries it at once.** Each item has a slot, `potion`, `elixir`, `weapon` or `oil`, and he carries at most its `most` of that slot: 2 potions, 1 elixir and 2 flasks of oil. On [Easy](levels.md#what-the-player-gets) the player begins with 2 potions.
- **One that he has no room for is none for his hand:** nothing is offered, it hides nothing behind it, and it lies where it was. A press that finds nothing else to do is [refused](#refusals) as `full`.
- A run with finds has them in its setup and its hash, and the rules of the items. A run without any is as before.
- `liesAt` says whether each lies, and where, `findOf` who took it, and `itemOfFind` what it is.

### Drops

A find that states `heldBy`, the place of a spawn of its room, is held by that one until he falls. A dungeon hands them to its guards, by the `drops` of its kind (`content/dungeons/`):

| Guard | May hold | How often |
|---|---|---|
| Goblin skirmisher, goblin archer | a healing potion | 12 of 100 |
| Orc warrior, of the side rooms | one of the three elixirs | 35 of 100 |
| Orc brute, before the exit | a healing potion | 50 of 100 |

- **While its holder lives it lies nowhere.** No hand is offered it, none is refused it as full, and nothing tells that he holds it. No brain knows of it.
- **Once he is dead and in no fall it lies by his body,** and is a find as any other. One who dies in the air, or over a door that opens under him, has it where he lands.
- **Where it can be seen.** The dead lie on their backs, feet towards their facing. It lies ahead of the feet, half his height and 10 cm off (a goblin's 0.7 m, the brute's 1.15 m), else to his right, else to his left, his radius and 15 cm off, else at the body. A place counts when nothing is in the way to it, its middle is over the body's own ground and nothing under it stands higher: never in a wall, on rubble or on another step, and over an edge by a few centimetres of its rim at the most. At a body that hangs on a rim it hangs too. The place is worked out anew at every asking, so a door by the body that opens or shuts can move it, and so can a barrel or a crate beside it that falls apart.
- **The hand looks again as it is done:** what has fallen out of its reach or behind something on the way is not taken.
- It is no new state of a run: where it lies is read from the body. So a run without held finds hashes as before.

### Weapons

A weapon is an item of the slot `weapon`: he changes to it and back, and it is never spent. His own weapon is no item, so he never loses it. It is [found](#finds) as any item is. The Warrior's axe is the one so far: it lies in the practice room and in every dungeon that has a side room ([M7 4f](../milestones/m7.md#4f-step-9-the-warriors-axe-l)).

- **It swaps the skill at a place.** Its `wield` states, for each skill that it replaces, the one that it gives. While he holds it that one is at the other's place among his skills, and the others stay. `use` with the weapon's id changes to it, and again back to his own.
- **A cooldown belongs to the place,** so changing never shortens one. So does what waits in the buffer: a blow pressed in the last 0.2 s of a change is struck with what he then holds.
- **Changing is work of [the free hand](#the-free-hand),** by the rules of [drinking](#potions): he stands still, makes no noise and lowers his guard, and a dodge, a stagger or a new wish to walk or to guard ends it with nothing changed. It takes the `seconds` of the weapon, and he is free at once.
- **It fits one who has every skill of his own that it replaces.** For another it is no find: nothing is offered and nothing is [refused](#refusals) as `full`. One who carries it all the same is refused it as `unknown`.
- **What he holds is read from his skills** (`wieldedOf`), which the hash walks, so it is no state of its own. The event is `wielded`, and `wieldOf` says what he is changing to or from.
- **Every brain knows what he holds** from the tick on which he holds it: its reach, its windups and its next blow. A foe that did not see the change knows it too, as it knows his kind. No brain changes weapon.
- A skill of a weapon looses no arrow, a weapon replaces no skill that does, and no two weapons give the same skill. A run with one that breaks this does not start (`createArms`).
- **The axe** takes 0.8 s to change to, and as long to change back. It is for the one foe, as the sword is for the many. The numbers are in `content/skills/`.

| For the sword's | The axe's | What it is |
|---|---|---|
| Cleave | Chop | narrower, shorter and harder; a critical hit bleeds |
| Overhead Smash | Sunder | straight ahead and breaks a guard; every hit bleeds, and none wounds the head |
| Whirlwind | Hamstring | one low cut that wounds the leg; a cooldown of 8 s |

## Oil

The flask of oil, `oil-flask`, is an [item](#finds) of a third slot, `oil`: it is neither drunk nor wielded but thrown (`throw` of its file: the kind of pool that it spills, its range, its time and its noise). One carries 2 at most. **Two lie in the room `fire`, and one or two in a dungeon,** each in a side room of its own ([finds](#finds)). No guard holds one, and no run begins with one. `5` is held to aim one and let go to throw it ([ui](ui.md)). The code is `packages/sim/src/flasks.ts`.

- **It is thrown** by `use` with its id, at the point aimed at, as a [torch](light.md#carried-lights) is: level with the thrower's feet, 10 m at most, in 0.7 s, past no wall. No windup, and no brain throws one. The refusals are `unknown` to a brain and `supplies` with none left. One asked for in the middle of an action [waits](#asking-too-early), as a drink does. A torch in the other hand stays there. The event is `threw`.
- **It is aimed by holding its key,** as a skill that is placed is ([slowed time](feel.md#slowed-time)). An outline on the floor, as wide as the pool burns, lies where the flask would really come down if the key were let go now and he were free to throw: at most its range from the hand, short of a wall, a shut door, a web or a barrel, and at the height that it would rest at. Beside stone or a shut door the outline is not cut, though the pool is. No body stops it, so it says nothing of who is where. The place is the simulation's answer (`foreseeFlask`), which goes by the rules of the throw itself, writes nothing of the run and is no part of the hash. Letting go throws the flask there, and a tap throws at once. The guard, a dodge, the hand's work, a skill, a drink or a change of weapon calls it off, with nothing spent. With no flask carried there is no outline and no slowed time: the press says "No flask of oil".
- **It breaks** where it comes down, on whatever is there, and leaves a **pool**: a [thing that burns](light.md#things-that-burn) of the kind `oil`, 1.5 m across and flat, which stops no body, blow, arrow or eye. The breaking is heard 8 m, as a torch that lands is, and the event is `spilt`. A body in the way does not stop it, and it harms nobody.
- **Its oil burns as it lands** where its thrower held a lit torch as he threw, and it is then his doing. Else a lit torch that lies within `landed` (1 m) of it, or a burning arrow at rest within `fire.arrow.near` of its edge, sets it alight, by the nearest: a torch before an arrow.
- **A dark pool lasts for good,** and is set alight as any thing is: by the hand with a lit torch (1 s, heard 4 m), a torch that comes down beside it, a burning arrow or the heat of a fire, which needs only 0.5 s.
- **Burning, it lasts 6 s** and gives the light of a wood fire. It sets alight who has his middle within 0.75 m of its middle, but nobody through stone or a shut door. It is scattered by no blow. Snuff puts it out, and it is dark oil again with the fuel that is left.
- **A door.** Oil that can still burn, with its middle in the box of a door, holds the door open, and so does a flask that flies through it. A pool on the top of a door comes down as the door opens.
- **Nothing is made in a run.** A run needs a pool of the kind for each flask on its floors or in a hand, which is nowhere until its flask has broken. Two thrown on one tick take their pools by where they go, so the order of the list of characters decides nothing.

## Quenching

A skill that states `quenches` puts out a flame from afar (`combat/quench.ts`). In `content/` the Rogue's Snuff alone does: it costs 10 energy, waits 4 s, and lays a circle of 0.6 m up to 8 m off, which lies still from its first tick. **As it becomes active,** on the tick on which its windup ends, one flame goes out in its area, that of a light or of a [thing that burns](light.md#things-that-burn): the one nearest to the middle. Of a light and a thing as near it is the light, of two lights as near the one listed first, and of two things the first by where they stand. A light goes out only if all of these hold:

- It burns, it can be [put out](light.md#lighting-and-putting-out), and no hand holds it. So a torch on the floor goes out, of either side, and one in a hand or in the air does not. A pyre, a shaft, a rune and fungus never do.
- It is of the floor of the area: no more than 2.5 m above it and 0.5 m below it, the [heights of the hand](#the-free-hand). So a flame on another storey burns on.
- Nothing solid stands between the eyes of the user and the flame: no wall, floor or shut door.

A thing is put out only if all of these hold:

- It burns. Its middle, seen from above, is in the area.
- Its flame is of the floor of the area, by the heights of the hand.
- Nothing solid stands between the eyes of the user and its flame.

It [stands whole again](light.md#things-that-burn), with the fuel that is left. A creature that burns is not put out, nor is the light on him, nor a pyre. No hand and no brain puts a thing out.

With no such flame in the area nothing happens. It is not refused: the skill is paid for and its cooldown runs, as with any area that is put down on nobody. One that is broken off before it is active puts nothing out.

The event is `quenched`, as for the hand, and of a thing `putOut`. It tells how far it was heard: as far as the skill is loud, so **not at all** for one that harms nobody. A light that goes out is [news to nobody](senses.md#unexpected-lights).

All skills that become active on a tick are judged before any flame goes out, so two who choose one both put it out, each is told, and the list decides nothing. All that was let go or thrown on the tick lies or flies by then.

**The aim on a flame.** The circle lies on the floor and the camera looks down, so a cursor on a flame points at the floor well behind it. So while the player places such a skill, and while it waits for him to be free, a cursor near a flame on the screen aims at the foot of that flame (`input/things.ts`): within `aim.near` of `content/feel`, a share of the height of the picture, and of two the nearer one. It takes only a flame that the skill could put out and that the player is shown: one that burns, is of his floor, is within the picture and not all [cut](look.md#what-is-in-the-way) from it, and that his eyes have a clear line to. The flame of a light must also be one that can be put out, that no hand holds and that is not in the air. The flame of a thing that burns aims at that thing. Else the cursor aims at the floor, as for any other skill. Range is not asked: the circle of a flame further off is pulled in towards it. This is the game's doing alone: the commands say a point of the floor as ever.

## Effects

A wound, a bleeding, a poison or a strengthening is an **effect**: data in `content/effects`, and the code in `packages/sim/src/effects`. A skill lists the effects that it gives, each with whom: to whom it **hits**, to whom it hits **critically**, or to its own user on **use**, on the tick on which its windup ends. A blow that is blocked, parried, dodged or that takes the last health gives none.

| Effect | What it does | Lasts | Stacks | Given by |
|---|---|---|---|---|
| Bleeding | 1 health every 2 s | 20 s | to 3 | a critical Cleave, Chop, Whirlwind, Stab (the goblin's or the Rogue's), Lunge or Hew; a Sunder |
| Head wound | sight cone × 0.6, sight ranges × 0.7 | until treated | no | Overhead Smash and the brute's Slam |
| Leg wound | speed × 0.7, dodge distance × 0.7 | until treated | no | a critical Sweep; a critical hit of an arrow; a hit of a bolt or of Hamstring |
| Arm wound | windups × 1.25 | until treated | no | no skill yet |
| Poison | 1 health a second | 6 s | no | a goblin's shot |
| Venom | 3 health a second | 8 s | no | Poisoned Blade |
| Blinded | sight cone × 0, sight ranges × 0 | 2 s | no | Throw Sand |
| Hold ground | a blow does not stagger; no dodge | 4 s | no | Hold Ground |
| Burning | 5 health a second; he is [lit](light.md#creatures-that-burn) | 5 s, anew on every tick in flames | no | the flames of a [fire](light.md#fire-that-burns) at once, a [burning arrow](#arrows), or a blow that [scatters](light.md#a-blow-that-scatters) a fire beside him |
| Lit arrow | his next arrow or bolt [burns](#arrows) | 10 s | no | the [free hand](#the-free-hand) at a fire |
| Swiftness | speed × 1.25, dodge distance × 1.3 | 30 s | no | the [elixir](#elixirs) of swiftness |
| Owl's eyes | sight ranges × 1.5, sight cone × 1.25 | 30 s | no | the elixir of owl's eyes |
| Stoneskin | a blow does not stagger; he may still dodge | 30 s | no | the elixir of stoneskin |

- **The numbers.** A character keeps `base`, what content states, and `stats`, worked out from `base` and its effects each time one begins or ends. All multipliers of one number are multiplied. A stack counts once for them. When the last effect ends, the numbers are exactly `base` again. Every rule reads `stats`, so a head wound narrows the [senses](senses.md) by itself.
- **Given again**, an effect starts its time anew and adds to its stack, up to its most. The beat of its harm runs on: or one given more often than it harms would never harm.
- **Harm over time** is taken at the effect's interval, the first one interval after it was first given, times its stack. It goes through `damage()`, no resistance scales it, and it can kill. Once the fight is over it takes no more, so that who has won stands.
- **Treating** takes effects away: the bandage does, for a bleeding and for every wound. A wound stays until then.
- **Rolling out** does too: a [dodge](#dodge) takes away what has `rolledOut`, which burning alone has.
- The dead have no effects.

## Energy

Energy returns at 20 a second once 60 ticks have passed without spending any, and not while the guard is up, which [costs some](#guard). A block spends, as an attack, a feint and a dodge do. It never goes above the character's most.

An enemy has no bar of it. One that is low [looks tired](look.md#tired-enemies).

## Refusals

A skill, a dodge or a hand's work is refused, and said to be, for one of these reasons.

| Reason | Why |
|---|---|
| `unknown` | The character does not have the skill, or carries a [weapon](#weapons) that does not fit him. |
| `cooldown` | It was committed too recently. |
| `energy` | There is not enough. It must all be there at the start, though a skill is paid at commitment. |
| `target` | A target skill, and no noticed enemy near the point aimed at. |
| `held` | A dodge, while an effect forbids it. |
| `supplies` | A bandage, a shot or an item, and no bandage, no arrow of its kind or none of the item is left, or the weapon is not carried. |
| `unhurt` | A bandage, and nothing lies on him that it would treat; or a healing potion, and he is in full health. So none is wasted. |
| `nothing` | A hand's work with nothing to do within reach, a torch to drop or throw and none in the hand, or a swap with no torch in the hand or put away. |
| `full` | A hand's work with nothing to do but a find that he has no room for. |
| `blocked` | A door does not shut: something is in the way. |
| `hands` | The guard, or a skill that needs the hand (`needsHand`), with a torch in that hand. |

## What the player sees

The picture follows these rules and adds none (`apps/game/src/render`, `apps/game/src/hud`). Of an enemy he is shown only what his character [notices](senses.md#what-the-player-is-shown): its body, marking, bar and sparks come and go together.

**Markings.** While an attack can still hit, its area lies level at the height of its owner's feet, the very shape that the hit test reads. So at an edge it reaches out over the drop and on a stair it cuts into the treads, and it does not show how far up and down the blow goes ([height](#height)). It fills from the attacker, or from the middle of a circle, as the windup runs, flashes while it can hit, and is gone in the recovery.

- What the player holds a key to place shows as a bare outline before anything begins ([feel](feel.md#slowed-time)).
- The player's own is clear anywhere: bone while it can be taken back, then hot iron with teeth once committed.
- An enemy's is dried blood, and as strong as the light level half way along its cone, or in the middle of its circle. In the dark there is nothing, nor for an enemy he does not see. It does not change at commitment.

**Bodies.** Each skill has a windup, a blow and a recovery that look unlike each other (`content/looks/` for models, `render/characters/stance.ts` for shapes), and so do a feint, a stagger and death. Neither shows commitment. The player's weapon gleams while it can hit; an enemy's never does, or it would tell when to parry.

**Guard.** The shield comes up in front of the body, the Warrior's and the goblin's alike; the shapes tip it back, so that it shows from above. In the player's parry window it is thrust further out and glints pale gold. An enemy's guard looks the same in the window and after it: its parry is not announced.

**Dodge.** The body leans and ducks the way it goes, and rises in the recovery. While no hit can land, the player's own figure turns pale and cold; an enemy's does not.

**Sparks.** For either side, a star where the blow met the guard: large and golden for a parry, small and dull for a block, red shards that fall for a broken guard. They go by the ticks, so a paused picture holds them. A spark shows as much as the one who guards.

**Bars.** The player's health and energy; the health of an enemy once it is hurt, while the player's character sees it. The row below holds the skills, the guard and the dodge, each with its key, says why one would be refused, and what a dodge costs. Beside it stand the potion, with its key and how many he carries, and above that the elixir. On the other side stands the [weapon](#weapons), for one whom one fits. Once the fight is over, the end screen says who won, or that the player is out, and offers the same seed again or a new one. A dungeon offers the same again or another.

## Noise

A skill that harms, until its recovery, a hit and a blow taken, blocked or parried make the noise of fighting, which carries 20 m. A skill harms by what it states itself: a shot that adds no damage of its own states no harm, as `goblin-shot`, Quick Shot and Crippling Bolt, and its draw and reload make no noise. Aimed Shot states one and is quiet. A dodge carries as far as running, and so does a [landing](#falls) from 1 m or less. A deeper one carries 14 m. A bandage and Hold Ground make no noise. Lighting a light and putting one out by hand are heard as far as the light source says, or for a torch on the floor the rules, and striking the [flint](light.md#the-flint) 6 m; a flame that a skill [quenches](#quenching) is heard as far as that skill.

**Quiet.** A skill states `quiet`, and in `content/` the Rogue's Backstab, and the Hunter's Quick Shot and Aimed Shot, are quiet. The windup and the active part of a quiet skill are not loud, and a blow of it that gets through is no noise of the attacker. The one hit cries as loud as ever if he lives after the blows of the tick. If he has no health left then, no quiet blow of that tick makes a noise of him, whichever of them took the last, so neither the list nor the order of the blows decides anything. A blow of another skill on the same tick is as loud as ever. A blow that is blocked or parried, or that breaks the guard, is steel on steel: both are loud, as with any skill. An arrow of a quiet skill is the same to the one that it hits. The senses hear nothing of the [dead](senses.md#what-is-kept) in any case, so what `quiet` adds to a kill is that the striker is not heard.

**Tread.** A character states `tread`, a factor from 0 to 2 on the noise of its steps, sneaking, walking or running, and of its dodge: 0.5 for the Rogue, 0.8 for the Hunter, 1 for everyone else in `content/`. It is none on the work of its hand, on its fighting or on its fall.

## What the numbers keep

`tests/combat-invariants.test.ts` holds these for every two of different sides who start a fight in the duel room or in `content/fights/`, and again with each other [class](../glossary.md) in the player's place, and with each weapon that fits him, on every [level](levels.md). A change of a number must keep them. An attack is a skill that harms, itself or by its arrow.

| Rule | Unless |
|---|---|
| No attack staggers for so long that the next one, at its quickest, lands in the stagger. | – |
| One attack at least lands sooner after it commits than the opponent reacts, so that its feint can fool. | – |
| Every attack winds up for 3 ticks more than the opponent reacts, at least. | Beyond the duel's two, one that does under 10 damage need not. It is there so that the player can answer: it asks nothing of the attacks of a class other than the Warrior. |
| A parry pays: the slowest attack of the one who parries lands in the stagger. | It asks nothing of one who never parries. |
| A broken guard pays: the quickest attack of 10 damage or more lands in the stagger, after whichever skill broke it. | The Hunter's Crippling Bolt: its recovery is the reload. |

A channel counts from when it is broken off.

## The training dummy

Its brain uses the skills that harm in turn, one every `everySeconds`. It never walks or turns: only the leap of a lunge moves it. A turn waits 12 ticks like any request. If it is still busy then, or lacks the energy, that turn is lost.
