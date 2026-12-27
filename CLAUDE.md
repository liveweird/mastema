# Mastema: rules for agents

A dark fantasy dungeon crawler for the browser, built with PlayCanvas and TypeScript. The plan is in `docs/roadmap.md`, the current milestone in `docs/milestones/`, decisions in `docs/adr/`, the words we use in `docs/glossary.md`.

## Nothing on the host
Never install anything on the machine. Node, npm, `tsc`, ESLint and every other tool run in the `dev` container. You need only Docker, Make and Git LFS. The host Make is 3.81, so keep the `Makefile` simple.

## Make targets
- `make check`: every check, in parallel, and then `check:cost` alone, for beside the others it times them too. Run it before each commit. CI runs the same checks, shared out over eight machines.
- `check:cost`, a part of `make check`, times the two measuring dungeons, twelve catacombs and twelve rooms with doors, and dungeon 1, without coverage and fails at 1,000 µs a tick (`apps/game/test/twelve-catacombs.cost.ts`). It fails too when one tick of the fight in the third hall of dungeon 1, checkpoint and all, takes 8 ms (`apps/game/test/dearest.ts`). Never raise either without asking.
- `check:dungeons`, a part of `make check`, asks the paths about the dungeons of 1,000 seeds, the rules of a room about the first 20, and of some of them whether everyone can stand where he is put and nobody notices the player for 5 s (`tests/proof/`). It also takes a Warrior who cannot die through every room of 80 dungeons and out, with everyone awake (`tests/proof/way.ts`). A failure names its seed and its URL.
- `make check-no-browser`: all but the browser tests and the thousand dungeons. `make check-dungeons`: these alone.
- `make test`: unit tests only.
- `make dev`: the game at http://localhost:5180. `make build`: its production build.
- `make e2e`: the browser tests, or some of them with `ARGS=e2e/duel.spec.ts`.
- `make e2e-update SPEC=duel`: redraw one reference screenshot after an intended change to the look. Look at the new picture and give the reason in the pull request.
- `make gallery`: draw every named shot into `reports/gallery/`. Look at the pictures after a change to the look.
- `make difficulty`: the bot fights 2,000 fights of each kind in `apps/game/test/difficulty/kinds.ts`. Each kind has a band there, 80 % to 90 % for the duel, and a rate outside its band fails. It also runs the bot through the halls of the dungeon's table with one health (`difficulty/run.ts`) and through whole dungeons (`difficulty/whole.ts`), which are only watched ([ai](docs/design/ai.md#the-bot)). Run it before a pull request that changes `content/` or `packages/sim`, and put its lines in the text.
- `make fights-update`: record `e2e/fights/` and the hashes of the measuring dungeon (`apps/game/test/kept/`) again, after raising `RULES_VERSION`. It refuses while the rules have changed and the version has not. It also refuses to give `duel-1` or `duel-2` other commands or another length: add `DUEL=changed` when that is meant. After a change of `content/` alone, the dungeon's hashes are recorded again without a new version.
- `make format`: reformat code, JSON and YAML.
- `make contracts`: regenerate the types from the schemas.
- `make templates`: rebuild `content/templates/` from `tools/templates/`. Commit the result.
- `make assets`: rebuild `assets/` from `tools/assets/`. Commit the result.
- `make install`: bring `package-lock.json` up to date after editing a `package.json`. Add a package with `make install ARGS="-DE name@1.2.3"`.
- `make shell`: a shell in the container.
- `make stop`: stop this project's containers, including the light room.
- `make clean`: also remove this project's volume, built images and reports.
- `make light-room`, `make light-room-stop`: the frozen speed test.

`node_modules` lives in a named volume. The entrypoint runs `npm ci` only when the manifests or the installed packages have changed.

## Layout and imports
- `packages/sim`: the rules of the game. No engine, browser or Node.
- `packages/dungeon-gen`: makes a dungeon from a seed, a kind of dungeon and room templates. It has a generator of chance of its own: never share the simulation's.
- Who stands in a dungeon is `fights` of its kind. `fill.ts` places them from a stream of chance of its own, drawn after the layout: a change of the table moves no layout.
- `apps/game`: the PlayCanvas app. May import packages, contracts and content.
- `contracts/`: JSON Schemas with generated types.
- `content/`: JSON data only.
- `spikes/`: frozen. Do not change `spikes/`, `docker/spike.Dockerfile` or ADR 0001.

