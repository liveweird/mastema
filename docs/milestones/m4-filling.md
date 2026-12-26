# M4, slice 20: filling

Plan of 2026-12-26, written against master `751f6e8`. Every `file:line` was read there. Every number under "Measured" was run in a container, in a throwaway worktree, on a busy machine with at most 4 workers.

Slice 20 of [m4.md](m4.md) reads: "Lights placed on purpose, M3's groups as the fights, treasure in the side rooms, the exit, the brute before it. At most 8 lit lights that cast, within sight of any place, held over the 1,000 seeds. The exit's trigger must keep bodies out of the stair well: a brute in it finds no way out."

It is cut here into eight pull requests, 20a to 20h. The first puts enemies into the dungeon. After each the game can be played.

## 1. Decisions for the owner

Each has a default. Work goes on with the defaults until an answer comes. Every default is content or one small rule, so a later "no" costs one pull request.

**1. Who stands in a dungeon.** It cannot be derived how often a good player should win before potions exist.

- **A (default). A light main path, the harder fights behind the side doors.** Halls from the entrance: one skirmisher; one archer; a skirmisher and an archer; one skirmisher (where there are five halls). The brute alone in the room before the exit. Each side room: an orc warrior or one skirmisher, drawn. 7 to 9 enemies, 6 to 8 fights. The bot, fought face to face: 0 of 400 runs reach the exit. With one smash landed first in every fight: 21 % with four halls (run), about 9 % with five (reckoned from the tables).
- B. M3's groups to the letter (`ambush`, `warband`, `lair` in the halls). The bot passes 0.9 fights in the mean. None of 300 runs passed the third.
- C. One guard in every hall and the brute. 25 % with a first blow in each fight, 0 % without.

**2. Doors into the halls.** `doors.into` of the kind gains `main`.

- **A (default). Yes.** The next hall hears a fight in 0 % of pairs, against 97 % now. 11 to 18 doors a dungeon, against 3 to 8. The price: a goblin on the nearest post hears its door open in 97 % of doors (an orc in 73 %), and a first blow on one who comes to look landed in 36 of 100 on a skirmisher, against 100 of 100 on one who knew nothing.
- B. As now. Each fight brings the next hall's group. The bot that roams fell in 5 of 6 such dungeons within 44 s and felled nobody.
- C. Quieter fights (`noise.fighting` 14 m). The next hall still hears in 51 %, and every fight of M3 moves with it. Not recommended.

**3. `R` and `N` in the middle of a run.** Today they wait for the end wherever two sides stand (`apps/game/src/restart.ts:45`).

- **A (default). At any time in a dungeon,** as in the empty dungeon now.
- B. A second press within 2 s.
- C. Only after the end, as in a fight.

**4. Which way a guard faces.**

- **A (default). Its room's lit fire; in a room without one, its door.** No schema.
- B. The doorway towards the entrance: nobody is ever come upon.
- C. Each post states it (template schema, and the tool).

**5. Leaving.**

- **A (default). `F` at the grate of the well, 2 s, standing.** A blow or a step breaks it. So he may run for it, but not under a blow.
- B. At once, 0.5 s as a door.

**6. Treasure.**

- **A (default). A reliquary at each mark `treasure`. `F` takes it in 0.6 s. The end screen says "Treasure 2 of 3", after death too.** Nothing else: no loot, no inventory.
- B. Also a number on the HUD while he plays.

**7. The length of a run.** Decision B of M4 says 10 to 15 minutes. Measured: start to exit is 101 m in the median, 30 s at a walk, and a fight lasts the bot 16 to 48 s. A run that fights everything is some 4 to 8 minutes.

- **A (default). Leave the size.** Slice 22's bot and the sheet tell.
- B. More halls (`mainRooms` 7 to 9). Every layout changes, and each hall is one more fight that he cannot afford.

**8. A gate on the dearest tick.** `check:cost` holds the mean.

- **A (default). Print it now, gate it in slice 21** with Chrome's numbers.
- B. Gate now at 8 ms.

**Decided from the code, not asked:**

- The generator places the groups, not the game (question 1).
- The exit is a work of the hand in the simulation, and the room states it (question 5).
- "Came with" is by the area at the start, with no new key on a spawn (question 4).
- `markOf` is not touched in M4 (question 4).
- No shaft is hung, so the dust of a shaft stays as it is.
- Guards stand. Nobody roams, nobody sleeps.
- `N` opens a new dungeon by loading the page with another `dungeon=`.

## 2. Context

**Locked by the owner, not reopened.** Death ends the run; restart the same dungeon or a new one. No healing in M4. No loot and no inventory. Enemies do not react to what they neither see nor hear. No enemy sleeps or is switched off by distance. Ammunition is counted. The camera and the markings as they are. Everything in containers. 1,000 µs a tick, never raised. No difficulty band lowered without asking. The owner accepts that runs will rarely be won until potions exist. The first playtest showed that the bot alone misleads.

**Left to this slice by earlier ones:**

| Promise | Where | Here |
| --- | --- | --- |
| The brute in `beforeExit` | `m4.md:451` | 20a |
| "A far route is dear … Slice 20 has to look" | `m4.md:475` | Question 7; printed in 20a |
| "Slice 20 puts the exit's trigger there" | `m4.md:507` | 20f |
| "Slice 20 replaces the count with 'within sight'" | `m4-rooms.md:198` | 20h |
| Unlit lights that he lights can pass 8 near him | `m4-rooms.md:199` | Measured; slice 21's budget |
| A group behind a door hears the fight and comes | `m4-doors.md:909` | 20b, 20c |
| Loops that pass rooms spoil the fights | ADR 0010:81 | Measured: a help, not a harm |
| A brain strikes at what stops the blow | `BACKLOG.md:25` | 20d |
| `markOf` goes by x and z | `BACKLOG.md:26` | Not in M4 |
| The dust of a shaft ends at 0 | `m4.md:497` | Not here: no shaft |

