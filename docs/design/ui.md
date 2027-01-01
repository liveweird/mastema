# The interface

What the player sees and presses, screen by screen, as it is. All of it has one look, [Leadlight](#the-look-leadlight), the last section. The look of the game itself is in [look.md](look.md), and the words are in the [glossary](../glossary.md).

The code is `apps/game/index.html` (all markup), `apps/game/src/hud/` (the bars and the end screen, with `hud.css` and `end-screen.css`) and `apps/game/src/page/` (all else: `page.css` for the frame of the page, `leadlight.css` for what every screen is made of, the title and its dialogs, `screens.css` for the screens of a game, and `models.css` for the model browser).

## The pictures

`make ui-pictures` takes them again into `ui/`, from `e2e/gallery/ui.spec.ts`. `make ui-pictures ARGS="-g 'the loading'"` takes those of one test. Look at them after a change. They are in Git LFS: run `git lfs pull` if a picture does not open.

All are 1280x720, drawn without a graphics card. They differ from what a player sees:

- The frame times of the [frame-time line](#the-frame-time-line) are far worse than on a graphics card.
- The runs in "Your runs" are made up. The missing WebGPU, the refused save and the crash are brought about by the script. The dates of the saved runs are those of the day the pictures were taken.
- The paused pictures lack the line of the [free hand](#the-line-of-the-free-hand).

## What it is made of

- HTML elements over one canvas, with pictures and fonts of their own from `assets/ui/` ([where the art lies](#where-the-art-lies)), and icons on the [HUD](#the-hud). There are no transitions. One line fades, the [hint](#without-the-interface). The cursor is the system's.
- A mouse and a keyboard. No touch and no gamepad.

## The screens

| Screen | When it shows | How one leaves |
|---|---|---|
| [Title](#the-title) | An address that names no option | A start, "Practice" or "Models": another page. The browser's Back returns |
| [Models](#models) | "Models" on the title, or an address with `models=` | "To the title", `Esc`, or the browser's Back |
| [Your runs](#your-runs), [Settings](#settings), [How to play](#how-to-play), [Credits](#credits) | Their buttons, as dialogs over the title | "Close" or `Esc` |
| [Keys](#keys) | "Keys" in the settings of the title | "Close" or `Esc` |
| [Which run](#which-run-do-you-keep) | An import of a file whose run is not the saved one | One of its three buttons, or `Esc` |
| [Give up](#give-up-your-run) | A new run while another is saved | "Keep it", `Esc` or "Give it up and start" |
| [Loading](#loading) | From the start of a page of a game until the game begins | By itself |
| [HUD](#the-hud) | While a game has a player | With the page |
| [Sign of the sound](#the-sign-of-the-sound) | The sound is muted and the game runs | `M` |
| [Pause menu](#the-pause-menu) | `Esc` or `P`, and by itself | "Resume", `Esc`, `P`, "To the title" |
| [Camera mode](#the-camera-mode) | "Camera" in the pause menu | "Back", `Esc` or `P`, to the pause menu |
| [No interface](#without-the-interface) | `U`, in a game, paused or not | `U` |
| [End screen](#the-end-screen) | The run or the fight is over | Its buttons, `R`, `N` |
| [Crash](#the-crash-screen) | The game has failed | It cannot be closed: its buttons |

Settings and "How to play" also open over the pause menu, and close back to it.

## Sizes

Two systems of size:

- **The HUD and the end screen** lie over the picture, which is 16:9 and centred in the window with black bars. Their unit is `cqh`, 1 % of the picture's height, so they scale with it: 3.6 px at 360 lines, 7.2 px at 720, 10.8 px at 1080, 21.6 px at 2160. Sizes below give `cqh`, and pixels at 1920x1080.
- **All else** has a font of `clamp(0.875rem, 0.5rem + 1.1vmin, 1.5rem)`: 14 px at 640x360, 15.9 px at 1280x720, 19.9 px at 1920x1080 and never over 24 px. [The title](#the-title) shrinks them further where its two halves need it. Their sizes are in `em` of that font. Line height is 1.4.

The smallest window that must work is 640x360: the browser tests run at it, and the settings are made to fit it. There the title scrolls (by 507 px, and by 607 with a saved run), the pause menu draws its buttons closer together, the lists of "Keys", "How to play" and "Credits" scroll inside their dialog, and the HUD is drawn 1.18 times as large, for its words would be too small: they are 6.5 to 9 px high.

## Colours and fonts

[Leadlight](#the-look-leadlight) has [the colours](#colours) of its glass and [two fonts](#fonts). On dark glass a heading is gold `#f0d68c`, text is `#f1e6c4`, a hint or a small line `#a9afbf`, and a warning or an error `#ff9d8c`. The great words of the end are `#f3e3b4`. Behind the canvas, in its black bars, the page is black.

## Buttons and dialogs

A button is a pane of glass between two points of lead.

| State of a button | Look |
|---|---|
| Rest | Cobalt glass, pale words, semi-bold |
| Hover | Brighter glass with a blue glow |
| Keyboard focus | A pale outline `#fff3c9`, 0.14 em, off the lead |
| Disabled | Dull, dim glass, grey words, plain cursor |
| Main (one on the title) | Gold glass, dark words, bold. Hover: brighter |

A field and a list are dark glass in a lead frame. A checkbox is a roundel, dark with a grey ring or lit from behind. A slider is a lead bar with a roundel on it. A dialog is centred, a lead frame with a few panes at its corners round dark glass, a gold heading and centred text. It darkens what is behind it by 65 %, the pause menu by 30 % and the camera mode not at all. What it holds too much of scrolls between two bars of lead. `Tab` stays inside it. On closing, the focus returns to the button that opened it.

Words that lie over a picture and are no dialog, the [loading](#loading), the [camera's help](#the-camera-mode) and the [hint](#without-the-interface), lie on a slip of the same glass and lead. The buttons of the [crash screen](#the-crash-screen) keep their glass under the cursor and only brighten.

Under the forced colours of the system each button, field, dialog and slip gets a plain 1 px frame, and the radio buttons, the lists, the sliders and the checkbox are the system's own. The loading's bar is a plain one that fills from the left.

## The title

![The title](ui/title.png)

Two halves, 73 em wide together. Left, the three classes as windows of glass, 30.8 em high. The chosen one has the day behind it, glows and throws its light on the floor; the others are dark. Right, all else. It scrolls by itself where it does not fit.

```
            Your class                M a s t e m a        h1, 6.1 em
  .------.   .------.   .------.      Light is scarce, ...
  |      |   |      |   |      |      Dungeon [ A new one           ]
  |window|   |window|   |window|      hint or complaint
  |      |   |      |   |      |      Difficulty ( ) Easy (o) Normal ( ) Hard
  |Warrior   |Rogue |   |Hunter|      line of the chosen level
  '------'   '------'   '------'      [      Enter the dungeon      ]   main
   what it     what it    what it     [  Practice  ] [ How to play  ]
   is like     is like    is like     [  Your runs ] [   Settings   ]
   (light on the floor)               <version>   Models   Credits  footer, 0.85 em
```

With a window under 1100 px wide or 560 px high it is one column, in the order of the page: the name, the saved run, the windows (21 em high, 16 em under 480 lines), the dungeon, the levels, the buttons. There no light lies on the floor. In a window that shows both halves but is tall for its width, such as 1280x1024, the letters shrink until the halves fit (`100vw / 75`).

At 1920x1080: a window is 278x612 px, the dungeon field 537x59, "Enter the dungeon" 537x75, the small buttons about 259x52.

| Control | Selector | Kind | What it does | Default and states |
|---|---|---|---|---|
| Warrior, Rogue, Hunter | `input[name="class"]` | Radio, shown as its window | Picks the class | Warrior. Chosen: lit, glowing, its name on a straw sill, brighter text. Hover: less dark. Focus: outline round window and text. The radio dot is hidden, but shows in forced colours |
| Dungeon | `input#dungeon` | Text | A number of a dungeon | Empty, with "A new one": a drawn number. `Enter` starts. Typing clears the complaint |
| Easy, Normal, Hard | `input[name="level"]` | Radio, as roundels | Picks the difficulty | Normal. Chosen: the roundel lit, the word bold. The radio dot is hidden, but shows in forced colours |
| Enter the dungeon | `button[type="submit"]` | Button | Starts a run | Main, but not while a saved run shows. Disabled without WebGPU |
| Practice | `button[data-practice]` | Button | A room with a training dummy, as the chosen class | Disabled without WebGPU |
| How to play | `button[data-how]` | Button | Opens it for the chosen class | |
| Your runs | `button[data-runs]` | Button | Opens it | |
| Settings | `button[data-settings]` | Button | Opens them | |
| Models | `footer button[data-models]` | Button that looks like a link | Goes to the [model browser](#models) | Underlined, no frame, no glass. Without WebGPU disabled, and not underlined |
| Credits | `footer button[data-credits]` | Button that looks like a link | Opens them | Underlined, no frame, no glass |

Focus order: the saved run's buttons, the classes (one stop, arrows move within), the dungeon, the levels (one stop), then the buttons as they stand. Nothing has the focus at first, but "Continue" where there is one.

Texts that change:

- Under the dungeon, the hint "A number leads to the same dungeon each time." gives way to "A dungeon is a whole number from 0 to 4294967295." in the colour of a warning, and the field gets a ring of it.
- Under the levels, one line, that of the chosen one: "Foes hit half as hard, slip more and lose heart sooner. You start with two healing potions.", "Foes as the game was made for." or "Foes answer faster and hold their nerve."
- The footer says the release's version, or "development build".

![Another class and level, and a complaint](ui/title-choices.png)

### Without WebGPU

A line of warning above the buttons: "Mastema needs WebGPU and a mouse: use a current Chrome or Edge on macOS or Windows." The buttons that draw a run are disabled, also "Again" in "Your runs".

![The title where the game cannot be drawn](ui/title-no-webgpu.png)

### With a saved run

A small dialog above the windows, at most 34 em wide. The windows are lower, 24 em, so that the title still fits 1280x720.

![A run to continue](ui/title-saved-run.png)

![A run that cannot be taken up](ui/title-refused-run.png)

| Part | Selector | Shows | Text or action |
|---|---|---|---|
| Line | `[data-saved] [data-line]` | Always | "Warrior · Dungeon 7 · Hard · 4 min 12 s played", the level only where not Normal. "A saved run" where it cannot be told |
| Reason | `[data-reason]` | The run cannot be taken up | "It cannot be taken up." and one of: "Its save cannot be read.", "Another version of the game saved it, in a form that this one does not read.", "The rules of the game have changed since it was saved.", "Dungeons are made differently now, so its dungeon is no longer the same.", "The game’s content has changed since it was saved.", "Run again, it came out otherwise than you played it, at 4 min 12 s." |
| Continue | `button[data-continue]` | It can be taken up | Main. Goes on with the run. Has the focus |
| Begin its dungeon again | `button[data-again]` | It cannot, and its dungeon is known | Main. Gives the run up, with no question, and starts |
| Forget it | `button[data-forget]` | It cannot, or a crash led here | Removes the save |

## Models

![The models](ui/models.png)

The model browser shows one model, on a floor, under its own lights: a figure, or a thing of the dungeon. A thing stands as the game draws it, with the stone that it needs about it: a door in its doorway, a cobweb in its corner. It is a page of its own, for the title starts no graphics device. It has no HUD, no pause menu and no sound, and saves nothing. The [loading](#loading) comes first. The panels come once the model can be seen, and with `paused=1` only with `hud=1`.

A panel of dark glass stands at each side, 13.5 em wide (13 em under 480 lines), so that the model stands in the middle of what they leave free. A panel that does not fit scrolls by itself, and the wheel over it does not move the camera. In the panel of the list only the list scrolls, between its heading and the way back.

The camera begins where a figure takes about 60 % of the picture's height, and a thing, with the flames of one that can burn, about 60 % of its height or width, whichever it fills first. It looks down more steeply at what is flat. About a thing it goes closer and farther than about a figure, by the thing's size, and the lights stand by it too.

| Part | Selector | What it does |
|---|---|---|
| The list | `#models [data-groups]`, `details[data-group]`, `summary` | A heading for each group, which opens and closes it: Classes, Enemies, Finds and weapons, Things that burn, Doors and webs, Walls, Storeys and stairs, Pillars, Floors, Graves, Lights and rubble, The old KayKit look. Only the group of the model shown is open at first |
| A model | `[data-groups] a` | The one shown is marked and has the focus. A pick is another page in the place of this one, and keeps the light, the lamp, the act or state (where the model has it) and every other key of the address |
| To the title | `#models button[data-title]` | As `Esc` |
| The picture | `#models [data-picture]` | A drag turns the camera, a right or Shift drag moves it, the wheel brings it closer. With the focus, the walking keys turn it |
| Light | `[data-lights] input[name="light"]` | Torch, Brazier, Gloom of the catacomb, Plain daylight (no fog, vignette or grading) |
| Lamp | `[data-lamp]`: `lit`, `round` ("Direction"), `height`, `colour`, `percent` | One more light, which the player moves and colours. Moving a slider lights it |
| Act, of a figure | `[data-acts]`: `select[name="act"]`, `[data-clip]` | What the figure does. Under it the clip's name in the model's file, and while it stands how far it is, in ticks |
| State, of a thing | `[data-acts]`: `select[name="act"]` | A door shut or open (its leaves are then in the walls, so the way stands empty), burning, charred (put out) or burnt (two stumps); a web whole, cut or burnt; a barrel or crate whole, burning, charred (put out) or burnt (its heap). No other thing has this panel, and no thing has the two rows below |
| Pause or Play, Step back, Step on | `button[data-play]`, `button[data-step]` | A step is one tick, and stops the act |
| Closer, Further, Reset, Turn slowly | `button[data-closer]`, `[data-further]`, `[data-reset]`, `[data-turn]` | The camera. "Turn slowly" stays pressed |

The address says what is shown (`models=`, `light=`, `lamp=`, `clip=`), and is rewritten with each change. The focus goes through the list, the picture and the controls.

## Your runs

![Your runs](ui/runs.png)

![No run yet](ui/runs-empty.png)

At most 40 em wide and as high as the window allows. The list scrolls.

| Part | Selector | What |
|---|---|---|
| Heading, summary | `[data-summary]` | "You escaped from 3 and died in 4." or "No run has ended yet." |
| List, the latest first | `#runs ol` | Rows of two lines: "Rogue · Dungeon 7 · Easy · Escaped" (or "Died", "Given up") and "Treasure 2 of 3, worth 350 · 4 min 12 s · 28 Dec 2026". Every other row is shaded. Hidden when empty |
| Again | a button in each row | Starts that dungeon, class and level anew. Disabled without WebGPU |
| Status line | `[data-said]` | What an export or an import did. Hidden while empty |
| Export | `button[data-export]` | Downloads `mastema-YYYY-MM-DD.json` |
| Import | `button[data-import]` | Opens the system's file picker |
| Close | `button[data-close]` | Closes, as `Esc` does |

The focus starts on the list, which scrolls by the arrows, or on "Close" when it is empty.

The status line says "Exported as <name>." (and "The saved run cannot be read, so it is not in it."), or after an import: "Imported 3 runs, and a run to continue.", "Imported a saved run that cannot be taken up.", "Nothing new came in.", "The run saved here stays.", "The saved run of the file has ended, so it was not taken.", "The run saved here had ended, so it is gone.", "Nothing was imported.", "That file is too large to be one of this game. Nothing was changed.", "That is not a file that this game exported, or it is broken. Nothing was changed.", "A newer version of the game wrote that file. Nothing was changed." or "This browser has no room for it. Nothing was changed."

## Which run do you keep?

![Which run](ui/which-run.png)

At most 35 em wide, over "Your runs". Two captions with a line each in gold, "Saved here" and "In the file" ("Warrior · Dungeon 2 · 41 s played · begun 30 Dec 2026"), then "A browser holds one run. Take the file’s, and the one here is given up for good." Buttons in a row, which wraps: "Keep the one here" (`[data-keep-here]`, has the focus), "Take the file’s" (`[data-take-file]`), "Import nothing" (`[data-cancel]`, as `Esc`).

## Give up your run?

![Give up](ui/give-up.png)

At most 27 em wide. The saved run's line in gold, then "A new run takes its place, and this one cannot be taken up again." Buttons under each other: "Keep it" (`[data-keep]`, has the focus, as `Esc`) and "Give it up and start" (`[data-give-up]`). It comes after a start on the title, after "Again", and as a page opens by the address of another run. There it lies over a black page.

## Settings

![Settings on the title](ui/settings-title.png)

![Settings over the pause menu](ui/settings-pause.png)

Three columns: label, control (12 em), value. Changes are stored and said at once, with no "Save".

| Control | Selector | Kind | What it does | Default |
|---|---|---|---|---|
| Loudness | `#loudness` | Slider, 0 to 100 in steps of 5 | Loudness, at once | 100, shown as "100 %" |
| Camera shake | `#shake` | Slider, the same | Shake of the camera, at once | 100 % |
| Resolution | `#resolution` | List: Automatic, 2560 × 1440, 1920 × 1080, 1600 × 900, 1280 × 720 | The size the picture is drawn at, from the next page | Automatic |
| Quality | `#quality` | List: High, Medium, Low | Effects of the picture, from the next page | High |
| Frame-time line | `#readout-line` | Checkbox | Shows the line, at once | Off |
| Keys | `button[data-keys]` | Button | Opens [Keys](#keys) | On the title only |
| Close | `button[data-close]` | Button | Closes, as `Esc` does | |

The lists open as the system draws them. The focus starts on the first control.

Lines that come and go: "Resolution and quality change when a page next loads. This run keeps its picture." (over a run), and as a warning "This browser does not store them: they hold only until the page is closed."

## Keys

![Keys](ui/keys.png)

![A row that waits, and a refused key](ui/keys-waiting.png)

At most 48 em wide. A status line with room for two lines, then a list in two columns (read down, then across) that scrolls, then "Default keys" and "Close". Each of its 27 rows is a button drawn as a field: the name of the act on the left, its key in gold on the right. In the order shown, with the default key:

Walk up `W`, Walk left `A`, Walk down `S`, Walk right `D`, Run `Shift`, Sneak `C`, Skill 1 `LMB`, Skill 2 `Q`, Skill 3 `E`, Skill 4 `1`, Skill 5 `2`, Skill 6 `B`, Guard `RMB`, Dodge `Space`, Healing potion `3`, Elixir `4`, Flask of oil `5`, Change weapon `X`, Free hand `F`, Torch in hand, or away `G`, Drop the torch `H`, Throw the torch `T`, Begin again `R`, New dungeon or fight `N`, Pause, beside Esc `P`, Sound off and on `M`, Hide the interface `U`.

A skill's row names what each class has there, such as "Skill 1 (Cleave, Stab, Quick Shot)".

A pressed row waits: it turns to gold glass, with "Press a key…" in place of its key. The next key or left, middle or right mouse button is stored at once. For the left button the row itself is clicked. `Esc` keeps the old key.

The status line says: "Choose a row, then press the key or the mouse button for it.", "Dodge: press a key or a mouse button. Esc keeps Space.", "Dodge: L.", "Dodge keeps Space.", "The default keys are back.", "For the left button, click the row itself. Esc keeps Space.", and in the colour of a warning a refusal ("C is taken by Sneak.", "Ctrl, Alt and Cmd belong to the browser.", "The function keys belong to the browser.", "That key opens the panel for tuning.", "Esc always pauses the game.", "Of a mouse, only the left, middle and right buttons can be given.", "Pause, sound and hiding the interface take a key, not a mouse button.", "The browser keeps that key for itself.", each followed by "Press another, or Esc to keep Space.") or "This browser does not store it, so a run will not see it."

Under the list: "Esc always pauses, and ` opens the panel for tuning: these two stay. Ctrl, Alt, Cmd, Tab and the function keys are the browser’s. The wheel zooms."

The keys' labels on screen are `LMB`, `MMB`, `RMB`, `Shift`, `Space`, `Esc`, arrows as `↑ ↓ ← →`, the number pad as "Num 1", and a letter or digit as itself.

## How to play

![How to play](ui/how-to-play.png)

![Scrolled to its end](ui/how-to-play-end.png)

At most 72 em wide. Two columns where there is room for two of 19 em, else one. The body scrolls and has the focus, then "Close".

- **Keys and mouse:** a short text, then each key beside what it does, as the player has bound them.
- **The Warrior’s skills** (or Rogue’s, Hunter’s): key, name, one line each. For the Warrior also the three blows of the axe, at the keys they take over.
- **Worth knowing:** six bullet points.

It is for the class chosen on the title, or for the class that is played.

What it says of fire is the same for every class: the row of the swap says that a torch which is put away goes out and is dark when it is taken again, the row of the free hand and the first bullet tell of the flint, the rows of the free hand, of the throw and of letting the torch fall of setting a barrel, a crate or a wooden door alight, the first bullet too of how long a door burns and what then, the row of the dodge of rolling flames out, and the first bullet of who burns. The bullet of the foes says that goblins keep away from a fire, and that one with a torch lights lamps again.

## Credits

![Credits](ui/credits.png)

At most 34 em wide. A scrolling body and "Close". "Models, textures and fonts" (a bullet for each author), "Libraries" (names in a line) and "Licences": four links that open in a new tab ("Mastema itself", "Each asset", "The fonts", "The libraries"). The body has the focus.

## Loading

![Loading](ui/loading.png)

A small window of dark glass, at most 32 em wide, 40 % down the window of the browser: a line, and under it a bar of thirty panes in lead. The panes light up from the left, each whole or not at all (`--lit`). No controls. The canvas is black until the first frames, which the window then lies over. `Esc` or `P` during it opens the pause menu, and the game begins paused.

The line says, in turn: "Loading" (no bar yet), "Fetching the game", "Starting the graphics and the physics", "Building the room", "Bringing in the figures", "Building the shaders", "Drawing the first frames". The bar never runs back. A saved run adds "Taking up your run, 40 %", with the picture and the HUD hidden. To a screen reader the line is a status and the bar a progress bar named "Loading", which tells its exact share.

## The HUD

It takes no mouse: a click on it goes to the game. It shows in a game with a player, and in a paused test page only with `hud=1`. Its look is [Leadlight](#the-look-leadlight): light behind the glass says yes.

![The Warrior](ui/hud-warrior.png)

![The Rogue](ui/hud-rogue.png)

![The Hunter](ui/hud-hunter.png)

```
                                  (bar over a foe, with its mark above)

                                  < F  Open the door >                      free hand
                                  <====== Bandage =====>                    channel, 34 cqh
                        < Head wound ... >  < Leg wound ... >               chips, two to a row
   < C Sneaking >                          ( rose )
   [weapon]   [LMB][ Q ][ E ][ 1 ]     ( health  energy )     [ 2 ][ B ][RMB][Space]   [potion][elixir][oil]
```

The block is centred, 1.4 cqh over the bottom of the picture, 104 cqh wide without what is carried. In the middle stands the rose of health and energy, and on each side four slots: the class's skills, then the guard and the dodge. The potion and the elixir stand to the right of them, and after them the flask of oil, in a run with a flask to be found or carried and in no other: its icon is a dark jug with a drop of oil on it, and its count the flasks that are carried, read again as one is taken or thrown. Its key is held to [aim](combat.md#oil) and let go to throw. The weapon stands to the left, and only the Warrior has it. The torch stands left of the weapon, or in its place where there is none, for one who began with a torch or has held one, and for no other.

| Class | Health | Energy | Left of the rose | Right of the rose | Weapon slot |
|---|---|---|---|---|---|
| Warrior | 100 | 100 | Cleave, Shield Bash, Overhead Smash, Whirlwind | Hold Ground, Bandage (3), Guard, Dodge | Yes |
| Rogue | 75 | 110 | Stab, Backstab, Poisoned Blade, Throw Sand | Snuff, Bandage (2), Guard, Dodge | No |
| Hunter | 55 | 100 | Quick Shot (20), Aimed Shot (20), Crippling Bolt (10), Kick | Knife, Bandage (2), Guard, Dodge | No |

A number in brackets is the supply that the slot shows.

### Health and energy

A rose window, 24.4 cqh across. Health is the outer ring and energy the inner one, twenty panes each. The panes go out from the top, down both sides, and leave the empty lead: one on each side for each tenth, rounded up, so that any health at all shows two panes. The glass jumps: no easing and no trail of the damage. The two numbers stand in the middle, health large (5.3 cqh) and energy small (3 cqh). Health is rounded up, energy down. From 35 % of health down the glass glows and the number turns pale red.

### Chips of effects

Over the rose, two to a row, the nearest to it. One chip for each effect on the player: its icon, its name (2 cqh) and "12 s" or "until treated". The effects are listed [below](#icons-of-effects). A chip is a tag: dark glass between two ruby ends.

### A slot

A lancet window 9.9 cqh wide and 20 cqh high (107x216 px), the potion's, elixir's, oil's and weapon's too. From top to bottom: the window with the icon of the skill, over its foot the reason on a piece of dark glass, then the key on a dark disc, and the sill with the name (1.65 cqh). A count is a straw coin beside the key, and a shot shows its arrow or bolt across from it. Where the key is longer than three letters ("Space", "Num 1"), the coin goes up beside the arch. `LMB`, `MMB` and `RMB` are signs of a mouse, and keep their words for who cannot see them.

The torch's slot is named "Torch" and has the key of the swap. A line over its foot says what the torch is: nothing while it is lit in the hand, "dark" and under it the key of the free hand with "lights it" while it is dark there, "put away", or "no torch" once it has left him. It is in use while the torch is in the hand, and unusable once he has none.

The glass says what the skill is for, by what content says of it: violet if it treats or is drunk, green for the guard, the dodge, a skill that interrupts and one that harms nobody (Hold Ground, Shield Bash, Kick, Throw Sand, Snuff), blue for every other blow and shot and for the weapon.

| State | Look | When |
|---|---|---|
| Ready | Lit, the name on a straw sill | |
| Unusable | Dark glass, the name on a dark sill; a line says why | It would be refused now |
| With a cost | The line in straw: "25 energy" | The dodge alone, while nothing is against it |
| Cooling down | Unusable, the light comes back from the sill upwards, and the seconds count down large: "3.2 s" | After a skill with a cooldown |
| In use | A sun behind the glass, and a glow around the window | The skill, guard, dodge or drink runs. The weapon slot: as long as the weapon is in hand |
| Refused | A crack over the pane and a ruby sill, for 0.5 s | A press got nothing |
| Dead or out | All dark, with no reason, no cost and no sun | |

The reasons: "no energy", "held", "none left", "no wound" (the potion: "not hurt"), "no target", "no hand free", "nothing here", or a time. Some refusals have no words. A count of 0 shows as "0". The elixir's and weapon's slots are named "Elixir" and "Weapon" while the player carries none, and after that by what he carries, with its icon. With the axe in hand, three skill slots take its names (Chop, Sunder, Hamstring) and icons.

![A fight: a head wound, little health, a refused slot that cools down, a foe's bar and mark](ui/hud-fight.png)

### The channel bar

A tag 34 cqh wide over the chips, with its name on the dark glass and under it a pale slip that fills from the left. "Bandage", "Whirlwind", "Drinking", "Changing weapon", "Putting the torch away", "Taking the torch", "Striking a light" or "Leaving".

![A bandage: the channel bar, the slot in use, a foe out of reach with its "?"](ui/hud-channel.png)

### The line of the free hand

A tag centred over the place of the channel bar: the key and what it would do (2.3 cqh). Only while the game runs.

![The line of the free hand, the frame-time line top left and the sign of the sound top right](ui/hud-free-hand.png)

With the key: "Open the door", "Shut the door", "Cut through the web", "Burn the web", "Pick up the torch", "Light your torch", "Light an arrow", "Pick up the arrow" (or bolt), "Pick up the healing potion" (or the name of an item), "Take the treasure, worth 350", "Put out the torch" (or brazier, fire), "Light the torch" (or brazier, fire), "Light the torch with your flint" (or brazier), "Light your dark torch with your flint", "Set the barrel alight" (or crate, door, oil), "Leave the dungeon".

Without a key, for 1 s: "Nothing here", "No torch in hand", "No torch with you", "No flask of oil", "Something is in the way", "You have no room for it", "A blow stopped you", "You broke off".

### The sneaking sign

A tag left of the rose, over the slots, so that nothing moves: a hood, the key and "Sneaking". With a lit torch in hand: a torch, the key, "Sneaking, but your torch gives you away" on two lines, then the key that puts it away, which puts it out, and "hides it", on the tag of a warning.

![The torch warning](ui/hud-sneaking.png)

### The bar over a foe

8.6 x 1 cqh (93x11 px), a slim slip of glass, 0.35 m above its head. It shows only once the foe is hurt and while it lives and is seen. It fades as the foe leaves sight, and stays where it was last seen. No number. Its colour tells the first of these on the foe: blinded (straw), burning (orange), venom (teal), poison (green), bleeding (crimson); ruby with none.

### The frame-time line

Top left of the window, not of the picture, 12 px and in `monospace`, so that it keeps its width as the figures change, on a strip of dark glass with a lead edge. On only by the setting or `readout=1`, and only while the game runs: "tick 1234 | 8.3 ms a frame, 9.1 the longest | 2.4 ms of work, 4.1 the longest, 0.3 the longest tick | 163 draws".

## The sign of the sound

A roundel of dark glass with a struck-out speaker (`#muted`), top right of the window, apart from the bars, 32 to 56 px across. It shows while the sound is muted (`M`) and the game runs, on the end screen too, and in no page that is paused, shot or measured (`paused=1`, `shot=`, `bench=1`), so that it gets into no picture of the canvas. The pause menu and the crash screen hide it, and so does `U`. `M` also writes "Sound is off" or "Sound is on" into `#said`, which a screen reader reads out and nobody sees.

It shows top right in the picture of the [free hand](#the-line-of-the-free-hand).

## The pause menu

![The pause menu](ui/pause-menu.png)

The game, its sound and its picture stand still behind it, with the HUD. It opens by `Esc` or `P`, in any room or dungeon. In a dungeon that has not ended it also opens by itself when the window loses the focus, the tab is hidden or full screen is left.

| Control | Selector | What it does |
|---|---|---|
| Resume | `button[data-resume]` | Goes on. Has the focus |
| How to play | `button[data-how]` | Opens it over the menu |
| Settings | `button[data-settings]` | Opens them over the menu |
| Camera | `button[data-camera]` | Opens the [camera mode](#the-camera-mode). Disabled until the run has begun |
| Full screen | `button[data-full-screen]` | Fills the screen; then reads "Leave full screen". Hidden where the browser cannot |
| This dungeon again | `button[data-again]` | In a room: "Begin again". Restarts at once, with no question |
| To the title | `button[data-title]` | Saves the run and leaves |

Its buttons stand under each other, at most 20 em wide. A line under them in the colour of a warning, "This run is not saved.", shows while the browser does not take the save.

## The camera mode

![The camera mode](ui/camera-mode.png)

For taking pictures of the paused game. A clear dialog as large as the window: the pause menu, the HUD and the marks in the scene are hidden, and nothing is darkened. The cursor is an open hand, and a closed one while it drags. A drag turns the camera, a right or Shift drag or the walking keys move it, and the wheel brings it closer.

At the bottom, centred, a slip of glass with one line of help, which wraps where the window is narrow: "Drag to turn", "Right or Shift drag, or W A S D, to move", "Wheel to come closer", "U hides this line", with the keys as the player has bound them. After it the one button, "Back" (`#camera button[data-close]`, has the focus). `Esc` and `P` do the same. The camera is then where the run had it.

## Without the interface

![The line that says how to bring it back](ui/no-interface.png)

`U` hides the HUD, the pause menu, the help of the camera mode, the frame-time line, the debug panel and the marks in the scene, and brings them back. It works in a game that runs, in the pause menu and in the camera mode, not in the dialogs that open over the menu. The crash screen is never hidden. A paused game is then not darkened, and the cursor is gone.

One line, `#hint`, on a slip of glass 6 % over the bottom of the window, says "U brings the interface back". It fades in 2.5 s and shows again as the game is paused, so that nobody is lost. It has to stay out of the picture by itself: whoever presses `U` wants to take one.

## The end screen

![A death, with "Fight again" under the cursor](ui/end-death.png)

![An escape from a dungeon](ui/end-escape.png)

A window of glass centred near the top (0.5 % down), so that the player's figure in the middle stays seen. It is 70 cqh wide (756 px at 1920x1080): its head, a picture of 16:5 for each way that a run ends, and under it the same window goes on, dark, between lead. In the head stands the great word in UnifrakturCook, its middle at 60 % of the head's height. A death has a broken window, an escape the day through an open lancet, a victory a glory of rays. The HUD stays below, all slots unusable. It is the only part of the HUD that takes the mouse. It shows at once on an escape, and 0.75 s after a death or a victory. No button has the focus at first. The treasure, the tally and the seed stand in one line, which wraps, and the whole ends above the player's figure, within 45 % of the picture's height, or 47 % where a small picture breaks that line. Under 500 px of picture its small words are a little larger, and it is 72 cqh wide.

| Part | Selector | Text |
|---|---|---|
| The great word (9.6 cqh) | `#end-title`, its head by `#end[data-outcome]` | "You have died", "You are out", "Victory" |
| Tale (2.2 cqh) | `[data-tale]` | "The dark keeps what it takes.", "The dark lets you go, this once.", "Nothing else moves here." |
| Treasure | `[data-treasure]` | "Treasure 1 of 3, worth 175". Hidden where there is none |
| Tally (1.9 cqh), beside the treasure | `[data-tally]` | "Wins 1 · Deaths 0", since the page opened |
| Seed (1.9 cqh) | `[data-seed]` | "Seed 7" or "Dungeon 7", with "· Easy" or "· Hard" |
| Refusal, a warning | `[data-refused]` | Why no new fight could be built. A case of tuning, not of play. Empty otherwise |

| Button (2.2 cqh), in a row that wraps | Selector | Key | What it does |
|---|---|---|---|
| Fight again / This dungeon again | `button[data-restart="same"]` | `R` | The same from its start |
| New fight / Another dungeon | `button[data-restart="new"]` | `N` | A new one |
| To the title | `button[data-title]` | | Leaves |

In a dungeon `R` and `N` work during the run too, and give it up at once.

## The crash screen

![The crash screen](ui/crash.png)

A dialog at most 32 em wide, over all else. "The game has failed", "It has stopped. Nothing more is saved from this page: a saved run stays as it was.", the error in the colour of a warning (it scrolls past 30 % of the window's height), and small: "Version development build · Warrior · Dungeon 7 · Normal · tick 412". Buttons: "Reload" (`[data-reload]`, has the focus), "To the title" (`[data-title]`), "Save a report" (`[data-report]`). `Esc` does not close it.

It fetches nothing. The build puts its frame and its buttons' glass into the stylesheet, a button under the cursor keeps that glass and brightens, and it writes in Texturina only where that font has come (`#crash[data-own-font]`), else in Georgia. Without picture and font it is still a lead frame round dark glass, with its buttons dark panes.

## Inside the 3D picture

Much of what the player reads is not HTML. These are meshes and shaders in code. They are **no part of the image work**. A design should know them, for the HUD lies over them.

| What | Looks like | Code |
|---|---|---|
| Area of the player's attack | On the floor: bone while winding up, hot iron with teeth once committed, a bright flash as it lands. While it is placed, the outline alone | `render/markings/` |
| Area of an enemy's attack | Dried blood, as light as the floor it lies on | `render/markings/` |
| Line of a shot | A faint strip along the aim | `render/markings/aim-line.ts` |
| Where a flask of oil would come down | While its key is held: an outline in bone, as wide as its pool burns, clear in the dark too | `render/markings/` |
| Ring under a target | Under the foe that the player's shot would hit: closed when sure, six dashes when it may miss | `render/markings/shot-ring-view.ts` |
| Edges of the sight cone | Two faint lines on the floor beside the player | `render/view/cone.ts` |
| "?" and "!" over a foe | A pale hook: it suspects or seeks. An ember red blade: it hunts. 3.2 % of the picture's height | `render/view/threat-view.ts` |
| A foe heard | A faint ring that opens on the floor | `render/view/marks.ts` |
| A foe last seen | A dim broken ring | `render/view/marks.ts` |
| A head wound | A blur, darker edges, a narrower sight cone with a dark patch on the floor | `render/wound.ts`, `render/markings/blind.ts` |

A tired foe stoops and pants, and a wall that hides the player, or a foe that he sees, fades. [look.md](look.md) says how.

## What a redesign keeps

The code and the browser tests look these up. A change of one is a change of code and tests too.

| What | Which |
|---|---|
| Ids | `view`, `title`, `models`, `models-title`, `hud`, `foes`, `vitals`, `end`, `end-title`, `halt`, `camera`, `hint`, `muted`, `give-up`, `runs`, `which-run`, `settings`, `keys`, `how`, `credits`, `crash`, `loading`, `readout`, `dungeon`, `level-easy`, `level-normal`, `level-hard`, `loudness`, `shake`, `resolution`, `quality`, `readout-line` |
| Names of fields | `class`, `level`, `dungeon`, `loudness`, `shake`, `resolution`, `quality`, `readout`, `light`, `lit`, `round`, `height`, `colour`, `percent`, `act` |
| `data-*` that code looks up | Those in the selectors above, and `data-walk`, `data-hide`, `data-no-dungeon`, `data-no-gpu`, `data-version`, `data-draws`, `data-not-saved`, `data-next-page`, `data-not-kept`, `data-said`, `data-message`, `data-where`, `data-scroll`, `data-class`, `dl[data-keys]`, `data-skills`, `data-rules`, `data-authors`, `data-libraries`, `data-models`, `data-groups`, `data-group`, `data-picture`, `data-lights`, `data-lamp`, `data-acts`, `data-clip`, `data-step`, `data-play`, `data-closer`, `data-further`, `data-reset`, `data-turn` |
| `data-*` that code writes, and CSS or tests read | On a slot: `data-skill`, `data-glass`, `data-icon` (with `--icon`), `data-unusable`, `data-in-use`, `data-refused`, `data-cost`, `data-cooling` (with `--left`). On a key of the HUD: `data-key`, `data-long`, `data-sign` (with `--sign`). On a count: `data-ammo` (with `--ammo`). On a chip: `data-effect`, `data-icon`. On a bar of the player: `--share`, and `data-low` on health. On a foe's bar: `data-foe`, `data-harm`. `data-torch`, `data-waiting`, on the end screen `data-outcome`, on the crash screen `data-own-font`, on the loading's bar `--lit`, `body[data-taking-up]`, `body[data-bare]`, `body[data-camera]` |
| Classes | `bar`, `health`, `energy`, `foe`, `channel`, `skills`, `skill`, `stock`, `effects`, `hand`, `sneaking`, `main`, `leadlight` (what has the look), `panes` (the loading's bar), `classes` |
| Tags inside | A slot: `kbd`, `b`, `em.stock`, `small`, `i` (the crack). A bar: `i` (the fill: sized by `width`, and on the player's two cut by `--share`) and `span`. The hand line: `kbd`, `span`. A restart button: `span`, `kbd`. A chip: `li` with `b`, `small` |
| Roles and names | Real `<dialog>`s opened as modal, named by their headings. `meter` "health" and "energy", `progressbar` named by the channel, `status`, `alert`, `group` |
| Texts | The tests find buttons, headings and dialogs by their English words, and read the whole text of a health bar, a chip and the sneaking sign |

And these behaviours:

- `[hidden]` hides, whatever else the CSS says.
- The HUD takes no mouse, but for the end screen.
- `U` hides everything over the canvas but the crash screen: a new element is named in the rule of `data-bare`.
- The help of the camera mode leaves the middle of the picture free.
- Nothing new may lie over the canvas of a paused page without `hud=1`, or it gets into the reference screenshots.
- In the HUD nothing moves by itself and nothing eases.
- Under the forced colours of the system each line of the HUD keeps a frame, and the signs of the mouse give way to their words.
- No part of the HUD lies over another, and no word is cut off in a slot (`e2e/hud.spec.ts`).
- On every screen but the HUD no word is cut off, every control can be reached, and each text stands out from what lies behind it by 4.5 or more, over the brightest picture too (`e2e/title-look.spec.ts`, `e2e/run-look.spec.ts`).
- Every menu works by the keyboard alone, with a focus that is plain to see, in the order of the page.
- It fits 640x360 as it does [now](#sizes), and the title does not scroll at 1280x720.
- The title starts no graphics device and fetches no game code, and none of the HUD's pictures.
- Addresses of files are relative, for the game runs from any folder of a server.
- What the crash screen shows comes with the page, its pictures and fonts too: after an error nothing more is fetched.
- The HUD is updated every frame, and writes to the page only what has changed.

## The look: Leadlight

**Chosen by the user on 2026-12-30** out of three samples, as the point to start from. It came in three steps: the bars in play, then the title and its dialogs, then the pause menu, the end, the loading and the crash screen. A screen takes it by the class `leadlight` (`apps/game/src/page/leadlight.css`).

### The idea

The interface is a broken church window in the dark.

- **Light behind the glass says yes, dark glass says no.** A skill that can be used is lit, one that cannot is dark. The chosen class has the day behind it, the other two have not. This is the one rule that every state follows, so a new state finds its look in it.
- **Lead holds everything.** A frame is lead with glass in it, never a drawn line round a box.
- **Text lies on dark glass or on pale bands,** and never on a coloured pane.
- **What is broken stays broken.** Lost health is panes that have fallen out of the window, with the lead left standing.

| State | The glass |
|---|---|
| Ready, at rest | Lit from behind |
| Cannot be used | Dark, and the name on a dark band |
| Cools down | Dark, and the light comes back from the sill upwards |
| In use, main | The sun stands right behind it |
| Refused | The pane cracks, and its band turns to ruby |
| Under the cursor | Brighter |
| Keyboard focus | A pale outline, off the lead. It is drawn by CSS and not by a picture |

No state is told by colour alone: brightness, a crack, a number or a word says it as well.

### Colours

| Glass | Colour | Means |
|---|---|---|
| Ruby, wine | `#c4121a` `#780e22` | Health, blood, a warning, a refusal |
| Gold, straw | `#f0b034` `#eed480` | Energy, the main button, what is chosen or in use |
| Cobalt, night | `#1e3e9e` `#16225c` | A blow or a shot. A button at rest |
| Green, teal | `#1e6842` `#166870` | Guard, dodge and what steadies |
| Violet | `#5c2a7e` | What heals, and what is drunk |
| Straw band | text `#1d0f07` | Names |
| Dark glass | text `#f1e6c4` | Lines, numbers, dialogs |

### Fonts

Both are under the SIL Open Font License 1.1, whose text is shipped beside them.

- **UnifrakturCook** for "Mastema", the names of the classes and the great words of the end, and for nothing that has to be read quickly. Its name is reserved, so it is packed and otherwise whole.
- **Texturina** for all else, cut down to Latin, with weights from 500 to 700. Its own figures hang below the line and its zero looks like an o, so `draw/font.mjs` puts its figures of one height in their place.

### Where the art lies

- **`tools/assets/ui/art/` holds the pictures as PNG,** with alpha, and the flat signs as SVG. These are the source: whoever draws one anew changes the PNG. Beside them, `tools/assets/ui/draw/` holds the scripts that drew them and `README.md` says of each where it comes from.
- **`make assets` packs them** into `assets/ui/` as WebP and WOFF2. Never edit those.
- **Text is live,** never part of a picture.
- **Together at most 600,000 bytes** in `assets/`, fonts and all. With the things that burn ([M8](../milestones/m8.md)) in, 0.23 MB of the 25 are free.
- The repository is public: only what may be passed on goes in.

### Pictures

Sizes are of the PNG. It is drawn at 1.5 to 2 pixels for each of a screen 1080 high.

| File | Size | What |
|---|---|---|
| `slot/{blue,green,violet}` | 160x256 | The lancet window of a slot, by the kind of its skill |
| `slot/crack.svg` | | Over a refused slot |
| `bar/rose-{health,energy}` | 352x352 | The rings of the rose, 20 panes each |
| `bar/rose-gone` | 352x352 | The same with the glass gone, and the middle |
| `panel/band`, `band-dark`, `band-red` | 200x88 | The sill with a name: 9-slice |
| `panel/tag` | 256x80 | A line over the picture, between two ruby ends: 9-slice |
| `panel/tag-warn` | 256x80 | The same for a warning |
| `button/{rest,hover,main}` | 256x96 | Buttons: 9-slice |
| `choice/{rest,chosen}` | 128x128 | A roundel: the levels, and the checkbox |
| `title/{warrior,rogue,hunter}` | 256x563 | The three windows of the title |
| `panel/dialog` | 192x192 | The frame of a dialog, lead with a few panes at its corners round dark glass: 9-slice |
| `field/rest`, `field/list-arrow.svg` | 128x96 | A field and a list |
| `slider/track`, `slider/thumb` | 128x16, 48x48 | The sliders |
| `loading/{gone,lit}` | 720x32 | The bar of the loading: thirty panes that light up from the left |
| `end/{death,escape,victory}` | 640x200 | The head of the end screen |
| `sign/mouse-{left,middle,right}.svg` | | In place of `LMB`, `MMB`, `RMB` |
| `sign/{muted,sneak,torch}.svg` | | The sound is off, he sneaks, his torch gives him away |

### Icons of skills

`icon/skill/<id>`. A dash: it has no cooldown.

| File (`<id>`) | Name | Whose | Energy | Cooldown |
|---|---|---|---|---|
| `cleave` | Cleave | Warrior | 20 | - |
| `shield-bash` | Shield Bash | Warrior | 20 | 4 s |
| `overhead-smash` | Overhead Smash | Warrior | 30 | - |
| `whirlwind` | Whirlwind | Warrior | 15 | 8 s |
| `hold-ground` | Hold Ground | Warrior | 20 | 12 s |
| `bandage` | Bandage | All three | 0 | - |
| `stab` | Stab | Rogue | 15 | - |
| `backstab` | Backstab | Rogue | 30 | 5 s |
| `poisoned-blade` | Poisoned Blade | Rogue | 20 | 10 s |
| `throw-sand` | Throw Sand | Rogue | 25 | 12 s |
| `snuff` | Snuff | Rogue | 10 | 4 s |
| `quick-shot` | Quick Shot | Hunter | 22 | 1.8 s |
| `aimed-shot` | Aimed Shot | Hunter | 35 | 8 s |
| `crippling-bolt` | Crippling Bolt | Hunter | 30 | 15 s |
| `kick` | Kick | Hunter | 20 | 5 s |
| `knife` | Knife | Hunter | 12 | - |
| `chop` | Chop | Warrior's axe, for Cleave | 24 | - |
| `sunder` | Sunder | Warrior's axe, for Overhead Smash | 32 | - |
| `hamstring` | Hamstring | Warrior's axe, for Whirlwind | 22 | 8 s |
| `guard` | Guard | All three | by the blow | - |
| `dodge` | Dodge | All three | 20 (Rogue), 25 | - |

### Icons of items and ammunition

`icon/item/<id>` and `icon/ammunition/<id>`.

| File (`<id>`) | Name | Slot |
|---|---|---|
| `healing-potion` | Healing potion | Potion, at most 2 |
| `elixir-of-owls-eyes` | Elixir of owl's eyes | Elixir |
| `elixir-of-stoneskin` | Elixir of stoneskin | Elixir |
| `elixir-of-swiftness` | Elixir of swiftness | Elixir |
| `axe` | Axe | Weapon |
| `elixir-none` | No elixir | Elixir, empty |
| `weapon-none` | No weapon | Weapon, empty |
| `torch` | Torch | Torch |
| `arrow` | Arrow | Counts on the Hunter's shots |
| `bolt` | Bolt | The same |

### Icons of effects

`icon/effect/<id>`, on a chip beside its name. All 14 of `content/effects/`.

| File (`<id>`) | Name | Lasts | Comes from |
|---|---|---|---|
| `arm-wound` | Arm wound | until treated | Nothing in content yet |
| `bleeding` | Bleeding | 20 s | Blades, of both sides |
| `blinded` | Blinded | 2 s | Throw Sand |
| `burning` | Burning | 4 s | Half a second in a fire; a dodge rolls it out |
| `head-wound` | Head wound | until treated | The brute's slam, Overhead Smash |
| `hold-ground` | Hold ground | 4 s | Hold Ground |
| `leg-wound` | Leg wound | until treated | Arrows, bolts, the brute's sweep, Hamstring |
| `lit-arrow` | Lit arrow | 10 s | An arrow lit at a fire, until it is loosed |
| `owls-eyes` | Owl's eyes | 30 s | Its elixir |
| `poison` | Poison | 6 s | A goblin archer's shot |
| `scorched` | Scorched | 0.5 s | Standing in a fire |
| `stoneskin` | Stoneskin | 30 s | Its elixir |
| `swiftness` | Swiftness | 30 s | Its elixir |
| `venom` | Venom | 8 s | Poisoned Blade |