Code in `packages/*` imports only relative paths and `@mastema/contracts`. It never imports an app, PlayCanvas, Jolt or a `node:` module. It compiles with `"lib": ["ES2023"]` and `"types": []`, so `document` and `window` do not exist there. It does not use `Math.random`, `Date` or `performance`: a run must replay from its seed and inputs. Simulation time is whole ticks, 60 a second.

Every package has a `typecheck` script and its own `tsconfig.json` covering `src`. The root `tsconfig.json` covers the tests. A test folder it does not list fails lint. `content` holds no TypeScript, so its `typecheck` script only says so.

## Simulation
- All chance comes from the seeded generator (`packages/sim/src/rng.ts`). `step` runs 60 times a second: it changes state in place.
- The light level is computed in the simulation, never read from the screen (`docs/design/light.md`).
- One tick runs in the order that `step` writes down (`docs/design/simulation.md`). Commands go in, events come out. Raise `RULES_VERSION` with every change that makes the same setup and commands run differently, then run `make fights-update`.
- `packages/*/src` uses no `**` and no `Math` function whose last bits differ between engines, such as sine, `atan2`, `hypot` or `pow`. Use `angles.ts` and `Math.sqrt`. Lint enforces this.
- A character's position changes only in `movement.ts`, which moves a body by `stride.ts`: through the sweep, or straight down in a fall to the height that `landingAt` (`footing.ts`) gave. A body left inside a box can never leave it.
- A blow reaches no further up or down than `blowHeight` between the feet (`atBlowHeight`, `combat/areas.ts`); an arrow goes by its flight. A hand's reach has a height too: `isNearHand` and `inHand` take places with a `y`.
- What is let go comes down by `restOf` (`rest.ts`), never to y = 0. `sim.bottom` is the floor of last resort.
- A walk stops at an edge; a dodge and a leap go over it. Only characters whose heights overlap stop each other.
- A fall is the action `fall`, begun and ended by `combat/fall.ts` alone. The dead can be in it: what skips the dead must not skip their fall. What staggers, releases or lets go of a torch asks first whether the character is falling.
- Health falls only through `damage()` (`combat/damage.ts`). What takes health and is no blow asks `isOver` first. Effects change a character's `stats`, worked out anew from its `base`: never write either elsewhere.
- Ways round walls come from `createPaths` (`packages/sim/src/paths`, ADR 0008), behind `PathQuery`. A level keeps a passage at least twice the radius and 0.35 m wide, or a route may miss it.
- A cell of the path grid is a node for each height at which one can stand, and a waypoint has a height. Ask `PathQuery.straight`, not a sweep, whether a body walks straight to a place. A way goes only where the movement walks: `paths/walk.ts` follows `footing.ts` and `stride.ts`, so change them together.
- A node of the paths keeps 5 cm from a drop, for a waypoint is passed within 5 cm. `packages/sim/test/paths/walking.test.ts` holds that a body that follows a route comes there.
- The building of the path grid (`paths/grids.ts`) is held to the last bit to `packages/sim/test/reference/floor-grids.ts`. A change for speed never touches that measure; one that is meant to change routes changes it in the same commit.
- The paths take a fire by the height of a node, through `reachesHeight` of `fires.ts`, the one rule of whom a fire burns.
- A test room for paths needs a floor under its boxes: over nothing there is no edge rule to rely on.
- A question to the paths touches only the cells that it comes to: nothing the size of the grid is cleared or walked over for it. `tests/paths-twelve.test.ts` holds the cost.
- `packages/sim/test/reference/` holds the sweep, the ray and the paths as they were before they were made faster. It is the measure: never change it to make a test pass.
- A brain takes a blow that does not fly only where the line of the hit to the foe that it fights is clear (`middlesSee`, `combat/areas.ts`), a leap from where it ends (`isScreened`, `brain/options.ts`), and creeps no further than the line lasts (`losesLine`). Without the line it comes round where it knows of a way (`goesRound`). `tests/blows-reach.test.ts` holds this in a sample of the halls.
- How one backs away is `backingFrom` and `backingLook` (`brain/options.ts`). For one with a shot `hasRoomBack` asks `isFreeAhead` (`brain/steer.ts`) along them, as its walk does: never give it a shorter distance, or it neither goes nor shoots. A cornered archer draws on whoever its blade does not reach.
- A skill aimed at oneself is no blow: a brain finds it among its `cares` and not its `Move`s, so the index of a `Move` is not the skill's place among the character's skills. A shot is a `Move` with a `speed`: ask `landsOn` (`brain/shots.ts`) when it lands, never `since + windup`.
- No arrow is made or removed in a run: `projectiles/` alone changes its state, and `combat/hand.ts` puts it into a quiver. Whatever draws on `sim.chance` goes in the order of places, never of a list.
- A room states its `exits`, `[]` where it has none. An exit is the box of what closes it, and the hand works on its face where that is nearest (`exitHandle`), not in the middle as on a door. `dungeon.ts` takes the box from the `well-grate` by the mark `exit`. `createSim` takes them only with `combat.exit` in the rules, and `rulesOf` leaves `exit` out of a run without one, so that its setup and what is kept of it stay as they were.
- A run with an exit ends when one of the exit's side leaves (`left`) or the last of that side dies. The death of all others ends nothing. What asks whether a run is decided or over asks `exits.ts`, never `contested` alone.
- The hand is done before anyone moves or strikes, so leaving beats all that comes on its tick. After `left` a step only counts its tick.
- A room states its `treasures`, `[]` where it has none. The generator writes one at each mark `treasure`. Only a run with treasure has it in its setup and its hash. No brain's hand finds one, and the hand needs no facing for it and takes it before any light that stays where it is: a cursor on a thing that stands up from the floor lies on the floor behind it. Test a new work of the hand from all round, with the aim that a cursor on the thing gives.
- The picture reads treasure through `treasureOf` (`scene/treasures.ts`). A reliquary is a piece without boxes. The HUD counts it only once the run is over.
- No brain's hand finds the exit. A blow or an arrow that gets through to a body breaks off its leaving, whatever it staggers (`land`, `combat/hits.ts`), so what asks whether a blow stopped him reads `hit` and not `staggered` alone.
- A door is the box of its doorway, there while it is shut. Only `flipDoor` (`packages/sim/src/doors.ts`) changes one, and it works the ways of sound out again. `hashSim` takes the doors only where a run has doorways.
- Only a hand's work asks for a door, before anyone moves. All doors of a tick are judged, then flipped, and only then does anything come loose or fall. A living body or a torch in the way holds it (`blocked`), and one who falls counts all the way down.
- Where a hand works a door is `handleOf`, for the hand, the HUD, the senses and the brain. The hand of a character that a brain commands finds no work at an open door.
- Only `senses/doors.ts` decides what one knows of a door (`believeDoor`), by the sight rule at its handle. A brain's `view.world` has the doors as it believes them, and its routes know none.
- A brain opens a door only on a leg of `walkBy` (`brain/doors.ts`): what goes by `steer` alone, as flight and roaming do, never does. Whatever aims after `goTo` keeps the aim that a door took (`out.aims`).
- A change of the doors leaves every checkpoint of `e2e/fights/` but that of `doors.json`: if another moves, stop.
- What a door holds up comes down in `changeDoors` (`combat/hand.ts`): arrows by `shakeLoose`, bodies by `fallThrough`, torches by `letDownTorches`. Whatever else takes a floor away calls `fallThrough` too: a body that stands does not fall by itself.
- The hands act in the order of the list. What one asks for must not turn on what another did on the same tick: a torch just let go is not there yet (`leftBy`, `carried.ts`).
- A sound goes by areas and doorways (`sound.ts`), never a shorter way than the straight one: `isBeyond` rests on that. A place without doorways is one room to the ear. Ask `soundDistance(sim.world, …)`, never work a way out apart.
- No list of boxes, no path grid and no body of Jolt holds a door (ADR 0011). `createSim` alone wraps the world that it is given: ask `sim.world`, never the world that the game made.
- A new question to the world is a method of `IWorldQuery`, and `withDoors` answers it too. What decides a hit is plain arithmetic in the package (`sweep.ts`, `ray.ts`), not Jolt.
- What holds a body up is `footingAt` (`footing.ts`, ADR 0009): it stands on what is under its middle. Ask it rather than `world.ground`. `moreThanStep` in `sweep.ts` is the one comparison with `STEP`: write no other. No move takes a body further off its ground, and none ends with it in a box.
- What asks the world about boxes asks the near grid (`near.ts`) and never loops over all of them. It gives them in no order: test each, and let the lower index win a tie.
- A channelled skill is the action `attack` in its windup and recovery and `channel` while it works. What asks whether someone is using a skill must take both (`combat/channel.ts`).
- A light's place changes only in `carried.ts`, and whether it burns only in `fires.ts`. What a free hand does is in `combat/hand.ts`. `step` moves carried lights after the hits and before the senses.
- Only `packages/sim/src/senses` writes what one character knows of another. A brain learns of others through `recall` alone, never from `sim.characters` (`docs/design/senses.md`).
- The senses skip only work whose result is known (`senses/far.ts`, `stirLights` in `senses/lights.ts`). A new way to notice another that goes neither by sight nor by his noise needs its case in the skip of `stepSenses`, as a landing torch has. A new way in which a light can change must make `stirLights` count it.
- A brain knows of each other as of a tick of its own (`Other.seenAt`), later in poor light. Never reckon that tick from its reaction.
- Nobody commands a group: a brain works out its part from the allies that its own senses show it (`brain/roles.ts`). A sign (`senses/calls.ts`) gives the place of the sign, never that of the foe.
- A brain asks of its floor through `brain/floor.ts`: an edge is a wall to it. No brain throws itself over one: a new move that carries over rims asks `carriesOff` (`brain/throw.ts`) first. It goes by `stride.ts`, as the movement does: never write a second walk for a dodge or a leap.
- Whether a blow reaches from floor to floor is `withinBlowHeight` (`combat/areas.ts`), and a brain asks `isLevel` or `levelBetween`. A new count of others must ask it too.
- Whom one came with is those of its side that began in its area (`company`). It calls only for them, though whoever of its side hears the call comes, and it knows fear only if it came with someone. Turns and parts go by whom it senses. A room without areas is one company.
- Only `packages/sim/src/brain/index.ts` sees the simulation. The other files there get a `View`. A new way of reading the simulation in it needs a line in `DOOR_READS` in `tests/architecture.test.ts`.
- `sim.views` is rewritten every tick and is not hashed. What a brain must remember goes in its `Mind`. Every option gives a reason with its score (`docs/design/ai.md`).
- The bot, `content/personalities/average-player.json`, is frozen and a test pins its hash. Tune the goblin to it, never it to the goblin. A change of the brain changes both, so measure again.
- A game test that moves the characters itself uses `withoutBrains` from `apps/game/test/rooms.ts`, or the goblin joins in.
- A package's tests may not read `content/`. A test of the rules with the real content goes in `tests/`.
- Who is listed first decides nothing. Play a rule that two characters share with the list both ways round, as `packages/sim/test/combat/order.test.ts` does.
- A check that runs on every tick of many random fights compares first and calls `expect` only on a difference: `expect` is slow.
- `tests/architecture.test.ts` guards what a package imports, depends on and compiles against. Only a package's `test/` may also use `vitest` and `fast-check`. No `eslint-disable` or `@ts-` comment.
- Tests that need a world use `FakeWorld` from `@mastema/sim/testing`.
- `fc.assert` returns a promise: `await` it.
- In tests of the rules, draw numbers with `between` from the test fixtures, never `fc.double`, whose values are nearly all next to 0. For a rule that matters, break the code once and see the test fail.