**As the code stands:**

- The generator makes a room with nobody in it (`packages/dungeon-gen/src/emit.ts:151`).
- The game adds the Warrior and his torch (`apps/game/src/dungeon.ts:21-39`) and throws the plan away (`apps/game/src/boot.ts:219`).
- `RULES_VERSION` is 22 (`packages/sim/src/hash.ts:10`), `GENERATOR_VERSION` 3 (`packages/dungeon-gen/src/generate.ts:19`).

## 3. Measured

Seeds 0 to 999 unless said. The bot is `average-player`. Margins are about ±5 points on a share of 300.

**Hacks, named.** The Warrior's start health and bandages, and an enemy's start health, were written into `sim.combat`. In the "train" his health was set back to 100 every tick. No rule allows either. 20e gives the first an honest door.

**A dungeon.** 4 halls in 49 %, 5 in 51 %. 2 side rooms in 49 %, 3 in 51 %. 10 to 23 posts, median 16.

| Halls that a loop lets him pass by | 0 | 1 | 2 | 3 | 4 |
| --- | --- | --- | --- | --- | --- |
| Share of dungeons | 65.9 % | 26.7 % | 4.2 % | 2.4 % | 0.8 % |

The room before the exit is never passed by. The shortest way from start to exit: p10 82 m, median 101 m, p90 117 m, most 134 m. Through every hall: median 116 m, most 152 m. The Warrior walks 3.3 m/s, sneaks 1.5, runs 5.4. A goblin runs 5.6, the brute 3.6.

**Who hears a fight** (300 seeds, 1,051 pairs of halls). A blow is heard 20 m, by a goblin (hearing 1.3) at 26 m of way, by an orc (0.8) at 16 m. A shut door takes 10 m.

| Doors | Doors a dungeon | The next hall hears | Other rooms that hear one fight |
| --- | --- | --- | --- |
| As now (side, exit) | 3 to 8, median 4 | 97 % | 0: 11 %, 1: 39 %, 2: 35 %, 3: 13 %, 4: 2 % |
| Into the halls too | 11 to 18, median 14 | 0 % | 0: 63 %, 1: 36 %, 2: 1 % |
| As now, a fight heard 14 m | 3 to 8 | 51 % | not counted |
| None shut | 0 | 97 % | 1 to 3 in 89 % |

From a hall's middle to the next hall's nearest post: p10 12.7 m, median 18.0, p90 24.1.

**A door and its guard.** A door of a hall to that hall's nearest post: median 3.7 m, p90 5.2, most 8.2. Within a goblin's hearing of a door (7.8 m) in 97 %, within an orc's (4.8 m) in 73 %. Half of a hall's posts lie within 7.8 m of a given door. A side room's door to its nearest stand: median 3.9 m, most 5.1.

**With doors into the halls** (tried in the throwaway worktree only). `check:dungeons`: 30 of 30 passed, 135 s on 4 workers, the slowest test 36 s of its 90. Note that the proof asks the paths, which know no door. `tests/dungeons.test.ts`: 19 passed. The two that failed are the digest and the test that states the old door rule. "Every door can be worked from both sides by every body" held.

**The bot against each kind, by the health he begins with** (300 fights, 200 for threes):

| Kind | From 100 | From 75 | From 50 | From 25 | Left after a win from 100 |
| --- | --- | --- | --- | --- | --- |
| Goblin skirmisher | 84.0 % | 68.0 | 40.3 | 22.3 | 50 |
| Goblin archer | 93.3 % | 83.0 | 61.7 | 38.0 | 64 |
| Two skirmishers | 39.7 % | 26.0 | 11.7 | 5.0 | 40 |
| Skirmisher and archer | 54.3 % | 33.3 | 15.7 | 5.0 | 40 |
| Three skirmishers | 5.0 % | – | 0.5 | – | 27 |
| `ambush` | 8.0 % | | | | 32 |
| Orc warrior | 62.3 % | 49.3 | 26.3 | 7.3 | 45 |
| Orc brute | 62.7 % | 41.7 | 23.0 | 14.0 | 43 |
| `lair` | 6.0 % | | 0.5 | | 24 |
| `warband` | 2.0 % | | | | 15 |

A fight lasts the bot 16 to 48 s in the mean.

**One health through a row of fights, face to face** (400 runs; alive after each):

| Row | Alive after each fight |
| --- | --- |
| Goblin, archer, goblin, goblin, brute | 79.8 %, 49.8, 14.5, 2.5, 0 |
| Goblin, archer, two skirmishers, goblin, skirmisher and archer, brute | 79.8, 49.8, 5.5, 0.5, 0, 0 |
| M3's groups: goblin, two skirmishers, `ambush`, `warband`, `lair` (300 runs) | 80.3, 11.0, 0, 0, 0 |

**A first blow** (100 runs each: the foe stands with its back to him, he comes from 8 m and uses Overhead Smash):

| How he comes | Skirmisher | Archer | Orc warrior | Brute |
| --- | --- | --- | --- | --- |
| No lit torch, sneaks to 3.2 m | lands 100, 15 of 60 health left | dead 100 | lands 100, 59 % left | lands 100, 81 % left |
| No lit torch, sneaks to 2.2 m | lands 36 | dead 83 | lands 100 | lands 100 |
| No lit torch, walks to 3.2 m | lands 6 | dead 99 to 100 | lands 100 | lands 100 |
| Lit torch in hand, sneaks to 3.2 m | lands 6 | lands 0 | lands 6 | lands 29 |

Three facts follow:

- No blow counts as from behind. An attack is heard 20 m from the first tick of its windup (`isLoud`, `packages/sim/src/combat/actions.ts:483`), and the foe has turned before 0.9 s are over. Each took 45, or 36 for the brute, never 67.5.
- A lit torch in his hand gives him away from any side. `seesFlame` has no cone (`packages/sim/src/senses/lights.ts:90`), and goblins see a flame at 24 m.
- A smash on one who knew nothing always lands.

