# Rules for the simulation

Read `packages/CLAUDE.md` too, and `packages/sim/src/brain/CLAUDE.md` before a change of a brain.

## The tick

- All chance comes from the seeded generator (`packages/sim/src/rng.ts`). `step` runs 60 times a second: it changes state in place.
- The light level is computed in the simulation, never read from the screen (`docs/design/light.md`).
- One tick runs in the order that `step` writes down (`docs/design/simulation.md`). Commands go in, events come out. Raise `RULES_VERSION` with every change that makes the same setup and commands run differently, then run `make fights-update`.
- `hashSim` walks each character's skills: a new key of a skill moves every kept hash, though nothing plays otherwise. Then compare what happens with that key left out.
- The hand is done before anyone moves or strikes, so leaving beats all that comes on its tick. After `left` a step only counts its tick.
- The hands act in the order of the list. What one asks for must not turn on what another did on the same tick: a torch just let go is not there yet (`leftBy`, `carried.ts`).
- `sim.views` is rewritten every tick and is not hashed. What a brain must remember goes in its `Mind`. Every option gives a reason with its score (`docs/design/ai.md`).
- Who is listed first decides nothing. Play a rule that two characters share with the list both ways round, as `packages/sim/test/combat/order.test.ts` does.

## Bodies and floors

- A character's position changes only in `movement.ts`, which moves a body by `stride.ts`: through the sweep, or straight down in a fall to the height that `landingAt` (`footing.ts`) gave. A body left inside a box can never leave it.
- A blow reaches no further up or down than `blowHeight` between the feet (`atBlowHeight`, `combat/areas.ts`); an arrow goes by its flight. A hand's reach has a height too: `isNearHand` and `inHand` take places with a `y`.
- Under what holds a fire up, `world.ground` is that holder's top. The floor under it is `groundAt` with `FLOOR_WIDTH` (`floor.ts`), which the picture asks too.
- What is let go comes down by `restOf` (`rest.ts`), never to y = 0. `sim.bottom` is the floor of last resort.
- A walk stops at an edge; a dodge and a leap go over it. Only characters whose heights overlap stop each other.
- A fall is the action `fall`, begun and ended by `combat/fall.ts` alone. The dead can be in it: what skips the dead must not skip their fall. What staggers, releases or lets go of a torch asks first whether the character is falling.
- What holds a body up is `footingAt` (`footing.ts`, ADR 0009): it stands on what is under its middle. Ask it rather than `world.ground`. `moreThanStep` in `sweep.ts` is the one comparison with `STEP`: write no other. No move takes a body further off its ground, and none ends with it in a box.
- A new question to the world is a method of `IWorldQuery`, and `withDoors` answers it too. What decides a hit is plain arithmetic in the package (`sweep.ts`, `ray.ts`), not Jolt.
- What asks the world about boxes asks the near grid (`near.ts`) and never loops over all of them. It gives them in no order: test each, and let the lower index win a tie.

## Health, skills and arrows

- Health falls only through `damage()` and rises only through `heal()` (both in `combat/damage.ts`). What takes health and is no blow asks `isOver` first. Effects change a character's `stats`, worked out anew from its `base`: never write either elsewhere.
- A skill's `ambush` multiplies the damage of a blow on one whose stage towards the striker is not `alerted`. `add` (`combat/hits.ts`) reads the stage, and `resolveHits` tells the senses only after all blows are dealt: keep that order. An arrow takes that of the skill that loosed it.
- The blow of an arrow is `shotHarm` (`projectiles/ammunition.ts`): the numbers and the gifts of its skill and of its ammunition, added, worked out once at `createSim` (`sim.shots`). A new number of a blow goes into it, and whatever reckons with a shot asks it. The scatter is the skill's, on its line.
- The mark of a shot is `markOf` (`projectiles/course.ts`): noticed, its middle in a clear line from the eyes of the archer, and the nearest to his aim. Without one the shot flies level, and over a goblin.
- Whether a hand takes an arrow is `takes` (`projectiles/ammunition.ts`): one of its skills looses the kind, and it carries fewer than the `most` of `supplies.ammunition`. The hand and `seesArrow` both ask it, so a brain goes only for what its hand would take.
- What a shot goes by is in `projectiles/course.ts`, shared by the loosed arrow and by `foreseeShot`, which only asks: change a rule of a shot there, and give a new one of the flight to both.
- A quiet skill is hushed in two places: `isLoud` (`combat/actions.ts`) and `hushed` (`combat/hits.ts`). The one hit cries after all blows are dealt, if he lives: never ask it blow by blow.
- `tread` multiplies the noise of steps and of the dodge, in `movement.ts` alone. So a character's noise does not tell its pace.
- A skill that harms nobody, gives nothing and looses nothing is no blow (`isBlow`, `combat/areas.ts`): it hits nobody and no brain lists it. What collects hits or moves asks it.
- `packages/sim/test/combat/judge.ts` and `tests/combat-invariants.test.ts` write the rules of a blow a second time: a new factor goes into both.
- A channelled skill is the action `attack` in its windup and recovery and `channel` while it works. What asks whether someone is using a skill must take both (`combat/channel.ts`).
- A character's `skills` change in a run by `wield` (`arms.ts`) alone, for a weapon. What is worked out from them as the run is built is worked out again there, as the brains do (`relearn`).
- No arrow is made or removed in a run: `projectiles/` alone changes its state, and `combat/hand.ts` puts it into a quiver. Whatever draws on `sim.chance` goes in the order of places, never of a list.