## Contracts and content
- Change the schema in `contracts/schemas/` first, then run `make contracts` and commit the result. Never edit `contracts/src/generated/`. Export a new type from `contracts/src/index.ts`.
- State each unit in the schema descriptions. Every key is required, nothing else is allowed, and every number has a `minimum` and a `maximum`.
- Every number of the game has one home, in `content/`. Import a new file in `apps/game/src/content.ts`, the one door to content.
- A light with `castsShadows: false` must add under 0.03 wherever a box hides it, for the picture cannot shade it. A test names the light that does not.
- Content is checked in tests, not while the game runs. Each folder of `content/` is mapped to its schema in `contracts/schema-of.json`, which the tests, the debug panel and the save endpoint read.
- A piece of a dungeon ends at 2.65 m over its floor or lower, but for the flights of a stair, which end at the next floor. The pieces of `?room=catacomb` that are higher never stand in a template.
- A room template (`content/templates/`) is never turned or mirrored: its walls on +x and +z are low. Its floor and outer walls reach 5 cm past its footprint, and what stands between them does not. `tests/templates.test.ts` holds this.
- `content/templates/` is built by `make templates`. Never edit it by hand: change `tools/templates/` and commit both.
- No box of a template reaches below −0.3 m or above `(rise + 1) × storey − 0.35`.
- A template holds no light without a shadow, at most one lit light and two unlit.
- A face of a template that looks towards +x, +z or up and can be seen is drawn. The rim of a floor over a drop has `floor-edge`.
- A wall over a wall, with no floor between them, stands 2 cm further into the room (`PROUD`, `tools/templates/walls.mjs`). With both faces in one plane, one who falls along them hangs in the air. `tests/two-storeys.test.ts` asks every rim, and `tests/dais.test.ts` whether both orcs reach whoever stands still.
- `packages/dungeon-gen` takes templates in the order of their ids and sockets in the order of their places, and whatever draws on its chance goes in those orders. Raise `GENERATOR_VERSION` when the same input gives another dungeon, and write the new plans and digests into `packages/dungeon-gen/test/generate.test.ts` and `tests/dungeons.test.ts`. A change of a template or of a kind of dungeon changes the second one only.
- One template may lie over another. Their areas never overlap, and touch where one lies straight over the other: an area runs from 0.3 m under its template's lowest floor to 0.3 m under the floor above its highest (`emit.ts`).
- A room states its `areas` and `doorways`, `[]` for both where it has none. A doorway's box overlaps the walls beside it and the floor by 5 cm or more, and every body can work its door from both sides. The rules are in `apps/game/test/room-rules.ts`, which the content test and `tests/dungeons.test.ts` ask.
- The rules of a room's shape are in `apps/game/test/shape-rules.ts`, asked of content and of generated dungeons.
- A doorway of a dungeon is what the join's −x or −z socket states. Which doorways have a door is `doors.into` of the kind: no chance is drawn.
- The template's schema repeats the room's box, piece, light and doorway: change both.

