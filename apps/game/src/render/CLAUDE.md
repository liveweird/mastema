# Rules for the picture

Read `apps/game/CLAUDE.md` too, and `apps/game/src/scene/CLAUDE.md` for what stands in a room.

## Light and shadow

- The simulation alone decides a light's colour, reach, shadow flag and brightness. `apps/game/src/render/lights.ts` copies them every frame. Calibrate the picture there, never in `content/`.
- A light's strength is weighed by its colour, so that surfaces of equal light level that face their light alike look equally bright. Do not correct a dim colour in `content/`.
- At most 8 lights cast at once (`render/shadow-budget.ts`). The torch that was in the player's hand when the fight began always keeps its place among them. One that has lost its shadow shines through walls, so keep to 8 lit casters within sight. A dungeon has at most 7 besides the torch within sight of any place (`apps/game/test/light-rules.ts`), which another lit light in a template can break. Never raise the 7.
- Soft shadows replace a filter in the engine's shader (`render/soft-shadows.ts`), and the marks of coals and figures the line that writes a surface's alpha (`render/fire-mark.ts`). Both stop the game if the engine's shader is another. After an upgrade of PlayCanvas, look at `?room=catacomb` with and without `off=soft` and `off=fire-colour`. A browser test of the catacomb passes `off=soft`, unless it is about shadows: SwiftShader is slow at them. Run `e2e/near.spec.ts` after an upgrade too.
- Characters cast shadows through copies of their parts (`render/characters/casting.ts`), which the light level does not count. Nobody who carries a light casts one from a carried light.
- `thrown` and `landedAt` of a light are read only through `apps/game/src/flight.ts`.

## Characters

- The picture never plays a clip: `render/characters/clips.ts` sets its time from the tick. A new skill needs a clip and its times in `content/looks/`.
- Only the model browser passes `posed` and `gaitOf` of a `Fight` (`render/characters/index.ts`), which pose a figure in place of the fight.
- A character's file with a metallic-roughness texture is drawn in its own textures, any other in the palette of its look (`models.ts`). `global.preprocess` of the engine runs after its images are asked for, so read what a file says when it is fetched.
- The classes, the goblin archer and both orcs are drawn with sculpts in place of the model of their look (`SCULPTS`, `models.ts`): their shapes and colours in `content/looks/` are not drawn. The points of a sculpt's feet are numbers in `rig.ts` and `skirmisher-feet.ts`: measure them again after a change of it.
- A clip never moves a body: `rig.ts` keeps `root` and `hips` over the simulation's place.
- How a body holds itself beside its clip, as one who is tired does (`characters/tired.ts`), shows nothing of itself from the first tick of what a player has to read. One that goes by what was before is followed on every tick, never `drawsOnly`.
- Only the player's own figure gleams, glints or pales. Every other has one faint glow (`view.glow`), the same on all its parts and at all times.
- What shows of an enemy goes by the player's view (`render/view/`): ask it for `share`, `live` and `poseOf`, never `duel.poseBetween`. Create it before every other listener of the duel.
- An enemy's marking is scaled by the light level where it lies and never shows commitment.
- The flash swaps `meshInstance.material` and puts it back. Change a material's properties, never assign another.
- A struck figure gets another material for a moment and then its own back. So a cue changes the properties of a figure's material and never swaps it.
- Where the player's line of a shot ends, and whom its ring lies under, is `foreseeShot`'s answer (`markings/shot-sight.ts`), told only of those whom the view shows. Where his flask would come down is `foreseeFlask`'s (`markings/placing.ts`), which goes by what is solid (stone, doors, webs, barrels and crates) and never by a body. An enemy's line goes by stone alone: add nothing to it.
- A blade that must be read lies nearly level: its top catches the light, and a face turned to the camera is often dark.
- What a wound does to the picture goes by `render/view/lost-sight.ts` and only for the player's own. `frame.update()` allocates: call it when a wound comes or goes, never each frame.
- What is drawn of a carried torch stands where `Hands` (`render/characters/torch.ts`) says. `boot.ts` draws the characters before the lights, or the flame trails.
- Who carries what is read from `sim.lights`: the shield then hangs on the back (`torch.shield` of a look), and the light takes `CARRIED_LAYERS`, or `LIT_LAYERS` once it lies. Change them only when that changes.
- A weapon that one can change to is the `second` of a look with `wielded`, the id of its item: `characters/arms.ts` draws the one that is held, and what is not drawn casts no shadow.
- A second blade is picture alone: it is the `shield` of the look, put away by `torch.shield`, while the character keeps `shield: false`.
- The flames of arrows are `render/arrow-fire.ts`, cards without a light. An arrow that still burns is drawn, broken or not (`arrows.ts`).
- Who burns is `Posed.alight`, and the flames on him are `characters/body-fire.ts`: cards of the lights' own views, on bones that every model has. A light with `burnsOn` has nothing drawn at it, and counts as carried for shadows and haze.
- What lifts a figure out of its surroundings (`render/characters/lift.ts`) goes by the light level alone and is nothing in the dark.
- After changing `bones` in a look, write down the strides that `tests/characters.test.ts` measures.

