# Glossary

One word per thing, in code, content and documents alike. British spelling: `colour`, `armour`, `centre`.

| Term | Meaning |
|---|---|
| **Simulation** | The rules of the game, in `packages/sim`. It knows nothing of the screen, the browser or the physics engine. |
| **Picture** | What the player sees, drawn by `apps/game`. It follows the simulation and never decides anything. |
| **Tick** | One step of the simulation: 1/60 of a second, whatever the frame rate. All durations in the simulation are whole ticks. |
| **Frame** | One drawn image. A frame may show no new tick, one or several. |
| **Run** | One play of a dungeon, from entering it to death or escape. A run only goes forward. |
| **Level** | How hard a run is: Easy, Normal or Hard ([levels](design/levels.md)). A floor over a floor is a storey, and how bright a place is, its light level. |
| **Fight** | One run of a single room, from tick 0. A restart builds a new one. As content, in `content/fights/`, it says who stands where in a room. |
| **Kind** (of fight) | One line of the difficulty measure: its class, its fights and seeds, their time-out and the share that the bot is to win. |
| **Watched** | A line of the difficulty measure that is printed and cannot fail the run, such as the run through the halls. See [ai](design/ai.md#the-bot). |
| **Event** | One thing that happened in a tick, such as a hit. The simulation gives them, the game reads them. |
| **Hash** | One number that stands for the whole state of a run, to tell that two runs are the same. |
| **Rules version** | A number that goes up whenever the same setup and commands would run differently. |
| **Seed** | The number all chance in a run comes from. The same seed and the same inputs give the same run. |
| **Contract** | A JSON Schema in `contracts/`, with the TypeScript type generated from it. It says what a kind of data looks like. |
| **Content** | The game's data, such as one torch, as JSON in `content/`. Each file follows a contract. |
| **World** | The solid things that stand in the way: floors, walls, pillars. |
| **Room** | A place to fight in, as content: its atmosphere, its boxes and pieces, its lights, its spawns, its areas, its doorways, its exits, its treasure and its finds. |
| **Exit** (of a room) | A way out of a run, stated by the box of what closes it. One of its side leaves the run by it. See [the simulation](design/simulation.md#leaving). |
| **Escape** | A run that ends by leaving. |
| **Treasure** | A thing in a set place that the hand takes and the end screen counts. It has no weight and buys nothing. See [combat](design/combat.md#treasure). |
| **Worth** | What a treasure is worth, a number without a unit: a score. |
| **Reliquary** | What a treasure looks like: a small casket of pale silver on a stone step, with a gabled roof and a cross. |
| **Well grate** | The bars that close the stair well at the exit of a dungeon. |
| **Area** (of a room) | A room to the ear: a box that a room states. A sound goes straight within one and through doorways between two. In a dungeon it is a template's, and those of templates over one another touch. |
| **Bay** | A part of a room walled off from the rest, such as each in the room of the light kinds. |
| **Measuring dungeon** | Twelve catacombs side by side in one room, by which tests measure what a tick costs. It is a harness, not a dungeon that anyone plays. |
| **Box** | A solid block with its faces square to the axes. Floors, walls, parapets and pillars are boxes. |
| **Parapet** | A low wall. It stops a body, and the camera looks over it. |
| **Mount** | What holds a light up in the picture: a stand on the floor, an arm from a wall, the hand of a character, or nothing. |
| **World query** | A question the simulation asks about the world, such as whether one point has a line of sight to another. The physics engine answers it in the game, a simple stand-in in the tests. |
| **Line of sight** | Nothing solid stands on the straight line between two points. |
| **Body** | A character as the world sees it: an upright cylinder with a radius and a height. |
| **Ray** | The world query of how far a thin thing gets that flies straight, such as an arrow. |
| **Sweep** | The world query that moves a body level along a straight line, and says how far it got and which way the surface it met faces. |
| **Step** | 0.3 m, the height a body walks over, up or down. Nothing lower stops a sweep, and what is exactly that high is within it. |
| **Ground** | The world query of what lies under a body: the highest top, no more than a step above a height, of a box under a disc or a point. See [ADR 0009](adr/0009-height.md). |
| **Footing** | What a body has under it: ground under its middle, to hang on a rim, or to drop. See [the simulation](design/simulation.md#what-carries-a-body). |
| **Edge** | Where the ground under a body's middle ends and lies more than a step lower. A walk stops at it. |
| **Rim** | Where a body's middle is beyond an edge and its disc is still over what it left. |
| **Stair** | A row of boxes, the treads, each a little higher than the last: 12.5 cm on 30 cm. |
| **Gallery** | A floor higher up with an open edge, reached by a stair. |
| **Ledge** | A low platform with an edge, deeper than a step. |
| **Fall** | The way straight down of a body that a dodge or a leap has carried to where nothing within a step lies under it. It ends with the landing. See [combat](design/combat.md#falls). |
| **Safe depth** | 1 m, the depth of a fall that takes nothing and does not stagger. |
| **Pit** | A floor lower than the room's, with a way out. |
| **Blow height** | 1.2 m, how far above or below the feet of its striker a blow still lands. See [combat](design/combat.md#height). |
| **Bottom** | The lowest top of a room's boxes, or 0 if that is higher: where what comes down ends that finds nothing under it. |
| **Path grid** | A room as cells of 0.25 m, each with its nodes, free or closed to a body of one radius. See [ai](design/ai.md#ways-round-walls). |
| **Node** | A height at which a body can stand over the middle of a cell of the path grid. |
| **Route** | The way the path grid gives round walls and up stairs, as waypoints. |
| **Near grid** | The floor as cells of 2 m, each with the boxes that touch it, by which a sweep, a ray or a question of the ground finds the boxes near it. It changes no answer. See [ADR 0004](adr/0004-physics-engine.md#only-the-boxes-that-are-near). |
| **Waypoint** | A place that a route leads through, with the height of the feet there. |
| **Light source** | Anything that gives light: a torch, a brazier, a pyre, a shaft, glowing fungus, a rune. |
| **Bearer** | A goblin that began the run with a lit [torch](design/ai.md#torches) in its hand. Nobody becomes one later. |
| **Pyre** | A thing that burns where it lies, as a light source. |
| **Shaft** | Daylight through a hole in the vault, as a light cone. |
| **Light cone** | The narrow shape of a light that does not shine on every side: an axis and two angles. See [light](design/light.md). |
| **Carried light** | A light that a character holds, and that goes where the character goes. |
| **Carry** | Where a character holds a light: forward, to the left and above its feet. |
| **Brightness** | How strong a light source is now, after flicker. 0 when it is out. |
| **Tongue** | One flame of a fire: a card that faces the camera. A torch has three. |
| **Ember** | A glowing speck that rises over a flame. |
| **Dust** | Specks that drift in the beam of a shaft. |
| **Reach** | The distance, in metres, at which a light source no longer gives any light. |
| **Flicker** | How a flame's brightness wavers. |
| **Light level** | How bright a point is, from 0 (dark) to 1 (fully lit). It decides what can be seen there. See [light](design/light.md). |
| **Character** | Someone who fights, such as the Warrior or a goblin skirmisher: a body and its skills. |
| **Side** | Which group a character fights for. Characters of different sides are enemies. |
| **Company** | Those of its side that began in its area; whom one came with. In a room without areas, all of its side. See [ai](design/ai.md). |
| **Spawn** | Where a character starts in a room, which way it faces and who controls it: the player or a brain. |
| **Facing** | The way a character looks. Content states it in degrees seen from above: 0 along +x, 90 along +z. |
| **Command** | What a character is told to do: move, aim, guard, use a skill or dodge. The player, a brain and the bot act only through these. |
| **Aim** | The point on the floor that a character turns to. |
| **Binding** | What one key or mouse button does, as data in `apps/game/src/input/keys.ts`, or as the player has chosen it on the title (`input/bindings.ts`). That of a skill names a place among the player's skills, not the skill. A class with fewer than six still has its last, the bandage, on `B`. |
| **Class** | What the player is, such as the Warrior: the character and the bot that he has in place of those of the content. `class=` in the address picks it (`apps/game/src/classes.ts`). |
| **Rogue** | The class that is quick, quiet and frail: it strikes hardest one who has not noticed it (`content/characters/rogue.json`). |
| **Hunter** | The class that fights from far off with a bow and a crossbow, and is frail up close: it has a kick and a knife for that (`content/characters/hunter.json`). |
| **Glow** | Light that a shape gives off in the picture only. It lights nothing and does not change the light level. |
| **Debug panel** | The numbers of `content/`, changed while the game runs. |
| **Overlay** | What the senses and the brains know, drawn over the picture while the panel is open. |
| **Debug hook** | What the browser tests and the console reach at `window.__mastema`. |
| **Shot** | A picture with a name: a room, a seed, a script of commands and the tick that is held. |
| **Gallery** | Every shot drawn into one page with its numbers, by `make gallery`. |
| **Benchmark** | The measurement of the frame time that `bench=1` makes, while the Warrior walks a square, or the way of a shot. |
| **Readout** | The frame-time line, top left of a running game, which shows only where it is asked for: the tick, the time of a frame and the page's own work for it, each with the longest of the last second, the longest tick and the draw calls. |
| **Pace** | How a character moves: sneaking, walking or running. |
| **Slide** | What a body does with the part of its move that runs along what it met. |
| **Noise** | How far the loudest thing a character did in a tick carries. |
| **Tread** | The factor of a character on the noise of its steps and its dodge. See [combat](design/combat.md#noise). |
| **Sight cone** | The angle in front of a character inside which it sees far. See [senses](design/senses.md). |
| **Contact** | Seeing, hearing or being hit by another: the only ways to learn anything of it. |
| **Awareness** | What one character knows of another: its stage and its memory. |
| **Stage** | How aware an observer is of another: unaware, suspicious, alerted, searching or gave up. |
| **Memory** | The last place another was noticed, on which tick and by which sense. |
| **Post** | Where a character was put, and goes back to when it gives up. |
| **Reaction** | How long ago what a brain acts on happened. |
| **Limited view** | The player is shown of the others only what his character notices. See [senses](design/senses.md#what-the-player-is-shown). |
| **Share** | How much of a character is drawn, from 0 (nothing) to 1 (all). |
| **Heard ring** | The faint ring on the floor where an enemy is heard and not seen. |
| **Last-seen mark** | The dim broken ring where an enemy that was seen was last noticed. |
| **Threat mark** | The small sign over an enemy that the player sees: a hook while it is suspicious of him or searching, a blade while it is alerted to him. See [senses](design/senses.md#that-he-was-noticed). |
| **Start** | The short hop of an enemy's figure as it becomes suspicious of the player or alerted to him. Picture only. |
| **Brain** | What decides the commands of a character that no player controls. |
| **Personality** | The numbers a brain fights by, as content. |
| **View** | All that a brain is handed to decide by: its own body now, and what its senses showed one reaction ago. See [ai](design/ai.md). |
| **Option** | One thing a brain can choose while it fights, such as circling or a feint. |
| **Score** | How much speaks for an option, times its weight in the personality. |
| **Threat** | An attack of an enemy that would hit the brain's character if it did nothing. |
| **Answer** | The guard or the dodge that a brain plans for a threat, to the tick. |
| **Lapse** | A threat that a brain does not answer. |
| **Opening** | A time in which an enemy cannot strike back: its recovery or a stagger. |
| **Courage** | How brave a brain is, from 0 to 1: the higher, the less health it has left when it starts to back away. |
| **Bot** | The brain in the place of the player, with the numbers of an average person. Each class has its own, which differs in habits alone. It measures how hard a fight is. |
| **Script** (of a fight) | What commands the player in the difficulty measure in the bot's place, for the start of a fight or for all of it. It gives commands as keys would. |
| **Stalker** | The script that begins the Rogue's fights: it sneaks behind the nearest foe, asks for Backstab and gives him to the bot. |
| **To come off** | Said of the stalker's blow: it struck one who had not been alerted to him. |
| **Roam** | To walk about and look for an enemy that one does not know of. |
| **Recording** | A fight as a file: what it was made from, its commands and its checkpoints. |
| **Checkpoint** | A tick of a recording and the hash of the simulation after it. |
| **Run file** | A recording of a run of a dungeon that names its seed and class in place of its setup. See [the simulation](design/simulation.md#replay). |
| **Chunk** (of commands) | The commands of a stretch of a run, packed as text that decodes alone. |
| **Fingerprint** (of a setup) | One number that stands for all that a run was made from, to tell that the content is still the same. |
| **Save** | The run in progress as the browser keeps it, to be taken up again: one for each browser, written as the run goes and removed as it ends (`apps/game/src/save/`). A practice, a room and a fight are not saved. |
| **Catch-up** | The commands of a saved run run again unseen, up to where it was left, as "Continue" does (`apps/game/src/save/catch-up.ts`). |
| **Record** | The runs that have ended, the last 200, each with how it ended: escaped, died or given up. A run in it is over for good. It is no recording. |
| **Export** | The record and the saved run as one file, `mastema-<date>.json` (`apps/game/src/save/export-file.ts`). An **import** joins such a file to what the browser holds (`save/import.ts`). |
| **Report** | What "Save a report" writes on the screen of a failed game: the error, the version, the address without what is private, the browser and, of a run, its run file (`apps/game/src/page/report.ts`). |
| **Training dummy** | A brain that only repeats its attacks, and never moves or turns. |
| **Skill** | Something a character does, such as Cleave, a shout or a bandaging. |
| **Channelled** | Said of a skill that goes on working after its windup until its time is up or it is broken off. |
| **Channel** | The part of a channelled skill in which it works, at its interval. |
| **Break off** | To end a channel before its time, by oneself or by a stagger. |
| **Reckless** | Said of a skill that harms everyone in its area, allies too. |
| **Call to allies** | A skill that brings allies who hear it, such as a shout or a roar. |
| **Sign** | What tells a character of a foe it does not notice itself: a call, an ally that fights or an unexpected light. See [senses](design/senses.md#signs). |
| **Part** | What a brain does in a fight that it shares: engage, flank or hold back. In the code a role. See [ai](design/ai.md#parts-and-turns). |
| **Effect** | Something that lies on a character for a time, such as a bleeding or a head wound, as content. |
| **Wound** | An effect of an injured leg, arm or head. It stays until it is treated. |
| **Venom** | The harm over time of the Rogue's Poisoned Blade. It is no goblin's poison and no wound. |
| **Blinded** | Said of one who sees nothing for a time, as after Throw Sand. He still hears. |
| **Treat** | To take effects off a character, as a bandage does. |
| **Harm over time** | The health that an effect takes at intervals. No resistance scales it. |
| **Stack** | How many of one effect lie on a character at once. Only its harm counts them. |
| **Base** | A character's numbers as content states them. Its numbers now are worked out from them and its effects. |
| **Kind of harm** | Slash, pierce or blunt. |
| **Resistance** | The number that a character scales the damage of one kind of harm by. |
| **Critical hit** | A hit that its target could not have guarded: from behind, or on one who is staggered. |
| **Ambush** (of a skill) | The factor on its damage for one who is hit and was not alerted to the attacker before the blow. See [combat](design/combat.md#hits). |
| **Quiet** (of a skill) | It is not heard in its windup or as it strikes, and a blow of it that kills makes nothing heard of the one hit. A blow that meets a guard is loud. See [combat](design/combat.md#noise). |
| **Quiet** (of a door's work) | The longer and hardly heard way to open or shut a door, of one who sneaks as the work begins. See [combat](design/combat.md#doors). |
| **Quench** (of a skill) | To put out a flame from afar, as the skill becomes active. The work of a hand [puts out](design/light.md#lighting-and-putting-out). See [combat](design/combat.md#quenching). |
| **Blow** (of a skill) | A skill is one if it harms, gives or looses. One that is none hits nobody, and no brain uses it. See [combat](design/combat.md#hits). |
| **Poise** | How much of the stagger of a blow a character shows, and the least that it shows at all. |
| **Supplies** | The ammunition, bandages and [items](design/combat.md#potions) that a character carries. |
| **Item** | A thing that is carried, as content (`content/items/`): a potion, an elixir or a flask of oil, which is used up, or a weapon. It is no skill and has a key of its own. |
| **Potion** | The healing potion, an item that is drunk and gives back health. See [combat](design/combat.md#potions). |
| **Elixir** | An item that is drunk and gives an effect for a while. See [combat](design/combat.md#elixirs). |
| **Weapon** | An item that one changes to and back. While he holds it, some of its skills take the places of his own. See [combat](design/combat.md#weapons). |
| **Wield** | To hold a weapon: `use` with its id changes to it. |
| **Slot** (of an item) | Which of what one carries it takes the place of: `potion`, `elixir`, `weapon` or `oil`. |
| **Find** | An item of a room for the hand to take and carry: it lies in a set place, or somebody holds it until he falls. See [combat](design/combat.md#finds). |
| **Drop** | A find that a guard holds, and that lies by his body once he has fallen. See [combat](design/combat.md#drops). |
| **Quiver** | What a character carries of one kind of ammunition: how many, and the most. Each kind has its own. See [combat](design/combat.md#arrows). |
| **Ammunition** | What is loosed and flies, such as an arrow, as content. |
| **Bolt** | The ammunition of the Hunter's crossbow, which he loads in the recovery of Crippling Bolt. It is no arrow: it has a quiver of its own. |
| **Shot** | The use of a skill that looses an arrow. Its [numbers](design/combat.md#arrows) are the skill's and the arrow's, added. |
| **Scatter** | How far off its aim a shot can fly to either side, in degrees. A skill states it on its line. |
| **Burning arrow** | An arrow or bolt that was lit at a fire: it sets alight what it meets and is lost. See [combat](design/combat.md#arrows). |
| **Mark** (of a shot) | The enemy that a shot is meant for, to whose middle it is sloped. See [combat](design/combat.md#the-mark). |
| **Figure** | An enemy's body as it is seen, from its feet to its head: what a cursor can be on. See [combat](design/combat.md#the-mark). |
| **Thing** | What is drawn as one and fades as one: a stone box, a piece, a door, or what is at a light that stays where it is. |
| **Floor of a thing** | The height of the floor that it stands on: the highest top of a box under its middle, at most 0.4 m above its lowest point. |
| **Above him** | A thing whose floor is 2.3 m or more over the player's feet. |
| **In the way** | What hides from the camera the inside of the area that the player is in. |
| **Cut** | What is not drawn, or only faintly, for being in the way. The shadows stay: what casts is still drawn, with none of its pixels, and what casts nothing is left out of the frame. See [ADR 0012](adr/0012-the-cut.md). |
| **Fire** | A lit light that burns whoever stands in it: the pyre, and the light of a thing that burns. |
| **Creature that burns** | One who has stood in flames for half a second, or whom a burning arrow or a scattered fire has reached: the effect `burning` takes his health, and he shines, until it ends or he dodges, which rolls it out. |
| **Thing that burns** | A barrel or a crate, which a room lists in `burnables`, a wooden door, or oil that was spilt: whole until a torch, a burning arrow or the heat of a fire sets it alight, then burning for its fuel, then burnt for good. Put out by a skill, it is whole again with the fuel that is left. A burnt barrel or crate falls apart into a low heap that is not solid; a burnt door is open for good. |
| **Pile** | One or two things that burn and stand together, which a template states and a dungeon may draw. See [ADR 0010](adr/0010-the-generator.md#dressing). |
| **Heat** | What a fire gives to the things that burn near it: each warms, and after a while catches. |
| **Smoulder** | How a whole thing that warms looks: a patch of it chars and glows, from the side of the flame that warms it, and it gives off a few embers. |
| **Spare light** | One of the dark lights at the end of a run's list, which what burns takes while it burns, a thing or a creature. What stands together shares one. |
| **Second hand** | The hand of the shield, the bow or the Rogue's second dagger. It holds the usual thing or the torch, and the [swap](design/combat.md#the-second-hand) changes between them. |
| **Work of the hand** | What `interact` does: to pick up, to light, to put out, or to open or shut a door. |
| **Unexpected light** | A lit light that a character does not reckon with, for an enemy carries or lit it. |
| **Stirred light** | A light that is not as it was when the run began: lit, put out, carried or thrown since. Only such a light can be unexpected. |
| **To read late** | Of a brain: to learn later than its reaction what it sees in poor light. |
| **At rest** | Of an arrow: stuck in stone or lying on the floor, so that it can be picked up. |
| **Line of a draw** | The marking of an archer: a faint line on the floor along its aim while it draws, or while the player places a shot. |
| **Shot ring** | The ring under the enemy that the player's shot would hit: closed when the shot is sure, broken when its scatter could carry it past. See [look](design/look.md#arrows). |
| **Windup, active phase, recovery** | The three parts of an attack: before it can hit, while it can, and after. |
| **Commitment** | The tick in the windup from which an attack can no longer be dropped. |
| **Guard** | What a character raises to take a hit on energy instead of health. |
| **Parry** | A hit that meets a guard just raised: it costs nothing and staggers the attacker. |
| **Parry window** | The first ticks of a fresh guard, in which a hit is parried. |
| **Block** | A hit that meets a guard: it takes energy instead of health. |
| **Broken guard** | A block that empties the energy. It staggers the one who blocked. |
| **Dodge** | A quick step, in the first part of which no hit lands. |
| **Leap** | How far a skill throws its attacker forward while it can hit. |
| **Buffer** | How long a skill or a dodge asked for too early waits to start. |
| **Feint** | Dropping an attack before commitment. |
| **Stagger** | A time in which a character can do nothing. |
| **Area** | The cone or circle on the floor in which a skill hits. |
| **Marking** | The picture of an area on the floor, while its attack can still hit. |
| **Blind fan** | The faint dark patch on the floor over the part of sight that a wound has taken from the player's character. |
| **Target** | The enemy that a skill with the target aim turns to by itself. |
| **Interrupt** | A hit that stops even a committed attack. |
| **Rear** | The arc behind a character: a hit from it does more damage, and no guard covers it. |
| **Refusal** | A skill asked for and not started: the character lacks it, or the energy or a target for it, or it is on cooldown. An effect can also refuse a dodge. |
| **Stance** | How a character drawn with shapes holds its weapon, shield and body in the picture. |
| **HUD** | What lies over the picture as text and bars: health, energy, skills and the end screen. |
| **Title** | What an address that names no option shows: the class, the dungeon to enter and the way to practise (`apps/game/src/page/title.ts`). It draws nothing of the game. |
| **Option** | A key of the address that says what the game opens or how it draws it, such as `dungeon=`. They are listed in `apps/game/src/options.ts`. |
| **Practice** | The room `practice`, entered from the title with the class chosen: a training dummy to fight. |
| **Halt** | A running game stopped until the player lets it go on, shown as "Paused" with its menu (`apps/game/src/page/halt.ts`). It is not `paused=1`, with which a test opens a game that moves only as it is told to; not the hit pause, which lasts a moment and belongs to the feel; and not the gate, which holds a run at its first tick until its first frames are drawn. |
| **Setting** | What a player has chosen on the title or in the pause menu, kept in his browser (`apps/game/src/store/settings.ts`). It is the default of an option: the address wins. |
| **Quality** | How much is spent on the picture: high, medium or low, each with the switches that it leaves out and the side of its shadow texture (`apps/game/src/render/quality.ts`). |
| **Chip** | The small label in the HUD for one effect on the player: its name and how long it lasts. |
| **Feel** | What the game adds for the player to feel an event: hit pause, camera shake, flashes and sound. |
| **Trauma** | How hard the camera shakes, from 0 to 1. Events add to it and it fades. |
| **Call** | The sound of a goblin skill at its windup. Each skill has its own. |
| **Spark** | The star drawn where a blow meets a guard. |
| **Asset** | A model or a texture under `assets/`, built by `make assets`. See [look](design/look.md). |
| **Piece** | A model of part of a room, such as a wall or a sarcophagus, with the boxes that belong to it. |
| **Kit of a storey** | The pieces that a dungeon is built from: walls of one storey, corners, low walls and the flights of a stair. See [look](design/look.md#the-pieces-of-a-storey). |
| **Coping** | The flat stones that close the top of a wall of a storey. |
| **Floor edge** | The piece `floor-edge`: what is drawn along the rim of a floor that ends in the air. It has no box. |
| **Flight** | One of the four pieces of a stair: six treads that rise 0.75 m on 1.8 m. |
| **Dais** | A part of a template's floor that a box of its own raises, with a flight as its way up. |
| **Loculus** | A niche in a wall for one of the dead: `storey-loculus` has two. |
| **Turn** | How far a piece is turned in its room: 0, 90, 180 or 270 degrees, counted as a facing is. |
| **Material** | What a surface is made of, as content. A model names its materials. |
| **Atmosphere** | What makes the picture of a room beyond its lights, as content: fog, bloom, tone, shadows. |
| **Occlusion** | The darkening of corners and crevices in the picture. |
| **Shadow proxy** | The hidden copy of a box that a model draws. It casts the shadow, and the model casts none. A door's comes and goes and is one of its own; those of the still boxes are in shadow meshes. |
| **Shadow mesh** | The one hidden mesh that holds the shadow proxies of all still boxes of an area. |
| **Build before a run** | What is done before the first frame: every shader and pipeline that the picture can need, state by state ([the look](design/look.md#built-before-the-run)). |
| **Shadow budget** | The rule for which lights cast shadows: the player's torch and the nearest, 8 at most. |
| **Shadow atlas** | The one texture that holds the shadows of every light. |
| **Look-ahead** | How far the camera looks past the player's character towards the cursor. See [look](design/look.md#the-camera). |
| **Zoom** | How far off the player has the camera, as a share of where it stands of itself. The mouse wheel changes it. |
| **Camera mode** | The free camera over a halted run, for taking pictures. See [look](design/look.md#taking-pictures). |
| **Model browser** | The page on which one model is looked at, under its own lights: a figure, doing what its look can show, or a thing of the dungeon. See [the interface](design/ui.md#models). |
| **Act** (of the model browser) | One thing that a figure can be shown doing, such as a walk, a blow or its death. It lasts as long as in a run, but a walk goes at the pace of its clip. In the bindings, an act is what a key asks for. |
| **State** (of the model browser) | One way that the game shows a thing: a door shut, open, burning, charred or burnt, a web whole, cut or burnt, a barrel or crate whole, burning, charred or burnt. It does not change by itself. |
| **Preset** (of light) | A choice of the lights of the model browser. |
| **Marks** | What lies in the scene for the player alone to read: markings of attacks, the edges of the sight cone, rings and the signs over enemies. They are hidden with the interface. |
| **Fade** (of a wall) | A wall or piece drawn mostly away, dithered, because it hides somebody. It still stops light. |
| **Look** | How a character is drawn with a model: which model, its size, gear, colours and clips, as content. See [look](design/look.md). |
| **Clip** | One recorded motion inside a model, such as a swing. The game sets its time from the tick and never plays it. |
| **Contact time** | The time in a clip at which the blow lands. It falls on the first tick that can hit. |
| **Stride** | A clip of walking, with how far and which way one round of it goes. |
| **Palette** | The colours of a model: a field of one shaded colour for each of its materials. |
| **Kind of dungeon** | The numbers that a dungeon is generated by: its lattice and how many rooms, stairs and loops it has, as content in `content/dungeons/`. |
| **Template** | A room, a passage or a stair that dungeons are built from, as content in `content/templates/`. It is never turned or mirrored. |
| **Corridor** | A passage of two cells with a socket at each end and in each long side. |
| **Lane** | The gap between two solid things of a template, or one and a wall. It is 1.5 m or more, or closed: under 0.6 m, where nobody fits. |
| **Template tool** | What writes `content/templates/` from a short description of each template: `make templates`, in `tools/templates/`. See [look](design/look.md#the-templates-of-a-dungeon). |
| **Lattice** | The cells of 4 m and the storeys of 3 m that templates stand on, as its kind of dungeon states them. A template covers a rectangle of cells, its footprint, on each of its storeys. One may lie over another. |
| **Storey** | One height of the lattice. A stair climbs one. |
| **Doorway** | A gap in a wall that a room states: its box and the two areas that it joins. In a dungeon, the middle 2 m of a cell's side where two templates are joined. |
| **Door** | What fills a doorway while it is shut: the doorway's own box, there or not. It is open or shut and nothing between. A room states whether a doorway has one and how it stands at the start. Not the "one door" of the architecture tests, which is a file. |
| **Web** | Spider's silk across a way or over a thing: whole at the start, it goes once and stays gone. Any hand cuts it, or burns it with a lit torch, and any blow that harms fells it at once, but no arrow. Across a way it is a door: whole, it stops bodies, arrows, sight and light as a shut door does, but no sound. Over a thing it stops only the hand. |
| **Burn** | What a hand with a lit torch does to a web instead of cutting it: quicker and quieter, and the torch flares, which whoever sees it notes anew. |
| **Leaf** | One of the two halves of a door as it is drawn. It has no box of the simulation. |
| **Tatters** | What is drawn of a web that has been cut or burnt, for good: of one across a way its two halves, shrunk to the jambs, and of one over a thing what lies about the thing or hangs from the wall. |
| **World with doors** | The world that a run with doorways asks: the world it was given, with its shut doors in it. |
| **Way of a sound** | Its length in metres from where it is made to an ear: straight within an area, through the doorways between two, never less than the straight way. |
| **Muffle** | The metres that a shut door adds to the way of a sound that passes it. |
| **Belief** (of a door) | Whether a character takes a door to be shut: as it stood at the start, until it sees otherwise. Its brain's world and its way of acting go by it. |
| **Handle** | The point where a hand works a door: the middle of the door, on the worker's side, at the height of its eyes. |
| **In the way** | What keeps a door from shutting: a living body, or a torch on the floor or in the air. The refusal is `blocked`. |
| **Socket** | A place on a cell's side where a template can be joined to another, which it names: its side, its cell along it and its storey. Joined, it is a doorway, whose box the socket towards −x or −z states. |
| **Plug** | What closes a socket that nothing joins, as boxes and pieces. |
| **Mark** (of a template) | A place in it that has a meaning: start, exit, treasure, find, post or middle. |
| **Group** (of a dungeon) | Those whom the kind of dungeon puts into one room, each a character and its personality. See [ADR 0010](adr/0010-the-generator.md#filling). |
| **Hall** | A main room of a dungeon that lies between the entrance and the exit. |
| **Stand** | A mark where one of a group begins: a post, or the middle of its room where no post is left. |
| **Plan** (of a dungeon) | What the generator says of the dungeon that it made: which template stands where, which sockets are joined, where its marks lie and who begins in which room. The room is made beside it. |
| **Part** (of a template in a plan) | What it is in that dungeon: entrance, main, side, exit, passage, stair or loop. |
| **Main path** | The way from the entrance to the exit that the generator lays first, room by room. |
| **Side room** | A room off the main path, with treasure, and in some a [find](design/combat.md#finds). |
| **Loop** | A passage that joins two places that are already joined. |
| **Room before the exit** | The last main room of a dungeon before its exit. No loop leads round it. |
| **Attempt** | One try at laying out a dungeon for a seed. The first that holds wins. |
| **Fallback** | The plain row of rooms that a seed gets when no attempt holds. |
| **Generator version** | A number that rises whenever the same input gives another dungeon. |