## Paths

- Ways round walls come from `createPaths` (`packages/sim/src/paths`, ADR 0008), behind `PathQuery`. A level keeps a passage at least twice the radius and 0.35 m wide, or a route may miss it.
- A cell of the path grid is a node for each height at which one can stand, and a waypoint has a height. Ask `PathQuery.straight`, not a sweep, whether a body walks straight to a place. A way goes only where the movement walks: `paths/walk.ts` follows `footing.ts` and `stride.ts`, so change them together.
- A node of the paths keeps 5 cm from a drop, for a waypoint is passed within 5 cm. `packages/sim/test/paths/walking.test.ts` holds that a body that follows a route comes there.
- The building of the path grid (`paths/grids.ts`) is held to the last bit to `packages/sim/test/reference/floor-grids.ts`. A change for speed never touches that measure; one that is meant to change routes changes it in the same commit.
- The paths take a fire by the height of a node, through `reachesHeight` of `fires.ts`, and from above by the body that asks, through `reachOf` there: the one rule of whom a fire burns.
- A test room for paths needs a floor under its boxes: over nothing there is no edge rule to rely on.
- A question to the paths touches only the cells that it comes to: nothing the size of the grid is cleared or walked over for it. `tests/paths-twelve.test.ts` holds the cost.
- `packages/sim/test/reference/` holds the sweep, the ray, the paths and the hash as they were before they were made faster. It is the measure: never change it to make a test pass. Only what a run hashes, which goes with a new `RULES_VERSION`, is changed in `hash-by-bytes.ts` too.

## Doors and sound

- A door is the box of its doorway, there while it is shut. Only `flipDoor` (`packages/sim/src/doors.ts`) changes one, and it works the ways of sound out again. Fire changes a door in `door-fire.ts` alone: one that has burnt through opens after all hits are dealt, for good, and `flipDoor` throws for it.
- A door that burns stops no light and hides no flame: what asks for a line to a light or a flame asks `sim.lightWorld`, and all else `sim.world`. `hashSim` takes the doors only where a run has doorways.
- A web across a way is a door (`door: 'web'`) that starts shut and is flipped once: `flipDoor` throws on a cut one. A hand's `open` cuts it and is told as `cut`, its `burn` as `burned`, and it muffles no sound.
- A web over a thing is no door and has no box: `sim.webbed` (`webbed.ts`), `null` without one, changed by `bareThing` alone. Whatever finds a treasure or a light for a hand asks `webOver` first. A blow finds it as `webs.ts` says, and no brain does.
- A torch that burns a web is made news again by `flareUp` (`senses/lights.ts`). A blow that harms and looses nothing fells it too: `webs.ts` judges which, and `resolveHits` (`combat/hits.ts`) flips them after all hits are dealt. What asks for a door asks for a web too, unless it says otherwise.
- Only a hand's work asks for a door, before anyone moves; a blow also flips a web, after all have moved. All doors of a hand's tick are judged, then flipped, and only then does anything come loose or fall. A living body or a torch in the way holds it (`blocked`), and one who falls counts all the way down.
- A door's work takes `combat.door`, or `door.quiet` for one whose pace is sneak as it begins (`costOf`, `combat/hand.ts`). The hand keeps its end and its noise, so a later change of pace changes nothing. No brain sneaks: one that did would need the quiet time in its `Lore`.
- Where a hand works a door is `handleOf`, for the hand, the HUD, the senses and the brain. The hand of a character that a brain commands finds no work at an open door.
- Only `senses/doors.ts` decides what one knows of a door (`believeDoor`), by the sight rule at its handle. A brain's `view.world` has the doors as it believes them, and its routes know none.
- A change of the doors leaves every checkpoint of `e2e/fights/` but that of `doors.json`: if another moves, stop.
- What a door holds up comes down in `letDown` (`combat/hand.ts`): arrows by `shakeLoose`, bodies by `fallThrough`, torches by `letDownTorches`. Whatever else takes a floor away calls `fallThrough` too: a body that stands does not fall by itself.
- A sound goes by areas and doorways (`sound.ts`), never a shorter way than the straight one: `isBeyond` rests on that. A place without doorways is one room to the ear. Ask `soundDistance(sim.world, …)`, never work a way out apart.
- No list of boxes, no path grid and no body of Jolt holds a door (ADR 0011). `createSim` alone wraps the world that it is given: ask `sim.world`, never the world that the game made.

