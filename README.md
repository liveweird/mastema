# Mastema

A dark fantasy dungeon crawler for the browser. Light is scarce, every fight is dangerous, and each run explores a randomly generated dungeon.

**Status:** early development. Versions 0.1, 0.2 and 0.3 are built and wait for their [playtests](docs/playtests/); what is out are test versions. A run can be played from its start to death or escape, as the Warrior, the Rogue or the Hunter, on three levels of difficulty, and is saved as you play. Each run is a catacomb of its own (`?dungeon=1`, or any other number): goblins and orcs guard its halls and side rooms, and an orc brute the last hall. An enemy acts only on what it sees and hears, and it feints, guards, parries and dodges as you can. Goblins call each other, take turns and may flee. The fights against several are very hard.

In the side rooms lie potions, elixirs, flasks of oil, an axe and reliquaries: `F` takes each, and the end screen says what the reliquaries are worth. A harder guard keeps the richer one. Barrels, crates, wooden doors and oil burn, and so does whoever stands in the flames. You start the fires with your torch. A grate closes the stair well of the last hall: stand before it and press `F`, and 2 s later the run is over and you are out. A blow or a step breaks it off. There is no music yet.

![The Warrior in a ruined crypt, lit by a pyre, a fire basket and his torch](e2e/__screenshots__/catacomb.png)

## Play

You need a current Chrome (or Edge) on macOS or Windows, and a mouse. Nothing is installed.

1. Get `mastema-<version>.zip` from the [releases page](../../releases) and unpack it.
2. Serve the unpacked folder with any local web server. With Python, run `python3 -m http.server` in that folder.
3. Open the server's address in Chrome: for Python, http://localhost:8000.

Opening `index.html` from the disk does not work: from a `file://` address the browser refuses to load the game's scripts and models.

"Models", beside the version on the title, shows each class, enemy, find and piece of the dungeon by itself: turn it, change the light on it, and play what a figure does or open a door and set a barrel alight. "Credits", beside it, says who made the models, textures and fonts, and leads to the licences.

## See it and work on it

You need Docker, Make, Git LFS and a current Chrome. Nothing else is installed on your machine.

Models and textures are kept in Git LFS. Run `git lfs install` once, and `git lfs pull` in a clone that was made without it.

