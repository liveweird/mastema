# The simulation

The rules of the game are in `packages/sim`. It knows nothing of the screen. The game, the tests and the bot use it in the same way.

## Building and stepping

`createSim({ seed, world, boxes, lights, rules, characters, areas, doorways })` builds a run. `step(sim, commands)` moves it on by one tick. Only `step` changes it, and it changes it in place.

| Part of a `Sim` | What it holds |
|---|---|
| `tick` | Whole ticks since the start. |
| `world` | The world query it was built with, with its [doors](#doors) hung in it where there are any. |
| `lightWorld` | Where light gets through: `world`, but that a [door that burns](light.md#doors-that-burn) is no wall in it. The very `world` where no door can burn. |
| `lights` | The lights, in the order given. See [light](light.md). |
| `characters` | The characters, in the order given. A character's id is its place. |
| `events` | What happened in the last tick. |

Nobody is added or removed during a run. The dead stay where they fell and are flagged.

Each character gets two copies of its numbers: `base`, which never changes, and `stats`, which its [effects](combat.md#effects) change. `createSim` refuses a character that would start within 1 cm of a box or of another character, a light carried by nobody who is there, and a light cone with no direction.

`rules` are what is the same for every character: the numbers of `content/combat`, `content/senses` and `content/groups`, and the effects and ammunition of `content/` by id. A run with finds, or in which somebody carries an item, has the items of `content/` there too, and the skills that their [weapons](combat.md#weapons) give. A simulation with characters needs them, and `createSim` refuses a find or a carried item without its rules, and a skill that gives an effect or looses an ammunition which they do not hold. Of the groups a rule reads only how long a brain keeps to its enemy, and how far from the line of its shot an ally must be.

`boxes` are what is solid in `world`. From them `createSim` builds the path grids, one for each radius among the characters, by which brains find their way round walls ([the brain](ai.md#ways-round-walls)). Without boxes they only steer. The grids come from the setup alone, so they are no state of the run.

## Doors

`areas` and `doorways` are those of a room, and may be left out. A door is the box of its doorway, there while it is shut ([ADR 0011](../adr/0011-doors.md)). One that content calls `shut` is shut at tick 0. A `web` is a door that is whole at tick 0 and, once cut or burnt, never closes again. `webs` are the [webs over things](combat.md#webs-over-things), and may be left out. A run with a web of either kind needs `web` in the rules of combat. By the areas in which they start, `createSim` settles [whom each came with](ai.md#more-than-two).

- **With a doorway,** `sim.world` is the world that was given with the shut doors in it (`doors.ts`), and it tells the [way of a sound](senses.md#hearing) (`sound`). So a shut door stops a walk, a dodge, an arrow, a line of sight and light, and its top is ground. Everything asks `sim.world`, the brains too, so to them a shut door is a wall. The game never asks the world that it made.
- **Without one,** `sim.world` is the very world that was given, and the run hashes nothing of doors.
- **The paths** get the world as given: a route goes through every doorway.
- **The state** of a door is whether it is shut and the tick of its last change, -1000 at the start, and in a run with a web across a way or a door that can burn whether fire took it. One function changes it (`flipDoor`), and it works the ways of sound out again. `doorOf` reads it. A web over a thing keeps the same three of its own, which `bareThing` alone changes and `webOf` reads (`webbed.ts`).
- **Who changes it.** A door the work of a hand ([combat](combat.md#doors)), and fire (`door-fire.ts`). A hand's work is done in step 5, so a door opens or shuts before anyone moves, flies, strikes or looks on that tick. A door that has [burnt through](combat.md#doors) opens in step 9, after every hit of the tick is dealt, and for good. A web falls to a blow as well, in step 8 after every hit of the tick is dealt, so it has stopped every blow of that tick.

## Things that burn

`burnables` are the [things that burn](light.md#things-that-burn) of a room, each with its light source and the height of its piece, and may be left out. A run with them needs `fire` in the rules of combat, and `createSim` works out once what each can be warmed by. `burnableOf` reads how one stands. A barrel or a crate has its boxes with it, `solid`, and no world and no list of boxes holds them: `createSim` puts them into the world that it is given, and one that is burnt leaves it ([ADR 0014](../adr/0014-what-burns-away.md)).

With `fire` the rules need `bodyFire`, the light source of [one who burns](light.md#creatures-that-burn). Then a run with such things or with a light that burns gets the dark lights that are there to be lent, after those that it was given. A run without either has none of this and hashes nothing of it. One with a pyre alone hashes nothing of it until somebody stands in flames. A character states its [fear of fire](ai.md#fear-of-fire), `fearsFire`, only in a run with a fire: the game leaves it out elsewhere, so such a run is as it was.

## Leaving

`exits` are those of a room, and may be left out. An exit is the box of what closes a way out, such as the grate of a well, with the side whose way it is: one of that side leaves the run by it, and doing so is work of [the free hand](combat.md#the-free-hand). A run with one needs `exit` in the rules of combat, and a run without one has none there, so that its setup, its hash and what is kept of it are as they were before there were exits.

- **The end.** A run with an exit is over when one has left, or nobody of an exit's side lives. The death of all others ends nothing: until he leaves, a fall and harm over time still take health. `exits.ts` asks this for all of the run (`isDecided`, `isOver`). The events are `left` and then `ended`, on one tick, with the side that left as the winner. Where the last of the side dies, the winner is a side that is left, or `null`.
- **After `left`** a step only counts its tick: no flame flickers, no brain thinks, no command is taken and nothing is told. On the tick of leaving, everyone who lives lets go of what he was at and lowers his guard, and what lies on the one who left ends without a word.
- **Who wins a tick.** The hand is done in step 5, before anyone moves, flies or strikes. So one whose work ends on a tick is out of all that comes on it: a blow, an arrow, a fire, bleeding, his own step or dodge. A blow or an arrow that gets through to his body a tick earlier breaks it off, whether it staggers him or not (`combat/hits.ts`), and the work is lost. Of two hands done at exits on one tick, the nearer to its own exit leaves (two as near go by their places), and the list decides nothing.

`treasures` and `finds` are those of a room and may be left out too. They end nothing: what a run keeps of them is who took each ([treasure](combat.md#treasure), [finds](combat.md#finds)), and of the finds which items each carries. A find that somebody [holds](combat.md#drops) lies by his body once he is dead: that place is worked out from the body and the world, and kept nowhere.

## The order within a tick

1. The events are emptied, and every noise.
2. Flames flicker.
3. Brains give their commands.
4. The commands are taken: first the brains', then the caller's, which therefore win.
5. Actions and timers. Then the skills that became active [quench](combat.md#quenching) their flames.
6. Movement.
7. Arrows are loosed and fly.
8. All hits of the tick, those of arrows too, are collected and then resolved together. Then what burns and was struck is [scattered](light.md#a-blow-that-scatters), and the webs that were struck fall.
9. Heat [warms](light.md#things-that-burn) what stands near a fire, by the stages as they are after the hits, before any fuel is taken: one that was [scattered](light.md#a-blow-that-scatters) in step 8 warms nothing any more. What is warm enough catches. What burns uses its fuel, and a door with none left opens for good. A barrel or a crate that is burnt, by then or by a skill or a blow of this tick, falls apart, and what it held up comes down. Then fires scorch who stands in them, and who has stood in them for long enough catches fire. Effects work: harm over time is taken, and what has had its time ends.
10. The dead are counted.
11. Carried lights move to their carriers, as those do that burn on somebody, and thrown ones fly. A [flask](combat.md#oil) at the end of its way breaks. A torch that came down on this tick sets alight what is beside it, and which doors stop light is settled by what burns now. Then the lights of what burns are seen to: one that burned on a creature which burns no more goes out, one whose thing is burnt goes on or goes out, the things that caught on this tick get one, then the creatures that have none, and each lent one moves and grows.
12. Senses.
13. Energy.
14. Outcome.

Once one has left the run, a step counts its tick and does none of these ([leaving](#leaving)).

So a guard raised or a dodge started on the tick of a hit still counts.

Steps 3, 5, 7 to 10 and 12 to 14 are in `brain/`, `combat/`, `projectiles/`, `effects/` and `senses/`. [Combat](combat.md) has the rules of steps 5, 7 to 10, 13 and 14, [light](light.md) those of step 11, and [senses](senses.md) those of step 12. [The brain](ai.md) has step 3. Each folder keeps its own state, one entry for each character, and describes it for the debug hook.

## Commands

A command states what one character wants.

| Command | Says | Holds |
|---|---|---|
| `move` | A direction on the floor and a pace: sneak, walk or run. A direction of 0, 0 stands. | Until the next `move`. |
| `aim` | A point on the floor to turn to. | Until the next `aim`. |
| `guard` | Up or down. | Until the next `guard`. |
| `use` | A skill, or an item: a [potion](combat.md#potions) to drink, a [weapon](combat.md#weapons) to change to or from. | Asks once. |
| `dodge` | | Asks once. |
| `interact` | To pick up an arrow that it [can carry](combat.md#arrows) or a torch within reach, to put out a light or to light one, to open a door or to shut it. | Asks once. |
| `swap` | To put the torch in the hand away, or to take the one put away: see [the second hand](combat.md#the-second-hand). | Asks once. |
| `throw` | To throw the torch at the point aimed at, or straight ahead. | Asks once. |
| `drop` | To let the torch fall. | At once. |

Only the newest `use`, `dodge`, `interact`, `swap` or `throw` is kept. While the character is busy it waits, for up to 12 ticks: see [combat](combat.md).

## Events

The picture, the sound and the tests read `sim.events` after every tick. The next tick empties the same list and fills it again. The kinds are those that `content/feel` answers.

## Turning and walking

All characters turn first. Then they move one after another: those that [fall](combat.md#falls), then those that dodge, then those that walk, then those that leap, each in the order of their ids. So where a dodge and a leap would take the same room, the dodge has it, whoever is listed first. A dodge and a leap go by the same sweep and slide as a step, but end at a body that they go straight at. Each takes its [height](#the-ground) right after its own move, before the next one moves. The tick on which a body lands is its move of that tick.

- **Turning.** A character turns towards its aim by no more than its turning speed allows. It turns before it moves.
- **Pace.** It moves at the speed of its pace. It runs only when the way it moves is within the run angle, 45 degrees, of where it faces. Otherwise it walks.
- **Sweeping.** The body is swept along the move by the world query, which answers with exact arithmetic (`sweep.ts`, [ADR 0004](../adr/0004-physics-engine.md)). It is swept grown by 1 cm. So it stays 1 cm clear of every box, square to the surface, at whatever angle it comes. The sweep looks only at the boxes that the near grid (`near.ts`) finds about the move. Of two boxes that stop a move alike, the one that comes first in the list counts.
- **Sliding.** What it meets takes away the part of the move that goes into it. The rest goes along the surface. There are at most 3 sweeps in a tick.
- **Never back.** A slide that would turn back on the move ends it. So a body rests in a corner and does not shake.
- **Others.** Another living character stops a body just as a box does, 1 cm short. Only one whose height overlaps the body's own counts: not one on a floor above or below. A step slides round it. A dodge or a leap ends there if, where the two touch, it goes within 45 degrees of straight at the other; more to the side it slides past. Nobody is pushed. Two whose middles are nearer than their two radii came to overlap by a fall: neither stops the other until they are apart, so that a small pit cannot hold both for good. Until then one can walk through the other. Where two that move in the same way want the same space, the lower id gets it.
- **The dead** do not move and are not in anyone's way.
- **One home.** The move of one body in one tick is `stride.ts`: the sweep, the slide, the others, the footing and where a fall begins. The movement makes every move by it, and a brain asks it where a dodge or a leap would take its body ([the brain](ai.md#stairs-edges-and-floors)). It writes nothing but the body that it is given.

## The ground

`world.ground(radius, at)` says what lies under a body (`ground.ts`, [ADR 0009](../adr/0009-height.md)). The movement asks it, so a body goes up and down as it moves. A body that does not move keeps its height.

- **The answer** is the highest top, no more than a step above `at`, of a box under a disc of that radius about `at`, however far below it is. With nothing there it is `-Infinity`. A radius of 0 asks under a point.
- **A step** is judged as the sweep judges it, by the same test (`moreThanStep`). So a box that stops a body from a place is never its ground there. What is exactly 0.3 m higher is within a step at every height, whatever the rounding.
- **Under** is the sweep's measure of how deep a disc reaches into a footprint. The border counts, whatever the rounding: a point on a face of a box, or a disc that only touches an edge, lies over it.
- The game and `FakeWorld` use the same code, on the grid that they share with the sweep and the ray.

### What carries a body

`footingAt` (`footing.ts`) says what a body has under it where a move takes it, and at what height it then stands. It is the one home of the rule.

| Footing | When | Height |
|---|---|---|
| `ground` | The ground under its middle is at most a step above or below its feet. | That of the ground. |
| `hang` | Not so, and something within a step lies under its disc, grown by 1 cm as it is swept. | As it was. |
| `drop` | Neither. | As it was. |

- **On its middle.** A body stands on what is under its middle. A low thing that its disc only brushes does not lift it, and it does not stand in the air beside an edge.
- **An edge.** A walk takes no body further off its ground than it was: not from `ground` to `hang` or `drop`, nor from `hang` to `drop`. So a walk stops at an edge, and one who hangs on a rim can walk back. In a world with nothing in it there is no ground and no edge.
- **Over an edge.** A dodge and a leap go on over a rim, and begin a [fall](combat.md#falls) where the disc reaches nothing within a step. The way is looked at every 1 cm, so that no pit is skipped that is 1 cm or more wider than the swept body. A narrower one is often crossed. Where there is nothing lower to come down on, the edge stops them as it does a walk: at a floor that just ends they do not go on to hang.
- **Along an edge.** A move that an edge forbids is tried along x alone and along z alone, the longer first, and the body stays if neither holds. Every edge runs along x or z, so that is a slide along it.
- **Room.** After a step up or down the sweep is asked at the new place and height. A move that would leave the body in a box, under a low ceiling or beside a box that it was passing over, is not made.
- **A stair** is a row of boxes, each solid down to the stair's foot and each overlapping the next by 5 cm. A tread rises 0.125 m on a run of 0.3 m. The disc of the widest body meets no riser that is too high before its middle is over the next tread.
- **Paths and brains** go by the same rule: a [way](ai.md#ways-round-walls) is one that the movement walks, and a brain reckons with [stairs and edges](ai.md#stairs-edges-and-floors).

The other rules that go by height are with their own: how far up and down a blow and a hand reach and where an arrow comes down in [combat](combat.md#height), torches and fires in [light](light.md#carried-lights), the post in [senses](senses.md#stages). What comes down, an arrow or a torch, comes to rest on what the ray straight down meets, or with nothing there at `sim.bottom`: the lowest top of the boxes, or 0 if that is higher (`rest.ts`).

## Noise

A character's noise is how far the loudest thing it did this tick carries. Walking sets it from the pace, times the character's [tread](combat.md#noise). One who stands, or who is held where it is, makes the noise of standing. Fighting is louder: see [combat](combat.md).

## Replay

The same build, setup and commands give the same run, tick for tick.

- **Chance.** The seed gives each light a generator of its own. A second root, half the generator's cycle away, gives each character one. So a new character never changes a flame. The rules have a generator of their own, `sim.chance`, a quarter of the cycle away from both, so that no flame and no brain changes what a rule draws. The scatter of a shot and what becomes of an arrow draw from it.
- **Arithmetic only.** Code in `packages/*/src` adds, subtracts, multiplies, divides and takes `Math.sqrt`. The other functions of `Math`, and `**`, may give different last bits in different engines. Lint refuses them. `angles.ts` gives sines and cosines.
- **The hash.** `hashSim` turns the state into one number of 32 bits: the tick, the lights, the characters, what combat, senses and brains keep, the effects, the arrows and the generator for rules, and in a run that has them the doors, the webs over things, the things that burn, the flames on creatures, the lights that are lent and the fires that each character knows by sight, the treasure, and the finds with the items that are carried. A run with a [flask](combat.md#oil) hashes the places of its pools and the flasks that were thrown too, and one with a [bearer](ai.md#lighting-again) of a torch what each bearer knows of the [dark lights](senses.md#dark-lights). It reads every key, so new state is counted without being named. It throws on what it cannot read, such as a `Map`. The world, the paths, the rules and the events are left out. It does not tell -0 from 0, for a command written to a file loses the sign. The number is that of FNV-1a over every byte, and the code takes short cuts to it: a number, or a half of one, whose bytes are all 0 is one multiplication, and the keys of an object are sorted once for each shape. `packages/sim/test/reference/hash-by-bytes.ts` walks every byte and is the measure.
- **The rules version.** `RULES_VERSION` goes up with every change that makes the same setup and commands run differently. A recording of another version is not replayed. Changing `content/` does not raise it: a recording holds its own numbers.
- **A recording** (`replay.ts`) is plain data: the version of its own format (`RECORDING_FORMAT`), the version of the rules, the id of the room for whoever reads it, all that the fight was made from, its length, the commands of each tick that had any, and a checkpoint each second and at the end: a tick and its hash. Of a saved run that was taken up again it has, for the part that was run again, only the checkpoints of the save. The boxes stand for the world, so whoever replays it builds the world from them. `replay` runs it again and names the first checkpoint that comes out otherwise. Before that, `checkRecording` refuses a file of another format or of other rules, one longer than an hour, and one whose ticks are out of order or whose last checkpoint is not on its last tick. Without this a broken file would pass for a perfect one.
- **The file of a run** (`apps/game/src/save/`, `contracts/schemas/save.schema.json`) is a recording of a dungeon that names its seed and class and carries no setup, which is built again from `content/`. It keeps a fingerprint of that setup, a checkpoint every 10 seconds and on the last tick, and its commands packed in chunks that each decode alone. Reading one never throws: it refuses a file that cannot be read, of another format, of other rules, of another generator or of other content, and looks at the versions before anything else. Reading replays nothing: a checkpoint that differs shows only in the replay.
- **The kept fights** are in `e2e/fights/`: two or three duels, of the bot (see [ai](ai.md)) and of a scripted player who does what the bot never does, with their commands written down as a player's. They are the shortest that together show everything: each side wins once, both use every verb and every skill but the two for a crowd, a guard breaks, someone is hit from behind and someone searches. Tests replay them in Node and in the browser. When one no longer reaches its checkpoints, the rules have changed: raise `RULES_VERSION` and run `make fights-update`, which refuses while the version is still the old one. It cannot run a fight of another format, so never change the format and the rules in one step.
  - `catacomb.json` has a brain on each side and no commands. It holds the brain of the Warrior and the light that he carries.
  - `group.json` is the bot against two goblins, with its commands. It holds those two: Whirlwind and Hold Ground.
  - `archer.json` is the bot against a goblin and an archer. In it an arrow hits, and one is picked up again.
  - **What they do not hold:** light in cones. The shafts of the catacomb are so narrow that no fight in it goes otherwise without them. Only the unit tests of the light watch over those.
- **The kept hashes** of the measuring dungeon (twelve catacombs side by side, `apps/game/test/tiles.ts`) are in `apps/game/test/kept/`: one for each second of 30 seconds, with a brain for everyone, in Jolt. That run is built from `content/`, so the file also keeps a fingerprint of its setup. `make fights-update` writes it, and refuses while the setup and the version are the same and the hashes are not. The browser does not replay it. In Jolt only an arrow asks the ray, and there is none here, so these hashes do not hold the ray.

## How the game drives it

`apps/game/src/duel.ts` owns one fight. It builds the simulation from a room, and for each tick it takes the commands of the keys and the mouse, steps, and tells its listeners. It keeps what an event says only once and the picture asks on every frame: who died when, and how the fight ended. A restart builds a new simulation on the same world, with the same seed or a new one, which the game writes into the URL. It writes down every command that it gives, and `duel.recording()` returns the running fight as a file.

- **The class.** The player of a room, a fight or a dungeon has the character and the bot of the class that `class=` names (`apps/game/src/classes.ts`), whatever content puts in his place: `withClass` of `duel.ts`, and `dungeonOf`. An unknown name gives the Warrior. A shot takes no class from the address: it is the Warrior's unless it names one. `N` keeps it.
- **Time.** Each frame runs the ticks that are due, at most 5. The part of a tick left over says where to draw each character: between where it was before the last tick and where it is now. Paused, it is drawn where it is now.
- **Commands.** `move`, `aim` and `guard` are given only when they change. A key pressed and released between two ticks still counts for one tick. When the window loses focus every key is released, so he stands and lowers his guard.
- **Screen and floor.** WASD is relative to the screen. The cursor's point is where the ray through it meets the floor at the height of the player's feet, seen by the camera as it stands after the last tick. The camera follows the player and looks ahead ([The camera](look.md#the-camera)), so the point moves with it, and the aim is given again while it does. A cursor on a thing that the skill aims at gives the place of that thing instead: a [flame](combat.md#quenching) or a [figure](combat.md#the-mark).
- **Events.** `sim.events` is filled again each tick, so listeners read it after every tick, not once a frame.
- **The picture never changes the simulation.** What it draws between ticks it keeps to itself.
- **Reading every frame.** `actionOf`, `attackOf`, `vitalsOf`, `cooldownOf` and `refusalOf` say what the picture draws. The first three write into an object that is handed in, so that a frame allocates little.
- **The HUD** is DOM over the canvas. Paused, it shows only with `hud=1`, so that reference pictures hold only the canvas.

The debug hook gives `frame(tick)` and `run(tick)`, `play(commands)`, `state()`, `hash()`, `events()`, `lightLevelAt`, `recording()` and `replay(file)`. See `apps/game/src/debug-hook.ts`.