## The game
- The simulation alone decides a light's colour, reach, shadow flag and brightness. `apps/game/src/render/lights.ts` copies them every frame. Calibrate the picture there, never in `content/`.
- Embers end under the lowest floor over their fire (`ceilingAt`, `scene/wall.ts`), or they come out of the floor above.
- What stands at a light is in `apps/game/src/scene/light-looks.ts`. A new fire with the mount `none` needs a look there.
- A floor under a fire is a box 1.5 m or more wide along x and along z (`FLOOR_WIDTH`, `scene/wall.ts`). A narrower box over it holds the fire, of which only the coals are then drawn.
- A light's strength is weighed by its colour, so that surfaces of equal light level that face their light alike look equally bright. Do not correct a dim colour in `content/`.
- Something that is only drawn, such as a torch stand or the arm of a wall torch, is not among the `boxes` of its room and casts no shadow. The picture then agrees with the light level.
- Rooms are content, in `content/rooms/`. `room=` in the URL picks one, and `duel` is the default. Browser tests of M0's room pass `room=torch-room`, whose picture changes only with a reason.
- A fight in `content/fights/` is a room with other spawns, and `fight=` picks one. `roomOf` in `apps/game/src/duel.ts` makes its room. The first spawn is the player's, and a light that the room has carried stays with the same place in the list. The fight's schema repeats the room's spawn: change both.
- A dungeon is a room: `apps/game/src/dungeon.ts` adds the Warrior and his torch to what `generate` made, and `dungeon=` picks the seed. The game puts the Warrior first, so his torch is `carriedBy: 0`. Only the restart and the shots ask whether a room is a dungeon.
- In a dungeon, and where nobody stands against anybody so that no fight can end, `R` and `N` do not wait for an end (`restart.ts`).
- `N` in a dungeon loads the page of another one (`elsewhere` of `createRestart`), so what the page counts starts again. The debug panel restarts in place.
- A test that goes through a dungeon with everyone awake uses `playDungeon` of `apps/game/test/whole-way.ts`: commands alone, and `handOver` of `@mastema/sim/testing` to the brain of the player's personality while someone hunts him. No rule of the game hands a character over.
- The end screen waits for a fall to be seen, but not after an escape: ask `endShows`.
- A test that walks someone across a room uses `walkTo` of `apps/game/test/walker.ts`: commands alone, along the paths.
- `window.__mastema.frame(tick)` steps to that tick and draws it, `run(tick)` only steps. A run only goes forward: reload to start again.
- `duel.recording()` returns the running fight as a file, and `__mastema.replay(file)` runs one.
- Only commands change the simulation, and they reach it through `apps/game/src/duel.ts`. The picture reads the simulation and never writes it. A restart replaces `duel.sim`, so read it each time.
- What a skill hits, and how far it has run, comes from `attackOf` and `areaOf` of the simulation. The game draws them and never works out an area, a phase or a refusal itself.
- An enemy's marking is scaled by the light level where it lies and never shows commitment.
- The picture reads a fight through `actionOf`, `attackOf`, `vitalsOf`, `cooldownOf`, `refusalOf` and `effectsOf`, and passes an `out` object where there is one.
- A run that is left stands still, and its senses with it: what would go on by the frame or a held key asks `duel.ending?.escaped`, as the rings (`render/view`), the outline and the slowed time of a placed attack and the skill row do.
- What only the player may know, such as the parry window or the ticks without harm, goes by `Posed.own`. An enemy's figure never shows it.
- The flash swaps `meshInstance.material` and puts it back. Change a material's properties, never assign another.
- A blade that must be read lies nearly level: its top catches the light, and a face turned to the camera is often dark.
- The HUD is DOM over the canvas. Paused, it shows only with `hud=1`, so that reference pictures hold the canvas alone.
- What a wound does to the picture goes by `render/view/lost-sight.ts` and only for the player's own. `frame.update()` allocates: call it when a wound comes or goes, never each frame.
- `sim.events` holds one tick: read it with `duel.listen`, not once a frame. The input reuses its commands: copy one to keep it.
- A new key is a row in `apps/game/src/input/keys.ts`. No Ctrl, Alt or Cmd.
- What makes the picture of a room is its atmosphere, in `content/atmospheres/`. `plain` draws the reference pictures of `torch-room`, `duel` and the bare room: do not tune it. A new effect gets a name in `apps/game/src/debug/picture.ts`, so that `off=` can turn it off.
- The picture never plays a clip: `render/characters/clips.ts` sets its time from the tick. A new skill needs a clip and its times in `content/looks/`.
- A clip never moves a body: `rig.ts` keeps `root` and `hips` over the simulation's place.
- Only the player's own figure gleams, glints or pales. Every other has one faint glow (`view.glow`), the same on all its parts and at all times.
- What shows of an enemy goes by the player's view (`render/view/`): ask it for `share`, `live` and `poseOf`, never `duel.poseBetween`. Create it before every other listener of the duel.
- Only `startDecoder` in `apps/game/src/assets.ts` imports `meshoptimizer`, which starts WebAssembly at once: call it when there is a model to load.
- Load every piece and texture of a room through `apps/game/src/assets.ts`. A new folder of `assets/` needs a line in its list.
- The picture reads a door through `doorOf` and draws it as it is (`scene/doors.ts`). Its shadow box is there exactly while it is shut. `door-leaf` is never a piece of a room or a template: there it would be solid.
- No model of a room casts a shadow: its boxes do (`scene/shadow-proxies.ts`). Every light gets `LIT_LAYERS`, and one that is carried `CARRIED_LAYERS`.
- The still boxes of a room cast as one mesh for each area (`scene/shadow-proxies.ts`). Each corner is `fround(fround(corner) + fround(centre))`, or the shadow moves by a bit. What comes and goes, as a door, keeps a proxy of its own.
- `e2e/near.spec.ts` holds a frame of a dungeon to 2,000 draw calls. Never raise that without asking.
- A saving of the picture gets a switch, and a test that the same tick is the same bytes without it, within one load: two loads may differ in a few pixels.
- Characters cast shadows through copies of their parts (`render/characters/casting.ts`), which the light level does not count. Nobody who carries a light casts one from a carried light.
- What is drawn of a carried torch stands where `Hands` (`render/characters/torch.ts`) says. `boot.ts` draws the characters before the lights, or the flame trails.
- Who carries what is read from `sim.lights`: the shield then hangs on the back (`torch.shield` of a look), and the light takes `CARRIED_LAYERS`, or `LIT_LAYERS` once it lies. Change them only when that changes.
- `thrown` and `landedAt` of a light are read only through `apps/game/src/flight.ts`.
- What lifts a figure out of its surroundings (`render/characters/lift.ts`) goes by the light level alone and is nothing in the dark.
- After changing `bones` in a look, write down the strides that `tests/characters.test.ts` measures.
- Tune the look in `?room=bay` and `content/atmospheres/catacomb.json`, never in `plain`.
- The debug panel (Backquote) changes content while the game runs. Read a number of `content/feel` where it is used and keep no copy. What is built from a number of the fight is rebuilt at a restart, as `render/markings` is.
- The overlay reads the copies that `debug/reading.ts` gives it, never a brain's own state. It is a canvas: a browser test reads it by listening to `fillText`, as `e2e/group.spec.ts` does.
- `bench=1` takes a `fight=`, and `crowd=8` fills it to 8 figures (`debug/crowd.ts`).
- `bench=1` with a `shot=` runs the game along the shot's way: `?shot=dungeon-nave&bench=1` measures a dungeon. Those who stand in it have no brain at work, so that is no fight.
- The readout (`debug/readout.ts`) takes its draw calls from `app.stats.drawCalls.total`, and `e2e/readout.spec.ts` holds them to WebGPU's own count: run it after an upgrade of PlayCanvas.
- lil-gui, the schemas, the panel and the overlay are reached only through the dynamic import of `debug/index.ts`.
- A new effect's switch must also act while the game runs, through the `createSwitches` callback in `boot.ts`.
- A shot (`apps/game/src/debug/shots.ts`) is data and imports no content, for the browser tests import it. In a shot nobody notices a flame, and in a shot of a dungeon those who stand in it have no brain at work (`setupOfShot`). Whatever follows the ticks listens before `boot.ts` plays a shot.
- What is not drawn for being in the way is decided in `render/cut.ts`, by the player's area and feet alone. It goes to a share of 0 through the fade. What casts nothing is then not drawn at all (`fadeParts`, `scene/pieces.ts`, switch `skipped`). A box of stone casts, so it is still drawn: never hide it by `visible`.
- Every stone box, piece, door and look of a room is a thing with its floor and its area. A new kind of drawn thing joins them, and draws its share through `fadeParts`.
- A door is drawn no more than any wall that it stands in (`withWalls`, `render/cut.ts`), but for what is left of it while the player stands before it (`standsBefore`, `view.wallFade.door`), a little sooner than his hand works it.
- The slopes of what the camera hides come from one function of `render/camera.ts`.
- The camera is stepped once a tick (`render/camera-rig.ts`), and the aim goes through `rig.now`. It looks ahead by the cursor's place on the screen, never by a point of the floor.
- What fades for hiding someone is decided in `render/wall-fade.ts`, only for the player and whom the view says is `live`. A floor fades too, but never the one that the player stands on. `?room=fade` shows it.
- A browser test that compares pixels around a faded piece turns off fog, bloom and occlusion.
- Fire, embers and dust are worked out from the tick and a seed (`render/flames.ts`, `render/specks.ts`). Never use the engine's particles.
- At most 8 lights cast at once (`render/shadow-budget.ts`). The torch that was in the player's hand when the fight began always keeps its place among them. One that has lost its shadow shines through walls, so keep to 8 lit casters within sight. A dungeon has at most 7 besides the torch within sight of any place (`apps/game/test/light-rules.ts`), which another lit light in a template can break. Never raise the 7.
- Soft shadows replace a filter in the engine's shader (`render/soft-shadows.ts`), and the mark of a coal the line that writes a surface's alpha (`render/fire-mark.ts`). Both stop the game if the engine's shader is another. After an upgrade of PlayCanvas, look at `?room=catacomb` with and without `off=soft` and `off=fire-colour`. A browser test of the catacomb passes `off=soft`, unless it is about shadows: SwiftShader is slow at them. Run `e2e/near.spec.ts` after an upgrade too.
- What burns is drawn with an alpha above 1, so that the grading leaves its colour. Nothing else may write such an alpha.
- A new effect gets a row with its cost in ADR 0007.
- What runs every frame allocates nothing.
- Text over the canvas shows only while the game is not paused, or it ends up in the reference screenshots.

