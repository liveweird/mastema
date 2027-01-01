# Rules for the game

`src/render`, `src/scene` and `src/debug` have a file of their own as well.

## The simulation and the picture

- Only commands change the simulation, and they reach it through `apps/game/src/duel.ts`. The picture reads the simulation and never writes it. A restart replaces `duel.sim`, so read it each time.
- What a skill hits, and how far it has run, comes from `attackOf` and `areaOf` of the simulation. The game draws them and never works out an area, a phase or a refusal itself.
- The picture reads a fight through `actionOf`, `attackOf`, `vitalsOf`, `cooldownOf`, `refusalOf` and `effectsOf`, and passes an `out` object where there is one.
- `sim.events` holds one tick: read it with `duel.listen`, not once a frame. The input reuses its commands: copy one to keep it.
- What only the player may know, such as the parry window or the ticks without harm, goes by `Posed.own`. An enemy's figure never shows it.
- The picture tells nothing that the simulation keeps from the player's character. The two exceptions are of an enemy which he sees: that it has noticed him (`docs/design/senses.md`, "That he was noticed"), and that it is low on energy (`docs/design/look.md`, "Tired enemies"). Add no other without the user.
- A run that is left stands still, and its senses with it: what would go on by the frame or a held key asks `duel.ending?.escaped`, as the rings (`render/view`), the outline and the slowed time of a placed attack and the skill row do.
- What runs every frame allocates nothing.
- A hand of a figure holds a torch only where `inHandOf` of the simulation says so: `carriedBy` is also that of a torch put away, which nothing draws.
- A weapon swaps a character's skills at their places, so nothing keeps them from the load. Ask the run at each use (`input/carried.ts`), read them again on `wielded`, `restarted` and `takenUp` (`hud/state.ts`), or make at the load what every skill that he can have needs (`weaponsFor`, `weapons.ts`), as the markings do.

## Rooms, fights and dungeons

- Rooms are content, in `content/rooms/`. `room=` in the URL picks one, and `duel` is the default. Browser tests of M0's room pass `room=torch-room`, whose picture changes only with a reason.
- A fight in `content/fights/` is a room with other spawns, and `fight=` picks one. `roomOf` in `apps/game/src/duel.ts` makes its room. The first spawn is the player's, and a light that the room has carried stays with the same place in the list. `torches` gives the spawns at those places a lit torch each, after the lights of the room. The fight's schema repeats the room's spawn: change both.
- A dungeon is a room: `apps/game/src/dungeon.ts` adds the player of his class (the Warrior unless another is asked for) and his torch to what `generate` made, and `dungeon=` picks the seed. The game puts the player first, so his torch is `carriedBy: 0`. Only the restart and the shots ask whether a room is a dungeon.
- In a dungeon, and where nobody stands against anybody so that no fight can end, `R` and `N` do not wait for an end (`restart.ts`).
- `N` in a dungeon loads the page of another one (`elsewhere` of `createRestart`), so what the page counts starts again. The debug panel restarts in place.
- The end screen waits for a fall to be seen, but not after an escape: ask `endShows`.

## Addresses and releases

- The build's `base` is `./`, so that a release runs from any folder of a server: an address that the game builds is relative, or comes from Vite (`?url`, `new URL(…, import.meta.url)`).
- `models=` is the model browser (`src/models/`, `page/models.ts`), a page of its own: no player, no halt, no save. A pick of a model is `location.replace`, every other change `history.replaceState`.
- `src/models/` poses a figure itself (`Fight.posed`, `Fight.gaitOf`) on a real run of a room, and changes its lights by a restart. Nothing that the title loads imports `acts.ts` or `clock.ts`.
- A new piece, find or thing that burns gets an entry in `src/models/catalogue.ts`, and one whose boxes do not say how large it is drawn a row in `DRAWN` (`src/models/sizes.ts`). Tests hold both.
- A library that the game ships is a dependency in `package.json`: its licence goes into the build (`tools/release/licences.mjs`), and `tests/release-build.test.ts` fails on any other that is bundled.

## Storage and settings