## What is hidden

- What is not drawn for being in the way is decided in `render/cut.ts`, by the player's area and feet alone, and what is not drawn for being far there too, by whom and what he sees as well ([ADR 0012](../../../../docs/adr/0012-the-cut.md), switch `far`). Never hide the living or the markings of their attacks so. It goes to a share of 0 through the fade. A light takes that share to its flame, its specks and its haze in the fog (`copyLight`), and to nothing else. What casts nothing is then not drawn at all (`fadeParts`, `scene/pieces.ts`, switch `skipped`). A box of stone casts, so it is still drawn: never hide it by `visible`.
- What moves or is dropped is no thing of the room. What of it can lie on a floor gives itself to `render/loose.ts`, or it is drawn in the air where that floor is cut. The living never do.
- A door is drawn no more than any wall that it stands in (`withWalls`, `render/cut.ts`), but for what is left of it while the player stands before it (`standsBefore`, `view.wallFade.door`), a little sooner than his hand works it.
- The slopes of what the camera hides come from one function of `render/camera.ts`.
- What lies in the scene for the player alone to read, as a marking or a sign, is made with `under` of `boot.ts` in the place of the app, so that it goes with the interface.
- The free camera (`render/free-camera.ts`) decides nothing of what is drawn but `look` of the wall fade. What is seen, cut or far never goes by `view` of the camera, which it moves.
- The camera is stepped once a tick (`render/camera-rig.ts`), and the aim goes through `rig.now`. It looks ahead by the cursor's place on the screen, never by a point of the floor.
- What fades for hiding someone is decided in `render/wall-fade.ts`, only for the player and whom the view says is `live`. A floor fades too, but never the one that the player stands on. `?room=fade` shows it.

## Fire and the look

- What makes the picture of a room is its atmosphere, in `content/atmospheres/`. `plain` draws the reference pictures of `torch-room`, `duel` and the bare room: do not tune it. A new effect gets a name in `apps/game/src/debug/picture.ts`, so that `off=` can turn it off.
- Tune the look in `?room=bay` and `content/atmospheres/catacomb.json`, never in `plain`.
- Fire, embers and dust are worked out from the tick and a seed (`render/flames.ts`, `render/specks.ts`). Never use the engine's particles.
- A thing that warms chars from one side by chunks of its own on its materials (`render/char-patch.ts`), which wrap the engine's `getAlbedo` and `getEmission` and stop the game if it has none. A mesh of such a material takes three numbers of its own. The switch `char` leaves the patch out.
- What burns is drawn with an alpha above 1, and a figure and a thing that can burn with one a little below 1 (`render/fire-mark.ts`), so that the grading leaves them colour. Nothing else that hides what is behind it may write another alpha than 1.

## Effects, shaders and cost

- A new effect gets a row with its cost in ADR 0007.
- A new effect's switch must also act while the game runs, through the `createSwitches` callback in `boot.ts`.
- A switch that the rules of play or fairness need goes on no list of `render/quality.ts`: name it in `test/quality.test.ts`.
- A saving of the picture gets a switch, and a test that the same tick is the same bytes without it, within one load: two loads may differ in a few pixels.
- `e2e/near.spec.ts` holds a frame of a dungeon to 2,000 draw calls. Never raise that without asking.
- Every shader and pipeline is built before a run (`buildAll`, `render/built.ts`), or its first use stalls a frame. Then two frames are drawn, and the run begins (`createStart`, `loop.ts`). Wait for `ready` of the hook, not for the hook alone. Nothing updates or draws until the build is done.
- A material is made with its view, never at an event, and hangs on a mesh or an entity that is there at the load: the build switches on what is off or hidden, but no light and no camera. What swaps a material at an event or first shows with it, a new twin of a material, a new look of a light and a new pass of the frame need a line in `Buildable` and a state in `statesOf`. A pass that may bring the depth pass, as the blur of a wound, changes the shaders of all that is drawn: every state is built with it and without.
- A `warm` returns what undoes it, and only the build calls it.
- `e2e/built.spec.ts` fails on a shader or pipeline made after `ready`. Bring what is new into one of its scripts, and run it after an upgrade of PlayCanvas.
- A new skill with damage needs a motion in `MOTIONS` (`characters/stance.ts`).
- What a hand holds for some skills alone says so in `only` of its look, and `characters/arms.ts` moves it. Keep a stowed thing dark: bright steel on a back reads as a thing of its own.