## Feel
- What the player feels of an event is the table in `apps/game/src/feel/index.ts` and the numbers in `content/feel/`. A new kind of event needs a row in both. The simulation knows none of it.
- Every shader and pipeline is built before a run (`buildAll`, `render/built.ts`), or its first use stalls a frame. Then two frames are drawn, and the run begins (`createStart`, `loop.ts`). Wait for `ready` of the hook, not for the hook alone. Nothing updates or draws until the build is done.
- A material is made with its view, never at an event, and hangs on a mesh or an entity that is there at the load: the build switches on what is off or hidden, but no light and no camera. What swaps a material at an event or first shows with it, a new twin of a material, a new look of a light and a new pass of the frame need a line in `Buildable` and a state in `statesOf`.
- A `warm` returns what undoes it, and only the build calls it.
- `e2e/built.spec.ts` fails on a shader or pipeline made after `ready`. Bring what is new into one of its scripts, and run it after an upgrade of PlayCanvas.
- Hit pause is held by the loop (`feel/hit-pause.ts`), never by the simulation, and `frame` and `run` ignore it.
- Slowed time while the player places an attack is held by the loop as well (`feel/slow-aim.ts`). A skill that is placed (`isPlaced`, `render/markings/placing.ts`) is asked for when its key is let go, so a browser test presses and releases it.
- A sound must not tell the player what the simulation keeps from him: it goes by the noise rule, and commitment makes none. A bow and an arrow on stone have no noise in the simulation, so the player also hears those that he sees.
- A door sounds `doorOpen` by the player's own hand, `doorForced` by another's and `doorShut` as it shuts. Each carries `combat.door.noise` from where the worker stands. The thud of `doorShut` is at `door.slide` of the feel, in `audio/sounds.ts`: change both.
- `e2e/sounds.spec.ts` renders every sound and checks it by numbers. After changing a sound, run `make e2e` and ask for a listener: the files are in `test-results/sounds/`.
- A struck figure gets another material for a moment and then its own back. So a cue changes the properties of a figure's material and never swaps it.