**The fight after such a blow** (300 fights):

| The foe begins at | From 100 | From 75 | From 50 | From 25 |
| --- | --- | --- | --- | --- |
| Skirmisher at 25 % | 98.3 % (75 left) | 96.7 | 87.0 | 73.3 |
| Orc warrior at 59 % | 83.7 % (57 left) | 74.7 | 52.3 | 13.0 |
| Brute at 81 % | 73.0 % (47 left) | 48.3 | 29.7 | 18.0 |

**One health, a first blow in every fight** (400 runs; an archer falls to it):

| Row | Alive after each fight |
| --- | --- |
| Four halls of default A: skirmisher, [archer], skirmisher, brute | 98.8 %, 66.8, 21.3 |
| Five halls with an orc warrior fourth | 98.8, 66.8, 29.3, 6.8 |
| Three skirmishers and the brute | 98.8, 92.3, 76.3, 25.5 |

**Lights.** Counted from every mark, doorway and light: the casters that can light the floor that the camera shows there. Its corners lie 11.6, 11.6, 22.4 and 22.4 m from the target. A caster counts when its reach plus 2.5 m of look-ahead comes to that floor. Heights are ignored, so this is an upper bound.

- Lit at the start, without his torch: at most 6 (3 in 58 seeds, 4 in 396, 5 in 414, 6 in 132).
- Lit or not: up to 11, more than 7 in 435 seeds.

**Cost.** By the method of `check:cost` (the bot in a fight, the fastest of 9 runs of 600 ticks), the default table, 9 to 10 characters, five seeds, both door rules: **30 to 82 µs a tick**. The dearest tick is 0.1 to 1.4 ms in the best run and 3.3 ms in the worst.

| What | Cost |
| --- | --- |
| A quiet tick, the Warrior alone | 2 µs |
| A quiet tick, 9 characters | 39 to 47 µs |
| A quiet tick, every post filled (16 to 20) | 290 to 1,100 µs |
| Making the simulation, the Warrior alone | 64 ms |
| Making it, all four sizes of body | 180 to 200 ms |
| One `hashSim`, alone | 0.2 ms |
| One `hashSim`, 9 quiet | 1.9 ms |
| One `hashSim`, 11 who have all noticed him | about 5 ms |
| One `hashSim`, 16 to 20 | 14 to 18 ms |

The game hashes once a second (`packages/sim/src/replay.ts:68,95`).

**The worst case, the "train".** A Warrior who cannot die walks to the exit past ten enemies in mixed groups.

- 6 to 9 are alerted at once.
- The mean is 390 to 840 µs a tick on a calmer run and 530 to 1,100 on a busier one. The median is 260 to 500.
- The dearest tick is 7 to 45 ms.
- The brains ask 80 to 220 routes: 330 to 710 µs each in the mean, 4 to 6 ms the dearest, at most 2 in one tick, 20 to 140 µs a tick in sum.
- With every post filled (16 to 20 characters) the mean is 1,000 to 2,800 µs: over the budget.

## 4. The eight questions

**1. Who decides which group stands where?** The generator, by a table in the kind of dungeon, with a stream of chance of its own that is drawn after the layout.

- *Why.* The same seed must give the same enemies for "restart the same dungeon". The kind is the home of a dungeon's numbers. The tests over 1,000 seeds ask the generator's output.
- *Chance* decides only which posts are taken and which group a side room draws. Which hall gets which group is its place on the way, so the dungeon gets harder inwards.
- *Contracts.* The kind gains `fights`. The plan gains `fights`. The room's schema does not change: a spawn exists.
- *Versions.* `GENERATOR_VERSION` 4 in 20a, and again in 20f and 20g, where the room gains a key. The pins are `packages/dungeon-gen/test/generate.test.ts:1029-1056` and `tests/dungeons.test.ts:183-190`. No layout of any seed moves, and a test holds that.
- *`RULES_VERSION`:* 22 through 20a and 20b. 23 in 20c, 24 in 20d. None for the exit and the treasure: no setup that exists runs differently, and the kept fights must pass untouched.
- *Ruled out.* The game deciding: a third generator of chance, and nothing over the 1,000 seeds could ask it. The layout's own stream: any change of the table would move every layout. A pool with a budget of threat: no second user yet.
- *Port.* Nothing. The donor places players' seats, not groups in rooms (`grenadiers/core/src/game/generation/generated_v3.rs:171`).

**2. The health arithmetic.** A win costs the bot 36 to 60 health, and he has 100.

- Fought face to face, no order of four fights and the brute is finished: 0 of 400.
- What changes it is the first blow. It takes 75 % of a skirmisher, kills an archer, takes 41 % of an orc warrior and 19 % of the brute, for nothing.
- With it in every fight, default A is finished in 21 % with four halls and about 9 % with five. A loop spares a hall in a third of the dungeons.
- The first blow asks him to put his torch down or out, and to come on one who knows nothing.
- *Measure cheaply before slice 22:* 20e keeps the row of fights as a watched line of `make difficulty`, once face to face and once with a first blow. A late, clumsy scripted player, as in pull request 85, belongs in slice 22.
- *For the owner:* decisions 1 and 7.

**3. Hearing and joining.** As the rules stand the next hall hears nearly every fight, and nothing stops a chain but the reach of sound.