- Everything that the game keeps in the browser goes through `src/store/store.ts`, which puts `mastema.` before each key and never throws. Nothing else touches `localStorage`.
- A setting is a field of `contracts/schemas/settings.schema.json`, with its default and its guard in `src/store/settings.ts`. Its default is what the game does with an empty store, as a test's browser has one.
- A stored setting is only the default of an option: `readOptions` lets the address win, and gives a shot, `paused=1` and `bench=1` none.
- What a setting changes in a running game goes through `apply` of the handle (`page/game.ts`), which changes only what it is told, so that the address keeps the rest. Resolution and quality wait for the next page, for to switch them in a run would build shaders and stall it.

## Input, HUD and loading

- An address that names no option is the title (`page/title.ts`), which starts no graphics device and imports nothing of `boot.ts`. A new option goes into `OPTION_KEYS` of `options.ts`.
- The halt is one state (`page/halt.ts`), made before `boot()` so that a halt during the loading holds. Whatever goes on by itself or takes a key or a click asks its `halted`, as the loop, the input, the sound and the picture do, and hears of a change through `followHalt` of the handle (`page/game.ts`). What is new on the page attaches from `page/` by that handle: `boot.ts` gets no longer. A dialog over the menu takes Escape for itself: tell `listenForHalt` of it, as for the settings.
- What lies over the canvas is hidden with the interface (`U`, `page/bare.ts`): name a new element of it in the first rule of `data-bare` in `page/page.css`. A message of the page that has failed is never hidden.
- A new key is a row in `apps/game/src/input/keys.ts`. No Ctrl, Alt or Cmd. A skill's key names its place among the character's skills, never its id (`byKey`): every class lists `bandage` last, which is on `B` however few it has, and has at most 6 skills. An [item](../../docs/glossary.md) is no skill: each slot of items has an act of its own, `potion` on `3`, `elixir` on `4`, `oil` on `5` and `weapon` on `X`, and a slot of the HUD beside the rows (`index.html`).
- A new act also needs its name in `contracts/schemas/settings.schema.json`, by which a chosen key is stored (`actOf` in `input/bindings.ts`), and in `NAMES` of `page/keys.ts`. A renamed act loses what was chosen for it. An act that is new has spare keys (`SPARE` in `input/bindings.ts`), so that who chose its default for another act keeps his choice.
- What reads a key takes the bindings of the page, `Options.bindings`, never `KEYS`: the player changes keys on the title, and a page keeps those that it began with. Only what hears a fixed key, the debug panel's, reads `KEYS`.
- "How to play" says of every key and skill what it does: a new deed needs its line in `DOES` of `page/how-to.ts`, a new skill one in `SKILL_LINES`.
- A step of the loading is told by `boot` to `page/loading.ts`, where it has its line and its cost in ms, as measured: the bar's share of it. A game with `paused=1`, a shot or a bench shows none.
- The facing, the marking and the command all aim through `aimFrom` (`input/input.ts`): a new way of aiming goes in there, never into one of them. A cursor on a thing that the skill aims at takes the place of that thing (`input/things.ts`), within `aim.near` of the feel: a flame for a skill that quenches, the figure of an enemy for a shot or a skill with a target. A shot keeps that aim while it is drawn (`isShot`), for its mark is taken as the arrow leaves. Only what the player is shown counts, and what his eyes have a clear line to.
- `class=` picks the player's class (`apps/game/src/classes.ts`: its character and its bot). `withClass` (`duel.ts`) and `dungeonOf` put it in the place of the player's spawn, so that content rooms and fights keep naming the Warrior. A shot takes no class from the address: it is the Warrior's unless it names a `playerClass`.
- The HUD is DOM over the canvas. Paused, it shows only with `hud=1`, so that reference pictures hold the canvas alone.
- The interface is [Leadlight](../../docs/design/ui.md#the-look-leadlight): a screen takes it by the class `leadlight`. `page/leadlight.css` holds what any screen is made of, the title and its dialogs, `page/screens.css` the screens of a game, `page/page.css` what hides what, and `index.html` no CSS. The CSS of the HUD is `hud/hud.css`, scoped under `#vitals` and `#foes`, and `hud/end-screen.css`: both come with the game's code (`hud/index.ts`), for the title fetches none of their pictures. A picture that the HUD sets by name comes in through `hud/pictures.ts`, which puts all it matches into the build: match no picture of another screen.
- The screen of a crash may show nothing that has to be fetched: its pictures are those that Vite inlines (under 4096 bytes), and its font only one that has come (`page/crash-screen.ts`).
- What is left of a supply is read again on `loosed`, `took`, `relieved`, `drank`, `threw` and `wielded` (`hud/state.ts`): a new way to spend or gain one needs its event there.
- Text over the canvas, and any other sign, shows only while the game is not paused, or it ends up in the reference screenshots.
- Only `startDecoder` in `apps/game/src/assets.ts` imports `meshoptimizer`, which starts WebAssembly at once: call it when there is a model to load.
- Load every piece and texture of a room through `apps/game/src/assets.ts`. A new folder of `assets/` needs a line in its list.

## Saving

- A level is put on the setup by `setupOf` alone (`level-factors.ts`), so whatever rebuilds the setup of a run passes its level. Whatever stores or leads to a run keeps it, and says nothing of Normal (`keptLevel`).
- A change of the shape of a run file or of its chunks of commands (`src/save/`) raises `RUN_FORMAT`, or an old file is called broken and not old. Change `save.schema.json` and the guard in `save/read.ts` with it. The one exception is a key that may be left out and then says what was so before, such as `level`: every old file still reads.
- Only `save/stored.ts` knows the keys of the save. It writes a chunk before the head that counts it and removes the head before the chunks, so that a page killed at any step leaves a whole save or none. What the file says from its first tick on goes into `headOf` (`save/run-file.ts`), for the writer's head too.
- A run ends by its `ended`, by `duel.restart` or by `duel.abandon`. What gives a run up for another page without a restart, as `N` does, calls `abandon`. What only leaves it, as for the title, calls neither, and the save stays.
- The writer (`save/writer.ts`) hears a run from its first tick, so it attaches before the app runs one. It keeps the bytes of the commands, never the commands.
- A new field of a run in the record needs `save/record.ts` to read a run without it, or the record of an older version is lost. One that is counted as the run goes, as the worth of its treasure, goes into the head and the run of an export too (`save/stored.ts`, `save/export-file.ts`), and both may leave it out.
- A key of the head that the run file has not goes into `OF_THE_HEAD` (`save/stored.ts`), or the save is called broken.
- No page begins a run over a saved one unasked: `openingOf` (`page/resume.ts`) runs before a game that is saved is built. Whatever leads to a new run gives the old one up before it leaves (`giveUpSavedRun`, `abandon`), or it is asked twice.
- Only a hash that differs marks a save as refused. A game that fails leaves the save ([below](#a-failed-game)).
- A saved run is taken up by running its commands again (`save/catch-up.ts`), which gives them to `duel.tick`, so the keys are not asked. It takes a hash only where the save has a checkpoint. What listens hears every tick, as in play. What keeps something for the player to feel or see for a moment drops it on `takenUp` as on `restarted`. A listener that only draws may say `drawsOnly`: it hears no tick of the catch-up and makes all of it up on `takenUp`.
- Tests are checked without the DOM's types: what one imports keeps the DOM out, as `page/offer.ts` and `page/resume.ts` do.
- An import adds to the record and never replaces it, and takes up no run that either side knows as ended: `save/import.ts` asks the ids of the whole joined list, before `writeRecord` cuts it to its size. It is whole or not at all (`allOrNothing` of `store/store.ts`).
- The export file (`save/export-file.ts`) holds a run file and runs of the record as they are now. A change of `RUN_FORMAT` or of a run of the record must still read an older export, or what a player has exported is lost.

## A failed game

- After an error nothing is written. `createCrash` (`page/crash.ts`) seals the store before all else, so whatever writes goes through the store and needs no check of its own.
- What fails without throwing, as a lost device that cannot be restored does, is thrown with `reportError`.
- `errorStops` and `rejectionStops` say which errors are the game's: not an extension's, nor a promise that the browser itself drops, such as a refused full screen.
- The screen and its report come with the page, for after an error nothing more is fetched.

## Feel and sound

- What the player feels of an event is the table in `apps/game/src/feel/index.ts` and the numbers in `content/feel/`. A new kind of event needs a row in both. The simulation knows none of it.
- Hit pause is held by the loop (`feel/hit-pause.ts`), never by the simulation, and `frame` and `run` ignore it.
- Slowed time while the player places an attack is held by the loop as well (`feel/slow-aim.ts`). A skill that is placed (`isPlaced`, `render/markings/placing.ts`) is asked for when its key is let go, as is the flask of oil while one is carried, so a browser test presses and releases it.
- A sound must not tell the player what the simulation keeps from him: it goes by the noise rule, and commitment makes none. A bow and an arrow on stone have no noise in the simulation, so the player also hears those that he sees.
- A door sounds `doorOpen` by the player's own hand, `doorForced` by another's and `doorShut` as it shuts. Each carries the `noise` of its event from where the worker stands, and one below `combat.door.noise` sounds at `sound.quietDoor` of its loudness. The thud of `doorShut` is at `door.slide` of the feel, in `audio/sounds.ts`: change both.
- What tells a pace by a character's noise reckons its `tread` in (`feel/motion.ts`).
- A quiet skill has sounds of its own in `feel/index.ts`, and none of them carries. A skill that harms nobody sounds as it becomes active only with a row in `SWINGS`.
- A sound ends within 1.2 s. What lasts longer is two of them, as the crossbow's reload (`RELOADS` in `feel/index.ts`).
- A skill with ammunition sounds no swing. What the player's own arrow does to another holds no tick and shakes nothing.
- Picking up is silent to the simulation: only the player's own treasure and find are heard, and no arrow or torch.
- `e2e/sounds.spec.ts` renders every sound and checks it by numbers. After changing a sound, run `make e2e` and ask for a listener: the files are in `test-results/sounds/`.

## Physics

- `createWorld` in `apps/game/src/world/world.ts` answers the simulation's questions about the world (ADR 0004). Jolt says what blocks a line of sight. The simulation's own `sweep.ts` moves characters: do not give that to Jolt, which froze them against walls.
- Files that `apps/game/scripts/physics-probe.mjs` loads run in plain Node: they import no PlayCanvas, and name the `.ts` of a file whose values they import.
- Jolt frees nothing by itself. Make its objects once and reuse them, or destroy them. A world takes about 10 of Jolt's 128 MB, so `destroy()` it before building the next.
- Jolt's boxes are 1 mm smaller on every side than `FakeWorld`'s, so that a touch does not block sight.

## Tests and the hook

- `window.__mastema.frame(tick)` steps to that tick and draws it, `run(tick)` only steps. A run only goes forward: reload to start again.
- `duel.recording()` returns the running fight as a file, and `__mastema.replay(file)` runs one.
- A game test that moves the characters itself uses `withoutBrains` from `apps/game/test/rooms.ts`, or the goblin joins in.
- A test that goes through a dungeon with everyone awake uses `playDungeon` of `apps/game/test/whole-way.ts`: commands alone, and `handOver` of `@mastema/sim/testing` to the brain of the player's personality while someone hunts him. No rule of the game hands a character over.
- A script that has the player in the measure (`difficulty/stalker.ts`) gives commands alone, and after the first tick reads of a foe only `recall`. A class's kinds are built from the Warrior's (`difficulty/kinds.ts`): a change of a class moves no line of the Warrior's.
- What two scripts share is in `difficulty/scripted.ts`. An opening (`stalker`, `sniper`) reads what its character knows. A script of one trick (`stabber`, `runner`) reads where the foes truly are, for it is the most that the trick can do.
- An opening is an `Opening` of `difficulty/scripted.ts`, made as of now: it serves one fight in a room and each foe of a dungeon, so a change of one moves both measures.
- What a class does beside the Warrior on a way through a dungeon is its `Habits` (`difficulty/habits.ts`), passed to `goThrough`. The Warrior has none but on the ways with potions: a change of the walk keeps his commands on `way out` and `every room`, and those two lines, as they are.
- `sniper` draws only on a foe that it has seen for 1.5 s without a break: an arrow loosed at one that it does not see flies level, over a goblin.
- A test that walks someone across a room uses `walkTo` of `apps/game/test/walker.ts`: commands alone, along the paths.
- A run made by hand with a flask among its finds needs the pool that it spills among its `burnables`, or `createSim` throws: take them from `setupOf`. A bot's command cannot throw one: `throwFlasks` of `apps/game/test/alight.ts` does, before the first tick.