## Assets
- `assets/` is built by `make assets` and kept in Git LFS. Never edit it by hand: change `tools/assets/`, run `make assets` and commit both.
- A new source needs a URL (pinned to a commit where there is one), its SHA-256, its length, its author and a CC0 licence.
- Everything under `assets/` stays below 20 MB. Never raise that without asking.
- The boxes of a piece are written by hand in `content/pieces/`. `make assets` builds only its model, and `tests/pieces-fit.test.ts` holds the two within 5 cm of each other (`docs/design/look.md`).
- The walls on the +x and +z side of a room are ruins, or they hide it from the camera.
- Light a brazier or a pyre well above its coals: what holds it shades the floor. The piece `brazier` holds flames from 1.3 m up, but there its bowl darkens the floor 2.6 m each way: the templates light it at 1.7 m, where the shade ends at 1.1 m.
- A stair is treads of 0.125 m on 0.3 m, each solid to the foot and overlapping the next by 5 cm. The heights at which each room can be stood on are listed in `STOOD` of `apps/game/test/content-invariants.test.ts`.
- After adding a model, restart `make dev`, or the game does not find it.
- What is solid in a room comes from `boxesOf(room, PIECES)`, never from `room.boxes` alone.

## Physics
- `createWorld` in `apps/game/src/world/world.ts` answers the simulation's questions about the world (ADR 0004). Jolt says what blocks a line of sight. The simulation's own `sweep.ts` moves characters: do not give that to Jolt, which froze them against walls.
- Files that `apps/game/scripts/physics-probe.mjs` loads run in plain Node: they import no PlayCanvas, and name the `.ts` of a file whose values they import.
- Jolt frees nothing by itself. Make its objects once and reuse them, or destroy them. A world takes about 10 of Jolt's 128 MB, so `destroy()` it before building the next.
- Jolt's boxes are 1 mm smaller on every side than `FakeWorld`'s, so that a touch does not block sight.
- Boxes that meet must overlap, by 5 cm or more. Sight and light slip along the plane between blocks that only touch, unless a third solid box holds the whole of their contact and reaches 5 cm past it.