- *The recommended stop* is doors (decision 2). Shutting one behind him is then the player's own tool.
- *While nobody is near* a guard stands at its post, awake, and does nothing. Only the bot has `roams` (`content/personalities/*.json:29`).
- *The way back exists.* After 1.5 s without contact it searches for 8 s, gives up, walks to its post, and is unaware again (`packages/sim/src/senses/awareness.ts:149-151`, `packages/sim/src/brain/decide.ts:713`). It opens doors on the way and shuts none (`packages/sim/src/combat/hand.ts:75-86`).
- *One thing must change.* Today every greenskin in the run is an ally to call and to fear without (`packages/sim/src/brain/others.ts:119`, `packages/sim/src/brain/morale.ts:30`). A lone guard would shout, heard by goblins at 32.5 m, and could flee. 20c narrows both to those it came with.
- *Ruled out.* Roaming guards: `roam.ts` goes by `steer` and opens no door, and without doors the fights would merge at random. Only the caller's group heeding a call: they would hear it and not react.

**4. The brain's flaws.**

- *It strikes at what stops its blow.* `attack` (`packages/sim/src/brain/options.ts:267-290`) never asks the line that a blow needs (`inSight`, `packages/sim/src/combat/hits.ts:65`). Every hall has a brazier and the brute is the last fight, so it is mended in 20d. It is not needed before 20a: a guard that swings at a bowl is a flaw, not a stop.
- *`markOf`* cannot bite in M4. An arrow's mark is among the other side's that the shooter has noticed, and the only adventurer is the Warrior, who has no bow. Move the backlog note to "before a second adventurer or the Hunter".
- *Route cost* is small in the mean and spiky. See question 7.
- *Morale:* 20c.
- *Other storeys.* A guard on a gallery comes down by the stair. The proof already leads every body to every post. No brain throws itself over a rim (`carriesOff`, `packages/sim/src/brain/throw.ts:124`). The side of an open stair is the same flaw as the bowl, and 20d's test asks it in `gallery-hall` and `charnel-pit`. The player's own fall from a gallery costs 30 health: decision C, as meant.

**5. The exit's trigger.** A rule in the simulation: the work `leave` of the hand.

- *Why there.* A recording then ends as the run did, a test in Node can leave, and slice 22's bot leaves by a command.
- *What ends the run.* One of the exit's side leaves (`left`, then `ended` with his side), or the last of that side dies. The death of every enemy ends nothing.
- *What he sees.* The prompt "Leave the dungeon", then the end screen with "You are out", at once.
- *`R`* plays the same dungeon and seed again. *`N`* opens another dungeon.
- *Bodies and the well.* A grate of bars closes the gateway. Nobody gets in, and the brute cannot be stuck there.
- *Ruled out.* A trigger volume in the game: not replayed, and it needs a body in the well. Ending on stepping onto the mark: a dodge would end the run. A solid undrawn box: `tests/templates.test.ts:844` refuses a box that is not drawn, rightly.

**6. Treasure without loot.** A thing at each mark `treasure`. The hand takes it, the simulation keeps that it is taken, and the end screen counts it. It has no light, no weight and no use.

**7. Cost.** With default A the budget holds with room: 30 to 82 µs against 1,000.

- *What scales badly:* pairs in sight of each other (16 to 20 characters cost up to 1,100 µs quiet), `hashSim` (it grows with the square of the characters and with what they know), and far routes (4 to 6 ms each, two in one tick).
- *So:* a test caps a dungeon at 12 characters. `check:cost` gets a line with a fight in a filled dungeon. Its line "walked through" turns the brains off. The dearest tick and one checkpoint are printed.
- *Not built here:* a cap on routes in a tick, rarer checkpoints, a cheaper hash. Slice 21 measures in Chrome first.

**8. What breaks.**

- `R` and `N` are refused while enemies live (`apps/game/src/restart.ts:45`): 20a.
- `N` keeps the dungeon (`apps/game/src/boot.ts:140-156`): 20f.
- The last kill would say "Victory" (`packages/sim/src/combat/hits.ts:356`), stop the prompt of `F` (`apps/game/src/hud/state.ts:328`) and switch off falls and bleeding (`isOver`, `packages/sim/src/characters.ts:149`): 20f.
- The cost line "dungeon 1, walked through" would have its walker killed (`apps/game/test/twelve-catacombs.cost.ts:58-80`): 20a.
- Three tests say a dungeon is empty (`tests/dungeons.test.ts:210`, `apps/game/test/dungeon.test.ts:41`, `packages/dungeon-gen/test/generate.test.ts:257`): 20a.
- The pictures of dungeons may show enemies and more doors: 20a, 20b.
- The bot cannot play a dungeon: it roams and opens no door. That is slice 22's harness.

## 5. The design, stated once

**The filling** (`packages/dungeon-gen/src/fill.ts`, new).

- The halls are the templates of part `main`, in the order of the plan. The one at `plan.beforeExit` gets `fights.beforeExit`. The others get `fights.halls[i]`, counted from the entrance, and the last group again where there are more halls.
- Each side room draws one of `fights.side`.
- The stands of a room are its marks `post` in a drawn order, then its `middle`. The n-th of a group stands on the n-th.
- A guard faces the nearest lit light of its template, or else the doorway of its template's first join, to the nearest of eight directions. That is by comparisons, for a package has no `atan2`.
- Its chance is `createRng(streamSeed(streamSeed(seed, attempt), FILL))`. Rooms go in the order of the plan, a room's group before its posts.
- The plan says which rooms begin with whom: `fights: { placed, spawns[] }[]`.
- The game puts the Warrior first, so his torch stays `carriedBy: 0`.

**Came with.** Those of its side that began in its area, by `createAreaAt` of `packages/sim/src/sound.ts`. In a room without areas that is everyone of its side, as now. It is worked out once in `createSim` and handed to `createViews` as `Other.company`. It is not hashed. `hasAllies` and `missesAllies` ask it. `fearOf` and the parts of a fight keep asking whom it senses, so one who joins a fight is company in it.

**The blow's line.** Before a brain values a blow that does not fly, it asks `view.world.lineOfSight` from the middle of its body to the middle of the foe where it knows him. For a leap it asks from where the leap ends, which `ends` of `brain/throw.ts` already works out by `stride.ts`. With no line the blow is worth 0, "something stands in the way of its blow", and going round is worth more.

