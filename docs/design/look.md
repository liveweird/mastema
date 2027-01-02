# The look

What makes the picture is content. The code that reads it holds only what is true in every room.

The screens, menus and HUD over the picture are described in [the interface](ui.md).

| Folder of `content/` | What | Read by |
|---|---|---|
| `atmospheres/` | Ambient light, exposure, tone, bloom, occlusion, fog, vignette, colours, shadows. A room names one. | `render/frame.ts` |
| `cameras/` | The angle of the camera, how it follows, and its fixed place in a room without a player. | `render/camera.ts`, `render/camera-rig.ts` |
| `pieces/` | A model, whether it may fade, and its boxes. | `scene/pieces.ts` for the model, `world/pieces.ts` for the boxes |
| `materials/` | What a surface is made of. The models name them. | `render/materials.ts`; `tools/assets/` for the span of `blocks` |

- `plain` is the picture of the first two milestones: the reference pictures `torch-room.png`, `duel.png` and `bare-room.png` are drawn with it. `calibration` lays nothing over the light, for measuring, and leaves out flames, embers and dust. `catacomb` is the look that M2 works towards: `bay.png` and `catacomb.png` are drawn with it.
- `off=fog,bloom` in the URL turns effects off, by the names in `apps/game/src/debug/picture.ts`. With all of them off, only the stone and its light are left: `bare-room.png` is that picture. [ADR 0007](../adr/0007-the-picture-budget.md) says what each one costs. `atlas=1024` sets the side of the shadow texture.

## Looking at it

- **The panel** (`Backquote`) applies a number of an atmosphere or a camera at once, and its folder "Picture" switches the effects of `debug/picture.ts`. Only the field of view, and the place of a camera in a room without a player, wait for a save and a reload.
- **A shot** (`shot=<name>`) is data in `debug/shots.ts`: a room, a fight or a dungeon, a seed, what the player is told and the tick whose picture is held. The player is the Warrior unless the shot names a `playerClass`, as `rogue-sand` does. A tick's picture is always the same, so a shot can be compared before and after a change. To add one, add it there; `apps/game/test/shots.test.ts` plays it.
- **The gallery** (`make gallery`) draws every shot at 1280x720 on SwiftShader into `reports/gallery/`, with the numbers of each in `stats.json`. It judges nothing and is no part of `make check`.
- **The benchmark** (`bench=1`) measures as [ADR 0001](../adr/0001-playcanvas-in-the-browser.md) did (`debug/measure.ts`). The budget is for Chrome on the Mac; on SwiftShader the figure says little. With `fight=` it times a fight, in which the Warrior only walks. `crowd=8` puts in copies of those who stand against him until there are 8 figures (`debug/crowd.ts`), and counts only with `bench=1`. With `shot=` the game runs and walks the shot's way in place of the square. Frames are timed from when the run begins.

## The camera

It stands on one side of the room, 23 m from what it looks at and 42 degrees above the floor, and never turns in a run. A room without a player keeps the fixed place of the content.