## Exits and treasure

- A room states its `exits`, `[]` where it has none. An exit is the box of what closes it, and the hand works on its face where that is nearest (`exitHandle`), not in the middle as on a door. `dungeon.ts` takes the box from the `well-grate` by the mark `exit`. `createSim` takes them only with `combat.exit` in the rules, and `rulesOf` leaves `exit` out of a run without one, so that its setup and what is kept of it stay as they were.
- A run with an exit ends when one of the exit's side leaves (`left`) or the last of that side dies. The death of all others ends nothing. What asks whether a run is decided or over asks `exits.ts`, never `contested` alone.
- No brain's hand finds the exit. A blow or an arrow that gets through to a body breaks off its leaving, whatever it staggers (`land`, `combat/hits.ts`), so what asks whether a blow stopped him reads `hit` and not `staggered` alone.
- A room's `finds` are as its treasures, but only for one whom it fits and who has room for what lies there, by the slot of its item (`canCarry`, `finds.ts`). One that states `heldBy` lies nowhere while its holder lives, and then by his body (`drop-place.ts`, worked out anew at every asking, so no state): whether a find lies, and where, is asked of `liesAt` alone, which allocates nothing, and never of `places` or `takenBy`. Only a run with finds or carried items has `sim.finds` in its hash and items in its rules. An elixir's effect is given by `give`, with the drinker as who gave it.
- A room states its `treasures`, `[]` where it has none. The generator writes one at each mark `treasure`. Only a run with treasure has it in its setup and its hash. Its `worth` is carried and no rule reads it: `worthOf` gives it to the game, and it is not in the hash. No brain's hand finds one, and the hand needs no facing for it and takes it before any light that stays where it is: a cursor on a thing that stands up from the floor lies on the floor behind it. Test a new work of the hand from all round, with the aim that a cursor on the thing gives.

## Things that burn

