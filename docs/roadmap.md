# Mastema: plan for the first playable version

Build Mastema as a browser game with PlayCanvas and TypeScript. Combat rules live in a plain TypeScript package that runs and tests without the engine. Seven milestones lead to version 0.1: three classes, four greenskin enemies and randomly generated cathedral catacombs. The executing agent works through them in order and stops for your playtest after each one from M1 on.

## Decided
1. **Death** ends the run. You then choose to restart the same dungeon (same seed: identical layout, enemies and treasure) or enter a new one. Either way you start from scratch.
2. **Attack markings:** yours are always clear. Enemy ones are faint, and in darkness you only get the enemy's animation and sound.
3. **Art:** public free assets (CC0, or CC-BY with credit) or our own, made with scripts in the container (`tools/assets/`). No paid packs. Scripts suit walls and props; goblins and orcs start from a free humanoid model that we reshape.
4. **Code licence:** MIT, with each asset keeping its own licence.

5. **Engine and platform:** PlayCanvas in the browser, confirmed by the speed test in `docs/adr/0001-playcanvas-in-the-browser.md`. Godot 4.8 with C# was the fallback.
6. **Limited view:** enemies outside your 120° sight cone are hidden unless you hear them.
7. **Controls:** keyboard and mouse. A trackpad is not a target.

## Tech stack
- **Engine:** PlayCanvas (MIT), WebGPU renderer, clustered lighting with shadows, volumetric fog lit by local lights. Exact version pinned.
- **Target:** current Chrome on macOS and Windows. Other browsers with WebGPU are welcome but not tested in 0.1.
- **Why not Babylon.js:** its clustered lights can't cast shadows and its volumetric lighting accepts only directional light. **Why not Three.js:** it renders well, but we would build more of the engine ourselves.
- **Why not a native engine:** Godot has a higher graphics ceiling and is the fallback. Unreal needs local installs; Unity needs licence activation in containers.
- **Language:** TypeScript in strict mode, no `any`, lint warnings are errors.
- **Physics:** Jolt, a WebAssembly engine (`docs/adr/0004-physics-engine.md`), for line of sight and, later, breakable props. The simulation's own sweep moves the characters. Combat timing and damage never depend on Jolt.
- **Assets:** glTF in Git LFS. KayKit (adventurers with their clips) and Poly Haven textures are CC0, as every source must be. Record each source in `assets/LICENSES.md`.
- **Containers:** Node and Playwright run only in containers, as Blender would if we came to need it, driven by `make dev|build|test|check`. Nothing is installed on the Mac; the game runs in the browser you already have.
- **CI:** GitHub Actions on `liveweird/mastema` runs the same `make` targets in the same images, shared out over twelve machines, nine of them for the browser tests.
- **Saves** live in browser storage, with export and import to a file, because clearing browser data deletes them.

## Architecture
- `contracts/`: JSON Schemas for skills, effects, enemies, weapons, ammunition, light sources, rooms and saves. Written first; TypeScript types are generated from them and CI fails on drift.
- `packages/sim`: combat, wounds, light, senses and AI decisions. It never imports PlayCanvas or browser APIs, enforced by an architecture test.
- `packages/dungeon-gen`: seed in, dungeon layout out. Also engine-free.
- `apps/game`: the PlayCanvas app (rendering, input, audio, UI). It sends commands to the simulation and draws the events it returns.
- `content/`: JSON data. A new skill or enemy using existing behaviours needs data only, no code.
- The simulation runs at a fixed 60 ticks per second with seeded randomness, so a fight replays from its seed and inputs.
- The simulation asks the engine about collisions and line of sight through one interface, `IWorldQuery`. Tests use a simple fake of it.
- Light level is calculated in the simulation from light sources and line of sight, never read from the screen. Stealth and AI therefore stay testable.