- `make dev` shows the game at http://localhost:5180: the title, where you choose your class and how hard it is to be ([levels](docs/design/levels.md): Easy, Normal or Hard) and enter a new dungeon or one by its number, or practise on a training dummy. An address that names an option opens the game at once, past the title: `?room=duel` is the duel in a bare room. Add `?fight=two-skirmishers` or `?fight=three-skirmishers` to fight more goblins, `?fight=skirmisher-and-archer` or `?fight=two-skirmishers-and-archer` with an archer among them, `?fight=orc-warrior` or `?fight=orc-brute` to fight an orc, `?fight=ambush` to fight two goblins and an archer in the crypt with your torch, `?fight=warband` or `?fight=lair` to meet an orc with goblins there, `?fight=line-up` to see the five figures side by side, `?room=catacomb` for the same duel in the crypt of the picture above, `?room=practice` (a training dummy to fight), `?class=rogue` or `?class=hunter` with any of these (to play the Rogue or the Hunter), `?level=easy` or `?level=hard` with any of these (an easier or a harder run: on Easy foes hit half as hard and you start with two potions), `?room=torch-room`, `?room=light-kinds` (the six kinds of light), `?room=bay` (the trial of the style), `?room=fade` (two piers that fade when they hide someone), `?room=heights` (stairs, a gallery, a ledge and a pit), `?room=doors` (two rooms joined by two doorways, one with a door that `F` opens and shuts), `?room=web` (the same with a web in the door's place, which a blow cuts, and `F` too, or burns with a lit torch in the hand), `?room=fire` (barrels and crates to set alight, and the fire spreads: light your torch at the wall torch with `F`, then `F` at one, or throw the torch at them with `T`; who stands in the flames catches fire, and a dodge rolls it out) or `?dungeon=1` (a dungeon made from the seed 1: any whole number up to 4294967295 gives its own)
- `make check` runs every check
- `make test` runs the unit tests
- `make e2e` runs the browser tests
- `make e2e-update SPEC=duel` redraws one reference screenshot: `duel`, `torch-room`, `torch`, `bay`, `catacomb` or `atmosphere` (the bare room)
- `make gallery` draws every named shot into `reports/gallery/`: one page with the pictures and their numbers
- `make ui-pictures` takes the pictures of every screen again, for [the description of the interface](docs/design/ui.md)
- `make difficulty` lets a bot fight 2,000 fights of each kind, as each class, and checks that it wins as many of each as it should ([how](docs/design/ai.md#the-bot))
- `make fights-update` records the fights in `e2e/fights/` and the hashes of the measuring dungeon again, after a change of the rules
- `make format` reformats the code
- `make contracts` regenerates the types from the schemas
- `make templates` rebuilds the dungeon templates in `content/templates/` from `tools/templates/`
- `make assets` rebuilds the models and textures in `assets/` from their sources ([how](docs/design/look.md))
- `make install` updates the lock file after a dependency change
- `make release VERSION=v0.1.0-alpha.2` packs the game and its licences into `reports/release/mastema-<version>.zip` and checks that it plays. A tag `v*` does the same on GitHub and makes the release, with the notes of `docs/releases/<tag>.md` where there are any
- `make shell` opens a shell in the container
- `make stop` stops the containers
- `make clean` also removes the volume, images and reports
- `make light-room` shows the lighting speed test at the same address, `make light-room-stop` stops it
- `make help` lists the targets

The first run downloads a large image and installs the dependencies.

Two more things to add to the address:

- `?shot=duel-start` holds one named picture: its room, its seed and its tick, with no HUD and no panel. The names are in `apps/game/src/debug/shots.ts`.
- `?bench=1` measures the time of a frame: 3 s of warm-up, then 10 s while the Warrior walks a square. The median and the 99th percentile show low on the left. A hidden tab makes it invalid. A square does not leave the entrance of a dungeon: to measure one, open http://localhost:5180/?shot=dungeon-nave&bench=1, in which he walks up its first stair and on through its halls, the same way each time, past guards who stand still. Good is a 99th percentile of 16.7 ms or less (99 of 100 frames are that quick), and 11 is the aim.

## Controls

The game has its own "How to play", on the title and in the pause menu, with the keys and the skills of the class that you play.

The keys below can be changed on the title, under "Settings" and "Keys": press a row, then the key or the left, middle or right mouse button for it. The key of another act is refused until that act has another. `Escape`, which always pauses, and `` ` `` stay, and Ctrl, Alt, Cmd, `Tab` and the function keys are the browser's. Either `Shift` counts as the same key. A run keeps the keys that it began with.

| Key | Does |
|---|---|
| `W`, `A`, `S`, `D` | Walk up, left, down and right on the screen |
| `Shift`, held | Run, towards where the Warrior faces. It does nothing while he sneaks |
| `C` | Start or stop sneaking. A sign beside the health says so. From behind, a goblin notices the sneaking Warrior at 1.8 m, the Hunter at 1.4 m and the Rogue at 1 m. A lit torch in your hand gives you away from far off, and the sign says so: put it away (`G`) or let it fall (`H`) |
| Mouse | He turns towards the point of the floor under the cursor |
| Left button | Cleave, a sweep in front. Hold it to place the blow: its outline shows and time slows down. Let go to strike |
| `Q` | Shield Bash: he turns to the enemy by the cursor and stops its attack |
| `E` | Overhead Smash, on the floor by the cursor. Hold and let go, as for the Cleave |
| `1` | Whirlwind: four strikes all round him. He stands still for it, and a step, the guard or a dodge ends it |
| `2` | Hold Ground: for 4 s no blow throws him back, and he cannot dodge |
| `B` | Bandage: 2.5 s of standing still take away a bleeding and every wound. He has three, and one that is broken off is not lost |
| `3` | Drink a healing potion: 1 s, and 40 health back. One that is broken off is not lost |
| `4` | Drink the elixir that you carry: 1 s, and its gift for 30 s. One that is broken off is not lost |
| `5` | Hold to see where a flask of oil would land, once you have found one, and let go to throw it there. A tap throws at once. With your torch lit it burns where it lands; else a flame has to come to it. It flies over bodies |
| `X` | Change between the sword and the axe, once you have found one: 0.8 s, and as long to change back. The axe is for one foe. The left button is then Chop, a hard and narrow blow, `E` is Sunder, which breaks a guard and always bleeds, and `1` is Hamstring, which wounds the leg |
| `F` | Use the free hand: pick up an arrow, a torch, a potion, an elixir, a flask of oil or an axe, take a treasure, put out a light, light one with the torch in the hand or, standing still with no flame, with your flint (your own dark torch too), set a barrel, a crate or spilt oil alight with it, or a shut wooden door while you hold the guard, light an arrow at a fire as the Hunter, open or shut a door, cut through a web, or leave a dungeon by its grate. A line above the bars names what it would do |
| `G` | Put the torch away, which puts it out, and have your shield, bow or second dagger again; or take the torch again, dark, and light it with `F`. It takes 0.5 s, standing still |
| `H` | Let the torch fall. It burns on, and the shield is free. Lit, it sets alight what can burn within 1 m of it |
| `T` | Throw the torch at the point under the cursor. Lit, it sets alight what can burn within 1 m of where it lands |
| Right button | Guard. Held, it blocks a hit from in front on energy. Raised just before a hit, it parries. Early in a windup it feints. It also calls off a blow that is still held |
| `Space` | Dodge the way he walks, or backwards when he stands. It also rolls out the flames on him |
| `R` | On the end screen: the same fight again. In a dungeon: the same one from its start, at any time |
| `N` | On the end screen: a new fight, with a new seed, in the same room. In a dungeon, at any time: another dungeon, on a page of its own |
| `M` | Mute or unmute the sound, which starts with your first key or click. It goes on top of the loudness of the [settings](#settings) and is not kept |
| Mouse wheel | Brings the camera closer, or takes it further off. The browser keeps where you left it |
| `U` | Hide all that lies over the picture and the marks in it, and bring them back: for a picture, or a film. Paused, it hides the menu too |
| `Escape` or `P` | Pause, and resume. The menu has Resume, the [settings](#settings), the [camera](#taking-pictures), full screen and the way back from it, this dungeon again (in a room: begin again) and the way to the title. In a dungeon that has not ended, the game also pauses by itself when the window loses focus, the tab is hidden or full screen is left, and it stays paused until you resume |
| `` ` `` (Backquote) | Open or close the debug panel. It is the key left of `1` |

That is the Warrior. The Rogue (`?class=rogue`) has Stab on the left button, Backstab on `Q`, Poisoned Blade on `E`, Throw Sand on `1`, Snuff on `2` and his two bandages on `B`. Snuff puts out a flame up to 8 m off, a barrel, a crate, a door or oil that burns too: put the cursor on it. Backstab is quiet, and does two and a half times as much to one who has not noticed him.

The Hunter (`?class=hunter`) has Quick Shot on the left button, Aimed Shot on `Q`, Crippling Bolt on `E`, Kick on `1`, Knife on `2` and his two bandages on `B`. He has 20 arrows and 10 bolts, and `F` takes back those that did not break. His bows need both hands, so put the torch away first (`G`), let it fall (`H`) or throw it (`T`). Aimed Shot does twice as much to one who has not noticed him. A bolt wounds the leg, and after it he loads for a while, slow and unable to turn.

A skill lands where its marking on the floor is. The marking fills as the windup runs, and turns hot and toothed once the attack can no longer be taken back. An enemy's marking is faint, and in the dark there is none. An archer's is a thin line along its aim while it draws. Your own also shows as you hold the key of a shot, and ends where the shot would: at the first body, at stone or at the end of its range. An enemy that it would hit has a ring under him, closed when the shot is sure if he stands still and broken when its scatter could carry it past. Arrows show only where the Warrior sees, in the air, in a wall and on the floor.

You see only what the Warrior sees. Two faint lines on the floor show how far to the sides that is; a wound to the head draws them in, darkens the floor he no longer sees and blurs the picture. An enemy he sees that has noticed him shows it: it starts, and a hook over its head says that it is suspicious or searching, a blade that it is after him. An enemy he hears and does not see is a ring on the floor. One he has lost leaves a broken ring for a few seconds. A door grinds as it opens and thuds as it shuts, and one that somebody else heaves open sounds unlike your own: you hear it as far as its noise carries, by way of the doorways.

Below are your health and energy, what lies on you and for how long, and the skills, the guard and the dodge, with their keys, the bandages and arrows left and why one cannot be used. Beside them is the healing potion, on `3`, and above it the elixir, on `4`, and after those the flask of oil, on `5`. You begin with none of the three, but on Easy with two potions: a dungeon holds one or two potions and one or two elixirs in side rooms, some of its guards have one on them, which you find at their feet once they have fallen, and you carry two potions and one elixir at the most. A dungeon with a side room also holds one axe, which only the Warrior sees, and one or two flasks of oil, which no guard has on him and of which you carry two at the most. For the Warrior the weapon that he has found stands on the other side, on `X`, lit while it is in his hand. Beyond it, for one who began with a torch, stands the torch, on `G`: it says whether it is dark, put away or gone. The elixirs are of swiftness, of owl's eyes (you see further and wider) and of stoneskin (no blow throws you back). Two potions, one of each elixir and an axe for the Warrior lie in the practice room to try them; its dummy holds a third potion. A bar above them runs while you whirl, bandage, drink or change weapon, strike a light with your flint, and while you leave a dungeon. Over the bars a line names what `F` would do, or says why `F`, `G`, `H` or `T` did nothing, or why you did not get out or strike a light. With a torch in the hand the shield is on your back, and there is no guard.

The bars and the end screen hide while the game is paused; add `hud=1` to the address to see them. The line of `F` shows only while the game runs. Add `figures=shapes` to draw the characters with plain shapes instead of models.

The end screen counts your wins and deaths since the page opened. Beside its two ways to fight again, a third button leads to the title. Getting out of a dungeon counts as a win. `N` in a dungeon opens another page, so the count starts again there.

Keys go by their place on the keyboard, not by the letter printed on them. Keys held with `Ctrl`, `Alt` or `Cmd` are left to the browser. With `readout=1` in the address, or the frame-time line of the [settings](#settings), a line in the top left corner of a running game says how well it runs, as in `tick 1234 | 8.3 ms a frame, 9.1 the longest | 2.4 ms of work, 4.1 the longest, 0.3 the longest tick | 1,091 draws`. Open http://localhost:5180/?dungeon=1&readout=1 and watch the longest frame of the last second: up to about 17 ms is smooth, and a number such as 33 is a stumble that you can see. If the longest work is nearly as long as the longest frame, the game is the brake. If the longest work stays low, it is the graphics card or another program.

## Taking pictures

"Camera" in the pause menu lets you move the camera about the scene while the game stands still. Drag to turn it, right-drag or Shift-drag to move it, or walk it with the keys that walk the character, and come closer with the wheel. A wall that hides your character, or an enemy he sees, is left out. `U` hides the line of help as well, so that nothing but the picture is left for the screenshot. `Escape` leads back to the menu, and the camera is where it was.

An enemy that your character does not see stays hidden, and the camera goes no further than a few steps from him.

## Settings

"Settings", on the title and in the pause menu, chooses the loudness, how much the camera shakes, the resolution, the quality (high, medium or low) and the frame-time line, and on the title the [keys](#controls) too. The browser keeps them. Loudness, shake and the line change at once; resolution and quality when a page next loads.

With no resolution chosen, the picture is drawn at the largest 16:9 size that fits your screen, from 1280x720 to 2560x1440. What the address says wins: `width=` and `height=`, `atlas=`, and `readout=1` or `readout=0`. `off=` adds to what the quality leaves out. A shot, `paused=1` and `bench=1` take no setting and are drawn at 2560x1440 on every screen, so that pictures and measurements are the same on every machine.

## Saving

The browser saves a run of a dungeon as you play, one run at a time. "Continue" on the title takes it up where you left it, paused; a long run takes some seconds, for the game plays it through again. A reload, or the address of the same dungeon, class and level, does the same. Death, escape, `R` and `N` end the run. Starting another dungeon, class or level, from the title or by its address, asks first. A save belongs to one version of the rules: after an update the game may say that it cannot take the run up, and offers its dungeon again. A practice, a room and a fight are not saved.

If the game fails, it stops, says so and writes nothing more, so a saved run stays as it was. "Reload" takes it up again, "To the title" also lets you forget it should it fail each time, and "Save a report" writes the error and the run to a file that you can pass on.

"Your runs" on the title lists the runs that have ended, each to begin again. "Export" writes them and the saved run to one file, and "Import" adds such a file to what the browser holds: it never brings back a run that either of them knows as ended.

## Tuning

`Backquote` opens the debug panel and an overlay. Neither is part of the game until then.

- **The panel** lists every number in `content/`, with the bounds and the help of its schema. Hover over a number to read its help. A number of `content/feel`, of an atmosphere or of a camera applies at once. One of the fight (characters, skills, combat, senses, personalities, light sources) applies at the next restart, so that one fight never mixes numbers. Another of the picture (rooms, pieces, materials, looks, a camera's field of view, and its place in a room without a player) applies once it is saved. While the mouse is over the panel, the game takes the cursor to be where it was last, so the camera stays put.
- **Picture**, the folder, switches each effect off and on: fog, bloom, occlusion, vignette, grading, the edges of the sight cone, the signs that he was noticed, the blur and the blind floor of a head wound, the fading of walls, the grain, flames, embers and dust, and shadows. It is not content, so Save leaves it out.
- **Restart** gives the same seed or a new one, at any time.
- **Save** writes each changed file into `content/`, so that a tuning session ends as a `git diff`. It refuses numbers from which no fight could be built in some room, and says why. Only `make dev` can save.
- **Save this fight** downloads the running fight as a file. It plays again, tick for tick, with `await __mastema.replay(file)` in the browser's console, given what the file holds.
- **The overlay** draws the sight cone of the goblin at its present range, a ring for each noise as far as each listener hears it, the place it last noticed, the stage of each awareness, the phases of each action with commitment marked, and the score of each option of the brain with the choice and its reason.

A file saved in `content/`, by the panel or by your editor, reloads the page with the same seed. Numbers that you changed and did not save are lost then, and the panel closes. In a dungeon the reload takes up the [saved run](#saving); where the change is to what that run was made from, it cannot, and the page asks or leads to the title.

The playtest sheets are [docs/playtests/m1.md](docs/playtests/m1.md), for the fight, [docs/playtests/m2.md](docs/playtests/m2.md), for the look, [docs/playtests/m4.md](docs/playtests/m4.md), for a whole run through a dungeon, [docs/playtests/m5.md](docs/playtests/m5.md), for the Rogue and the Hunter, [docs/playtests/m6.md](docs/playtests/m6.md), for the levels, saving and the menus, [docs/playtests/m7.md](docs/playtests/m7.md), for what you find, and [docs/playtests/m8.md](docs/playtests/m8.md), for fire.

More: [roadmap](docs/roadmap.md), [backlog](BACKLOG.md), [decisions](docs/adr/), [glossary](docs/glossary.md).

The code is under the [MIT licence](LICENSE). Each asset keeps its own licence.