**The exit.**

- A room states `exits: [{ position, side }]`: where feet stand to leave, and whose way out it is. `[]` where it has none.
- `dungeon.ts` writes it from the plan's mark `exit` with the Warrior's side, as it writes the Warrior.
- The hand finds the work `leave` at the point over it at eye height, as `handleOf` does for a door. Only one of that side finds it, and only one whom no brain commands, as with shutting a door.
- It takes `combat.exit.seconds`. A blow that lands stops it (`staggers`, `packages/sim/src/combat/hits.ts:101`). A step or the guard lets go of it (`leavesOff`, `packages/sim/src/combat/hand.ts:254`).
- Done, it pushes `left`. The outcome then pushes `ended` with his side.
- A run with an exit is over when one has left or nobody of the exit's side lives. `stepOutcome` and `isOver` ask one function.
- After `left`, a step only counts its tick.
- It goes by the exit's side and not by `control`, so that the bot's twin simulation ends as the real one does.

**The well.** A piece `well-grate`: bars, each a thin box, as the `gate` of `?room=catacomb` has. `crypt-exit` stands it across the gateway between the walls of `stair-head`. The mark `exit` moves before it. The catacomb keeps its open well.

**Treasure.** A room states `treasures: [{ position }]`, and the generator writes it from the marks. The simulation keeps `sim.treasures` (`taken` by whom, −1 for nobody), hashed only where a run has any. The work `treasure` is a picking up, so it takes `hand.pickUp` and makes no noise. No brain's hand finds it. `took` gains `item: 'treasure'`.

**Lights.** "Within sight" is what the shadow budget goes by: distance and the floor that the camera shows, widened by a light's reach. It is not a line of sight, for a light that has lost its shadow shines through walls. The rule holds for the lights that are lit at the start.

## 6. Starting numbers

| Where | Key | Value |
| --- | --- | --- |
| `content/dungeons/catacombs.json` | `fights.halls` | `[skirmisher]`, `[archer]`, `[skirmisher, archer]`, `[skirmisher]` |
| | `fights.beforeExit` | `[orc-brute]` |
| | `fights.side` | `[orc-warrior]`, `[skirmisher]` |
| | `doors.into` (20b) | `main`, `side`, `exit` |
| `content/combat/rules.json` | `exit.seconds`, `exit.noise` | 2 s, 6 m |
| A test | most characters in a dungeon | 12 |
| A test | lit casters within sight, without his torch | 7 (6 today) |
| `check:cost` | budget | 1,000 µs, as it is |

A member of a group is `{ character, personality }`, as a spawn names them.

## 7. The slices

One pull request each, in this order. Every one runs `make check` before its commit, changes its documents in the same commit, and writes its "As built" into `m4.md`. A reviewer on Opus reads 20a, 20f and 20g: they change the shape of stored JSON.

### 20a. Guards at their posts

- **Files.**
  - `contracts/schemas/dungeon.schema.json`, then `make contracts`; `contracts/src/index.ts`.
  - `content/dungeons/catacombs.json`.
  - `packages/dungeon-gen/src/{fill.ts (new), generate.ts, emit.ts, plan.ts, index.ts}`.
  - `packages/dungeon-gen/test/{generate.test.ts, fixtures.ts}`.
  - `apps/game/src/{dungeon.ts, restart.ts, boot.ts}`.
  - `apps/game/test/{dungeon.test.ts, restart.test.ts, twelve-catacombs.cost.ts}`.
  - `tests/{dungeons.test.ts, templates.test.ts}`, `tests/proof/prove.ts`, `e2e/dungeon.spec.ts`.
  - `docs/adr/0010-the-generator.md`, `docs/glossary.md`, `CLAUDE.md`.
- **Do.**
  - The filling of section 5.
  - `dungeonOf` gives `spawns: [warrior, ...room.spawns]` (`apps/game/src/dungeon.ts:39`).
  - `createRestart` takes `anyTime` from `boot.ts`, which knows `options.dungeon`.
  - `GENERATOR_VERSION = 4`.
- **Reuse.** `streamSeed`, `between`, `shuffled` (`packages/dungeon-gen/src/chance.ts`); `withBot` and `timeFight` (`apps/game/test/twelve-catacombs.cost.ts:23`); `withoutBrains` (`apps/game/test/rooms.ts:8`).
- **Tests first, in the package** (its own fixtures, no content):
  - An empty table puts nobody in.
  - The halls get their groups in order, and the last group again.
  - `beforeExit` gets its own group.
  - No two stand on one stand, and the overflow stands on `middle`.
  - A side room draws from the list.
  - Nothing is taken from the order of templates or sockets.
  - Templates, joins and marks of every seed are as with an empty table.
  - Each faces its fire or its door.
  - Then the pins: version 4, the same `PINNED` lines, six new digests.
- **Tests first, in `tests/`** (1,000 seeds):
  - 6 to 8 rooms begin with someone, 7 to 9 enemies, 12 characters at the most.
  - The brute stands alone in the room before the exit.
  - Nobody stands in the entrance, the exit room, a passage or a stair.
  - Everyone stands on a mark of its own room, 1 m or more from any other.
  - The kind names only characters and personalities that there are, and no group is larger than the stands of the smallest room that can get it.
  - The digest again.