## Combat rules (starting numbers, all stored in `content/`)
- **Resources:** 100 health, which does not regenerate, and 100 energy, which refills at 20 per second after a 1 s pause.
- **Every attack** has a windup, an active phase and a recovery. You are committed once the windup is 60% done.
- **Dodge:** 25 energy, 0.25 s of invulnerability. **Block:** costs energy per hit; at zero your guard breaks.
- **Parry:** 0.2 s window; success staggers the attacker for 1.2 s, and for 0.9 s when an enemy parries. **Feint:** cancel an early windup for 10 energy. Enemies feint too.
- **Skill aiming:** current target, cone, circle, line or self. **Skill timing:** instant, channelled (breaks on movement or interrupt), charged or delayed.
- **Damage:** direct, critical and over time; slash, pierce or blunt. Hits from behind deal more. Buffs and debuffs share one effect system.
- **Wounds** come from heavy hits and last until treated. Leg: slower, shorter dodge. Arm: slower attacks. Head: narrower sight cone, blurred vision. Also bleeding and poison.
- **Bandage:** a channelled action with three uses per run, so wounds are treatable before the full consumables system exists.

## Classes
- **Warrior:** Cleave (cone), Shield Bash (target, interrupts), Overhead Smash (delayed circle), Whirlwind (channelled circle), Hold Ground (buff against stagger).
- **Rogue:** Backstab (target, bonus from behind), a dodge that is longer and quieter than the others' (Shadowstep), Poisoned Blade (damage over time), Throw Sand (cone, blinds), Snuff (puts out a nearby flame).
- **Hunter:** Aimed Shot (long windup, line), Quick Shot (line), Crippling Bolt (leg wound), Kick (interrupts and staggers), a knife. Caltrops and a push come after M5 ([decision 5](milestones/m5.md)).

## Ammunition (starting numbers, stored in `content/`)
- Every shot uses one arrow or bolt. The Hunter carries at most 20 arrows and 10 bolts; bows and crossbows don't share ammunition.
- Shots are real projectiles: they take time to arrive, are stopped by pillars and hit the first body in their path.
- About half the arrows that hit a body survive, and a quarter of those that hit stone. You collect them by hand, and need light to find them.
- A crossbow must be reloaded after each shot, and you move slowly while doing it. Holding a bow drawn is for later ([decision 3](milestones/m5.md)).
- With no ammunition left, the Hunter has a knife. Goblin archers follow the same rules: 12 arrows, then a knife. Looting what they didn't shoot is for later.

## Light
- Ambient light is almost zero. Beyond any light you get only sounds, silhouettes and glinting eyes.
- A torch takes one hand, so it competes with the shield and the bow. You can drop it, throw it, or use it to light wall torches and braziers.
- **Six light sources in 0.1**, each defined in `content/` by colour, brightness, reach, flicker and whether it can be put out:
  - **Your torch**, if equipped: warm and moving, the main light you control.
  - **Wall torches and braziers:** warm and fixed, found lit or unlit. You and the enemies can light them or put them out.
  - **Burning things:** objects already on fire when you find them. They hurt whoever touches them. Setting things on fire, fire arrows and spreading fire come after 0.1.
  - **Light shafts:** rare, cold and pale, falling through cracks in the ceiling. They can't be put out.
  - **Glowing fungus:** dim blue-green, enough to show a path or an outline but not to fight by.
  - **Runes and inscriptions:** an unnatural colour, slowly pulsing. They mark something worth attention, such as treasure or danger.
- Flames and shafts cast shadows, nearest first, within the limit of 8. Fungus and runes glow without shadows, so they can be plentiful.
- The dungeon generator places lights on purpose: every level has dark stretches, and a shaft or a brazier marks a landmark.
- Light also gives you away. Goblins try to put out your torch; orcs walk towards it.

## Senses (same rules for player and enemies; starting numbers in `content/`)
- **Sight** is a cone in the direction the character faces, plus 2 m of awareness all around, or 1 m for one who sneaks. Walls, pillars, closed doors and height differences block it.
- **Light decides how far you are seen:** a lit character is visible at full range, an unlit one only up close.
- **Hearing** works in all directions. Each noise has a reach: sneaking 1.4 m, walking 6 m, running 12 m, fighting 20 m. It is measured along the passages, and a shut door muffles it. In a place without doorways it is the straight distance.
- **Player:** 120° cone, normal hearing. You face the mouse cursor and move with WASD. Enemies outside your cone are hidden; if you hear them, you get directional sound and a faint marker.
- **Goblins:** 110° cone, 14 m in light and 6 m in the dark, hearing 1.3 times normal. **Orcs:** 90° cone, 10 m in light and 3 m in the dark, hearing 0.8 times normal.
- **Awareness has stages:** unaware, suspicious (turns and investigates), alerted, searching, giving up. An enemy that has neither seen nor heard you does nothing about you.
- **Alarms are sounds too:** a goblin's shout alerts only those who can hear it.

