# The interface

What the player sees and presses, screen by screen, as it is. It is written for whoever redesigns it. The [last section](#the-art-a-proposal) is a proposal for the new art. The look of the game itself is in [look.md](look.md), and the words are in the [glossary](../glossary.md).

The code is `apps/game/index.html` (all markup and all CSS), `apps/game/src/hud/` (during a run) and `apps/game/src/page/` (all else).

## The pictures

`make ui-pictures` takes them again into `ui/`, from `e2e/gallery/ui.spec.ts`. `make ui-pictures ARGS="-g 'the loading'"` takes those of one test. Look at them after a change. They are in Git LFS: run `git lfs pull` if a picture does not open.

All are 1280x720, drawn without a graphics card. They differ from what a player sees:

- **Fonts.** The CSS asks for Georgia, and `monospace` for keys. The container has neither: the pictures show Liberation Serif and another monospace. A Mac or Windows draws Georgia, which is wider, so lines there may break elsewhere.
- The frame times of the [frame-time line](#the-frame-time-line) are far worse than on a graphics card.
- The runs in "Your runs" are made up. The missing WebGPU, the refused save and the crash are brought about by the script. The dates of the saved runs are those of the day the pictures were taken.
- The paused pictures lack the line of the [free hand](#the-line-of-the-free-hand).

## What it is made of

- HTML elements over one canvas. There are no images, no icons, no web fonts and no transitions. One line fades, the [hint](#without-the-interface). The cursor is the system's.
- A mouse and a keyboard. No touch and no gamepad.
- Nothing on screen says that the sound is muted (`M`).

## The screens

| Screen | When it shows | How one leaves |
|---|---|---|
| [Title](#the-title) | An address that names no option | A start, or "Practice": another page. The browser's Back returns |
| [Your runs](#your-runs), [Settings](#settings), [How to play](#how-to-play), [Credits](#credits) | Their buttons, as dialogs over the title | "Close" or `Esc` |
| [Keys](#keys) | "Keys" in the settings of the title | "Close" or `Esc` |
| [Which run](#which-run-do-you-keep) | An import of a file whose run is not the saved one | One of its three buttons, or `Esc` |
| [Give up](#give-up-your-run) | A new run while another is saved | "Keep it", `Esc` or "Give it up and start" |
| [Loading](#loading) | From the start of a page of a game until the game begins | By itself |
| [HUD](#the-hud) | While a game has a player | With the page |
| [Pause menu](#the-pause-menu) | `Esc` or `P`, and by itself | "Resume", `Esc`, `P`, "To the title" |
| [Camera mode](#the-camera-mode) | "Camera" in the pause menu | "Back", `Esc` or `P`, to the pause menu |
| [No interface](#without-the-interface) | `U`, in a game, paused or not | `U` |
| [End screen](#the-end-screen) | The run or the fight is over | Its buttons, `R`, `N` |
| [Crash](#the-crash-screen) | The game has failed | It cannot be closed: its buttons |

Settings and "How to play" also open over the pause menu, and close back to it.

## Sizes

Two systems of size:

- **The HUD and the end screen** lie over the picture, which is 16:9 and centred in the window with black bars. Their unit is `cqh`, 1 % of the picture's height, so they scale with it: 3.6 px at 360 lines, 7.2 px at 720, 10.8 px at 1080, 21.6 px at 2160. Sizes below give `cqh`, and pixels at 1920x1080.
- **The title and the dialogs** have a font of `clamp(0.875rem, 0.5rem + 1.1vmin, 1.5rem)`: 14 px at 640x360, 15.9 px at 1280x720, 19.9 px at 1920x1080 and never over 24 px. Their sizes are in `em` of that font. Line height is 1.45.

The smallest window that must work is 640x360: the browser tests run at it, and the settings are made to fit it. There the title scrolls (by 183 px), the pause menu draws its buttons closer together, the lists of "Keys", "How to play" and "Credits" scroll inside their dialog, and the text of the HUD is 6 to 8 px high.

## Colours and fonts

| Colour | Used for |
|---|---|
| `#000` | The page behind the canvas, shadows |
| `#0a0706` | The title's background, the text of the main button |
| `#080504` | Dialogs. The pause menu is `rgb(8 5 4 / 92%)`, the end screen 88 % |
| `rgb(10 7 6 / 82%)` | Every box of the HUD |
| `#120d0a` | Class and level panels, fields, the saved run, every other row of "Your runs", the loading bar's track |
| `#18110d` | Buttons, the chosen panel |
| `#5d4a32` | Borders of the title and the dialogs |
| `#4d402f` | Borders of the HUD |
| `#c4893a` | The accent: hover, focus, chosen, the main button, sliders and checkbox, the loading bar, links, a slot in use, the torch warning |
| `#cbbd9f` | Text. The main button under the cursor |
| `#d8c9a8` | Bright text: buttons, names, small headings |
| `#9a8a6a` | Class descriptions, keys, the time on a chip |
| `#857759` | Hints, footer, tally, seed, the cost on a slot, a disabled button |
| `#d9705a` | Errors and warnings on the title and the dialogs |
| `#c4755c` | Why a slot cannot be used |
| `#645c50` | The name and key of an unusable slot |
| `#b0301f` | A refused slot |
| `#6f8a72` | The border of the sneaking sign |
| `#e0b46c` | The text of the torch warning |
| `#8a8578` | The frame-time line |

| Bar | Gradient, top to bottom |
|---|---|
| Health, the player's and a foe's | `#93261b` `#56110c` |
| Energy | `#8f7a45` `#524222` |
| Channel | `#7d8a8f` `#3f484c` |
| Foe that bleeds | `#d0184a` `#7d0a2c` |
| Foe with poison | `#6f8f2a` `#3c5214` |
| Foe with venom | `#2f8f66` `#15503a` |
| Foe that is blinded | `#c2a86e` `#7a6640` |

Fonts: `Georgia, serif` everywhere, and `monospace` for keys and the frame-time line. Nothing is bold. Italic is used for the time on a chip and the line under a slot's name. Titles are spaced out: 0.06 em, and 0.18 em for "Mastema".

## Buttons and dialogs

These hold wherever a screen has a button or a dialog.

| State of a button | Look |
|---|---|
| Rest | Fill `#18110d`, border 1 px `#5d4a32`, text `#d8c9a8`, padding 0.45 em 1 em |
| Hover | Border `#c4893a` |
| Keyboard focus | Outline 2 px `#c4893a`, 3 px off |
| Disabled | No fill, text `#857759`, plain cursor |
| Main (one on the title) | Fill and border `#c4893a`, text `#0a0706`, 1.35 em. Hover: fill `#cbbd9f` |

The end screen's buttons differ: their hover and focus change the border alone, with no outline.

A dialog is centred, with a 1 px border `#5d4a32`, a soft black shadow, padding about 1.4 em 2 em and centred text. It darkens what is behind it: by 60 %, the pause menu by 30 %. `Tab` stays inside it. On closing, the focus returns to the button that opened it.

## The title

![The title](ui/title.png)

One centred column, at most 44 em wide. It scrolls by itself where it does not fit. From top to bottom:

```
                      M a s t e m a                      h1, 4.2 em
         Light is scarce, and every fight is dangerous.
      [ the saved run, only if there is one            ]
                        Your class
      [ Warrior ]        [ Rogue ]        [ Hunter ]     three equal panels
             Dungeon                  Difficulty
        [ A new one      ]     [ Easy ][ Normal ][ Hard ]
        hint or complaint        line of the chosen level
               [ Enter the dungeon ]                     18 em, main
      [Practice] [How to play] [Your runs] [Settings]
                 <version>   Credits                     footer, 0.8 em
```

At 1920x1080: a class panel is 281x172 px, the dungeon field 312x47, a level 126x47, "Enter the dungeon" 483x70, the small buttons about 140x49.

| Control | Selector | Kind | What it does | Default and states |
|---|---|---|---|---|
| Warrior, Rogue, Hunter | `input[name="class"]` | Radio, shown as its panel | Picks the class | Warrior. Chosen: accent border, inner 2 px ring, brighter text. Hover: border `#857759`. Focus: outline round the panel. The radio dot is hidden, but shows in forced colours |
| Dungeon | `input#dungeon` | Text | A number of a dungeon | Empty, with "A new one": a drawn number. `Enter` starts. Typing clears the complaint |
| Easy, Normal, Hard | `input[name="level"]` | Radio, as panels | Picks the difficulty | Normal. States as for the class |
| Enter the dungeon | `button[type="submit"]` | Button | Starts a run | Main, but not while a saved run shows. Disabled without WebGPU |
| Practice | `button[data-practice]` | Button | A room with a training dummy, as the chosen class | Disabled without WebGPU |
| How to play | `button[data-how]` | Button | Opens it for the chosen class | |
| Your runs | `button[data-runs]` | Button | Opens it | |
| Settings | `button[data-settings]` | Button | Opens them | |
| Credits | `footer button[data-credits]` | Button that looks like a link | Opens them | Underlined, no border, no fill |

Focus order: the saved run's buttons, the classes (one stop, arrows move within), the dungeon, the levels (one stop), then the buttons as they stand. Nothing has the focus at first, but "Continue" where there is one.

Texts that change:

- Under the dungeon, the hint "A number leads to the same dungeon each time." gives way to "A dungeon is a whole number from 0 to 4294967295." in red, and the field gets a red border.
- Under the levels, one line, that of the chosen one: "Foes hit half as hard, slip more and lose heart sooner. You start with two healing potions.", "Foes as the game was made for." or "Foes answer faster and hold their nerve."
- The footer says the release's version, or "development build".

![Another class and level, and a complaint](ui/title-choices.png)

### Without WebGPU

A red line above the buttons: "Mastema needs WebGPU and a mouse: use a current Chrome or Edge on macOS or Windows." The buttons that draw a run are disabled, also "Again" in "Your runs".

![The title where the game cannot be drawn](ui/title-no-webgpu.png)

### With a saved run

A panel above the classes, at most 30 em wide. The title's gaps grow tighter, so that it still fits 1280x720.

![A run to continue](ui/title-saved-run.png)

![A run that cannot be taken up](ui/title-refused-run.png)

| Part | Selector | Shows | Text or action |
|---|---|---|---|
| Line | `[data-saved] [data-line]` | Always | "Warrior · Dungeon 7 · Hard · 4 min 12 s played", the level only where not Normal. "A saved run" where it cannot be told |
| Reason | `[data-reason]` | The run cannot be taken up | "It cannot be taken up." and one of: "Its save cannot be read.", "Another version of the game saved it, in a form that this one does not read.", "The rules of the game have changed since it was saved.", "Dungeons are made differently now, so its dungeon is no longer the same.", "The game’s content has changed since it was saved.", "Run again, it came out otherwise than you played it, at 4 min 12 s." |
| Continue | `button[data-continue]` | It can be taken up | Main. Goes on with the run. Has the focus |
| Begin its dungeon again | `button[data-again]` | It cannot, and its dungeon is known | Main. Gives the run up, with no question, and starts |
| Forget it | `button[data-forget]` | It cannot, or a crash led here | Removes the save |

## Your runs

![Your runs](ui/runs.png)

![No run yet](ui/runs-empty.png)

At most 36 em wide and as high as the window allows. The list scrolls.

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

At most 32 em wide, over "Your runs". Two captions with a line each, "Saved here" and "In the file" ("Warrior · Dungeon 2 · 41 s played · begun 30 Dec 2026"), then "A browser holds one run. Take the file’s, and the one here is given up for good." Buttons in a row: "Keep the one here" (`[data-keep-here]`, has the focus), "Take the file’s" (`[data-take-file]`), "Import nothing" (`[data-cancel]`, as `Esc`).

## Give up your run?

![Give up](ui/give-up.png)

At most 24 em wide. The saved run's line, then "A new run takes its place, and this one cannot be taken up again." Buttons under each other: "Keep it" (`[data-keep]`, has the focus, as `Esc`) and "Give it up and start" (`[data-give-up]`). It comes after a start on the title, after "Again", and as a page opens by the address of another run. There it lies over a black page.

## Settings

![Settings on the title](ui/settings-title.png)

![Settings over the pause menu](ui/settings-pause.png)

Three columns: label, control (12 em), value. 541x405 px at 1920x1080. Changes are stored and said at once, with no "Save".

| Control | Selector | Kind | What it does | Default |
|---|---|---|---|---|
| Loudness | `#loudness` | Slider, 0 to 100 in steps of 5 | Loudness, at once | 100, shown as "100 %" |
| Camera shake | `#shake` | Slider, the same | Shake of the camera, at once | 100 % |
| Resolution | `#resolution` | List: Automatic, 2560 × 1440, 1920 × 1080, 1600 × 900, 1280 × 720 | The size the picture is drawn at, from the next page | Automatic |
| Quality | `#quality` | List: High, Medium, Low | Effects of the picture, from the next page | High |
| Frame-time line | `#readout-line` | Checkbox | Shows the line, at once | Off |
| Keys | `button[data-keys]` | Button | Opens [Keys](#keys) | On the title only |
| Close | `button[data-close]` | Button | Closes, as `Esc` does | |

Sliders and checkbox take the accent colour. Sliders, lists and checkbox get the accent outline on keyboard focus. The lists open as the system draws them. The focus starts on the first control.

Lines that come and go: "Resolution and quality change when a page next loads. This run keeps its picture." (over a run), and in red "This browser does not store them: they hold only until the page is closed."

## Keys

![Keys](ui/keys.png)

![A row that waits, and a refused key](ui/keys-waiting.png)

At most 46 em wide. A status line with room for two lines, then a list in two columns (read down, then across) that scrolls, then "Default keys" and "Close". Each of its 25 rows is a button: the name of the act on the left, its key on the right. In the order shown, with the default key:

Walk up `W`, Walk left `A`, Walk down `S`, Walk right `D`, Run `Shift`, Sneak `C`, Skill 1 `LMB`, Skill 2 `Q`, Skill 3 `E`, Skill 4 `1`, Skill 5 `2`, Skill 6 `B`, Guard `RMB`, Dodge `Space`, Healing potion `3`, Elixir `4`, Change weapon `X`, Free hand `F`, Drop the torch `G`, Throw the torch `T`, Begin again `R`, New dungeon or fight `N`, Pause, beside Esc `P`, Sound off and on `M`, Hide the interface `U`.

A skill's row names what each class has there, such as "Skill 1 (Cleave, Stab, Quick Shot)".

A pressed row waits: accent border and ring, "Press a key…" in place of its key. The next key or left, middle or right mouse button is stored at once. For the left button the row itself is clicked. `Esc` keeps the old key.

The status line says: "Choose a row, then press the key or the mouse button for it.", "Dodge: press a key or a mouse button. Esc keeps Space.", "Dodge: L.", "Dodge keeps Space.", "The default keys are back.", "For the left button, click the row itself. Esc keeps Space.", and in red a refusal ("C is taken by Sneak.", "Ctrl, Alt and Cmd belong to the browser.", "The function keys belong to the browser.", "That key opens the panel for tuning.", "Esc always pauses the game.", "Of a mouse, only the left, middle and right buttons can be given.", "Pause, sound and hiding the interface take a key, not a mouse button.", "The browser keeps that key for itself.", each followed by "Press another, or Esc to keep Space.") or "This browser does not store it, so a run will not see it."

Under the list: "Esc always pauses, and ` opens the panel for tuning: these two stay. Ctrl, Alt, Cmd, Tab and the function keys are the browser’s. The wheel zooms."

The keys' labels on screen are `LMB`, `MMB`, `RMB`, `Shift`, `Space`, `Esc`, arrows as `↑ ↓ ← →`, the number pad as "Num 1", and a letter or digit as itself.

## How to play

![How to play](ui/how-to-play.png)

![Scrolled to its end](ui/how-to-play-end.png)

At most 72 em wide. Two columns where there is room for two of 19 em, else one. The body scrolls and has the focus, then "Close" across the whole width.

- **Keys and mouse:** a short text, then each key beside what it does, as the player has bound them.
- **The Warrior’s skills** (or Rogue’s, Hunter’s): key, name, one line each. For the Warrior also the three blows of the axe, at the keys they take over.
- **Worth knowing:** six bullet points.

It is for the class chosen on the title, or for the class that is played.

## Credits

![Credits](ui/credits.png)

At most 32 em wide. A scrolling body and "Close". "Models and textures" (a bullet for each author), "Libraries" (names in a line) and "Licences": three links that open in a new tab ("Mastema itself", "Each asset", "The libraries"). The body has the focus.

## Loading

![Loading](ui/loading.png)

A line and a thin bar (18 em wide, 0.3 em high), 40 % down the window, with a dark glow round the text, for it lies over the first frames. 20 px font at any size. No controls. The canvas is black until the first frames. `Esc` or `P` during it opens the pause menu, and the game begins paused.

The line says, in turn: "Loading" (no bar yet), "Fetching the game", "Starting the graphics and the physics", "Building the room", "Bringing in the figures", "Building the shaders", "Drawing the first frames". The bar never runs back. A saved run adds "Taking up your run, 40 %", with the picture and the HUD hidden.

## The HUD

It takes no mouse: a click on it goes to the game. It shows in a game with a player, and in a paused test page only with `hud=1`.

![The Warrior](ui/hud-warrior.png)

![The Rogue](ui/hud-rogue.png)

![The Hunter](ui/hud-hunter.png)

```
                                  (bar over a foe, with its mark above)

                           [ F  Open the door ]                  free hand
                              [==== Bandage ====]                channel, 34 cqh
   [ C Sneaking ]   [########## health 100 ##########]           56 cqh
                    [########## energy 100 ##########]           56 cqh
                             [Head wound  until treated]         chips
            [ LMB ][  Q  ][  E  ][  1  ]  [ elixir ]            slots, 80 cqh
 [ weapon ] [  2  ][  B  ][ RMB ][Space]  [ potion ]
```

The middle block is centred, 2.5 cqh over the bottom of the picture, with 0.8 cqh between its parts. The order of the slots is the class's skills, then the guard and the dodge, in two rows of four. The potion and the elixir stand to the right. The weapon stands to the left, and only the Warrior has it.

| Class | Health | Energy | First row | Second row | Weapon slot |
|---|---|---|---|---|---|
| Warrior | 100 | 100 | Cleave, Shield Bash, Overhead Smash, Whirlwind | Hold Ground, Bandage (3), Guard, Dodge | Yes |
| Rogue | 75 | 110 | Stab, Backstab, Poisoned Blade, Throw Sand | Snuff, Bandage (2), Guard, Dodge | No |
| Hunter | 55 | 100 | Quick Shot (20), Aimed Shot (20), Crippling Bolt (10), Kick | Knife, Bandage (2), Guard, Dodge | No |

A number in brackets is the supply that the slot shows.

### Health and energy

56 x 2.2 cqh (607x26 px). A dark box with a 1 px border, a fill that empties towards the left, and the number at the right end (1.7 cqh, with a dark glow). The fill jumps: no easing and no trail of the damage. Health is rounded up, energy down. At 0 the box is empty.

### Chips of effects

A row under the bars, centred, kept 2.8 cqh high so that nothing moves. One chip for each effect on the player: its name (1.8 cqh) and, in italic, "12 s" or "until treated". More chips wrap. The effects are listed [below](#icons-of-effects).

### A slot

19.4 cqh wide and about 8 cqh high (210x88 px). The potion's, elixir's and weapon's are 220 px wide. From top to bottom: the key (1.6 cqh, monospace), the name (2.1 cqh), a line in italic (1.7 cqh, kept even when empty). At the top right, a count where the slot spends something (1.9 cqh).

| State | Look | When |
|---|---|---|
| Ready | Name and key bright | |
| Unusable | Name and key `#645c50`; the line says why | It would be refused now |
| With a cost | The line in `#857759`: "25 energy" | The dodge alone, while nothing is against it |
| Cooling down | Unusable, the line counts down: "3.2 s" | After a skill with a cooldown |
| In use | Border `#c4893a` and an inner amber glow | The skill, guard, dodge or drink runs. The weapon slot: as long as the weapon is in hand |
| Refused | Border `#b0301f` and an inner red glow, for 0.5 s | A press got nothing |
| Dead or out | All unusable, with no reason. The dodge still shows its cost | |

The reasons: "no energy", "held", "none left", "no wound" (the potion: "not hurt"), "no target", "no hand free", "nothing here", or a time. Some refusals have no words. A count of 0 shows as "0". The elixir's and weapon's slots are named "Elixir" and "Weapon" while the player carries none, and after that by what he carries. With the axe in hand, three skill slots take its names (Chop, Sunder, Hamstring).

![A fight: a head wound, little health, a refused slot that cools down, a foe's bar and mark](ui/hud-fight.png)

### The channel bar

34 x 2.2 cqh, 1 cqh above the health bar, grey-blue, with its name in the middle. It fills from the left. "Bandage", "Whirlwind", "Drinking", "Changing weapon" or "Leaving".

![A bandage: the channel bar, the slot in use, a foe out of reach with its "?"](ui/hud-channel.png)

### The line of the free hand

A small box centred above the bars, 4.6 cqh over the block: the key and what it would do (2.1 cqh). Only while the game runs.

![The line of the free hand, and the frame-time line top left](ui/hud-free-hand.png)

With the key: "Open the door", "Shut the door", "Cut through the web", "Burn the web", "Pick up the torch", "Light your torch", "Pick up the arrow" (or bolt), "Pick up the healing potion" (or the name of an item), "Take the treasure, worth 350", "Put out the torch" (or brazier, fire), "Light the torch" (or brazier, fire), "Leave the dungeon".

Without a key, for 1 s: "Nothing here", "No torch in hand", "Something is in the way", "You have no room for it", "A blow stopped you", "You broke off".

### The sneaking sign

Left of the health bar, level with its top, so that nothing moves: the key and "Sneaking", with a green-grey border. With a lit torch in hand: "Sneaking, but your torch gives you away", then the key that drops it and "drops it", with an amber border and text.

![The torch warning](ui/hud-sneaking.png)

### The bar over a foe

8 x 0.8 cqh (86x9 px), 0.35 m above its head. It shows only once the foe is hurt and while it lives and is seen. It fades as the foe leaves sight, and stays where it was last seen. No number. Its colour tells the first of these on the foe: blinded, venom, poison, bleeding.

### The frame-time line

Top left of the window, not of the picture, 12 px monospace, no box. On only by the setting or `readout=1`, and only while the game runs: "tick 1234 | 8.3 ms a frame, 9.1 the longest | 2.4 ms of work, 4.1 the longest, 0.3 the longest tick | 163 draws".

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

A red line under them, "This run is not saved.", shows while the browser does not take the save.

## The camera mode

![The camera mode](ui/camera-mode.png)

For taking pictures of the paused game. A clear dialog as large as the window: the pause menu, the HUD and the marks in the scene are hidden, and nothing is darkened. The cursor is an open hand, and a closed one while it drags. A drag turns the camera, a right or Shift drag or the walking keys move it, and the wheel brings it closer.

At the bottom, centred, one line of help with a dark glow and no box: "Drag to turn", "Right or Shift drag, or W A S D, to move", "Wheel to come closer", "U hides this line", with the keys as the player has bound them. After it the one button, "Back" (`#camera button[data-close]`, has the focus). `Esc` and `P` do the same. The camera is then where the run had it.

## Without the interface

![The line that says how to bring it back](ui/no-interface.png)

`U` hides the HUD, the pause menu, the help of the camera mode, the frame-time line, the debug panel and the marks in the scene, and brings them back. It works in a game that runs, in the pause menu and in the camera mode, not in the dialogs that open over the menu. The crash screen is never hidden. A paused game is then not darkened, and the cursor is gone.

One line, `#hint`, 6 % over the bottom of the window, says "U brings the interface back". It fades in 2.5 s and shows again as the game is paused, so that nobody is lost. It has to stay out of the picture by itself: whoever presses `U` wants to take one.

## The end screen

![A death, with "Fight again" under the cursor](ui/end-death.png)

![An escape from a dungeon](ui/end-escape.png)

A box centred near the top (5 % down), so that the player's figure in the middle stays seen. At 1920x1080 about 713x331 px. The HUD stays below, all slots unusable. It is the only part of the HUD that takes the mouse. It shows at once on an escape, and 0.75 s after a death or a victory. No button has the focus at first.

| Part | Selector | Text |
|---|---|---|
| Title (6.5 cqh) | `#end-title` | "You have died", "You are out", "Victory" |
| Tale (2.2 cqh) | `[data-tale]` | "The dark keeps what it takes.", "The dark lets you go, this once.", "Nothing else moves here." |
| Treasure | `[data-treasure]` | "Treasure 1 of 3, worth 175". Hidden where there is none |
| Tally (1.8 cqh) | `[data-tally]` | "Wins 1 · Deaths 0", since the page opened |
| Seed (1.8 cqh) | `[data-seed]` | "Seed 7" or "Dungeon 7", with "· Easy" or "· Hard" |
| Refusal, red | `[data-refused]` | Why no new fight could be built. A case of tuning, not of play. Hidden while empty |

| Button (2.3 cqh) | Selector | Key | What it does |
|---|---|---|---|
| Fight again / This dungeon again | `button[data-restart="same"]` | `R` | The same from its start |
| New fight / Another dungeon | `button[data-restart="new"]` | `N` | A new one |
| To the title | `button[data-title]` | | Leaves |

In a dungeon `R` and `N` work during the run too, and give it up at once.

## The crash screen

![The crash screen](ui/crash.png)

At most 32 em wide, over all else. "The game has failed", "It has stopped. Nothing more is saved from this page: a saved run stays as it was.", the error in red (it scrolls past 30 % of the window's height), and small: "Version development build · Warrior · Dungeon 7 · Normal · tick 412". Buttons: "Reload" (`[data-reload]`, has the focus), "To the title" (`[data-title]`), "Save a report" (`[data-report]`). `Esc` does not close it.

## Inside the 3D picture

Much of what the player reads is not HTML. These are meshes and shaders in code. They are **no part of the image work**. A design should know them, for the HUD lies over them.

| What | Looks like | Code |
|---|---|---|
| Area of the player's attack | On the floor: bone while winding up, hot iron with teeth once committed, a bright flash as it lands. While it is placed, the outline alone | `render/markings/` |
| Area of an enemy's attack | Dried blood, as light as the floor it lies on | `render/markings/` |
| Line of a shot | A faint strip along the aim | `render/markings/aim-line.ts` |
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
| Ids | `view`, `title`, `hud`, `foes`, `vitals`, `end`, `end-title`, `halt`, `camera`, `hint`, `give-up`, `runs`, `which-run`, `settings`, `keys`, `how`, `credits`, `crash`, `loading`, `readout`, `dungeon`, `level-easy`, `level-normal`, `level-hard`, `loudness`, `shake`, `resolution`, `quality`, `readout-line` |
| Names of fields | `class`, `level`, `dungeon`, `loudness`, `shake`, `resolution`, `quality`, `readout` |
| `data-*` that code looks up | Those in the selectors above, and `data-walk`, `data-hide`, `data-no-dungeon`, `data-no-gpu`, `data-version`, `data-draws`, `data-not-saved`, `data-next-page`, `data-not-kept`, `data-said`, `data-message`, `data-where`, `data-scroll`, `data-class`, `dl[data-keys]`, `data-skills`, `data-rules`, `data-authors`, `data-libraries` |
| `data-*` that code writes, and CSS or tests read | On a slot: `data-skill`, `data-unusable`, `data-in-use`, `data-refused`, `data-cost`. On a chip: `data-effect`. On a foe's bar: `data-foe`, `data-harm`. `data-torch`, `data-waiting`, `body[data-taking-up]`, `body[data-bare]`, `body[data-camera]` |
| Classes | `bar`, `health`, `energy`, `foe`, `channel`, `skills`, `skill`, `stock`, `effects`, `hand`, `sneaking`, `main` |
| Tags inside | A slot: `kbd`, `b`, `em.stock`, `small`. A bar: `i` (the fill, sized by `width`) and `span`. The hand line: `kbd`, `span`. A restart button: `span`, `kbd`. A chip: `li` with `b`, `small` |
| Roles and names | Real `<dialog>`s opened as modal, named by their headings. `meter` "health" and "energy", `progressbar` named by the channel, `status`, `alert`, `group` |
| Texts | The tests find buttons, headings and dialogs by their English words, and read the whole text of a health bar, a chip and the sneaking sign |

And these behaviours:

- `[hidden]` hides, whatever else the CSS says.
- The HUD takes no mouse, but for the end screen.
- `U` hides everything over the canvas but the crash screen: a new element is named in the rule of `data-bare`.
- The help of the camera mode leaves the middle of the picture free.
- Nothing new may lie over the canvas of a paused page without `hud=1`, or it gets into the reference screenshots.
- Every menu works by the keyboard alone, with a focus that is plain to see, in the order of the page.
- It fits 640x360 as it does [now](#sizes), and the title does not scroll at 1280x720.
- The sneaking sign lies over no other part of the HUD.
- The title starts no graphics device and fetches no game code.
- Addresses of files are relative, for the game runs from any folder of a server.
- What the crash screen shows comes with the page, its pictures and fonts too: after an error nothing more is fetched.
- The HUD is updated every frame, and writes to the page only what has changed.

## The art: a proposal

**This section is a proposal to the designer**, not a decision. Names, sizes and the share of the room may change. A design may drop a picture or add one.

### Formats

- PNG, sRGB, 8 bits a channel, with alpha. A palette PNG with alpha is welcome, for it is far smaller.
- SVG for flat signs of one or two colours.
- Fonts under an open licence (OFL or alike) only, as WOFF2, with the licence file beside them. Georgia is not one: a design that wants one look on every machine brings its own fonts.
- No PSD, no files that only Figma opens.
- Draw text live, not into pictures, but for the title emblem.

### How to hand it in

Into `tools/assets/ui/`:

- the pictures under the names below, and the source or script that made them, if there is one;
- `preview.png`: the pieces over a screenshot of this game;
- `README.md`: the author or the tool, the date and the licence of each file.

The repository is public. Commit only what may be passed on: CC0, or our own work under the repository's MIT licence, and fonts under their open licence. What a generator made must be free to share by its terms: name it and link them. The project owner confirms it before it is committed.

### Where it goes, and the room for it

The game ships `assets/`, which `make assets` builds. Never edit it by hand.

`assets/` stays **below 25,000,000 bytes**, and the limit is not raised without the owner. Today it holds 24,130,818 bytes in 88 files (without `LICENSES.md`). **869,181 bytes are free**, for all that comes, not only the interface. We propose at most **600,000 bytes** for it:

| Kind | Bytes in all | At most a file |
|---|---|---|
| 42 icons | 300,000 | 7,000 |
| Frames, fills, signs | 120,000 | 5,000 |
| Emblem, cursors, favicon | 80,000 | |
| Fonts, cut down to Latin | 100,000 | 50,000 |

A background for the title does not fit at 3840x2160. If one is wanted, make it a small tile, or ask the owner.

`assets/` holds only GLB and WebP today. To ship PNG, SVG or fonts, whoever wires the design in must teach that to `tests/assets.test.ts`, `tools/assets/` (the build and the register of licences) and `.gitattributes` (Git LFS, also for `tools/assets/ui/`).

### Sizes and names

"1080p" is the size on a 1920x1080 window. "2x" is twice that: hand in this one, named as below with `@2x`, and we scale down. A 9-sliced picture stretches between its borders, given in pixels of the 2x file. All names are under `ui/`.

| File | 1080p | 2x | 9-slice borders | Used in |
|---|---|---|---|---|
| `panel/dialog.png` | 96x96 | 192x192 | 32 all round | Every dialog and the end screen |
| `panel/hud.png` | 48x48 | 96x96 | 12 | Chips, the hand line, the sneaking sign |
| `panel/sneak-torch.png` | 48x48 | 96x96 | 12 | The torch warning |
| `button/{rest,hover,focus,pressed,disabled}.png` | 64x48 | 128x96 | 24 | All buttons, the rows of keys. "Pressed" is new |
| `button/main-{rest,hover,focus,pressed,disabled}.png` | 64x64 | 128x128 | 32 | "Enter the dungeon", "Continue" |
| `choice/{rest,hover,chosen,focus}.png` | 64x64 | 128x128 | 32 | Class and level panels |
| `field/{rest,focus,invalid}.png` | 64x48 | 128x96 | 16 | The dungeon number, the lists |
| `field/list-arrow.svg` | 16x16 | | | The lists |
| `check/{off,on}.png` | 24x24 | 48x48 | | Frame-time line |
| `slider/track.png` | 64x8 | 128x16 | 8 left and right | Loudness, shake |
| `slider/thumb.png` | 24x24 | 48x48 | | The same |
| `loading/track.png` | 360x8 | 720x16 | 8 left and right | Loading |
| `loading/fill.png` | 16x8 | 32x16 | tiles sideways | Loading |
| `bar/frame.png` | 64x26 | 128x52 | 8 | Health, energy, channel |
| `bar/fill-{health,energy,channel}.png` | 16x24 | 32x48 | tiles sideways | The bars |
| `bar/foe-frame.png` | 86x9 | 172x18 | 4 | The bar over a foe |
| `bar/foe-{health,blinded,venom,poison,bleeding}.png` | 16x7 | 32x14 | tiles sideways | Its fill |
| `slot/{rest,unusable,in-use,refused}.png` | 210x88 | 420x176 | 24 | Every slot |
| `slot/cooldown.png` | 210x88 | 420x176 | | New: a shade over a slot that cools down. It needs code |
| `sign/mouse-{left,middle,right}.svg` | 24x24 | | | In place of `LMB`, `MMB`, `RMB` |
| `sign/{sneak,torch,hand,treasure}.svg` | 24x24 | | | Sneaking sign, hand line, end screen |
| `title/emblem.png` | 640x160 | 1280x320 | | The title, for the word "Mastema" |
| `title/background.png` | 256x256 | 512x512 | a tile | The title |
| `cursor/pointer.png` | 32x32 | 64x64 | | Menus. Say where its point is |
| `cursor/aim.png` | 32x32 | 64x64 | | In a run |
| `favicon.svg` | 32x32 | | | The browser tab, empty today |

The HUD scales with the picture's height, so its pictures must hold from a third of the 1080p size (640x360) to twice it.

### Icons of skills

64x64 at 1080p, 128x128 at 2x, `icon/skill/<id>.png`. There are 19 skills of the player in `content/skills/`, plus the guard and the dodge. An icon should read at 24 px.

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

Items: 64x64 and 128x128, `icon/item/<id>.png`. Ammunition: 24x24 and 48x48, `icon/ammunition/<id>.png`.

| File (`<id>`) | Name | Slot |
|---|---|---|
| `healing-potion` | Healing potion | Potion, at most 2 |
| `elixir-of-owls-eyes` | Elixir of owl's eyes | Elixir |
| `elixir-of-stoneskin` | Elixir of stoneskin | Elixir |
| `elixir-of-swiftness` | Elixir of swiftness | Elixir |
| `axe` | Axe | Weapon |
| `elixir-none` | No elixir | Elixir, empty |
| `weapon-none` | No weapon | Weapon, empty |
| `arrow` | Arrow | Counts on the Hunter's shots |
| `bolt` | Bolt | The same |

### Icons of effects

24x24 and 48x48, `icon/effect/<id>.png`, on a chip beside its name. All 12 of `content/effects/`.

| File (`<id>`) | Name | Lasts | Comes from |
|---|---|---|---|
| `arm-wound` | Arm wound | until treated | Nothing in content yet |
| `bleeding` | Bleeding | 20 s | Blades, of both sides |
| `blinded` | Blinded | 2 s | Throw Sand |
| `head-wound` | Head wound | until treated | The brute's slam, Overhead Smash |
| `hold-ground` | Hold ground | 4 s | Hold Ground |
| `leg-wound` | Leg wound | until treated | Arrows, bolts, the brute's sweep, Hamstring |
| `owls-eyes` | Owl's eyes | 30 s | Its elixir |
| `poison` | Poison | 6 s | A goblin archer's shot |
| `scorched` | Scorched | 0.5 s | Standing in a pyre |
| `stoneskin` | Stoneskin | 30 s | Its elixir |
| `swiftness` | Swiftness | 30 s | Its elixir |
| `venom` | Venom | 8 s | Poisoned Blade |