- **Tests first, in the proof** (20 seeds): a run begins, and after 60 quiet ticks nobody has lost health or left its stand.
- **Tests first, in the game:** the Warrior is spawn 0 with his torch; a restart works with enemies alive in a dungeon, and still waits in a fight.
- **Cost.** "Dungeon 1 with its people, walked through, no brain at work", and a new line "dungeon 1, a fight in its third hall". Both are held to 1,000 µs. The second prints its dearest tick and one `hashSim`.
- **Verify.** `make check`. Then `make dev` and `?dungeon=1`, `?dungeon=47`, `?dungeon=12`: guards stand at their fires, they come when they notice him, `R` works in the middle of a fight. `make gallery`: look at the dungeon shots. `make e2e`: where an enemy is now in a reference picture, `make e2e-update SPEC=<name>` with the reason.
- **Could go wrong.**
  - A post beside a fire burns its guard: the proof's 60 ticks find it.
  - A guard stares at a wall: decision 4, option C.
  - The first enemy to come into sight stalls a frame: look in Chrome, slice 21 measures.
  - Four more models load, so the dungeon's browser test takes longer.
  - As this slice leaves it, a guard of the first hall may see his torch from the start, and fights chain. That is 20b's.
- **Not here.** No file of `packages/sim`. No template. `RULES_VERSION` stays 22 and `make fights-update` is not run. `content/personalities/average-player.json` is not touched.

### 20b. Doors into the halls (decision 2)

- **Files.** `content/dungeons/catacombs.json`; `tests/dungeons.test.ts` (the door rule at `:295`, the digest); `tests/proof/prove.ts`; `e2e/dungeon.spec.ts` (it expects 3 doors or more).
- **Tests first.**
  - A shut door stands in every doorway into a hall, a side room or the exit room, and nowhere else.
  - With the doors shut no hall hears a fight in the next: the way by `createSound` is longer than `noise.fighting` times the keenest hearing in the table.
  - In the proof: while he stands at the start for 5 s, nobody notices him.
- **Verify.** `make check`, with `check:dungeons` under its 90 s. Play: open a door and see who comes to look; shut one behind him. `make gallery` and the reference pictures.
- **Could go wrong.**
  - 11 to 18 doors are in the picture and under the fade. The backlog's "a door stays whole in a faded wall" shows more often.
  - A guard nearly always hears its door. If the owner finds the entries too loud, the lever is a quieter door for one who sneaks, which is a rule and a version. Put it to him, do not build it.
- **Not here.** No code. No version: a kind's content changes the second digest only.

### 20c. Who came with whom

- **Files.**
  - `packages/sim/src/{sim.ts, hash.ts}`.
  - `packages/sim/src/brain/{index.ts, view.ts, morale.ts, others.ts}`.
  - `packages/sim/test/brain/`.
  - `tests/group-brain.test.ts` or a new `tests/company.test.ts`.
  - `docs/design/ai.md`, `docs/glossary.md`, `CLAUDE.md`.
- **Do.** `Other.company` beside `hostile` (`packages/sim/src/brain/view.ts:99,427`). `hasAllies` and `missesAllies` ask it. `RULES_VERSION = 23`.
- **Tests first.**
  - Two of one side in one area are company, in two areas not, and in a room without areas all are.
  - The list both ways round, as `packages/sim/test/combat/order.test.ts` does.
  - With real content: a lone goblin in its own area never calls and never flees, though another stands next door; a pair in one area calls and fears as before.
  - Break the rule once and see the tests fail.
- **Verify.**
  - `make fights-update`: only `e2e/fights/doors.json` and the kept hashes of the twelve door rooms move. If another moves, stop.
  - `make difficulty`: the five lines print the same counts as before, for their rooms have no areas. Put them in the text.
  - `?fight=doors`: the second goblin still comes through the door. It stands 4 m from the fight and hears it without a call.
- **Could go wrong.** `tests/architecture.test.ts:266` (`DOOR_READS`) may ask for a line. A test of the doors may rest on the first goblin's call: change it to hold that the second comes by the noise of the fight.
- **Not here.** `fearOf`, `roles.ts`, `senses/calls.ts`: one that hears a call still heeds it.

### 20d. A brain strikes only where its blow can reach

- **Files.**
  - `packages/sim/src/brain/{options.ts, throw.ts}`, and `view.ts` if the line needs the foe's height.
  - `packages/sim/src/hash.ts`.
  - `tests/dais.test.ts`, widened or with a sibling.
  - `docs/design/ai.md`, `BACKLOG.md` (remove the item at `:25`), `CLAUDE.md`.
- **Do.** Section 5. `RULES_VERSION = 24`.
- **Tests first.** The measure that the backlog asks for, in every hall template and at the stairs of `gallery-hall` and `charnel-pit`: the Warrior stands still at a place every metre, an orc starts from a post, and within a minute he is hit. Run it before the change: it names the places. In the package: with a box on the line a blow is worth 0 and a reason is given; with a clear line nothing changes; a leap is asked from its end.
- **Verify.**
  - `make fights-update`. If it refuses for `duel-1` or `duel-2`, the change reached the duel: stop and ask. `DUEL=changed` is the owner's.
  - `make difficulty`: all five in their bands. The bot is a brain too, so both sides change.
  - `?dungeon=<a seed with a chapel>`: stand behind the brazier, and the brute comes round.
- **Could go wrong.** A band is left: tune the goblin's numbers, never the bot's, never the band. If that fails, the fallback is to leave the brain and hold the templates free of it by the same test, moving a brazier where it names one. That does not mend a stair's side, which then stays in the backlog. Do not build a second walk: a leap's end comes from `stride.ts`.
- **Not here.** `combat/hits.ts`: the rule of the blow is right, the brain was wrong.

### 20e. A run in numbers

- **Files.** `packages/sim/src/testing/` (an `index.ts` that also gives `hurt(sim, character, amount)`, through `damage()` of `combat/damage.ts:12`); `packages/sim/package.json:8`; `apps/game/test/difficulty/{run.ts, run.measure.ts}`; `package.json:30`; `docs/glossary.md`.
- **Do.** A watched line, in the sense of `kinds.ts:17-24`: it prints and cannot fail. It fights the groups of the kind's table in their order with one health, each in the room of the duel, 400 runs. It runs once face to face and once with each first enemy begun less one smash. Bandages are carried by a copy of the content, not written into the run.
- **Tests first.** `hurt` takes health only through `damage()`. The row is the kind's table: change the table and the row changes.
- **Verify.** `make difficulty` prints its lines. They should be near section 3's. Put them in the text.
- **Not here.** No band and no gate: the owner has set none. The bot through a real dungeon is slice 22's.