- Whether a thing can catch is `canCatch`, for a door is one only while shut. A wooden door is a thing with a `doorway`: heat gets at it at its leaves (`heatAway`), a hand finds it by its handle, and it shares no light and is no mark.
- A `loose` thing, the pool of a [flask](../../docs/design/combat.md#oil), is nowhere (`away`) and out of `order` until `layPool`, which alone sets the place of a thing and works out anew what warms it. Only `flasks.ts` throws one. Only a loose thing asks for a clear line to whom it burns, and may lie a hair under what lights it.
- No list of boxes, path grid or body of Jolt holds a barrel or a crate: its boxes are `solid` of its placement, `createSim` puts them into the world, and only `remains.ts` takes them out, once it is burnt (ADR 0014). The paths are built with all of them standing, and only `straight` asks the world as it is.
- Only `burnables.ts` changes a stage or a fuel, and only `fire-lights.ts` whose light is whose: it lights a spare through `takeFlame` and `goOut` of `fires.ts` and moves it by `glideTo` of `carried.ts`. A thing without a light still burns: `stepFires` goes by the things, never by their spares. Nothing of fire draws chance.
- A thing's fuel only falls: `ignite` leaves it, `burnOut` takes all of it, and `putOut` of `burnables.ts` is the one way back to whole. What is put out loses its own heat.
- What a blow scatters is `scatter.ts`: `combat/hits.ts` notes it as it collects the hits and does it after all are dealt, before it fells the webs. `Burnables.scattered` is for the picture: no rule may go by it, for the hash leaves it out.
- Which arrows burn is `projectiles/alight.ts` alone, and it is hashed once one was lit (`flames.arrows.used`). A burning arrow is `broken` from the tick on which it rests: ask `arrowFlame` whether it still burns.
- What sets a thing alight besides a hand is in `heat.ts`, and calls `ignite`. What can warm what is worked out once, from the world without its doors (`createBurnables`): a light that could be moved or a new source of heat needs its place there.
- A thing that catches on a tick warms nothing on it, and torches set alight what they come down beside only after `carryLights`. Whatever of fire must not turn on the order of a room's list goes by `order` of `Burnables`.
- The spare lights (`flames.ts`) come last in the list, and only in a run with a fire. Whatever numbers lights by the list of a room goes by the first ones (`isOwn`, `fires.ts`). Their `source` is a copy of their own, whose brightness and reach grow, and it is another as the light is lent anew: never keep it or a number of it.
- Only `senses/fires.ts` writes `known` of `Flames`, the fires that each character knows by sight.
- A character's `stats.fearsFire` is there only in a run with a fire: its type is `Stats`, and a brain reads it through `Lore`.
- A torch that is put away is `stowed`: `carriedBy` still says whose it is. What is in a hand is asked of `torchOf` or `inHandOf` (`carried.ts`) alone.
- A light on one who burns has `burnsOn`, never `carriedBy`: it is in no hand. Ask `bearerOf` (`carried.ts`) where it matters only that a light goes with somebody.
- Flames give no harm of their own, only the effect that `fire.catches` names, at once, and it is then nobody's doing. In the harmless ticks of a dodge flames catch nobody.
- Whether somebody burns is `isAlight` (`fires.ts`), by the effect that `fire.catches` names, and never by whether he has a light. What is hashed of all this waits for `flames.used`: set it with the first change of what follows from the setup.

## Lights and senses

- A light's place changes only in `carried.ts`, and whether it burns only in `fires.ts`. The way of a torch or a flask that is thrown is `endOfWay` there, and `foreseeFlask` (`flasks.ts`) only asks it: a new rule of a throw goes into it, so that the picture's circle cannot lie. What a free hand does is in `combat/hand.ts`. `step` moves carried lights after the hits and before the senses.
- A torch fills the hand of the shield and of the bow. A skill that takes that hand states `needsHand`, as every shot does, and a brain with a shield or such a skill lets its torch fall to fight (`own.needsHand`, `brain/view.ts`).
- `quenches` is done in `combat/quench.ts`, after all hands and commands of the tick: all are judged before any flame goes out. A flame belongs to the floor of the circle by the heights of a hand (`atHandHeight`).
- The flint is what the hand does where it finds nothing else (`seekFlint`, `combat/hand.ts`): a new work goes into `seek` before it. No brain's hand finds it, and a blow that gets through breaks it off, as it does leaving (`isStriking`). `sparked` is for the picture and the ear: no rule goes by it.
- `setLit` takes how far the change was heard, and `kindled` and `quenched` tell it: what sounds a light reads the event, never its source.
- A goblin's torch is a torch as the player's, by the user's word: no rule of where one falls or what it sets alight asks who carried it, but for whose doing a fire is.
- Only `packages/sim/src/senses` writes what one character knows of another. A brain learns of others through `recall` alone, never from `sim.characters` (`docs/design/senses.md`).
- Only `senses/tending.ts` writes what a bearer knows of the dark lights (`sim.tending`, `null` in a run without a bearer, which hashes nothing of it). Who bears, and which lights count, are settled as the run is built.
- The senses skip only work whose result is known (`senses/far.ts`, `stirLights` in `senses/lights.ts`). A new way to notice another that goes neither by sight nor by his noise needs its case in the skip of `stepSenses`, as a landing torch has. A new way in which a light can change must make `stirLights` count it.

## Tests

- A check that runs on every tick of many random fights compares first and calls `expect` only on a difference: `expect` is slow.
- Tests that need a world use `FakeWorld` from `@mastema/sim/testing`.
- In tests of the rules, draw numbers with `between` from the test fixtures, never `fc.double`, whose values are nearly all next to 0. For a rule that matters, break the code once and see the test fail.