## Enemies
- **Goblin skirmisher:** quick, feints, circles behind you. **Goblin archer:** keeps its distance and retreats.
- **Orc warrior:** shield, punishes careless attacks. **Orc brute:** slow, hard to stagger, large delayed slam.
- **Difficulty targets**, measured with a scripted average-skill bot: it beats one goblin about 85% of the time, two about 45%, three about 10%, and one orc about 60%.

## Enemy AI
- **Our own code in `packages/sim`, no AI library**, so fights can be tested and replayed without the engine. Paths come from a grid of our own, behind an interface ([ADR 0008](adr/0008-path-finding.md)). Recast Navigation is looked at again if stairs and galleries ask for it.
- **Senses feed every decision:** the AI gets only what the Senses rules let it notice, plus its memory of where it last noticed you. Tests enforce this.
- **Decisions by scoring (utility AI):** five to ten times a second, as its personality says, an enemy scores its options: attack, feint, block, dodge, circle, retreat, put out the torch, call for help. It picks among the best with some seeded randomness, so it is not predictable.
- **Actions by state machine:** the chosen action runs through the same windup, recovery and energy rules as the player's.
- **Reaction delay:** 0.2 to 0.35 s depending on the enemy. This keeps fights fair and lets your feints fool them.
- **Groups:** a coordinator gives out roles (engage, flank, hold back) and staggers attacks, so a group is deadly but readable. The plan of M3 proposes that each enemy works out its own role from what it senses instead (its decision 30).
- **Morale:** goblins may flee when alone or badly hurt; orcs rarely do.
- **Personality is data:** score weights, reaction time and courage live in `content/`. The test bot that measures difficulty uses the same system.
- **Debug overlay:** shows what an enemy senses, its scores and its chosen action.

## Milestones
- **M0 Foundations (done, [plan](milestones/m0.md)):** repo, dev containers, `make` targets, schemas, docs. *Done when* a torch-lit room opens in the browser and `make check` passes.
  - **Speed test: passed on 2026-12-23.** A room with 8 shadow-casting flames and lit fog had to hold 60 fps at 1440p in Chrome, and held 120.
  - **First picture: done.** The game draws a lit room in headless Chromium, with WebGPU rendered in software in a container (`docs/adr/0003-rendering-in-headless-containers.md`).