### 20f. The exit, and the end of a run

- **Files.**
  - `contracts/schemas/{room,combat-rules}.schema.json`, then `make contracts`.
  - Every `content/rooms/*.json` (`"exits": []`); `content/combat/rules.json`.
  - `packages/dungeon-gen/src/emit.ts` (`exits: []`, version 5, pins).
  - `apps/game/src/dungeon.ts`.
  - `packages/sim/src/{replay.ts, sim.ts, events.ts, characters.ts, hash.ts, index.ts}`.
  - `packages/sim/src/combat/{hand.ts, hits.ts, fall.ts}`; `packages/sim/src/effects/index.ts`.
  - `apps/game/src/{duel.ts, restart.ts, boot.ts}`; `apps/game/src/hud/{state.ts, end-screen.ts}`; `apps/game/src/feel/index.ts`; `content/feel/` where a row is needed.
  - `tools/assets/pieces/doors.mjs`, then `make assets`; `content/pieces/well-grate.json`.
  - `tools/templates/rooms.mjs` (`crypt-exit`, at `:107-135`), then `make templates`.
  - `tests/{templates,pieces-fit}.test.ts`, `packages/sim/test/combat/`, a new `tests/exit.test.ts`, `e2e/dungeon.spec.ts`.
  - `docs/design/{simulation,combat}.md`, `docs/glossary.md`, `CLAUDE.md`.
- **Do.**
  - Section 5.
  - `Setup.exits` only where a room has one, as with doorways (`apps/game/src/duel.ts:83`).
  - `hashSim` takes who left only where a run has exits.
  - The end screen shows at once after `left`, with no `END_DELAY`. Its words are "You are out".
  - `N` in a dungeon loads the page with another `dungeon=` and no `seed=`. Jolt frees nothing by itself, and a fresh page is the sure way.
- **Reuse.** `handleOf` and `seekDoor` as the pattern (`packages/sim/src/combat/hand.ts:100`); `costOf` (`:182`); `listOf` (`:266`); `isBeaten`; `inHand` (`packages/sim/src/combat/reach.ts:40`: within 0.5 m it is at his feet whichever way he faces); the bars of `content/pieces/gate.json`.
- **Tests first, in the package.**
  - One of the exit's side, whom no brain commands, finds `leave` within reach. Another side finds nothing, and a brain finds nothing.
  - A blow stops it, and so does a step.
  - Done, it gives `left` and `ended` on one tick, and then nothing moves.
  - The last enemy's death ends nothing while he lives.
  - His death ends it, with the others' side or `null`.
  - After the last enemy's death a fall still harms him.
  - A run without exits ends as before.
- **Tests first, with content.** In three dungeons `walkTo` leads him to the exit with the brains off, and he leaves. No body gets into the well from any socket of `crypt-exit`. Light passes between the bars and not through them, as `tests/pieces-fit.test.ts:424` holds for the gate.
- **Verify.**
  - `make check`.
  - `e2e/fights/` and `apps/game/test/kept/` are unchanged in the diff, and that is the proof that no version was needed.
  - Play: reach the grate, hold `F`, see the screen. Let the brute hit him at the grate: the work breaks. `R` gives the same dungeon, `N` another.
  - `make gallery` with a shot of the exit.
- **Could go wrong.**
  - A torch thrown between the bars lies in the well. Within reach and with a clear line it can be taken, deeper it is lost. If that happens in play, make the grate one leaf, which hides the stair.
  - `withoutBrains` makes every spawn one whom no brain commands. That is harmless, for leaving also goes by the side.
  - `assets/` is at 16.28 MB of 20.
  - Moving the mark changes the dungeons' digest.
- **Not here.** `stair-head` and `?room=catacomb` stay as they are. No fade and no new effect: the end screen is DOM. No `RULES_VERSION`, unless a kept fight moves: then stop and find out why.

### 20g. Treasure

- **Files.**
  - `contracts/schemas/room.schema.json`, then `make contracts`; every `content/rooms/*.json` (`"treasures": []`).
  - `packages/dungeon-gen/src/emit.ts` (from the marks, version 6, pins).
  - `packages/sim/src/{replay.ts, sim.ts, events.ts, hash.ts, index.ts}` and `combat/hand.ts`.
  - `apps/game/src/duel.ts`; `apps/game/src/scene/` (a new `treasures.ts`, and a thing for `render/cut.ts`); `apps/game/src/hud/{state.ts, end-screen.ts}`.
  - `tools/assets/pieces/furniture.mjs`, then `make assets`; `content/pieces/reliquary.json`, drawn only (the list at `tests/pieces-fit.test.ts:28`).
  - `docs/design/combat.md`, `docs/glossary.md`, `CLAUDE.md`.
- **Do.** Section 5. `picksUp` (`packages/sim/src/combat/hand.ts:247`) takes `treasure`. `treasureOf(sim, i)` for the picture, which draws only what is not taken.
- **Tests first.** He takes it within reach, and it is then gone for everyone. Two hands on one tick: the nearer gets it, whichever is listed first. No brain's hand finds it. The hash moves only in a run that has treasure. Every side room of the 1,000 seeds has one, on its mark. The end screen counts it, after a death too.
- **Verify.** `make check`; the kept fights unchanged; play a side room; `make gallery`.
- **Could go wrong.** It lies in a dark room and is hard to find: look at the picture before adding anything, for a template holds no light without a shadow. A sound for it needs a listener, so it is not in this slice.
- **Not here.** No value, no kinds, no drop from enemies.

### 20h. Lights within sight

It hangs on nothing and may go in at any time.