## TypeScript is installed twice, on purpose
In `package.json`, `typescript` is an alias for TypeScript 6 and `@typescript/native` is TypeScript 7. `tsc` is TypeScript 7 and compiles. ESLint needs the compiler API, which TypeScript 7 no longer ships, so it parses with TypeScript 6. Do not "fix" the alias, merge the two or upgrade one alone. See ADR 0002.

## Versions
Every dependency is pinned to an exact version. The image is pinned by tag and digest.

## Ports
The game and the light room share http://localhost:5180, so `make dev` and `make light-room` stop each other.

## Browser tests
- `e2e/` draws the production build with WebGPU on SwiftShader at 640x360 (ADR 0003). Failures leave traces in `test-results/`.
- No retries and no sleeps. Open the game with `paused=1` and draw with `window.__mastema.frame(tick)`.
- `calibration=1` draws for measuring: plain stone, no fog, bloom or tone curve. `e2e/light-kinds.spec.ts` holds the picture to the light level with it.
- A browser test cannot import a module that imports content. Ask the hook, such as `screenOf`.
- Every test fails on a console error or a page error.

## Quality
- Write tests first.
- One responsibility per module. State each fact and rule once and refer to it. Depend on small interfaces, such as `IWorldQuery`, and add no abstraction before it has two users.
- Write documents for agents and people alike: short, plain, and changed together with the code.
- Lint findings are errors. Fix the code rather than switch a rule off.
- Line coverage of `packages/*/src` is at least 90 %.
- Never lower a threshold or a difficulty target without asking.

## Backlog
Record every new idea from the user in `BACKLOG.md` as `[new]` in the same session. Only the user promotes items. Remove an item when it is done.