- **It follows the player's character** (`render/camera-rig.ts`). Once a tick it goes a share of the way to where it should be, so that half of the way takes `halfLife`. A frame draws it between two ticks, as the characters are drawn. So it trails a runner by about 0.7 m.
- **It looks ahead** by up to `lookAhead` towards the cursor's place on the screen: not at all with the cursor in the middle, all the way with it at an edge. It never goes by the point of the floor under the cursor. Moving the camera moves that point, which would move the camera again.
- **The aim goes through the camera as it is** after the last tick, so the character turns to what is under the cursor while the camera moves. It is the point under the cursor at the height of the player's feet, but for a cursor on a [flame](combat.md#quenching) or a [figure](combat.md#the-mark) that the skill in hand aims at. Only that aim reaches the simulation, as a command, so a recorded fight replays without a camera.
- The shake is added when a frame is drawn. The aim knows nothing of it.
- **The wheel zooms** (`page/zoom.ts`): the camera goes along its line, from `zoom.nearest` to `zoom.farthest` times as far off, and eases there as it follows. The look ahead and the shake go with it, so that the picture only grows, and what is [in the way](#what-is-in-the-way) stays the same. The share is a setting, in percent, and `zoom=40` in the address sets it. The farthest keeps a floor 6 m under him within the 60 m that the camera draws.

### Taking pictures

- **`U` hides the interface** (`page/bare.ts`): the HUD, the frame-time line, the debug panel and the menu of a halt, and with them the marks that lie in the scene for the player to read, which hang under one entity (`marks`, `boot.ts`): the markings of attacks and of where a flask would come down, the edges of the sight cone, the rings, the signs over enemies and the blind floor. Nothing else changes, and the game can be played so. A line says for 2.5 s which key brings it all back, and again at a halt. It is not stored.
- **The camera mode** (`page/camera-mode.ts`), "Camera" in the pause menu, is a clear dialog over the halted game, which moves a free camera (`render/free-camera.ts`). It turns about what it looks at, from nearly level to nearly straight down. `free` in `content/cameras` bounds it. It begins where the camera of the run is, and that one is there again once it closes.
- **It decides nothing of what is shown.** Who is seen, what is cut and what is left out as far away goes by the character as ever, and never by the free camera. A leash of 6 m keeps it to what a few steps would show.
- **What hides him or an enemy that he sees is left out whole** (`look`, `render/wall-fade.ts`), for a faded wall would lay its dots over the picture. A wall that hides only a place stays, or one could look into a room before entering it.

## What hides somebody

A wall that hides the player's character, or an enemy he sees, fades (`render/wall-fade.ts`). `view.wallFade` in `content/feel` says how much is left of it, how long that takes and how near counts.

- **What hides:** a box on the camera's side of him, which the line from the camera to the middle of his body passes within `margin`. On the camera's side means, seen from above: it reaches past his middle towards the camera along x or along z, and along neither stands further off than his body reaches. So a box beside or behind him does not count, even one he leans against.
- **What fades:** a piece with `fades` in `content/pieces/`, and a box of the room drawn as `stone` `wall`. A whole piece or box goes at once, so a long wall fades from end to end.
- **What is underfoot** hides nobody: a box whose top is no more than 0.1 m over someone's feet. A floor higher than that hides him as a wall does, so the floor round a pit fades while he stands in it. What the player stands on himself fades for nobody: looking down from a rim at an enemy below, he would seem to stand on air.
- **Who:** who is seen is asked of the [limited view](senses.md#what-the-player-is-shown). A wall that faded for an enemy he does not see would show where that one is. None fades for the dead.
- **No light comes through.** The shadow proxy stays, and a box of stone, which casts by what is drawn of it, casts its whole shadow: what casts is never hidden.
- **The twins are built before the run** ([the build](#built-before-the-run)), of every thing, faded or cut or not. Building one as the first wall faded stalled a frame for up to 0.7 s.
- **The fight begins after the build and two frames** (`createStart`, `loop.ts`). Until the GPU has finished them, no tick runs and the page says that it is loading. Paused, nothing runs by itself.
- **At the start of a fight**, and after `R`, what is faded or cut is so from the first tick, with no way there.
- `off=fade` stops the fading for hiding somebody. The cut [below](#what-is-in-the-way) has a switch of its own. `calibration=1` does neither: the twins keep the grain of the stone.

`?room=fade` shows it: the Warrior behind one pier, a goblin that he has not seen behind another. `e2e/camera.spec.ts` holds the picture to these rules.

## What is in the way

What hides the room that the player is in is not drawn (`render/cut.ts`, [ADR 0012](../adr/0012-the-cut.md)). It goes by his area and his feet, and nothing but the picture changes.

- **A neighbour's wall** towards the camera fades to what is left of a faded wall.
- **A storey above** that is in the way of his area is not drawn at all, and no part of it is left standing.
- **A gallery over his own head** is not drawn while he stands under it, with the walls and the torches on it.
- **What lies on a cut floor goes with it,** over the same fade: an arrow at rest, a torch that no hand holds, with its flame and embers, what a fallen guard held, and the dead. What is in a hand or in the air stays drawn. So does a living enemy, with the markings of his attacks, for the player has to see a danger that his character sees.
- **The shadows stay.** A box of stone casts by what is drawn of it, so at nothing it is still drawn, with none of its pixels, and never hidden. The floor under a cut gallery is as dark as under a whole one.
- **What casts nothing is not drawn at all** once nothing of it is left: a piece, a leaf of a door, what stands at a light (`fadeParts`, `scene/pieces.ts`). `off=skipped` draws it with none of its pixels again. The picture is the same, byte for byte, and `e2e/near.spec.ts` holds it so.
- The fog thins upwards from the height of what the camera looks at, so that a gallery is as hazy as the floor below it.
- `off=cut` draws everything, and so does `calibration=1`.

`?room=cut` shows it: a hall with a gallery, and behind a full wall with a door a second room with a gallery of its own. `shot=cut-hall` and `shot=cut-under` are its pictures, and `e2e/cut.spec.ts` holds them to these rules.

## Doors

A door is drawn as it is, not as the player's character last saw it, as every light and shadow is (`scene/doors.ts`).

- **Two leaves** (`door-leaf`), each half as long as the doorway's box, stretched to it: 1 to 1 in a dungeon. They hang 5 mm low, or the head of a leaf would lie in one plane with the top of the wall and shimmer. No room or template names the piece, for there it would be solid for ever.
- **Open and shut.** The simulation changes a door on one tick. The leaves then slide into the walls beside it, or out of them, in `door.slide` seconds of `content/feel`. Open and at rest they are not drawn.
- **Its shadow** is a proxy of the doorway's box, there exactly while the door is shut. It goes by the truth at once, as the light level does, while the leaves still slide. A proxy casts by the faces that look away from the light, which here would let light from behind reach round a leaf to the near face of the box. So it has a core 1 cm to either side of the middle, inside the planks, that casts from its near side.
- **It fades** by the doorway's box, as a wall does, and with the wall that it stands in: no more of it is drawn than of a wall beside it, whether that one hides somebody or is cut ([ADR 0012](../adr/0012-the-cut.md)). Its shadow stays.
- **Before it, it stays a door.** While the player stands no further from any part of its doorway than his hand reaches, 0.35 of it is left at the least (`view.wallFade.door`): a little more grain than a wall, and it lets him show through. At a faded wall's 0.05 nothing of a door can be seen.
- **A hand at a door** shows the clip `Interact` and does not duck. So do other works of the hand that are done upright, among them the [swap](combat.md#the-second-hand) of the torch and a strike of the [flint](#the-flint).

`?room=doors` shows it, and so do the shots `doors-shut` and `doors-open`.

### A door that burns

A [wooden door](combat.md#doors) is a [thing that burns](#things-that-burn), and its fire is drawn as theirs is (`scene/thing-fire.ts`).

- **Warming,** a patch of its leaves chars and glows from the side of the fire, and a few embers rise from that place, not from its middle. No room warms a door today: none has a fire within reach of one. One that is opened while warm throws up no more embers.
- **Burning,** it stays shut, and flames stand on the floor along both its faces: those of a thing, as tall as half the door, at two places on each side. Embers rise about it, and it turns black over the same seconds as a barrel.
- **Its light** stands in the middle of it, shines into both rooms, and the door casts no shadow for as long. The air lit about that light makes the black of the wood look brown.
- **Burnt,** it slides 0.85 of the way into the walls, and a black stump is left at each jamb. The way is open.
- **Put out,** it is a black door, shut, and casts its shadow again.
- **It crackles** for a player who has a clear line to its flame in the middle of it.

The shots `doors-catching` (it has just caught), `doors-burning` and `doors-burnt` show it, and so does the [model browser](ui.md#models).

## Webs

A [web](combat.md#webs) across a way is drawn as it is, as a door is (`scene/webs.ts`). It stops light and sight, so it has to look closed, and it must not be taken for a door or for a cobweb in a corner.

- **Two halves** (`web-half`), from the jambs to the middle. A half is a pale sheet that covers it all, torn sheets that hang over that one, and threads in front that are spun about one middle. So the two read as one web, closed and soft. The second half is turned by half a turn and the two faces differ, so that neither side of the doorway sees a mirror image.
- **Its shadow** is that of a shut door, there exactly while the web is whole. With the light beyond it, it is as dark as a door.
- **Burnt,** it blazes for `web.burns` seconds and leaves short stubs at the head of each jamb.
- **Cut,** the halves tear apart from the middle in `web.falls` seconds of `content/feel`, down to 0.17 of their width. They stay for good as tatters that hang from the head of each jamb into the opening, short of the floor and of unlike lengths, so one sees later that somebody has gone here. In a run that is taken up or replayed they hang so from the start.
- **It fades, is cut and is left out** as a [door](#doors) is, tatters and all, and before it it stays readable as a door does.

**Over a treasure or an unlit light** hangs a [web of its own](combat.md#webs-over-things) (`scene/thing-webs.ts`). It has to show at a glance what is under it, so it is silk that lies on the thing and not a cage about it.

- **Over a reliquary and a brazier** it is a tent (`web-chest`, `web-brazier`): main threads run from the highest edges to a few places on the floor, sag between them, and carry holed sheets near the top. The brazier's is open towards the camera, so that its foot shows.
- **Over a torch on a wall** it lies flat before it (`web-wall`).
- **Cut,** a tent falls flat about the thing in `web.falls` seconds, and the web on a wall is left hanging from its head.
- **Burnt,** either blazes for `web.burns` seconds (`scene/blaze.ts`), as a web across a way does, and leaves next to nothing. The flames are cards that give no light, so the picture keeps to the light level.
- They cast no shadow and take one as anything does, so behind a brazier some of its threads are dark.

`?room=web` shows them, and so do the shots `web-whole`, `web-cut`, `web-over-things`, `web-burning` and `web-bared`.

## Dark and light

Light decides who sees whom. So the picture must never look black where the light level is not 0, or the player stands in what he takes for darkness and is seen.

- **`contrast` is 1 in every atmosphere,** and a test holds it. The engine adds contrast to the light itself, before exposure and tone. At 1.02 it cut everything dimmer than 0.0098 to black, and with it a floor at a level of 0.15. Below 1 it greys what should be black.
- **A level of 0.15 on our floor can just be told from a level of 0.** `e2e/bay.spec.ts` holds the order and the distance. After a change to `catacomb`, or to the tint of `flags`, look at the table it prints.
- **What lies over a dark floor is fog and bloom.** They light it where its level is 0, most of all in front of a flame. Raise `exposure` to show a dim floor, and lower `localLight` and `bloom` to keep the dark black.

Brightness of three spots on our own stone floor in `?room=bay`, from 0 to 255, as that test prints it (SwiftShader, 640x360):

| Light level | `catacomb` |
|---|---|
| 0 | 3 |
| 0.16 | 12 |
| 0.5 | 29 |

The level does not count how squarely light falls on the floor, and the picture does. So a floor far from a low torch looks darker than its level says.

**Three families of colour.** Fire is warm, moonlight is cold, and stone is neither. In `catacomb` three numbers hold them apart:

- `saturation` is low, for a torch turns all stone orange. What gives off its own strong colour, such as a rune, still shows it. Fire gets back most of what this takes from it: what burns is drawn with an alpha above 1 (`render/fire-mark.ts`), and `FIRE_COLOUR` in `render/frame.ts` looks for that. The hotter a flame is, the less it gets back, so its heart is pale and its edge deep. `off=fire-colour` shows fire and figures without it. A bright blade stays pale. Figures get some of it back too, or a red cape and green skin turn to ash: they are drawn with an alpha a little below 1, and `FIGURE_KEEPS` says how much. The haze that lies over a figure gets its colour back with it. So does the wood of [things that burn](#things-that-burn), or its glow would turn pink.
- The fog's `tint` is a deep blue. It takes the orange out of the haze around a fire, which else lay over the whole room and the dark beyond the walls, and leaves the moonbeams their colour. `localLight` is higher to make up for it.
- `ambient` leans to blue, so that a dim place is cold and not brown. It must stay almost nothing.

Stones differ by the `tint` of their material: walls lean to blue, piers to grey-yellow, the floor to green. Keep the steps small, for the `saturation` leaves little of them.

Judge a change in `?room=catacomb` with fire, a moonbeam and a dim wall in one picture.

## Wounds

What an effect does to the picture. All of it is read from the fight. Two things are kept: the counts of what the player carries, read again when one changes, and the colour of an enemy's bar, as it was last seen.

- **In the HUD** (`hud/effects.ts`): one chip for each effect on the player, with its name and the seconds it has left or "until treated". The bandages left are counted on their slot, and the arrows left on the slot of each shot that looses them. The potion has a slot of its own beside the last row, and the elixir one above it, beside the first, so that no other slot moves. Both show from the start with their key and their count, 0 too, and say "none left" with none. The potion says "not hurt" to one in full health who carries one. The elixir's slot bears the name of what he carries, and "Elixir" with none; what an elixir gives shows among the effects. For one whom a [weapon](combat.md#weapons) fits, its slot stands on the other side of the last row, by the blows that it changes, with the name of the one that he carries, lit while it is in his hand, or "Weapon" and 0. The slots of the skills take the names of what is in his hand, and the bar over the health says "Changing weapon" while he changes. The line over the bars names an arrow to pick up by its ammunition's `name`. A bar over the health runs while a channel works, and while he drinks, [strikes a light](light.md#the-flint) with his flint or leaves. Beside the health a sign says that he sneaks, with its key. While a lit torch is in his hand as he does, it says instead "Sneaking, but your torch gives you away", with the key that lets the torch fall, and has an amber border ([senses](senses.md#unexpected-lights)).
- **An enemy's bar** is coloured by what lies on it, as it was when the player last saw it: sand in its eyes (`blinded`), burning, venom, poison or bleeding, the first of these that does. The bar shows only once it is hurt, so sand alone shows nothing.
- **Poison** pales the player's own figure and no other.
- **Lost sight** (`render/view/lost-sight.ts`) is the player's own narrowed sight, today a head wound alone. An enemy's shows nowhere.
  - `blur`: what is nearer or farther than he is blurs, and the edge of the picture darkens. He stays sharp (`render/wound.ts`).
  - `blind`: the faint lines of his sight cone draw in, and a faint dark patch lies on the floor between the new edge and the old one (`render/markings/blind.ts`).

The numbers are `view.lostSight` in `content/feel`.

## Signs that he was noticed

What they tell, and for whom, is in [senses](senses.md#that-he-was-noticed). Here is how they look.

- **A threat mark** (`render/view/threat-view.ts`) is thin, with a dark rim by which it stands off a lit wall, and lies over the finished picture: no fog, grading or bloom of a room changes it, and it lights nothing. The hook is pale as bone, the blade ember red, and they are told apart by their shapes. It hangs over the place of the enemy's bar and is 3.2 % of the picture's height, 13 pixels at the least, at any distance. It is in the picture itself, so a picture that is smaller than the window is scaled with it. All of them are one draw call, the blades drawn last.
- **A start** (`render/characters/figures.ts`, and the head and back in `rig.ts`) lifts the figure up to 22 cm off the floor, makes it 13 % taller and a little thinner, and throws its head up. It takes 0.4 s, and 0.3 s at half the strength for the smaller one. No windup, blow or stagger moves a body so: those tip it and move its arms, and a hit flashes.

## Tired enemies

An enemy that is low on [energy](combat.md#energy) shows it, so that the player knows when to press on. It is the picture alone: no rule and no brain knows of it (`render/characters/tired.ts`). It is the second thing that the picture tells and the simulation keeps from the player's character, beside [that he was noticed](senses.md#that-he-was-noticed).

- **When:** below 40 % of its most, until it is back at 60 %. The player has his bar and never shows it.
- **What:** it bows its back, its head hangs forwards and an arm that holds nothing is let down. That stays. On top, once in 0.7 s, its body and shoulders rise and fall and a free arm goes out at the elbow. A model is bent at its bones (`rig.ts`). A figure of shapes leans and sinks by its stance (`stance.ts`), which lets both its hands down and tips its blade a little, short of the floor. The legs walk as ever.
- **Its eyes are still seen:** in the dark they tell where an enemy is and which way it faces. The face of a model looks 11 degrees down, 1 more or less with a breath, whatever the clip has, and its head is pushed forwards instead: 0.1 units of the file's model, and 0.2 where what is worn on the chest stands over the eyes, as the orc brute's pelt does. Measured on the models, facing up to 60 degrees off a camera that looks down at about 42: with the face held further down than 14 the orc warrior loses an eye under its brow as it runs, and from 20 the orc brute too. With a push under 0.165 the chest of the brute, bowed with its pelt, covers its eyes, and with one over 0.15 the head of the orc warrior comes off its body (`tests/neck.test.ts`). The head nods from how the clip has it, without the roll that the bow of the back would give it (`tests/eyes.test.ts`).
- **Nothing goes into the floor:** what a model holds points as the clip has it. Where the bow of the back would take it under the floor, and lower than it is without the stoop, its arm is turned up at the shoulder until it is either clear of the floor or no lower than without. A shoulder leaves its place only with the heave.
- **Where:** while it stands and walks. It comes and goes over 0.3 s.
- **Behind a raised guard** the head alone, and a third as much: all else is where the guard has it. It is barely told.
- **Never in the way:** a windup, a blow, a feint, a dodge, a stagger, a guard as it is raised or for as long as a blow shows in it, and a death are drawn as ever from their first tick. A [start](#signs-that-he-was-noticed) takes the stoop away for as far as it goes.
- **What of it is kept:** whether it is tired goes by what was before, so the figures hear every tick from the first, those of a saved run that is run again too. A new fight begins rested. One that the player does not see stays as he saw it last.

`off=tired` draws none.

## Arrows

Every arrow of a run exists from the start, so the picture makes one thin shape for each and keeps them (`render/arrow-view.ts`). A bolt is the same shape, shorter and thicker (`buildOfArrow`). A restart with another number of arrows makes them anew. `off=arrows` draws none.

- **What is drawn** (`render/arrows.ts`): an arrow in flight, stuck or lying. One in a quiver and a broken one are not, but for one that still [burns](combat.md#arrows).
- **Only where he sees.** An arrow is drawn when `seesPlace` says that the player's character sees the place where it is drawn. In the dark beyond his sight there is nothing, and nothing fades: it is there or it is not. The dead see all, as of the [limited view](senses.md#what-the-player-is-shown).
- **Where.** The head stands where the simulation has the arrow and the shaft goes back along its `way`. In flight it moves between two ticks, as the figures do. One that has fallen lies flat.
- **It is lit like anything else,** and casts no shadow.
- **One that burns** has a small flame just behind its head, in the air and where it has come to rest, and the player's own figure one at the hand that would hold a torch while his arrow is lit (`render/arrow-fire.ts`). They are cards among those of all flames and give no light. At most 4 arrows have one at once. Where an arrow is not drawn, neither is its flame, and `off=flames` leaves them out.

**The line of a draw** (`render/markings/aim-line.ts`) is the marking of an archer: a faint strip on the floor along its aim, for as long as it draws. An enemy's runs up to where stone stops a level shot. The player's shows too while he [places](feel.md#slowed-time) a shot, and turns with the cursor. It lies in pieces of a metre, and each piece of an enemy's is as strong as the floor under it is light, so it has no part in the dark. It looks the same before and after commitment. `off=aim` leaves it out.

**Where the player's line ends** is where his shot would ([asked of the simulation](combat.md#the-mark), `markings/shot-sight.ts`): at the first body that he is shown, at stone, at the bottom of the room or at the end of the arrow's range. It stays flat at the height of his feet, so from a gallery it stops as far out as the shot goes, above the floor below.

**The ring under the target** (`markings/shot-ring-view.ts`). An enemy that the shot would hit has a ring on the floor under him, 15 cm further out than his body reaches, in the colour of the player's windup, clear and not scaled by the light. It is closed when the shot is sure if he stands still, and in six dashes, with gaps as wide, when the scatter could carry it past: shape, not strength, tells the two apart. It is neither the grey ring of a [heard noise](senses.md#what-the-player-is-shown), which opens, nor the broken grey mark of one who was seen. It goes by as much of him as is drawn. There is none for a friend in the way, for a shot without an arrow or with a torch in the hand that it needs, or wherever there is no line, though right before an enemy, where the line is too short to show, it lies all the same. `off=aim` leaves it out too.

## The old mine

A trial for version 0.4: one room, `?room=mine`, with no rule of its own.

- **Rock** in place of laid stone (`tools/assets/pieces/rock.mjs`). A wall is one skin over a grid, pushed in and out by plates of noise, with flat facets, an uneven top edge and a seam of ochre that runs on from piece to piece. Its boxes are plain, and the skin breaks no deeper into a filled one than its core lies (0.15 m).
- **Timber** (`mine.mjs`) is eight flat sides with lighter end grain. Its grain is the rock's texture drawn out along the log. What holds the roof is thick and dark, and none of it burns.
- **A frame** is a piece that [fades](#what-hides-somebody) as one, posts and beam, when it hides somebody. Nothing of it is above 2.65 m.
- **The floor** is tiles of 4 x 4 m of trodden earth, whose edges meet and whose texture is bent inside, so that it does not show where it repeats.
- **A lantern** (light source `lantern`) hangs on a chain from whatever is straight over it. It goes with the frame that it hangs from when that fades or is cut.
- **The atmosphere `mine`** is dustier, browner and warmer than `catacomb`, and as dark.
- **Colours.** Grey rock, yellow-brown timber and dark earth. Torches are far redder than the eye takes them for, so the tints lean hard to blue and green, and the texture has little colour of its own.
- Textures: the Poly Haven set `rock_face_03` (CC0), for rock, earth and timber alike.

## Fire, embers and dust

All of it is worked out from the tick and a seed. Nothing reads a clock, `Math.random` or the frame before, so the same tick is always the same picture. The engine's particles draw from `Math.random` and a clock, so they are not used.

| What | Where | How |
|---|---|---|
| Flames | `render/flames.ts`, drawn by `flame-view.ts` | Each fire is a few tongues, listed in `scene/light-looks.ts`. A tongue is one card that faces the camera, and its shader cuts the flame out of noise. Its height follows the brightness of its light |
| Embers | `render/specks.ts`, drawn by `speck-view.ts` | They rise over a flame, cool and go out, inside the space its look gives |
| Dust | the same | Motes that drift in the cone of a shaft |
| Coals | `scene/light-looks.ts` | They glow with their light. When it is out, coals are grey ash and the head of a torch is charred |

- `cards.ts` draws all cards of one kind in one call. They add light, so their order does not matter.
- **A torch that has left the hand** (`scene/torch-pose.ts`) says by its shape where it is. It goes by the simulation alone:
  - lying, it is flat wherever it lies, or its stick would go through the floor or the tomb under it. Its flame is lower and leans away from the stick;
  - in the air it turns over about its head, its tongues come one behind another, and its embers stay behind;
  - out, lying or not, it has no flame, no embers and no glow, and its head is charred. In the dark it is then nearly gone.
- **A beam comes out of the dark** (`render/beam.ts`). A shaft narrows to a point at its light, in the middle of the air. So the fog shows nothing of it for the first 0.6 m, and all of it from 3.4 m on. The light on the floor is not touched. For this `render/frame.ts` changes one line of the engine's fog, and the game does not start if that line is not there.
- **Grain hides bands.** The screen has 256 steps of brightness, and in dark fog each step is wide enough to be seen. `DITHER` in `render/frame.ts` adds a fixed grain of under one step. Black stays black.
- **Occlusion is in the lighting.** `occludeDirect` lets it darken torchlight too. In `bay` the joints and corners are plainly deeper with it. It also darkens flat stone a little, so compare levels with it on.

## The flint

While somebody [strikes a light](light.md#the-flint), a small burst of sparks flies at the torch on the wall, at the brazier or at the torch in his hand, after 0.5 s and then every second (`scene/flint-sparks.ts`). Their colour, life, number and reach are `flint` of `content/feel`. They are specks as embers are, so they need no shader of their own, and they go by the ticks. Where the light is not drawn, they are not either. They give no light. He stands upright as he strikes, also at a brazier on the floor or at the torch in his hand.

## Things that burn

A [thing that burns](light.md#things-that-burn) is a piece of the room from the load on (`scene/burnables.ts`, its fire in `scene/thing-fire.ts`), and its heap and that one's shadow are built with it: nothing is built as it catches or is burnt. A [door](#a-door-that-burns) burns in the same way.

- **Whole** it is its model. The barrel is KayKit's, which `make assets` brings to 0.7 m across and 1 m high. The crate is one of our own (`tools/assets/pieces/crate.mjs`), of planks in a frame, 0.7 m each way.
- **Smouldering,** as it warms, a patch of it chars, from the side of the flame that warms it: it begins at the place of its boxes that is nearest to that flame, `from` of `burnableOf`, with a ragged edge. A fire that starts later does not take the side over: a pyre comes before all, then the thing that has burnt the longest, and it keeps the side when it goes out, or is put out, before another that burned beside it. Once the thing is charred all over and its embers are out, the patch is off (`off=char` has none at all). Deep orange embers lie in flecks in it (`burnable.smoulder` of `content/feel`), which breathe a little, and a few rise over its top. The patch and its embers grow the nearer it is to catching, and go back as it cools. The rest of the wood keeps its own look. There is no smoke. The patch is numbers of the materials that the piece has, whose shader `render/char-patch.ts` adds to: it stops the game if the engine has no such chunks, so after an upgrade of PlayCanvas look at the shot `fire-row`.
- **Burning,** the flames of a brazier stand on it, a little narrower, and embers rise from it. They stand up in 0.4 s and sink in the last 1.5 s. One that has no light shows them too.
- **Its light** hangs over its top by `light.above` of its kind, 0.6 m, so that it does not shade itself all round. Things that [share a light](light.md#things-that-burn) each stand in flames of their own, which flicker with it. A light that goes on from one to the next is drawn on its way.
- **It turns black** over `burnable.chars` seconds of `content/feel`, to `burnable.charred` of its colours. That is a colour of its meshes, not a new texture.
- **Burnt out,** a barrel or a crate is gone, and its shadow with it. In its place lies a low heap (`charred-heap`, `tools/assets/pieces/remains.mjs`): charred staves and boards across one another on a bed of grey ash, and the hoop of a barrel, broken open. Both kinds leave the same one, turned as the thing stood. It is 12 cm high and 75 cm across, and a torch or an arrow that comes to rest in it is drawn on top. The shots `fire-remains`, `fire-charred` and `fire-scattered` show it.
- **Put out,** it stands charred as far as it had burnt, with no flame and no ember, and chars on from there when it catches again.
- **[Scattered](light.md#a-blow-that-scatters),** its flames are gone at once and its heap lies there. Embers burst out of the place of its flame as far as it sets others alight, rise, fall and go dark in 0.7 s (`burnable.burst` of `content/feel`). They are specks, as all embers are, so nothing is built for them.
- The cut takes it as any thing of the room.

`?room=fire` shows them, and so do the shots `fire-whole`, `fire-burning`, `fire-charred`, `fire-row`, `fire-pile`, `fire-three`, `fire-snuffed`, `fire-scattered` and `fire-remains`.

## Creatures that burn

One who [burns](light.md#creatures-that-burn) stands in ten tongues of flame, and a few embers rise from him (`render/characters/body-fire.ts`).

- **They go with his body.** Each stands on a bone, a little out of it, for in the middle the body would hide it: three about the chest, three about the hips, one on each upper arm and each shin. They are as large as he is, and flicker with his light if he has one.
- **He can still be read.** None stands before his face, and each is weaker than the flame of a torch.
- **They show as much as he does.** An enemy that fades from sight takes his flames with him. One who is not seen and carries a light is one flame at that light, as a torch in an unseen hand is. One who is not seen and only glows shows nothing.
- **His light** is drawn as a torch in the hand: with little haze about it, and without the shadow of him or of anyone who carries a light.
- **Nothing is made as he catches.** The flames are cards of the same call as all others, with room for everyone from the load on, in a room that has a fire.

The shots `burning-goblin` and `burning-warrior` show them.

## Rooms of pieces

A room lists its pieces with a place and a turn of 0, 90, 180 or 270 degrees. The turn counts as a facing does: at 90, what pointed along +x points along +z. The engine counts the other way round, so a model is turned by minus that angle.

`boxesOf(room, pieces, burnables)` gives every box of a room that is solid as a run in it begins: its own, then those of its pieces and of its things that burn. Whatever needs to know what is solid asks it, or `worldBoxesOf`: `room.boxes` alone lacks the pieces. The world of a run takes `worldBoxesOf`, which leaves out what [falls apart](../adr/0014-what-burns-away.md).

`stone` says only how a box is drawn. A box with the stone `none` is solid and is not drawn. The boxes of pieces have it, for the model draws them. A floor is any top that a body stands on, whatever its stone and however high it is: slabs have no boxes, so a room of slabs needs a floor box with the stone `none`.

`?room=bay` is the trial of the style: our own pieces beside KayKit's ([ADR 0006](../adr/0006-the-look.md)). `?room=catacomb` is the finished room of [M2](../milestones/m2.md), all of our own stone.

The camera looks from +x and +z at every room. So the walls on those sides are ruins (`wall-ruin`, `wall-low-a` to `-c`), low enough to see over and too high to step over.

## The pieces of a storey

A dungeon is built from a kit of its own, whose walls are one storey high ([M4, step 6](../milestones/m4-rooms.md)). The walls of 4 m stay with the rooms that have them. `?room=storey` stands the kit beside one of them, and so does the shot `storey`.

| Piece | Box, from its floor | What |
|---|---|---|
| `storey-wall-a`, `-b`, `-c` | 2.1 × 1 m, -0.3 to 2.65 m | Six courses (2.40 m) under a coping |
| `storey-loculus` | the same | A wall with two burial niches, in its face towards +z |
| `storey-corner` | 1.1 × 1.1 m, -0.3 to 2.65 m | Stands where two walls meet, its cap 2 cm over their coping |
| `storey-low-a`, `-b` | 2.1 × 1 m, -0.3 to 1.0 m | For the sides towards the camera. Two courses and a broken top: the camera sees hardly more of them than the top, and a whole coping there looks like a kerb |
| `storey-low-corner` | 1.1 × 1.1 m, -0.3 to 1.0 m | |
| `floor-edge` | none, 2 m long | The rim of a floor that ends in the air: a course of coping, 3 cm proud, and one of stone under it, to 0.4 m below the floor. Drawn only |
| `stair-flight-1` to `-4` | six boxes of 0.35 × 2.2 m | Treads of 12.5 cm on 30 cm. They go down towards +x, and turned by 90 towards +z. Flight `n` begins at 0.75 × (n − 1) m, and the four climb a storey of 3 m on 7.2 m |

- Below the floor every wall goes on to 0.3 m, and covers the floor's rim from outside.
- A niche is 12 cm deep. A deeper one would show the core of the box, which must stay hidden.
- The coping's stones lie flush and flat, all at one height, and the cap of a corner 2 mm over them. No light reaches the top of a wall: every open joint, lip and leaning edge there showed as a bright scratch or a soft patch.
- The mortar ends 2 cm short of the ends of the stones, which are rough by 12 mm. In one plane with them it flickered where a wall ends higher than what stands beside it.
- The boxes of a flight are too short along the stair for a core, so none is `filled`.

## The templates of a dungeon

Nobody writes `content/templates/` by hand: `make templates` does, from `tools/templates/`, the same bytes every time. `rooms.mjs` says what is a template's own: its cells and sockets, its things, lights and marks. `kit.mjs` and `stair.mjs` work out the rest:

- **The floor** is one box of stone `none`, under slabs on a grid of 2 m.
- **Walls** are 1 m thick, from 5 cm outside the border of the footprint: a module every 2 m and a block in each corner. The sides towards −x and −z are full, those towards +x and +z low, and so is the corner where the two low ones meet.
- **A socket** takes the module in the middle of its cell, which is its plug. Its doorway is 2 m wide, with an opening of 1.9 m, and 0.3 m thick. It stands in the outer face of the wall, its middle 0.1 m inside the border, for a doorway has to reach into both rooms.
- **A room's own** are its things and, where it has them, boxes (`boxes`) and wall modules that are another piece (`modules`). The `ossuary` has `storey-loculus` in every full wall, the `vault` in three modules.
- **A dais** (`chapel`) is a box of stone `none`, 0.75 m high, with `stair-flight-1` at its side towards +x: its one way up, and its rim stops a walk. Slabs lie 1.5 cm over it and end 3 cm past it towards the camera, or its lit top would show as a bright line along the rim. Its two faces towards the camera are dressed with courses of `floor-edge` (`faced`). The box itself is not drawn, or its pale stone would shine in their joints. The chapel takes two storeys (`rise` 1), for a tall body on the dais reaches above the floor of the next.
- **A second storey** (`rise` 1) has a floor at 3 m, under slabs, with walls of its own. Where a floor of it ends over the hall it has a rim of `floor-edge`, and so has each full wall with no floor above beside it. A floor of it is 0.425 m thick and overlaps what carries it by 5 cm. A side towards the camera has walls on the upper storey only where a floor reaches it. A wall of it with no floor before it stands 2 cm further in than the wall under it: with both faces in one plane, one who dodges off the end of a gallery along the wall would hang in the air on the top of the lower one.
- **A gallery** (`galleries`, `gallery-hall`) is open underneath. A stair (`climbs`) goes up to it towards −x. A stair stands 1.5 m or more clear of a rim that runs beside it: under one, a goblin strikes at what stops the blow ([backlog](../../BACKLOG.md)).
- **A pit** (`pit`, `charnel-pit`) is the hole in a solid floor of the upper storey. Its two faces towards the camera are walls of a storey, and a stair climbs out on its side towards the camera.
- **A stair** has a landing as wide as its flights, 2.2 m, then its four flights. Its full walls stand on the lowest tread beside each module. Its low walls stand one tread above that, or higher, where they would be stepped onto. Under a raised low wall a second module stands 3 cm behind it.
- **Fire.** A hall and the exit room have a lit brazier, the entrance an unlit one and an unlit torch, a side room an unlit torch. In one or two halls of most dungeons a pyre burns instead, where the hall has room for one ([dressing](../adr/0010-the-generator.md#dressing)): in the chapel it lies from the tomb towards the stair, so that nobody fits between the two and a tall body gets round it. In two or three rooms of a dungeon, halls and side rooms, stores stand that [burn](light.md#things-that-burn): a barrel, a crate or both, by a wall, in a corner or by a pillar. The flame of a brazier is 1.7 m over what it stands on: its bowl then shades that floor 1.1 m each way, and 2.6 m at 1.3 m. On the dais of the chapel it stands right before the tomb: further from the rim than the bowl shades a floor below it, and with no room behind it, where a tall body would not get at whoever stood there.
- **The exit** is the stair well of `?room=catacomb`, against the wall at −z, closed between the walls of its head by the [way out](#the-way-out). The mark `exit` is before it, where the brute, the widest of all, has room to stand.

## The reliquary

The treasure of a side room is the piece `reliquary`, about 0.75 m long and 0.85 m high: a casket on a stone step, under a gabled roof with a cross. A side room is dark, so it is paler than anything about it, by two pale places in the atlas of the props, and it needs no light and no new material. Seen with a torch at one's back it reads at once; with the torch beyond it, the face towards the camera is dark and its pale edges draw it.

It is drawn where `treasureOf` says nobody has taken it (`scene/treasures.ts`). It is not among the boxes of its room: nobody bumps into it and it casts no shadow. The cut takes it as any thing of a room, and it never fades for hiding somebody.

## The flask

A healing potion that lies on a floor is the piece `flask`: a round bottle of red glass with a short neck, a lip and a cork, about 0.4 m high and 0.3 m wide. The atlas of the props has no plain red, so the glass has a plain material of its own, `flask-glass`, and no alpha above 1, which is for fire alone. The grading of `catacomb` leaves a quarter of every colour ([dark and light](#dark-and-light)): with the torch farther off or behind it, it reads as a deep red bottle, and close beside a torch as a pale rose one. It is round and small where a [reliquary](#the-reliquary) is pale, square and far longer, so the two are not taken for each other.

It is drawn where `liesAt` says it lies (`scene/finds.ts`), as a reliquary is: no box, no shadow, and never faded. One that a guard [held](combat.md#drops) lies by his body, ahead of its feet where there is room, so that the body does not hide it, and is drawn as a loose arrow is: only where the player's character sees the place, and everywhere once he is dead. The shots `dungeon-find` and `dungeon-drop` show one of each.

An elixir is a phial: the pieces `phial-swiftness`, `phial-owls-eyes` and `phial-stoneskin` are one slim shape, about 0.42 m high and 0.16 m wide, with a narrow neck, a lip and a cork, so that none is taken for the round flask. Each has a plain glass of its own, `phial-green`, `phial-amber` and `phial-slate`. In a dungeon they read as green, straw gold and blue grey, and are drawn as the flask is. The grading leaves little of a yellow, so the colour of `phial-amber` in content has more green than the picture shows: a redder one read as the rose of the flask. With the light behind it, a phial or a flask is a dark shape.

## The flask of oil

A flask of oil ([combat](combat.md#oil)) that lies to be taken is the piece `oil-flask`, a squat jug of dark clay with its neck to one side. It is drawn as the other [finds](#the-flask) are. Once thrown, all of it is drawn by `scene/pools.ts`, one flask and one pool for each flask of the run, there from the load on and read from the simulation on every frame.

- **In the air** it is the same jug, half again as large, and it tumbles.
- **A dark pool** is a flat, uneven patch about 1.5 m across, of a dark brown that is drawn by the lights and never gives light of its own. It gives back a weak amber sheen, so that a torch shows in it without making a white spot that would read as a light.
- **Burning,** the flames of a barrel stand over it at several places, low and spread, and embers rise, no higher than a floor over the pool. Under them the pool is matte. Its light is drawn as that of any thing that burns.
- **Burnt,** it is a scorch mark, which stays: a brown patch that runs out unevenly, black at its heart.
- **It ends at stone** that stands over it, as a wall or a shut door, and at the edge of what it lies on, as the top of a crate (`scene/pool-shape.ts`). The outline is worked out as the pool comes to lie, and again if a door by it opens or shuts. Whom it burns goes by the simulation, not by this outline.
- The cut takes the flask and the pool as loose things.

While its key is held, an outline lies where it would [come down](combat.md#oil) (`render/markings/`), in the look of any area that is placed.

The shots `oil-aim`, `oil-flying`, `oil-dark`, `oil-burning` and `oil-burnt` of `?room=fire` show them.

## The axe

- **On the floor** it is the piece `axe`, of our own shapes, about 1 m from end to end: a bearded head lying flat on a low chopping block, and a thick haft with a knob that runs from it to the floor. The head lies flat, for a face that stands upright is seen from above as a dark edge. The edge points left and the haft falls to the lower right, so that the outline says axe.
  - Close beside a torch a pale head burns out to a white shape without form. So the head is dark steel (`content/materials/dark-steel.json`) with a ground edge of paler `steel`, and the haft is `ash`, paler than the `wood` of the block.
  - A curved edge on a long haft is what no flask, phial or treasure has. It is not drawn for one whom it does not fit.
- **In the hand** it is the `second` of the Warrior's look: our own shapes on the knight's node for a second sword, so that no other model is loaded. It has a dark haft and a broad bearded head, where the sword is one thin line, and it gleams as the sword does.
- **His strikes.** Chop is the sword's clip for Overhead Smash and Hamstring that for Cleave. Sunder is struck with both hands (`2H_Melee_Attack_Chop`), for the blow of one hand lands 28° to a side, more than its narrow arc. While he changes, his hand works upright, as at a door.

## The way out

A dungeon is [left](simulation.md#leaving) by the piece `well-grate` in its last hall. One who has never played has to know it for the way out as it comes into view, with no text, no marker and no light of its own. So it is shaped as nothing else is:

- **A round arch of pale stone** (`pier`) on two jambs, up to 2.62 m, over the walls of the well. It is what reads from across the hall and by a torch alone.
- **A stair up,** behind the bars and on to the wall at the back. Little light gets in there, so the front edge of each step has a pale grey of the atlas of the props. The stair down of the template lies under it and is not seen.
- **A rising sun** of iron rays in the head of the arch, over spiked bars on three rails with a lock plate and a ring at the height of a hand.
- **Two pale flags** before it.

It has no gilt and nothing stands free on the floor, so it is not taken for a [reliquary](#the-reliquary).

The boxes are the bars, the rails and the plate alone: light and sight pass between them and no body does. The arch, the stair and the flags are only drawn, so no light level, shadow or save knows of them. They stand where no body goes, which `tests/pieces-fit.test.ts` holds. Nothing of the way out moves while it is opened.

## What comes to rest in drawn stone

A [reliquary](#the-reliquary) and the stair of the [way out](#the-way-out) are drawn and not solid, so a torch, an arrow or a potion may come to rest inside one, where nothing of it could be seen. It is drawn on top instead (`scene/drawn-stone.ts`): on the ridge of a reliquary while its treasure is there, and on the step of the stair that it lies under. The picture alone does this. A cursor on that flame aims at the torch (`input/things.ts`). The thing is where the simulation has it, and so are a torch's light and shadows, and what the hand reaches. So its flame stands over its light.

## Shadows

The simulation counts light by the boxes, so the boxes cast the shadows and no model of the room does.

- A box drawn as stone casts its own. A box with the stone `none` has a hidden copy, its **shadow proxy** (`scene/shadow-proxies.ts`), in a layer that the lights see and the camera does not. Every light must have `LIT_LAYERS`, and one that is carried `CARRIED_LAYERS`: the same without the shadows of those who carry a light. A torch changes over on the tick on which it leaves a hand or comes into one.
- A proxy casts by its back faces. The stone that is drawn lies up to 5 cm behind the front of its box, and the front faces would speckle it with shadow.
- With back faces alone, light runs through a box to the joints on its far side. So a box that its model fills has a core, 15 cm inside it, that casts by its front faces. Say so with `filled` in `content/pieces/`. `tests/pieces-fit.test.ts` holds that nothing to be seen lies in a core, for it would be black beside a torch: a round barrel does not fill its square box, nor does a sarcophagus with its lid askew. On a box without a core, or near an edge, a hairline of light can remain.
- **The proxies of an area are one mesh**, its **shadow mesh**, so that a face of a shadow takes a few draw calls and not one for each box. A box belongs to the area that holds its middle, and in no area to its square of 8 m, so a room without areas works by the same rule. Each corner is `fround(fround(corner) + fround(centre))`: a proxy by itself holds the one and stands at the other, and the graphics card adds the two and rounds once, so the merged corner is the same number to the last bit and no shadow moves. What comes and goes, as a door or a figure's copy, keeps a proxy of its own. `off=merged` makes every box cast by itself again; those proxies are made when it is first switched off. The picture is the same, byte for byte (`e2e/near.spec.ts`).
- **Edges are soft** where an atmosphere has a `flameRadius`, the radius in metres of the flame that throws the shadow. An edge is sharp near what throws it and wide far from it. `render/soft-shadows.ts` puts this in place of the engine's widest filter, and the game does not start if the engine's shader is another. `plain` and `calibration` have a radius of 0 and keep the engine's own filter. Only the picture is soft: the light level still counts a light as a point, so the middle of an edge is where the level changes. `off=soft` shows the difference.
- **At most 8 lights cast at once** (`render/shadow-budget.ts`), for each costs six drawings of the room. The player's torch comes first, then the nearest. That is the torch that was in his hand when the fight began, for as long as it burns, wherever it lies and whoever holds it, and whatever he holds now. One that goes out gives its place up on that tick. Another takes a shadow over only when it is `swapMargin` nearer: the old shadow fades out in 18 ticks, then the new one comes in. A light that is lit in the middle of a fight has its shadow at once, and the one that it displaces loses its own at once.
- **A light without its shadow shines through walls.** The picture then shows light where the level is 0. So keep to 8 lit lights that cast within sight of each other.
- **A dungeon has at most 7 lit casters within sight of any place,** the torch being the eighth. A light is within sight where its reach, with the camera's look ahead, comes to a floor that the picture shows from there with the camera as far off as it goes (`floorShown`, `render/camera.ts`), in a window of 16:9. Every floor of the dungeon counts, those over and under the player too, and no wall: the rule errs towards more lights (`apps/game/test/light-rules.ts`). `tests/dungeons.test.ts` holds it over 1,000 seeds. With the unlit ones that the player can light there may be more, which that test prints and does not fail. A goblin's [torch](ai.md#torches) is not counted, as yours is not: it takes a shadow by how near it is, and the farthest goes without.
- **The shadow texture is divided once,** when the room starts, by how many of its lights can cast: 2 by 2 for up to four, 3 by 3 for more. Left alone, the engine divides it anew when that number changes, and every shadow turns sharper or softer at once.
- The engine draws six faces even for a light of brightness 0. Only `castShadows = false` stops that.
- A change of who casts compiles nothing and makes no texture.
- **Characters cast shadows too,** and the simulation does not count them. So inside a character's shadow, and only there, the floor is darker than its light level says. The plain shapes (`figures=shapes`) cast none.
- Each part of a character has a copy that casts (`render/characters/casting.ts`). It shares the bones and the material of its part, so the shadow of someone who fades fades as well, and someone who is not drawn casts none.
- **Nobody who carries a light casts a shadow from a light that is carried.** The torch hangs at his shoulder: his own shadow would black out half of the room, where the light level says it is lit. His copies are in a layer of their own, and a carried light does not have it. Every other light does. So a goblin with a torch casts none from yours either, nor you from his. Once he has let his torch go, they move to the layer of everybody else.
- `casting()` of the browser tests' hook lists what casts, without the characters, box by box also out of a mesh. `e2e/bay.spec.ts` compares it with the boxes of the room.

## Assets

Someone who makes models or textures for the game elsewhere reads [the brief](asset-brief.md).

`assets/` holds the models and textures of the game. `make assets` builds all of it from `tools/assets/`, and the result is committed through Git LFS. Nobody needs to run it to play or to test. `assets/LICENSES.md` is written by the same run. Do not edit anything under `assets/` by hand.

| Folder | What | Made from |
|---|---|---|
| `textures/` | 1k WebP: `colour`, `normal` (OpenGL style) and `arm` (occlusion in red, roughness in green, metal in blue). `props/colour.webp` is the grim atlas of the KayKit props. | Poly Haven, KayKit |
| `pieces/` | Our own pieces, as meshopt GLB. | `tools/assets/pieces/` |
| `props/` | KayKit props, as meshopt GLB. | KayKit Dungeon Remastered 1.0 |
| `characters/` | The [painted sculpts](#the-painted-sculpts) of the three classes, both goblins and both orcs, and the hooded rogue, whose crossbow the Hunter has, with the clips their looks use. | `tools/assets/warrior/`, `rogue/`, `hunter/`, `goblin-v2/`, `goblin-archer/`, `orc-warrior/` and `orc-brute/`, and KayKit Adventurers 1.0 |

## Pieces

- Metres, y up. A piece stands on y = 0, centred on x and z. A wall faces along z, and its ends are at x = ±1.
- UVs are in metres. A material says how many metres its textures span.
- The GLB holds no textures. Each primitive's material has only a name, which is the id of a material in `content/materials/`.
- Positions, normals and tangents are stored as whole numbers. The model's node carries the scale and the offset, so place a copy by moving a parent of it.
- The boxes are in `content/pieces/`, written by hand: `make assets` builds the model alone. They are what blocks bodies, sight and light, and what casts shadows. Walls reach 5 cm past their module, so that neighbours overlap. `tests/pieces-fit.test.ts` holds every piece and prop with boxes to this:
  - No point of the model is more than 5 cm from the nearest box, but for the stone of the [way out](#the-way-out).
  - The boxes together reach at most 5 cm past the model's bounds.
  - Each side of each box has some of the model within 5 cm of it.
  - Two boxes of a piece overlap by 5 cm or more, or are at least 5 cm apart. So a bar of the gate ends 5 cm inside the stone above it, and each step of the arch covers a bar's box wholly or stands clear of it.
- That does not show that a box is full. A solid box over bars or thin parts passes, because something is drawn near each of its sides. Where an opening matters, name points in it under `openings` in the same test.
- The walls, the niche and the gate share their courses and the stones across their seams, so any of them may stand beside any other. A wall's stones are cut from single blocks of the `blocks` texture: `masonry.mjs` records where they are, so changing that texture means measuring it again.
- Smooth or worn stone takes a material with a flatter normal map, for a low light makes the full one look like fur: `dressed` for lids and slabs, `pier` for piers, `worn` for the broken tops of ruins and piers and for a fallen pier. A stone's `top` in `shapes.mjs` gives its upper face a material of its own.
- A box that is not filled casts shadow by its underside. What stands in the open on a floor needs that underside above the floor, or the floor under it is drawn lit: see the upper box of `fire-basket`. Its lower box is a slab that reaches into the floor.
- A square shadow under a fire looks wrong however soft it is. So the basket stands on a wide hearthstone, which its shadow mostly falls on, and `cinders-a` and `cinders-b` lie around the fires. They are only drawn.
- `cobweb-corner` is only drawn too. It hangs from 1.5 to 2.6 m over a corner, its threads 1 cm wide: thinner ones were lost against lit stone from the camera of the game. It fades and is cut with the stone that holds it.
- `cobweb-span` and `cobweb-piers` hang overhead in the same way, from a pier to a wall (2.05 m) and from a pier to a pier (4.6 m): a sagging canopy about as wide as a pier, 2.15 m or more over the floor, so that the tallest body passes under it. Every flame burns below them, so no thread is lit as if it looked up, where it would be black. One between two piers is lit as if it looked down. `cobweb-span` ends on a wall and is seen against it, so it is lit as if it looked away from the wall, and stays paler than the stone.
- `web-half` is only drawn too: what a [web](#webs) stops, the box of its doorway stops. Its three materials, `silk`, `silk-sheet` and `silk-shade`, are of one colour and need no textures. `web-chest`, `web-brazier` and `web-wall` are only drawn as well, of the first two materials.
- A body walks over a box whose top is under 0.3 m, the simulation's `STEP`. `rubble-a` stays under it; `rubble-b` does not.
- A light inside a box lights nothing: keep flames above the boxes of what holds them.
- A piece has fewer than 5,000 triangles.

## In PlayCanvas

- Load every file through `apps/game/src/assets.ts`. It starts the meshopt decoder before the first model, loads each file once, and names the file that fails. The page shows "Loading" until the game has started. The engine tries a file again five times before it gives up, so the failure shows after about 6 s.
- A new folder of `assets/` needs a line in the list at the top of `assets.ts`. The build then carries every file of that folder, and the browser fetches only those that the room uses.
- `colour` is loaded with `srgb`, the other textures without it, all with repeat.
- `metres` in a material is how far its textures span. `flags` spans 2 m by choice, to make the stones a little larger: Poly Haven gives its size as 1.8 m.
- To scale UVs in metres, set every map's tiling to `1 / metres` and its offset to `(0, 1 - 1 / metres)`. The engine counts v from the other end, and without the offset the texture slides off the stones.
- `arm`: `aoMap` reads `r`; `glossMap` reads `g` with `glossInvert`; `metalnessMap` reads `b`. `occludeDirect` lets the occlusion darken torchlight too, for there is almost no ambient light.
- `setOpacity` of a drawn piece dithers it, so nothing needs sorting. Its shadow stays, for the proxies cast it.
- **Pieces that repeat are one call** (`scene/instances.ts`): the parts of one mesh and material in one area, or in one square of 8 m, are instances of one group, as the boxes are one [shadow mesh](#shadows). Each thing fades by itself, so only a part that is drawn whole is among them. One drawn in part, as when it fades or is cut, draws itself for so long, and the group is written anew as it leaves and joins. Only the pieces of the room: not a door, what stands at a light, or what can be taken. A group is left out of the picture only as a whole, so the camera draws more triangles. `off=instanced` draws every part by itself. The picture is the same, byte for byte (`e2e/near.spec.ts`).

## Built before the run

The engine builds a shader and a pipeline when it first draws with them, in that frame. So everything that the picture can need is built before the run (`render/built.ts`), and the first blow costs what the hundredth does.

- **How.** The engine's `precompile` walks the whole scene without drawing, with the camera's culling off, and builds pipelines off the main thread. It is asked once for each state of the picture without the blur of a head wound and once with it, then as the picture is with the blur and without, each time with every entity that is off switched on and every hidden mesh shown. Where neither occlusion nor fog is drawn, as at low quality, the blur brings the depth pass before the picture, and with it other shaders for all that is drawn.
- **The states** (`statesOf`): the dithered twin of every thing, with what is at a light as it burns and as it is out; then, at each place to stand, the plain materials with everyone there, once as they are and once lit by a blow. All of these without the blur of a wound, and again with it.
- **The places** (`placesOf`): below the first fixed light that casts of each shape, a ball or a cone, for the engine draws their shadows with different shaders. The camera looks there, for a light out of its sight casts nothing, and the light casts whether or not the budget gives it a shadow.
- **A new material** is made when its view is made, never at an event, and hangs on an entity or a mesh that the build can switch on. What swaps a material at an event, or first shows with it, gets a line in `Buildable`. So does a new shape of light, and a new effect of the frame that comes and goes.
- `e2e/built.spec.ts` plays fights, a door, one that burns through and a walk through a dungeon, and a head wound at low quality too, and fails on a shader or pipeline made after `ready`.

## Characters

`content/looks/` says how each character is drawn with a model: which one, its size, its build, the gear that shows, its colours and its clips. `apps/game/src/render/characters/` does the rest. Add `figures=shapes` to the address for the plain shapes. ADR 0005 tells why both exist.

- **The tick sets the pose.** No clip plays. `clips.ts` turns what a character does into a clip and a time in it, with a hard cut from one clip to the next. The same tick is always the same picture.
- **A strike** has four times in its clip: `drawn`, where the windup holds; `contact`, on the first tick that can hit; `through`, on the last; and `end`, at the end of the recovery. The weapon leaves `drawn` three ticks before contact. A strike may name a `recovery` part: that clip then runs over the whole recovery, as the Hunter loads his crossbow.
- **The simulation alone moves a body.** Clips travel by themselves, on the `root` bone and the `hips`. `rig.ts` keeps both over the simulation's place; the hips may sway 5 cm.
- **A new blow shows as a new blow:** the clip of a stagger starts again with each.
- **Drinking** shows the clip `drink` of the look over all its time, `Use_Item` for each class, and nobody ducks for it. A greenskin never drinks, and its look names none (`null`). No flask is drawn in the hand: what [lies on a floor](#the-flask) is gone once it is taken.
- **Feet follow the ground covered** (`gait.ts`). A stride says how many metres one round of its clip goes, before scaling, and which way. What lies between two ways, the legs turn in the hips. The spine and the chest share the turn back, so that the shield stays in front. While he guards or winds up, the legs walk and the rest keeps its pose. Sneaking bends the knees and the back.
- **Build.** `bones` gives a bone a `scale` (the size of it and of all that hangs on it, places included), a `length` (how far it is from the bone it hangs on) and a `lean`. Both goblins use the hooded rogue’s skeleton with a bent back, long arms and short legs. The archer keeps the rogue’s torso and limbs. The [skirmisher](character-study/README.md) has its own skinned body, knife, buckler and textures. Its low guard comes from a copy of Idle with the elbows dropped and the knees apart. Its hand slots have fixed offsets so the knife and shield stay in the fists through the fall. The Rogue is the same model with its head, hood and cape, built as the Warrior is, with a dagger of our own shapes in each hand. The second one is picture alone: the rules give him no shield. He runs by `Running_A`, under whose feet the floor slides least at 5.8 m/s. The Hunter is the knight without his helmet and his cape, in leather, with a pale capelet and a hood down of our own shapes, so that his shoulders read against a dark floor. He has the archer's bow and quiver at full size, the hooded rogue's crossbow and a knife. A bone of the legs cannot lean, for the legs walk. Give a leg a `length` and no `scale`, or its feet leave the floor when it has fallen: thick legs are shapes. The hips move so that the feet stay on the floor. Once it has fallen, they lie as high as `rests` says and the legs turn to follow, or long legs would hold the body off the floor. A change of build changes the strides: `tests/characters.test.ts` prints the metres to write down. It also holds the height to within 5 cm of the body's in `content/characters/`.
- **Shapes of our own.** `attached` hangs simple shapes on a bone: the skull and tusks of the orc brute, its iron and its pelt. A bow hangs on `handslot.l`, the node that would hold a shield. A shape is a stack of rings from its foot to its tip, in the colours of a field of the palette, and `mirrored` makes a pair. What a hand holds may be such shapes as well. `without` leaves out a part of the file that they replace.
- **Hands** may hold something from another model, because all have the same bones. The Hunter borrows the hooded rogue’s crossbow and gives it his own colours.
- **Colours.** The texture inside a KayKit file is not used. It is a palette of 8 by 4 fields, and a look gives each used field a colour at its top and its bottom. A field left out would be white, and a test fails. `metal` and `rough` of a field say what it is made of. Dirt and dents lie over all of it (`grime.ts`), painted when the game starts and the same every time. Metal shows little light of its own, for there is nothing to mirror: steel that must be read has a `metal` of 0.35 or less. `make assets` gives the knight's legs a field of their own, or a pale helmet would come with pale boots.
- **Figure against floor.** Every room is brown and lit by fire, so what the camera sees from above is pale and cold or green: helmet, shoulders and sword, skull and ears, the goblin's blade. Below that a figure is dark. Judge it in grey at 2560x1440 without zooming, in `catacomb`, `duel` and `practice`.
- **The lift** (`lift.ts`) adds a little even light to a figure and more along its outline, in its own colours. It goes by the light level at the middle of its body and by nothing else, so in the dark there is none.
- **What a figure gives away.** Only the player's own gleams, glints and pales (`glow.ts`). Every other figure has one faint glow, the same on all its parts and at all times (`view.glow` in `content/feel`), as faint in every room whatever its exposure, so that its pose can be read against a torch or in the dark. The colours of the glow are capped (`paintGlow`), or pale skin and steel would shine. It lights nothing and tells nothing of commitment, a parry or a feint. Cues change a figure's materials and never swap them, for the flash of a hit does.
- **The torch** of whoever has one in his hand is drawn in the hand that `torch` of its look names, for the Warrior the one behind the shield, so that the flame stands over the rim and the sword arm is free. `Hands` (`torch.ts`) knows where that hand is, and `scene/lights.ts` draws the stick, the flame and the embers there. So `boot.ts` draws the characters before the lights, or the flame would trail a frame behind. The light itself stays where the simulation has it, a little away from the flame. When he dies, or his figure is not drawn as he is now, all of it goes back to the light. It stays there for a look without a `torch` as well, and for one who is not seen: of a goblin bearer whom the player does not see there is his torch alone, upright about 1 m over the floor, which walks with him with no body under it. A carried torch lights a fifth of the fog that another does (`SCATTER_CARRIED`), for its haze hangs right before him.
- **The shield on the back.** A torch fills the shield hand, so `torch.shield` of a look says where the shield then hangs: a bone of the back, a place and a turn. `sling.ts` moves it there and back as the simulation says who has one in his hand. A torch that is [put away](combat.md#the-second-hand) is not drawn: the shield is on the arm, and the bow is held and taken up as ever. It must clear the cape, and `tests/characters.test.ts` holds that it hangs behind him with its face out. The plain shapes put theirs behind the body. The goblin skirmisher's back is bent, so his buckler lies on it half flat, its face up and back. `tests/characters.test.ts` measures it with the bend taken out, and `tests/sculpted-skirmisher.test.ts` that it lies on his back. It is on his arm again once the torch is let fall. The Rogue's second dagger goes the same way, and lies aslant across the small of his back, and so does the Hunter's bow, flat on his back.
- **A goblin's torch.** The goblin skirmisher holds it in the same hand, low at his side, the flame by his shoulder. His arm hangs and the torch stands upright, so it goes up against his forearm. The grip is at the outer side of his fist: there the stick goes no more than 2 cm into him, and the broader rag up to 3.7 cm, which no grip with the stick in his fist avoids. No pose of his changes for it. Struck from behind before he lets go, he staggers (`reel`), and for that moment the rag goes 6 cm, the stick 3 cm and the buckler 7 cm into him. `tests/sculpted-skirmisher.test.ts` holds these figures. He has let the torch fall by the time he fights. The shots `bearer-torch` and `bearer-let-fall` show him.
- **A weapon that one changes to** is a `second` of the right hand that states `wielded`, the id of its item. It is drawn while he holds it and his own `weapon` is not, and what is not drawn casts no shadow (`arms.ts`).
- **What is taken up for a skill.** What a hand holds (`weapon`, `second` in the same hand, `shield`) may say `only` for which skills it is in the hand. Else it hangs on the body where `stowed` says, and `arms.ts` moves it there and back as the simulation says what he does. `both` of it says that the other hand's thing, the `shield`, gives way and is slung as for a torch. So the Hunter's knife is at his hip until the knife, and his crossbow on his back until the bolt. For either, his bow goes onto his back.
- **Eyes.** `eyes` of a look says where they lie on the head. They glint where the light level is under 0.3, and more the darker it is.
- **Fading** is dithered (`fade.ts`): dots are left out instead of blending, so nothing has to be sorted. How much of a figure shows is the business of the [limited view](senses.md#what-the-player-is-shown).
- `tests/characters.test.ts` reads the real files and holds each look to them: clips, times, gear, colours, strides, and that a blow is inside its skill's area at contact. A shot, a call and what is done to oneself have no such place.
- `?fight=line-up` puts the five side by side, and `e2e/models.spec.ts` holds their picture.

- **Textures of its own.** A file whose material says what its surfaces are made of (a metallic-roughness texture) is drawn in the textures that it brings, without the palette and without our dirt (`ownMaterial`). Shapes of our own keep the colours of the look, and so does gear from a KayKit file. Gear that another look borrows from such a file keeps its textures. The `brightness` of a look still makes a weapon or a shield brighter or darker. The flash of a hit does not know cut-out edges yet, so look at it with the first figure that has some. `deliveredCharacter` in `tools/assets/delivered.mjs` makes such a file from one that somebody hands in by [the brief](asset-brief.md), and adds the picture of its glow. Every painted sculpt uses this path. Its skin, leather, cloth and metal share one set of maps. In rooms with an exposure above 1, `retune` divides the colours of every such body and shield by its square root, or they wash out to white beside a torch. A weapon keeps its brightness, for its glint, and so does the second blade or the bow that is the `shield` of the look of one who has none. The controlled stand-in in `e2e/own-textures.spec.ts` tests the same path with an unmistakable colour.

### The painted sculpts

Every character has a body, gear and textures of its own on the KayKit skeleton, with its clips. Each sculpt has its source, its fitting and its credits in a folder of `tools/assets/`, and the [character study](character-study/README.md) shows how they came about.

- **For the classes, the archer and the orcs** the look still names the KayKit model that it was built on, for its bones and clips. `SCULPTS` in `models.ts` puts the sculpt in its place, and `paintedLook` leaves out the shapes, for the sculpt brings its own. So their colours and shapes in `content/looks/` are not drawn. The KayKit knight and barbarian are not in `assets/`: `make assets` writes them to `tools/assets/stock/`, for the tests and the tools that fit a sculpt.
- **Feet:** a sculpt's boots reach further than the toe joints, by which the hips are set. The points that may touch the floor are in `rig.ts` and `skirmisher-feet.ts`, measured on each sculpt. After changing one, measure again.
- **The fall:** a sculpt lies on a deeper back, so its file lifts the whole skeleton in the clip of the death, and in no other.
- **Eyes** lie before the sockets, or the brow hides them from the camera (`tests/eyes.test.ts`). The archer's lie at the edge of its hood (`paintedLook`).
- **The orc warrior** squats less deep than the others, for the long skirt of his mail, and holds axe and shield clear of the floor as he does. In his fall he rolls back onto a deep chest (`rig.ts`).
- **The orc brute** has both fists closed on one shaft, so his arms are fitted to the greataxe after every pose, by the times of each strike (`brute-axe.ts`). He falls as the orc warrior does, and his heels come down once he has landed.
- **The bows** of the Hunter and the archer turn upright for a shot, and the string follows the hand until the arrow leaves (`recurve.ts`). The archer's is turned towards level where it would reach into the floor, and both its arms are raised to draw along the line of the shot (`archer-bow.ts`).
- `tests/sculpted-*.test.ts` hold each file to its look.

**A new character:** write its look, then run `make test`. When it names a clip that no look of its model had, run `make assets` too, for a file holds only the clips that are named. For a new weapon, measure its tip in `tests/characters.test.ts`.

## A model that somebody hands in

For a character made elsewhere by [the brief](asset-brief.md). The skirmisher uses the same process, except that [the builder](../../tools/assets/skirmisher/index.mjs) makes the uncompressed source in memory from the pinned rig and original artwork.

1. **Look at what came,** before anything is committed, for this repository is public. `about.md` has to name the author or the tool and a licence that the brief allows. Look at the previews. Read a script that came along; do not run it.
2. **Keep it** in `tools/assets/delivered/<name>/`, as it came. Its `.glb` and `.png` files go through Git LFS: `.gitattributes` covers only `assets/` so far, so add the folder there first.
3. **Build it.** Let `build.mjs` pass the file and the clips of its looks to `deliveredCharacter` and write `assets/characters/<name>.glb`. Give its author, version and licence to `sourceOf` in `origins.mjs`. `make assets` then writes them into `assets/LICENSES.md`, and the credits of the game read them there.
4. **Name it** in the `model` of `contracts/schemas/look.schema.json`, run `make contracts`, and add the file to `FILES` in `apps/game/src/render/characters/models.ts`. Add it to the test of the 41 joints in `tests/pieces-fit.test.ts`.
5. **Point the look at it.** Then take out what the new body no longer needs: `bones`, `attached` shapes, `without`, and fields of the palette. Name its own `gear` and weapons. The height in `content/characters/` stays, for the rules go by it. Run `make assets` again, for the clips go by the looks.
6. **Measure.** `make test` prints the strides to write down, and holds the height, the clips and the reach of each blow. Restart `make dev`, or it does not find the file.
7. **Look at it** against the floor (see "Figure against floor" above), in the dark, fading behind a wall, fallen, and when it is struck: the flash does not know cut-out edges yet. Run `make gallery`, and redraw the reference pictures that were meant to change.

A file of the old model that no look names any more leaves with its lines in `kaykit.mjs`, the schema and `FILES`. Keep any file that lends gear to another look, such as the hooded rogue’s crossbow.

## Adding an asset

**A piece of our own.** Write its builder in `tools/assets/pieces/`, add it to the list in its file, and run `make assets`. Then describe it in `content/pieces/` with its boxes, and import that file in `apps/game/src/content.ts`. If nothing should bump into it, give no boxes and name it in `tests/pieces-fit.test.ts`. Run `make check`. Look at it under one low light before you commit it.

**A source.** Add its set to `tools/assets/sources.json`: home, author, version, licence (CC0 only, so far), and each file's URL, SHA-256 and length. A GitHub URL names a commit. `fetch.mjs` allows two hosts: extend the list with the reason. Then say in `build.mjs` what to make of it, and in `origins.mjs` which files come from it.

A texture also needs an entry in `TEXTURES` in `origins.mjs` and a material in `content/materials/`.

All of `assets/` stays under 32 MB.