- **Files.** `tests/dungeons.test.ts:263`; `apps/game/test/light-rules.ts` (new); `docs/design/light.md` or `docs/design/look.md`; `m4-rooms.md` (a pointer).
- **Do.** Replace "7 lit lights that cast at the most" by this: at every mark, doorway and light of the 1,000 seeds, at most 7 lit casters can light the floor that the camera shows there. Take the floor from the camera's own function in `render/camera.ts`, the one that gives the slopes of what the camera hides. Print the tally for "lit or not", which is 435 seeds over 7 today. It does not fail: it is slice 21's budget.
- **Tests first.** The rule against a room made for it: eight lit casters round one place are named, and the same eight 40 m apart are not.
- **Not here.** `render/shadow-budget.ts`. No light is added or moved. No shaft.

## 8. Verification

**Gates,** each before its commit:

- `make check`: all of them, then `check:cost`.
- `make check-dungeons`: alone, while working on the generator.
- `make difficulty`: 20c, 20d, 20e, with its lines in the pull request.
- `make fights-update`: 20c and 20d only, after the version went up.
- `make e2e`, and `make e2e-update SPEC=<name>` with the reason.
- `make gallery`, and look at the pictures.
- `make contracts`, `make templates`, `make assets`, `make format`, where a slice names them.

**By hand,** after 20g, in Chrome with `make dev`:

- `?dungeon=1`: sneak with the torch put down, strike first, fight, take a treasure, pass the brute, leave.
- Die once.
- `R`, then `N`.
- Watch for a stall when the first enemy comes into sight, and for a hitch once a second.

**Slice 20 is done when:**

- Every dungeon of the 1,000 seeds begins with 6 to 8 guarded rooms, the brute before the exit and a treasure in every side room.
- A run ends by death or by the grate, and the end screen says which and counts the treasure.
- `R` and `N` do what the roadmap says.
- No body can enter the well.
- At most 7 lit casters lie within sight of any place.
- The five bands hold.
- `check:cost` holds a fight in a filled dungeon under 1,000 µs.
- The run's own line is printed.

## 9. Risks and fallbacks

| Risk | Sign | Fallback |
| --- | --- | --- |
| Nobody can finish a run | 20e's lines; the owner's play | The table is content: option C of decision 1. Do not touch a band |
| Doors make every entry loud | Play after 20b | Put a quiet door for one who sneaks to the owner; or decision 2, option B |
| 20d moves a band or a kept duel | `make difficulty`, `make fights-update` | Tune the goblin; else hold the templates by the test |
| The far routes hitch | Dearest tick in `check:cost`; Chrome | One far route a tick: a rule and a version. Slice 21 decides |
| A checkpoint hitches once a second | The printed `hashSim`; Chrome | The game's recorder keeps only the last checkpoint in a dungeon |
| A runner drags nine behind him | 390 to 1,100 µs in the train | The cap of 12; slice 22 measures a run |
| A guard burns or stares at a wall | The proof; the shots | Move the post in `tools/templates/`; decision 4, option C |
| A torch is lost in the well | Play | A solid leaf for the grate |
| The pictures change more than meant | `make e2e` | Redraw one by one, each with its reason |

## 10. Documents

**Glossary, new:**

- **Group** (of a dungeon): those whom the kind puts into one room.
- **Stand:** a mark where one of a group begins, a post or the middle.
- **Company:** those of its side that began in its area; whom one came with.
- **Exit** (of a room): where one of its side stands to leave.
- **Escape:** a run that ends by leaving.
- **Treasure:** a thing in a set place that the hand takes and the end screen counts.
- **Well grate:** the bars that close the stair well.
- **Watched** now has one line: the run.

**`CLAUDE.md`, one line each, with its slice:**

- Who stands in a dungeon is `fights` of its kind. `fill.ts` places them from a stream of chance of its own, drawn after the layout: a change of the table moves no layout.
- The game puts the Warrior first, so his torch is `carriedBy: 0`.
- Whom one came with is those of its side that began in its area (`company`). Only them it calls, and only with them it knows fear. A room without areas is one company. This replaces the line on `brain/morale.ts`.
- A brain values a blow only where the blow has a line, and a leap from where it ends.
- A run with an exit ends when one of the exit's side leaves (`left`) or the last of that side dies. The death of all others ends nothing. After `left` a step only counts its tick.
- No brain's hand finds a treasure or the exit.
- A room states `exits` and `treasures`, `[]` where it has none.

**ADR 0010:** the filling and its stream; versions 4 to 6.

**`BACKLOG.md`.**

- Remove "A brain strikes at what stops the blow" with 20d.
- Change the `markOf` item to "before a second adventurer or the Hunter".
- Ideas of this plan, for the owner to take or leave as `[new]`:
  - a post that states which way its guard faces;
  - a guard that turns back to its facing at its post;
  - a quiet door for one who sneaks;
  - a blow from behind that counts, for an attack is heard from its windup;
  - groups drawn from a pool by depth;
  - a sound for a treasure;
  - one far route a tick;
  - a cheaper hash of a run.

## 11. Not checked

- `docs/design/combat.md`, ADR 0007, 0008, 0009 and 0011, and `docs/playtests/` were not read for this plan.
- Nothing was run in a browser: no frame time, no load time with four more models, no Jolt memory over a reload.
- Whether other halls than the chapel have the flaw of the bowl: 20d's first test says.
- A call through two shut doors was reckoned (12.5 m of way), not run.
- The bot was not run with doors into the halls: it roams and opens none.
- The five-hall figure of default A, about 9 %, is reckoned from the tables. The four-hall figure, 21.3 %, was run.
- How the camera's own function gives the floor it shows was not read. 20h takes it from `render/camera.ts`, or from the camera's numbers.
- The look of the grate and of the reliquary is the implementer's, with `make gallery`.
- The cost numbers come from a busy machine. Two runs of the same measure differed by up to three times. The gate's own method, the fastest of nine, is the one to trust.