- **M1 The duel (built, playtest owed, [plan](milestones/m1.md)):** Warrior against one goblin in a grey test room, with dodge, block, parry and feint, plus enemy senses and scored decisions. *Done when* you find the fight fun; do not go on until it is. In the night of 2026-12-24 you asked to go on without waiting, so M2 was begun before the [playtest](playtests/m1.md).
- **M2 The look (in work, [plan](milestones/m2.md)):** the player's limited view, and one finished catacomb room showing all six light sources, with shadows, fog, final camera and walls that fade when they hide you. *Done when* you approve the style and it holds 60 fps at 1440p with 8 shadow-casting lights.
- **M3 Wounds and groups ([plan](milestones/m3.md), with six decisions for you):** the wound system, all four greenskins, ammunition (archers need it first), group roles and morale, burning objects, reactions to light. *Done when* the bot meets the difficulty targets.
- **M4 Catacombs (built, [plan](milestones/m4.md), [playtest](playtests/m4.md) owed):** generate a room graph (main path, loops, side treasure), then place handmade rooms with stairs, galleries, pits and crypts on several heights, and place the lights. *Done when* 1,000 seeds all produce fully reachable dungeons.
- **M5 Rogue and Hunter (built, [plan](milestones/m5.md), [playtest](playtests/m5.md) owed):** both classes, stealth, ranged combat. *Done when* each class meets the difficulty targets in its own way.
- **M6 Version 0.1 (built, [plan](milestones/m6.md), [playtest](playtests/m6.md) owed):** simple treasure, restart the same dungeon or a new one, save on exit, menus, difficulty levels, signs that you were noticed, HUD and sound. Music comes later. *Done when* you can play a full run from start to death or escape.
- **M7 Version 0.2, "What you find" (in work, [plan](milestones/m7.md), [playtest](playtests/m7.md) owed):** healing potions in side rooms, elixirs, drops, treasure with a worth and a second weapon for each class. Every run still starts from nothing, but on Easy with two healing potions. *Done when* you find a side room worth its danger.
- **M8 Version 0.3, "Fire" (built, [plan](milestones/m8.md), [playtest](playtests/m8.md) owed):** barrels, crates, wooden doors, oil and creatures that burn, fire that spreads and always ends, burning arrows, goblins that fear fire and goblins with torches. *Done when* you find that fire is worth its risk.
- **M9 Version 0.4, "Another place" (approved, [plan](milestones/m9.md)):** a mine as a second kind of dungeon, and spiders. *Done when* you play both places and want to go back to the mine.
- **No inventory or loot system in 0.1:** each class has a fixed set of weapons. Treasure lies in set places and only adds to your score for the run. Arrows, bolts and bandages are plain counters.
- **Later:** everything in the "Later" sections of `BACKLOG.md`, such as an inventory, bosses, magic, water and new dungeon types.

## Quality
- **Many fast tests:** unit and property tests on the simulation and generator, at least 90% line coverage there. Every content file is validated against its schema.
- **Fewer engine tests:** Playwright tests in headless Chromium for movement, collision, navigation and loading, plus recorded fights replayed for identical results.
- **A few full checks:** one automated run through a dungeon, and screenshot comparison with a tolerance.
- **Nightly:** difficulty simulation. Mutation testing is still to come (`BACKLOG.md`). Frame rate is measured only in Chrome on the Mac, because containers have no GPU.
- **Docs:** `CLAUDE.md` for agents, `README.md` for people, `docs/design/` for game rules, `docs/adr/` for decisions, and a glossary. Update them in the same commit as the code.

## Instructions for the executing agent
1. Save this plan as `docs/roadmap.md` and push.
2. Before each milestone, have `architect` write its detailed plan to `docs/milestones/`. Do not plan later milestones in detail yet.
3. Work in small slices, tests first: `implementer` builds, `gate-runner` runs `make check`, `reviewer` reviews, then commit.
4. Commit, push, merge, tag and release without asking (you approved this). Use a branch and pull request per slice, and merge only when CI is green. The default branch is `master`; never force-push it.
5. Tag each finished milestone (`v0.0.1` for M0, up to `v0.1.0` for M6) and attach the web build to its GitHub release. From M1 on, tag only after your playtest. A build that waits for it may be a release candidate, such as `v0.0.2-rc.1`.
6. Change numbers in `content/`, never in code. Do not lower a test threshold or difficulty target without asking.
7. Record every new idea from the user in `BACKLOG.md` as `[new]` in the same session. Only the user promotes items; remove them when done.
8. Never install anything on the Mac: every tool runs in a container. Ask before using any online service other than this GitHub repo and asset downloads. The repo is public: no secrets, and no asset without a recorded free licence.

## Main risks
- **No visual editor:** scenes are built in code and data, and you can't move things around by hand. M2 therefore includes an in-game debug panel for light, fog and camera settings.
- **Browser limits:** PlayCanvas's fog is recent, and garbage collection can cause stutter. Measure frame times, not just averages, at every milestone.
- **The fight is not fun:** M1 comes before art and dungeon generation, so changing course is cheap.
- **Free assets look too cheerful:** KayKit is a bright, cartoonish style. M2 tests whether new materials and lighting make it grim enough before we build on it.
- **Missing animations:** no pack names a parry or dagger clip. Check in M1, and adapt block and sword clips in Blender if needed.
