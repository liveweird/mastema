# M4, step 5: doors and the ways of sound (slices 15 to 17)

A plan, written on 2026-12-26 against `master` at `936e6c4` (rules version 12, generator version 1).
Nothing is built yet. It replaces the three lines that `docs/milestones/m4.md` has for slices 15, 16
and 17. Line numbers are those of `936e6c4`: look them up again by the name beside them.

## 1. Context

**The problem.** Decision D of M4: `F` opens and closes a door, enemies open them too, and a closed door
stops sight and light and muffles sound. Today nothing in a run comes or goes: the boxes of a world are
fixed when it is made, the path grids are built once, Jolt holds static bodies, and a sound goes
straight through every wall (`packages/sim/src/senses/hearing.ts:10`).

**The outcome.** In `?room=doors` and in `?dungeon=1` the player opens and shuts doors with `F`, a shut
door is dark and blind behind it and dulls what is heard through it, goblins open the doors on their
way, and the door is drawn, casts its shadow and is heard. The duel and every kept fight run as they do.

**Locked already.**
- Decision D, as above. Locks, keys and doors that break are in `BACKLOG.md` and stay there.
- Decision E: steps 5 to 8 were to wait for the user's verdicts on M1 to M3. On 2026-12-26 the user let
  step 5 go ahead ("pick whatever you find suitable for the rest of the night"). Steps 6 to 8 still wait.
- Decision 6: 1,000 µs a tick in the twelve catacombs. Decision 44: one goblin 1,611 of 2,000;
  `duel-1` and `duel-2` keep their commands and length. Each slice that changes the rules raises
  `RULES_VERSION` once.
- Slices 8 to 11 and 14 come first. Slices 1 to 7, 12 and 13 are in `master`. Slice 8 is a commit on
  `feat/m4-falls` (`1b31fed`), and `feat/m4-heights` and `feat/m4-floors` are open: none of them is
  in `master`, and this plan only read them. Section 6 lists what to look at again once they are in.
- The user left the defaults to the coordinator for tonight. So this plan asks nothing: section 2 is
  the one list of what was chosen, to show in the morning.

**Three places where the plan leaves the outline of `m4.md`,** each for a reason that section 2 gives:
the outline says that Jolt and the path grid take a door, and that sound goes by the path grid. Here
Jolt holds no door (default 16), the path grids never change (17), and sound goes by areas and
doorways (26).

**Measured for this plan** (in the running `dev` container, Node 26.15, while the machine was busy;
2026-12-26; read-only, by scripts that were piped in and left no file; the fastest of 15 to 30 runs):

| What | Cost |
|---|---|
| A line of sight that also asks 4, 32, 64 doors, through the doors' own near grid | 23 to 37, 22 to 70, 25 to 92 ns |
| The same by a plain loop over the doors | 27, 74 to 100, 126 to 166 ns |
| A move of one tick that also asks the doors | 31 to 37 ns |
| All pairs of sound ways among 16, 32, 64, 128 doorways | 4, 18, 134, 940 µs |
| The parts of a path grid of 276,000 cells, for one radius (`partsOf`, without pockets) | 1.7 ms, and two arrays of 1.1 MB |

Reckoned from these, not measured: a tick with some 500 lines and 200 sweeps costs about 25 µs more
with 4 doors and 45 µs more with 32. A run without doors pays nothing, for it runs none of the new
code. A flip of a door costs under 0.2 ms with 64 doorways, on one tick. Sound costs some 0.3 µs for
a pair that is within earshot by the straight way and stands in another area, so about 15 µs a tick
for 50 such pairs, and nothing in the twelve catacombs. Slices 15b and 16a measure both with
`check:cost`.

## 2. Decisions for the user: none to ask. The defaults that were chosen

Each line: what was chosen; why; what the other option was. They become decisions 46 and on of
`m4.md`.

**What a door is**
1. **A door is the box of its doorway: there while shut, gone while open.** An open leaf has no
   volume. Why: the outline's own rule, and nothing has to move. Other: a leaf with a box that swings.
2. **A room states its doorways** (`doorways`): the box, the two areas it joins, and
   `door: none | open | shut`. In a generated dungeon every join gives one, and its box is the plug of
   the join's −x or −z socket. Why: no new geometry, so the tests that hold plugs hold doors, and a
   door always stands in a full wall that faces the camera. Other: a door stated on each socket, with
   a box of its own.
3. **Which doorways of a dungeon have a door is a rule of its kind:** those into a side room and into
   the exit room, shut at the start (`doors.into`). No chance is drawn. The list is empty until the
   last slice (17c), so that no dungeon has a door before doors are drawn and enemies open them. Why:
   3 to 5 doors a dungeon, the main path stays open so that M3's groups fight as measured, and every
   seed keeps the layout that slice 14 proved. Other: a door in every doorway; or doors by chance.
4. **No kinds of doors.** One door, its numbers in the rules (`combat.door`, `senses.door`). Why: one
   user. Other: `content/doors/` now; it comes with locks (backlog).
5. **A door's state is shut or open and the tick of its last change. `hashSim` takes it only in a run
   that has doorways.** Why: no checkpoint of a kept fight changes, which proves that the duel is what
   it was. Other: always hashed.
6. **`Setup` gets optional `areas` and `doorways`; `RECORDING_FORMAT` stays 1.** Why: the format and
   the rules never change in one step, and old files stay valid. Other: format 2 in a commit of its own.

**Working a door**
7. **Anyone alive, of any side, works a door with `interact`:** 0.5 s, standing, heard 6 m, and all
   or nothing at the end. Why: as every other work of the hand. Other: at once on the press.
8. **It can be broken off** by walking off, by a raised guard, by a dodge and by a stagger. The door
   then stays as it was. Why: as the work at a light. Other: only by a dodge, as a pick-up.
9. **The handle is the middle of the door, on the worker's side.** Why: one point serves the hand, the
   HUD, the senses and the brain. Other: anywhere along the leaf.
10. **A door does not shut while a living body is in its box, or a torch lies in it or flies through
    it.** Asked when the hand begins and again when it is done; the refusal is `blocked`. Why: a body
    left in a box can never leave it, and a flame in a box lights nothing. Other: push them out.
11. **The dead and an arrow on the floor do not hold a door.** Why: or one fight in a doorway would
    jam it for the rest of the run. Other: they wedge it (backlog).
12. **An arrow stuck in a door falls to its foot when the door opens. One in the air inside a door
    that shuts sticks there.** Why: nothing hangs in the air, `projectiles/` alone does it, and no
    chance is drawn. Other: it stays with the leaf.
13. **To a blow, a shot, a dodge and a leap a shut door is a wall. A door opens on one tick, in the
    actions, before anyone moves.** There is no half-open door. Why: the order of a tick gives all of
    it for nothing. Other: a time in which it is half open.
14. **Nothing is begun at a door on the tick on which it opened or shut.** Why: so nobody who pressed
    to open shuts it instead, and "no brain ever shuts a door" is exact. Other: none.
15. **A door cannot be harmed or locked.** Backlog.

**The world**
16. **A door is in no list of boxes and not in Jolt.** `createSim` wraps the world that it is given
    (`withDoors`): the doors' part of every answer is the package's own arithmetic, over a near grid
    of the doors alone. Why: the same code over `FakeWorld` and over Jolt; a restart on the same world
    and a replay need nothing; a run without doors runs none of it. Other: doors in the world's list
    behind a mask, and Jolt bodies added and removed.
17. **The path grids are built with every door open and never change.** A route goes through every
    doorway. Why: a brain can open every door, and a flip costs the grids nothing, against 1.7 ms a
    radius for the parts alone, memory made in a tick, and pockets on top. Other: close the cells and
    flood again. When locks come, a locked door needs that.
18. **Light follows at once.** `lightLevelAt` asks `sim.world` each time, and nothing is kept.

**What a brain knows**
19. **Each character believes every door to be as it was at the start, until it sees otherwise.** It
    sees a door by the sight rule at its handle: near, or in its cone with light and a clear line.
    There is no delay of a reaction, and hearing tells nothing of a door. Why: the dwellers know their
    dungeon; one rule, no new number; 25 × doors comparisons a tick. Other: unknown until seen; or
    learned by ear too.
20. **A brain's world is the walls and the doors as it believes them. Its routes do not know doors.**
    Why: steering, being cornered and roaming then take a door that it believes shut for a wall, and
    never read what is true. Other: the true world, which tells of a far door through a sweep.
21. **A brain opens the door that its way leads through:** it goes to the handle, stands and asks. No
    option, no weight, nothing new in a personality. Why: the bot's file stays frozen, and where
    there is no door nothing changes. Other: a scored option.
22. **When several come, each within reach lays a hand on it.** The first that is done opens it, and
    the others let go when they see it open. Why: no rule, no waiting; they would stand for those
    ticks anyway. Other: only the nearest opens.
23. **No brain shuts a door, and the rules hold it: the hand of a character that a brain commands
    finds no work at an open door.** So nobody opens and shuts for ever, and a press that was meant
    for an arrow which another took on that tick cannot shut a door by chance. Other: leave it to the
    brain, which holds only nearly; or shut it behind one when fleeing (backlog: then the command
    must say what the hand shall do).
24. **One that flees or roams opens no door. One that searches, looks into a noise, answers a call or
    goes back to its post does.** Archers and parts in a group are as today; a flanker looks for no
    second door (backlog).
25. **The bot does as every brain does.**

**Sound**
26. **Sound goes by areas and doorways, not by the path grid:** straight within an area; from one area
    to another through the doorways, straight from doorway to doorway; never shorter than the straight
    way. Why: exact, nothing made in a tick, no part of slice 10's grid, and `isBeyond` stays right
    because of "never shorter". Other: a search on the path grid for each pair, at 16 to 96 µs.
27. **A place without doorways is one room to the ear.** Every sound goes straight there, as today:
    the duel, the catacomb, the twelve. Why: nothing moves. Other: flood every room for its walls.
28. **A shut door adds 10 m to the way of a sound, each one that it passes.** Other: a share.
29. **A room states its areas; the generator gives one for each template.** This is "the plan in the
    simulation" that the risk "a far route is dear" left to step 5: rooms and doorways are there for a
    search by rooms. That search is not built.
30. **A noise where nobody can stand counts by the area that its place lies in.** Outside every area
    it goes straight.
31. **The player hears a sound from where it is made, and as loud as its way says.**

**The picture and the ear**
32. **A door is drawn as it is, not as the player's character last saw it,** as every light and
    shadow is. Other: as last seen; then light would shine through a door drawn shut (backlog).
33. **Two leaves that slide into the walls beside the doorway, in 0.25 s, and are not drawn once
    open.** Why: nothing swings through a body, and an open leaf without volume is never seen. Other:
    hinged leaves that swing flat against the wall.
34. **A new handmade piece, `door-leaf`:** wood and iron, the plain materials that are there, about
    50 KB, no download and no licence to record. Other: the barred `gate`, which would not stop sight.
35. **The shadow is a proxy of the door's box, there while the door is shut.**
36. **A door fades by its own box, as a wall does.**
37. **The line of `F`:** "Open the door", "Shut the door"; refused: "Something is in the way".
38. **Two sounds, `doorOpen` and `doorShut`,** made in code as all are, heard by the noise rule from
    where the worker stands.
39. **A figure at a door shows its clip `Interact`** and does not duck.

**Trying it, and how it is cut**
40. **A room `doors`, a fight `doors`, the shots `doors-shut` and `doors-open`.**
41. **Eight slices:** 15a, 15b, 15c, 16a, 16b, 17a, 17b, 17c. The version rises in 15c, 16a and 16b.
    Until 17a the door of `?room=doors` is a wall that is not drawn: it is a room to try things in.
42. **A new ADR, 0011 if the number is still free,** for defaults 16, 17, 20 and 26, with the
    measurements above.
43. **A sound is as long from A to B as from B to A, to the last bit:** the way is always reckoned
    from the point in the area that comes first. Why: or of two who are as loud and as far, one would
    hear the other and not be heard. Other: none.

## 3. The design, stated once

The slices below refer to this section and do not repeat it.

### 3.1 How a box that comes and goes reaches everything

| Who asks about boxes | Built | How a door reaches it |
|---|---|---|
| The world's near grid, `sweep`, `ray`, `ground` (`FakeWorld`, `createWorld`) | once, without doors | not at all: `withDoors` adds the doors' own answers |
| Jolt's line of sight | once, bodies that never change | not at all: a line is open if it enters no shut door and Jolt says so |
| The light level (`lightLevelAt`, `sim.levels`), `noteLights`, `seesFlame` | asked through `sim.world` each time | at once |
| Arrows (`fly`, `fall`) and a thrown torch (`throwTorch`, `packages/sim/src/carried.ts:70`) | ask `sim.world` | at once; a throw keeps the way it was given |
| Path grids, their parts and pockets, for each radius | once, from the world as given, so without doors | never: a route goes through every doorway |
| A brain (`view.world`) | one thin world for each, from 16b | the doors as it believes them |
| Sound | a table of ways between doorways, from 16a | worked out again on the tick of a flip |
| The picture: stone boxes, pieces, proxies | once, from `boxesOf` | unchanged: a door has leaves and a proxy of its own (17a) |
| The wall fade | a list at the start | one more `Fadeable` for each door |
| A recording | `Setup` | optional `areas` and `doorways` |

**The cost of opening a door in a grid of 276,000 cells is no cell at all.** The flip is: one number,
one tick, one gap filled or emptied in the doors' list, an event, the arrows in it shaken loose, and
from 16a the table of sound ways (18 µs for 32 doorways, 134 µs for 64). Closing its cells instead
would cost 1.7 ms for the parts of one radius, so about 7 ms for four, with 2.2 MB made in the tick
for each radius, before a single pocket is found.

### 3.2 The world with doors (`packages/sim/src/doors.ts`, new)

```ts
/** The walls of `base` and the doors of `live`, where a door that is open is a gap in the list. */
export function withDoors(
  base: IWorldQuery,
  near: Near,                               // createNear of every doorway's box
  live: readonly (Box | undefined)[],       // by doorway: its box while shut
): IWorldQuery;
```

- `createSweep`, `createRay` and `createGround` (`sweep.ts:182`, `ray.ts:38`, `ground.ts:24`) already
  pass over a missing box (`if (!box) continue`). Their first parameter becomes
  `readonly (Box | undefined)[]`. That is a change of a type only: not one instruction of the walls'
  questions changes, so the twelve catacombs cannot get slower by it. For a list with gaps the near
  grid must be given, made of all the boxes: a gap is written as `undefined`, never deleted.
- `sweep`: the walls' answer into `hit`, the doors' into a scratch hit made once. The lower fraction
  counts, and the wall on a tie. `ray`: the lower. `ground`: the higher. `lineOfSight`: the doors'
  ray is `Infinity`, and then `base.lineOfSight`: the cheap question first.
- This is, to the last bit, a world of the walls followed by the shut doors. A test holds it to
  `new FakeWorld([...walls, ...shutDoors])`. So `FakeWorld` and the game's world agree about doors by
  construction: the doors' part is the same code over both.
- `createSim` makes it only where the setup has a doorway. Without one, `sim.world` is the world that
  was given, `sim.doors` is `null`, and `hashSim` adds nothing. So the duel, the kept fights and the
  twelve run no line of this.
- `createPaths` (`sim.ts:181`) keeps getting the world as given, never the wrapped one.
- The game never asks the world that it made, only `sim.world`
  (`apps/game/src/feel/index.ts`, `render/markings/aim-line.ts:83`). A test holds that.

### 3.3 What a door is in the state

```ts
export interface Doors {
  readonly doorways: readonly RoomDoorway[];   // content, by place: a door is known by this place
  readonly shut: number[];                     // 1 or 0. Hashed.
  readonly since: number[];                    // the tick of its last change, -1000 at the start. Hashed.
  readonly known: number[][];                  // from 16b: by character, 1 where it believes it shut. Hashed.
  readonly live: (Box | undefined)[];          // for withDoors. Follows `shut`. Not hashed.
  readonly believed: (Box | undefined)[][];    // from 16b: for each brain's world. Follows `known`.
}
```

- One function in `doors.ts` changes `shut`, `since` and `live` together, and one changes `known` and
  `believed` together. Nothing else writes them.
- No record that is hashed today gets a new key: not `Mind`, `Senses`, `Fighter` or `HandState`. So
  every checkpoint of every kept fight stays as it is through 15b, 15c, 16a and 16b. That, beside
  1,611 of 2,000, is the proof that the duel did not move.
- **The handle** of a door, for one who stands at `from` with eyes `eye` above its feet: on the thin
  axis of the box (x where `size.x < size.z`), the face on the side of `from`, 1 cm (`CLEARANCE`) off
  it; the middle of the long axis; `from.y + eye`, held within the box. One function, `handleOf`,
  for the hand, the senses, the brain and the HUD.

### 3.4 Working a door (`packages/sim/src/combat/hand.ts`)

- `Work` gets `open` and `shut` (`hand.ts:18`). `seek` (`:86`) gets a third loop, over the doorways
  that have a door, with the handle as the place: nearest to the aim, as for arrows and lights. It
  asks the doors' near grid about the reach of the hand and tests each that it finds, so the HUD,
  which asks on every frame, never walks through all doorways.
- No work at a door: for a doorway without one; on the tick on which it changed (default 14); at an
  open door for a character whose `control` is `brain` (default 23).
- `costOf` (`:129`) gives `rules.combat.door`. `leavesOff` (`:177`) already drops every work that is
  no pick-up when the character wants to walk or guard anew. A dodge and a stagger end it as today.
- `beginWork` (`:152`) returns the reason of a refusal or `null`, so that `reach`
  (`actions.ts:402`) can say `blocked` as well as `nothing`.
- `placeAt` (`:190`) and `isBeaten` (`:197`) tell three lists apart: arrows, lights, doorways. Of two
  who are done with one door on one tick, the nearer to its middle has done it.
- `finish` (`:224`): the door must still want this work, and the handle must still be near and open
  to the eyes, as for a light. To shut, nothing may be in the way, or it pushes `refused` with
  `blocked`. Then the door flips, the event `opened` or `shut` is pushed, and a door that opens
  shakes its arrows loose.
- **In the way** (`doors.ts`): a living body that the door's box would leave no room, by a sweep of
  no length with the shape that `hasRoom` uses (`movement.ts:72`), against that one box; a light
  that nobody carries whose place is in the box; a thrown torch whose way, either leg, enters the box
  (`entersAt`, `ray.ts:12`).
- `finishWork` is the first thing in `stepActions` (`actions.ts:479`). So a door flips after the
  brains and the commands of the tick and before every walk, arrow, hit, light and sense of it.

### 3.5 Sound (`packages/sim/src/sound.ts`, new in 16a)

- `IWorldQuery` gets `sound?(from: Point, to: Point): number`. Only the world with doors has it.
  `soundDistance(world, from, to)` (`senses/hearing.ts:10`) keeps its form: `world.sound` where there
  is one, the straight way otherwise. Its three callers (`hears`, `thudOf` in `senses/index.ts:103`,
  and `placeSound` in `apps/game/src/feel/heard.ts`) need no change of their own.
- A point is in the first area of the list that holds it, found through a near grid of the areas.
  Both points in one area, or either in none: the straight way, bit for bit as today.
- Otherwise, with P in the area that comes first and Q in the other:
  `max(straight, min over doorways i of P's area and j of Q's of leg(P, i) + w(i) + S[i][j] + leg(Q, j))`.
  `leg` is the distance to the middle of the doorway, at the point's own height held within its box.
  `w` is `senses.door.muffles` for a shut door and 0 otherwise. `S[i][j]` is the shortest chain from
  doorway to doorway through areas that they share, each step `d(i, j) + w(j)`, by Floyd and Warshall
  in a fixed order into a `Float64Array` made once. `S[i][i]` is 0. No chain: `Infinity`, not heard.
- Only `+`, `<` and `Math.sqrt`: exact on every engine.
- `hears` asks the straight way first and the way by doorways only when the noise carries that far.
- A light asks no sound, so 240 lights cost nothing here. Only a torch that lands asks, on its tick.
  With 25 characters at most 600 pairs could ask on a tick; the straight way and `isBeyond` leave
  those that stand within earshot, and of them only pairs in two areas pay the 0.3 µs.
- `isBeyond` (`senses/far.ts:11`) stays right without a change: it leaves out a pair that is farther
  than the noise carries by the straight way, and no way by doorways is shorter.

### 3.6 What a brain knows (16b)

- `senses/doors.ts`, `noteDoors(sim, observer)`, called in `stepSenses` beside `noteLights`
  (`senses/index.ts:191`): where `known` differs from `shut`, and the observer sees the handle by
  `seesAt` (`senses/sight.ts:61`), the belief becomes the truth. One comparison for each observer and
  door on a tick on which nothing differs.
- Each brain's `view.world` is `withDoors(base, near, believed[id])`. `createSim` makes these and
  hands them to `createViews` (`brain/index.ts:47`), so the brain's door to the simulation reads
  nothing new and `DOOR_READS` stays as it is.
- `view.doors: DoorQuery | null`, an interface in `world-query.ts`, which every file of a brain may
  import:

```ts
export interface DoorQuery {
  /** The door that it believes shut and that a level, straight move meets before any wall: its
   *  place among the doorways, or -1. */
  before(body: Body, from: Point, to: Point): number;
  /** Writes where a hand works that door from the side of `from`. */
  handle(door: number, from: Point, eye: number, out: Point): void;
}
```

- `brain/doors.ts`, `openDoor`, called in `makeFor` (`brain/decide.ts:114`) once it has its
  waypoint and before it steers. Every walk to a place goes through `makeFor` (`goTo`, `walkIn`),
  and no flight or roaming does. It asks `before` for the leg to the waypoint, no further than 3 m. With a door there: aim at the handle; walk
  straight to it until `inHand` and the line to it is open in its own world; then, as `snuffLight`
  does (`decide.ts:404`), ask `interact` once and wait `lore.door` ticks by `mind.bentAt`.
- Everyone's sight `around` (2 m) is no less than the hand's reach (1.5 m), and a test holds it. So
  one who can work a door has seen it on the tick before, and never acts on a stale belief there.
- Nothing else of a brain changes. An archer's line (`brain/shots.ts`) and a flanker's side
  (`brain/roles.ts`) ask `view.world`, so neither shoots nor goes through a door that it believes
  shut; an arrow at a door that it believed open sticks there, and it sees the door. A call
  (`senses/calls.ts`) still gives the place of the caller, and is heard by the way of its sound.

## 4. The slices, one pull request each

The rules of `m4.md` hold for all: tests first; a slice that changes the rules raises `RULES_VERSION`
once, runs `make fights-update`, and puts the five lines of `make difficulty` from before and after
into the pull request; after every slice one goblin stands at 1,611 of 2,000; slices alongside share
no file but added lines in `CLAUDE.md`, `README.md`, the glossary, `contracts/src/index.ts`,
`contracts/schema-of.json` and `apps/game/src/content.ts`. No slice has a donor: neither sibling
project has a door or a sound that goes round, so **Port** is "nothing" throughout.

```
14 ── 15a ── 15b ── 15c ──┬── 16a ── 16b ──┬── 17c
                          └── 17a ── 17b ──┘
```

17b also needs 16a, for one of its tests asks a world that has `sound`. Two that ran alongside both
ran `make contracts`: the second to merge runs it again. About 18 h in all. Never touched by any of them: `spikes/`, `docker/spike.Dockerfile`, ADR 0001,
`content/atmospheres/plain.json`, `content/personalities/average-player.json`, the reference pictures
of `torch-room`, `duel` and the bare room, any threshold, any difficulty target.

### 15a. Doorways and areas in content (after 14; about 2 h; no version)

- **Files:** `contracts/schemas/{room,dungeon}.schema.json`, `contracts/src/generated/*` (by
  `make contracts`), `contracts/src/index.ts`; `content/rooms/*.json` (all eight),
  `content/rooms/doors.json` (new), `content/dungeons/catacombs.json`, `apps/game/src/content.ts`;
  `packages/dungeon-gen/src/{emit,generate,plan}.ts`, `packages/dungeon-gen/test/{fixtures,generate.test}.ts`;
  `tests/{dungeons,templates}.test.ts`, the module of room rules that slice 14 made, and
  `apps/game/test/content-invariants.test.ts`; `docs/adr/0010-the-generator.md`, `docs/glossary.md`,
  `docs/milestones/m4.md`, `CLAUDE.md`, `README.md`.
- **Do:**
  - The room's schema gets two required keys, so the eight rooms and the fixtures get `[]` for both.
    `areas`: at most 64 of `RoomArea { centre, size }`, in metres, bounded as a box is. `doorways`:
    at most 64 of `RoomDoorway { centre, size, between, door }`. `between` is two places among the
    areas; `door` is `none`, `open` or `shut`. The description says what section 3.3 says of the box.
  - The schema of a kind of dungeon gets `doors: { into }`, a list of parts without repeats.
    `catacombs.json` gets `"doors": { "into": [] }`. Slice 17c fills it.
  - `emit` (`packages/dungeon-gen/src/emit.ts:26`) gives an area for each placed template, in the
    order of the plan: its footprint, from the lowest bottom of its boxes to `(rise + 1) × storey`
    above its floor. And a doorway for each join, in the order of the joins: the one box of the plug
    of whichever socket faces −x or −z, moved with its template; `between` is the two `placed`;
    `door` is `shut` where the part of either template is in `doors.into`, and `none` otherwise.
  - `GENERATOR_VERSION` becomes 2 (`generate.ts:19`), for the same seed now gives another room. The
    plans of the seeds stay as they are: no chance is drawn. Record the digests again
    (`packages/dungeon-gen/test/generate.test.ts:835`, `tests/dungeons.test.ts:178`).
  - `content/rooms/doors.json`, atmosphere `catacomb`, with the measures of the plain templates
    (walls 0.3 m thick; 3.3 m high about y 1.35 towards −x and −z; 1.3 m high about y 0.35 towards
    +x and +z; the floor 0.3 m thick about y −0.15):

    | What | Centre (x, y, z) | Size (x, y, z) |
    |---|---|---|
    | Floor | (0, −0.15, 0) | (16.1, 0.3, 12.1) |
    | Wall between the two rooms, three lengths | (0.1, 1.35, −5.025), (0.1, 1.35, 0.5), (0.1, 1.35, 5.525) | (0.3, 3.3, 2.05), (0.3, 3.3, 5), (0.3, 3.3, 1.05) |
    | Wall towards −x | (−7.9, 1.35, 0) | (0.3, 3.3, 12.1) |
    | Wall towards −z | (0, 1.35, −5.9) | (16.1, 3.3, 0.3) |
    | Low wall towards +x | (7.9, 0.35, 0) | (0.3, 1.3, 12.1) |
    | Low wall towards +z | (0, 0.35, 5.9) | (16.1, 1.3, 0.3) |
    | Area 0, the near room | (4.125, 1.5, 0) | (8, 5, 12.25) |
    | Area 1, the far room | (−4, 1.5, 0) | (8.25, 5, 12.25) |
    | Doorway 0, `door: shut`, between 0 and 1 | (0.1, 1.35, −3) | (0.3, 3.3, 2.1) |
    | Doorway 1, `door: none`, between 0 and 1 | (0.1, 1.35, 4) | (0.3, 3.3, 2.1) |

    Spawns: the Warrior, the player's, at (1.4, 0, −3) facing 180, so that the door is in his hand
    at once, with a lit torch in his hand as in the catacomb; a goblin skirmisher at (−4, 0, −1)
    facing 0. Lights beside the torch: one lit `brazier` at (−4, 1.15, −3) with the piece `brazier`
    under it, in line with the door, so that light falls through when it opens. The line from the
    goblin to the Warrior passes through doorway 0 and nothing else: they see each other when the
    door is open and not when it is shut. Until 15b nothing is shut, so the goblin comes at once.
    The two areas meet at x = 0.125, inside the wall, and their numbers are exact in binary, so
    that they neither overlap nor leave a slit.
- **Port:** nothing.
- **Tests:** `every doorway joins two areas of its room`; `a doorway is thicker one way than the
  other`; `a doorway's box overlaps the walls beside it and the floor by 5 cm or more` (asked with
  every doorway filled, by the rule that holds the boxes); `no two areas of a room overlap`;
  `every area is reached from every other through doorways`; `nobody starts in a doorway, and no
  light and no mark stands in one` (0.6 m clear of the box: the brute's radius and a little);
  `a room without doorways has no areas`; `every door can be worked from both sides by every
  body` (for the largest and the smallest body: a free place within the hand's reach of each
  handle, and an open line from its eyes to the handle, asked of a `FakeWorld` of the room). For
  the generator: `gives an area for each template, in
  the order of the plan`; `gives a doorway for each join: the plug of its −x or −z socket, between
  its two templates`; `puts a door, shut, into the parts that the kind names, and none elsewhere`
  (with a kind of the fixtures that names some); `draws no chance for its doors`; `version 2 of the
  generator`. Over the seeds: `have a doorway for every join and an area for every template`, and
  the rules above asked of the seeds 0 to 999. For the templates: `the plug of every socket towards
  −x or −z is one box and no piece`.
- **Verify:** `make contracts` leaves nothing to commit afterwards; `make check`. The plans of
  seeds 1, 2 and 3 in `generate.test.ts` are unchanged; only the digests of the rooms are new.
  `?room=doors` draws two rooms with two gaps in the wall, and both gaps can be walked through.
- **Not here:** nothing in `packages/sim`. No template changes.
- **As built (2026-12-26):**
  - As planned, with what follows. `GENERATOR_VERSION` is 2 and `RULES_VERSION` did not move. Over the
    seeds 0 to 999 the plans, boxes, pieces, lights and spawns are what they were, to the last number.
  - **The brazier of the room `doors` burns at 1.3 m, not 1.15 m.** On the piece `brazier`, whose
    top is at 1.1 m, the game refuses a brazier below 1.3 m. The braziers of the catacomb stand on
    a `fire-basket`.
  - **The rules of doorways are in `apps/game/test/room-rules.ts`,** for slice 14 was not built: a
    table `DOORWAY_RULES` of rules by name, each a function of a room and its marks that names what
    breaks it. The content test asks them of every room, `tests/dungeons.test.ts` of the seeds 0 to
    999. The content test's own helpers for boxes moved there. Slice 14 adds its rules in the same
    form, and takes the schema and what floats from the content test.
  - **Three rules say more than their names.** A doorway reaches into both of its areas, and they
    lie on either side of it. "Beside it" is a wall at each end of the doorway that is at least as
    high. Over the seeds every doorway is asked for hands as if it had a door, for which ones have
    one is the kind's choice.
  - The rule of the hands works out the handle itself, by section 3.3. When `handleOf` is there, it
    asks that.
  - An area reaches down to the lowest bottom of the template's own boxes, and to its floor at the
    least.
  - `emit` takes the first box of a plug. That there is only one, and no piece, is held by
    `tests/templates.test.ts` alone: the package's own test templates have plugs of several.
  - The glossary had an "Area" already (of a skill), so the new one is "Area (of a room)".
  - The invalid fixtures of the contracts got a broken area, doorway and `doors` in place of `[]`.
  - Two tests more, for what 16a and 16b build on: the goblin and the Warrior of `doors` see each
    other through doorway 0 and by no other way, and the widest body gets through either gap.
  - **For 17c:** with `["side", "exit"]` the seeds 0 to 999 have 3 to 8 doors, median 4, not 3 to 5:
    201 have 3, 365 have 4, 299 have 5 and 135 have 6 or more. Side rooms and the exit can have more
    than one doorway. Doorways: 14 to 29, median 20.

### 15b. A world with doors (after 15a; about 2.5 h; no version)

No version: no setup that could be written before has a doorway, and a setup without one runs as it
did. `make fights-update` must have nothing to do.

- **Files:** `packages/sim/src/doors.ts` (new), `packages/sim/src/{sweep,ray,ground,sim,hash,replay,index}.ts`,
  `packages/sim/test/{doors.test,hash.test,replay.test}.ts`; `apps/game/src/duel.ts`,
  `apps/game/test/{duel.test,jolt-world.test,tiles,twelve-catacombs.cost}.ts`;
  `tests/architecture.test.ts`; `docs/adr/0011-doors.md` (new), a line each in ADR 0004 and 0008
  that points to it, `docs/design/simulation.md`, `docs/glossary.md`, `CLAUDE.md`.
- **Do:** sections 3.1 to 3.3, without `known` and `believed`.
  - `SimOptions` and `Setup` (`replay.ts:18`) get optional `areas` and `doorways`; `simOf`
    (`replay.ts:66`) hands them on. `RECORDING_FORMAT` stays 1.
  - `createSim` (`sim.ts:174`): with a doorway, `sim.doors` and `sim.world = withDoors(…)`; without,
    as today. A door that content says is `shut` is shut at tick 0. Brains get the same world as
    the simulation for now, so to them a shut door is a wall.
  - `hashSim` (`hash.ts:87`) adds `[shut, since]` after its list, only where `sim.doors` is there.
  - `doorOf(sim, door, out)` for the picture: `{ shut, since }`, and `null` for a doorway without a
    door. Exported from `packages/sim/src/index.ts`.
  - `setupOf` (`apps/game/src/duel.ts:75`) adds the room's `areas` and `doorways` where it has a
    doorway, and neither key where it has none, so that the kept setups keep their form.
  - `tiled` (`apps/game/test/tiles.ts:20`) moves areas and doorways with each copy and counts
    `between` on by the areas of the copies before it.
  - The cost check gets a second line, held to the same 1,000 µs: twelve copies of the room `doors`
    with a second goblin in each, 25 characters and 12 shut doors.
  - ADR 0011 records defaults 16, 17, 20 and 26 with the table of section 1, and says what a lock
    will need: a locked door has to close cells or be asked in the search.
- **Port:** nothing.
- **Tests:** `the world with doors answers as a world of the walls and the shut doors would` (random
  walls, doors, moves, lines and discs; compare first and call `expect` on a difference);
  `an open door changes no answer`; `a sweep that nothing stops leaves the hit as it was`; `of a
  wall and a door that stop a move alike, the wall counts`; `a run without doorways has the world
  that it was given`; `a run without doorways hashes as it did`; `the hash tells a shut door from an
  open one`; `a door that is shut at the start stops a walk, an arrow, a line of sight and the light
  of a torch, and one that is open stops none of them`; `a route leads through a door that is
  shut`; `two simulations on one world do not share their doors`; `a fight with doors replays to
  the same hashes from its recording`; `a recording without doorways still reads`. In the game:
  `the setup of a room with doorways carries them, and that of a room without has neither key`;
  `Jolt's world and the plain one say the same of lines past a shut door and through an open one`
  (beside `apps/game/test/jolt-world.test.ts:168`); `a tiled room keeps each doorway between the
  areas of its own copy`; `twelve door rooms cost less than 1,000 µs a tick`. Architecture: `only
  createSim makes a world with doors`, and `the game asks no world but the simulation's`. Break
  `withDoors` once (let the door win a tie) and see the first test fail.
- **Verify:** `make check`, with the two lines of `check:cost` in the pull request: the twelve
  catacombs within the noise of their line before. `make fights-update` changes no file.
  `make difficulty`: one goblin 1,611 of 2,000. In `?room=doors` the Warrior cannot pass the first
  gap, and his torch does not light the floor behind it (`__mastema.lightLevelAt`).
- **Not here:** nobody can open a door yet. Nothing is drawn.
- **As built (2026-12-26):**
  - As planned, with what follows. `RULES_VERSION` did not move and `make fights-update` had nothing to do.
  - **"To the last bit" has one exception.** A body that starts inside a wall and a door at once gets the way out of the wall, though the door may be deeper: `base` does not say how deep it is in a wall. No run can hold such a body, for none is ever inside a shut door or a wall.
  - **"The wall on a tie" needed one rule more.** A body that starts inside a door and no wall, and touches a wall that it pushes against, gets fraction 0 from both. The door's way out counts then, as in a world of both. `withDoors` asks a sweep of no length of each to tell.
  - `createSweep`, `createRay` and `createGround` have two signatures each: a list without gaps may leave the near grid out, a list with gaps may not.
  - `flipDoor(doors, door, tick)` is the one function that changes a door. It refuses a doorway without one. `createDoors` copies the doorways.
  - `doorOf(sim, door, out)` gives `shut` as a boolean.
  - `a run without doorways hashes as it did` pins the hash of a run without characters or lights to what it was before this slice, so that it need not move when a character's record does.
  - The second goblin of each door room of the cost check starts on the Warrior's side, at (4.5, 0, 2), where it sees him and fights.
  - **Cost:** the twelve catacombs 223 µs a tick before and 198 to 204 µs after, twelve door rooms 137 to 146 µs. Doors alone, hung overhead in the twelve catacombs: 204 to 208 µs with none, 217 to 218 with 4, 211 to 212 with 32 ([ADR 0011](../adr/0011-doors.md#measurements)).

### 15c. Working a door (after 15b; about 3 h; the next version)

- **Files:** `contracts/schemas/{combat-rules,feel}.schema.json`, generated types,
  `content/combat/rules.json`, `content/feel/standard.json`;
  `packages/sim/src/{doors,events,index}.ts`, `packages/sim/src/combat/{hand,actions}.ts`,
  `packages/sim/src/projectiles/index.ts`, `packages/sim/src/hash.ts` (the version);
  `packages/sim/test/combat/{doors.test,order.test}.ts`, `packages/sim/test/projectiles/*`;
  `tests/doors.test.ts` (new, with the real content); `apps/game/src/feel/index.ts`,
  `apps/game/src/hud/state.ts`, `apps/game/test/{hud,feel}.test.ts`; `e2e/fights/*` and
  `apps/game/test/kept/*` (by `make fights-update`); `docs/design/{simulation,combat}.md`,
  `docs/glossary.md`, `CLAUDE.md`, `README.md` (what `F` does).
- **Do:** section 3.4.
  - `combat.door: { seconds: 0.5, noise: 6 }`, each with its unit and bounds in the schema.
  - `Refusal` gets `blocked` (`combat/actions.ts:36`). The events `opened` and `shut`:
    `{ kind, character, door, at }` (`events.ts`).
  - `shakeLoose(sim, box)` in `projectiles/index.ts`: every arrow that is `stuck` within 4 cm of the
    box comes down by the folder's own `fall` (`:197`) and lies. No chance is drawn. Only
    `projectiles/` changes an arrow.
  - `workOf(sim, character)`: what its hand is at, for the picture's clip. Exported.
  - The feel table (`apps/game/src/feel/index.ts:65`) gets `opened: () => null` and
    `shut: () => null`, and `content/feel/standard.json` a row of zeros for each, or neither
    compiles. Slice 17b gives them their sounds.
  - `promptFor` (`apps/game/src/hud/state.ts:134`): `Open the door`, `Shut the door`. A `refused`
    with `blocked` writes `Something is in the way` (beside `NOTICES`, `:117`, read at `:249`).
    `readHand` (`:317`) needs no change, for `promptFor` asks no source for a door. Its comment
    then says that `thing` is a place among the doorways.
  - Raise `RULES_VERSION`, then `make fights-update`.
- **Port:** nothing.
- **Tests:** `a hand opens a shut door and shuts an open one, after the seconds of the rules`;
  `a door opens before anyone moves on that tick`; `the work is heard as far as the rules say while
  it lasts`; `walking off, a raised guard, a dodge and a stagger leave the door as it was`;
  `a door does not shut on one who stands in it` (asked at the begin, and again for one who steps in
  meanwhile); `nor on a torch that lies in it or flies through it`; `the refusal says blocked`;
  `no living body is inside a shut door on any tick` (random walks, dodges and works; compare
  first); `the dead and an arrow on the floor do not hold a door`; `an arrow stuck in a door lies at
  its foot once it opens, and no chance is drawn`; `an arrow in the air inside a door that shuts
  sticks there`; `a torch thrown at a door that opens meanwhile lands where the throw said`;
  `of two whose hands are done with one door on one tick, the nearer has done it`, with the list
  both ways round, in `order.test.ts`; `nothing is begun at a door on the tick on which it
  changed`; `a hand that a brain commands finds no work at an open door`; `a hand takes what is
  nearest to its aim, door or arrow or light`. With the real content: `a shut door stops the
  Warrior's blow, a goblin's arrow, a dodge and a leap as a wall does`. In the game: the two lines of
  `promptFor`, and `a press that is blocked says that something is in the way`. Break `inTheWay`
  once (leave out the living) and see `no living body is inside a shut door` fail.
- **Verify:** `make check`. After `make fights-update`, `git diff e2e/fights apps/game/test/kept`
  shows `rulesVersion` and the new `door` of the rules, and not one line under `checkpoints`,
  `commands` or `ticks`. `make difficulty` before and after: the same five lines. In `?room=doors`:
  `F` before the first gap opens the wall that is not drawn yet, the brazier's light falls through,
  `F` again shuts it, and it does not shut while the Warrior stands in the gap.
- **Known until 16b:** a goblin whose way leads through a shut door walks against it.
- **As built (2026-12-26):**
  - As planned, with what follows. `RULES_VERSION` went from 16 to 18 (17 is slice 11's). After `make fights-update` the kept fights differ in `rulesVersion` and the new `door` of the rules, and the twelve catacombs in `rulesVersion` and the digest of their setup.
  - **Section 6 was wrong about one who stands on a door.** A fall begins only where a move takes a body over an edge, so one who stood still on a door that opened hung in the air, and could walk on it. `fallThrough` (`combat/fall.ts`) now lets down everyone whose floor has gone as a door opens, the dead too. One who was falling onto the door falls on from the height that he fell from.
  - **No living body is inside a shut door,** for only two things can put one there, a move and a shut. A move asks `sim.world`, which has the door. A shut asks `inTheWay` when the hand begins and again when it is done, of each living body by itself, so two that overlap after a fall hold it each on its own. It is the sweep of no length of `hasRoom`, so one who hangs on a rim counts by his disc. One who falls is asked as a column from `fall.onto` to the top of his head, so where he will land counts too. A fall that begins later finds the door with `landingAt` and lands on it. `tests/doors.test.ts` plays 600 random scenes of the room `doors`, and compares on every tick by plain arithmetic of its own.
  - **A torch of one who died in the air holds the door** until he has landed, or it would come down inside.
  - **All doors of a tick are judged before anything is changed and changed after all the rest,** so that neither a hand that reaches through a door that shuts nor a second door depends on who is listed first. The shaking loose and the falling come after all flips: one who falls lets go of what his hand was at.
  - **`shakeLoose` takes every arrow at rest, not only the stuck ones,** so that one that lies on the top of a door does not stay in the air.
  - **A torch that lies on the top of a door comes down as it opens** (`letDownTorches`, `carried.ts`), and one that is thrown at the top of a door which has opened by the time it gets there comes down at the end of its way. Both count as a landing, so they are heard. This slice had left them in the air, taking it that nobody could get one there. A review showed that in dungeons a throw from higher ground does.
  - `handOf` finds doors through a near grid of the doors' own (`Doors.near`), and `inTheWay` sweeps each door's box alone (`Doors.alone`), both made once. `movement.ts` exports `sweptShape`.
  - The hand's work is refused with `blocked`, and `beginWork` gives the reason.
  - **Mended after a review, with the version of 16b:** the hands act in the order of the list, so a press to shut counted a torch thrown or let go on that tick only where its bearer was listed first. A press could also find that torch and pick it up in place of the door. A torch that another lets go of is now not there for a hand until the next tick (`leftBy`, `carried.ts`), and the press to shut leaves it out until the hand is done. A press that comes due on the tick on which the door changes is spent without a word, where it was told "Nothing here". To keep it waiting would shut the door on the next tick.
  - **Cost:** with four other agents on the machine the readings of one tree ran from 241 to 755 µs a tick in the twelve catacombs and from 189 to 467 µs in the twelve door rooms. The quietest gave 241 and 189 µs. Measure the door rooms again on a quiet machine before 16a holds them to 20 µs above this line.
  - **Difficulty:** the five lines as before: one goblin 1,611, two goblins 110, three 0, the orc warrior 992 and the brute 1,353 of 2,000.

### 16a. Sound along passages (after 15c, alongside 17a; about 2 h; the next version)

- **Files:** `contracts/schemas/senses-rules.schema.json`, generated types,
  `content/senses/rules.json`; `packages/sim/src/sound.ts` (new),
  `packages/sim/src/{doors,world-query,sim,hash}.ts`, `packages/sim/src/senses/hearing.ts`;
  `packages/sim/test/sound.test.ts` (new), `packages/sim/test/senses/{hearing,far,calls}.test.ts`;
  `tests/doors.test.ts`; `apps/game/test/heard-doors.test.ts` (new, a test only: no source of the
  game changes, and 17b has `feel.test.ts` to itself); `e2e/fights/*`, `apps/game/test/kept/*`; `docs/design/senses.md`, ADR 0011 (the numbers
  as measured), `docs/glossary.md`, `CLAUDE.md`.
- **Do:** section 3.5.
  - `senses.door: { muffles: 10 }`, in metres, with bounds.
  - `createSound(areas, doorways, muffles)` gives the way between two points and works its table
    out again for a list of shut doors. All its arrays are made there, once. The function of
    `doors.ts` that flips a door calls it.
  - The world of the simulation gets `sound` from it. A brain's world needs none.
  - `hears` (`senses/hearing.ts:22`) asks the straight way first. In a world without `sound` it
    does what it did, to the last instruction.
  - A call is heard through `hears`, so it is muffled with no line of its own
    (`senses/calls.ts:46`).
  - Raise `RULES_VERSION`, then `make fights-update`.
- **Port:** nothing.
- **Tests:** `in one area a sound goes the straight way, to the last bit`; `a place without
  doorways is one room to the ear`; `from one area to the next a sound goes through the doorway`;
  `a sound never goes a shorter way than the straight one` (random areas, doorways and points);
  `a sound is as long one way as the other, to the last bit`; `a shut door adds what the rules say,
  each one on the way, and an open one nothing`; `with the door shut a sound goes round by the open
  doorway when that is shorter`; `with no doorway between, nothing is heard`; `a point outside
  every area is heard the straight way`; `on a border the area that comes first counts`; `the table
  after a door has changed is the table built anew`. In the senses: `one who is beyond by the
  straight way hears nothing along any passage` (so `isBeyond` is right as it stands); `a goblin
  hears a walker through an open doorway and not through a shut door`; `a call through a shut door
  carries less by the muffle`; `a torch that lands is heard along the passages`. With the real
  content: `in the room doors the goblin hears the Warrior walk where he starts with the door open
  and not with it shut, and hears him run with it shut` (the way is 5.9 m through the open door and
  13.6 m round by the other doorway, against 7.8 m of reach for a walk and 15.6 m for a run: the
  test gives the numbers, so that a change of the room shows). In the game: `the player hears a
  sound through a doorway as far and as loud as its way says`. Break the `max` with the straight way once and see
  `never a shorter way` fail.
- **Verify:** `make check`, with both lines of `check:cost`: the twelve catacombs within the noise,
  the door rooms no more than 20 µs above their line of 15c. After `make fights-update` the diff
  shows the version and `door.muffles` only. `make difficulty`: the same five lines. In
  `?room=doors` with the overlay (Backquote): walk about before the shut door and the goblin does
  not stir; run, and it hears you round by the other doorway and makes for the door.
- **Not here:** no file of `apps/game/src`. No brain learns of a door.
- **As built (2026-12-26):**
  - Built beside 15c, not after it, on 15b. So `RULES_VERSION` went from 16 to 19: 17 and 18 are those of two other slices. A test flips a door through `flipDoor`.
  - **The real content test is `tests/sound-doors.test.ts`,** not `tests/doors.test.ts`, which 15c makes. It opens the door in a copy of the room, for no hand could open one when it was written.
  - `createSound(areas, doorways, muffles)` gives `way` and `work(shut)`. It is part of `Doors`: `createDoors` takes the areas and the muffle too, and `flipDoor` asks `work`. A run with doorways and no rules has no one to hear, and a muffle of 0. `withDoors` takes the sound as a fourth argument, so that a brain's world (16b) can leave it out.
  - **Height** (section 3.5): the straight way counts it. A leg ends at the point's own height held within the doorway's box, and a step between two doorways is straight from the middle of one to that of the other. A point is in an area only within its height, so one above or below every area is heard the straight way. A point above the top of a doorway makes a way whose pieces do not join, so the `max` with the straight way is what holds `isBeyond` there; `hears` asks the straight way first besides.
  - The far test `one who is beyond …` asks `hears`, which asks the straight way first: it fails only when both that and the `max` are gone.
  - The chains need a test of three doorways in a row: with two, the steps alone give every way.
  - **In `?room=doors`,** headless, with commands through the debug hook: walking up and down before the shut door for 270 ticks the goblin heard nothing and did not move. Running it heard him, grew suspicious and went to the door, where it stands until 16b.
  - **The overlay's noise rings are still circles** of the straight reach, so they show more than is heard through a door.
  - **Proofs:** after `make fights-update` the six kept fights differ in `rulesVersion` and `door.muffles` only, and the kept dungeon in the version and the fingerprint of its setup. `make difficulty`: one goblin 1,611 of 2,000, the others 110, 0, 992 and 1,353.
  - **Cost:** see [ADR 0011](../adr/0011-doors.md#measurements).

### 16b. Enemies and doors (after 16a, alongside 17a and 17b; about 3 h; the next version)

- **Files:** `packages/sim/src/{doors,sim,world-query,hash}.ts`,
  `packages/sim/src/senses/{doors.ts (new),index.ts}`,
  `packages/sim/src/brain/{doors.ts (new),decide.ts,view.ts,index.ts}`;
  `packages/sim/test/senses/doors.test.ts`, `packages/sim/test/brain/doors.test.ts` (both new);
  `tests/{architecture,doors}.test.ts`; `content/fights/doors.json` (new),
  `apps/game/src/content.ts`, `apps/game/test/difficulty/record.measure.ts`,
  `e2e/fights/doors.json` (new, recorded) and the others for the version;
  `docs/design/{ai,senses}.md`, `docs/glossary.md`, `CLAUDE.md`.
- **Do:** section 3.6 and defaults 19 to 25.
  - `known` and `believed` in `Doors`; `hashSim` takes `known` with the rest, where there are doors.
  - `noteDoors` for the living only. It asks `seesAt` with the place `eye` under the handle and
    the height `eye`, so that the distance is the one over the floor.
  - `lore.door`, in ticks, in `loreOf` (`brain/view.ts:318`). `view.own` gets the height of its
    eyes if it has not got it.
  - `openDoor` in `brain/doors.ts`. It walks straight to the handle and does not `steer`, which
    would take the door for a wall to go round.
  - `BRAIN_SUMS` in `tests/architecture.test.ts:218` gets
    `'src/brain/doors.ts': { 'src/combat/reach': ['inHand'] }`. `DOOR_READS` (`:253`) does not change.
  - One that flees (`runAway`, `decide.ts:418`) and one that roams go by `steer` and `clearance`
    alone, so to them a door that they believe shut is a wall, with no line of code.
  - The fight `doors`, in the room `doors`: the Warrior at (5, 0, −3) facing 180; a goblin
    skirmisher at (2, 0, −2) facing 0, in his room and his sight; a second at (−2, 0, −3) facing
    0, behind the shut door. The fight is loud enough to carry through the door (20 × 1.3 = 26 m
    against some 17 m of way with the muffle), so the second hears it, goes for the place, opens
    the door and joins.
  - `record.measure.ts` keeps one such fight with the bot as `e2e/fights/doors.json`, chosen as
    the others are (`:109`): one in which the door is opened by the second goblin and that ends.
  - Raise `RULES_VERSION`, then `make fights-update`.
- **Port:** nothing.
- **Tests:** `everyone believes each door as it stood at the start`; `a belief changes only when its
  holder sees the door: near, or in its cone with light and a clear line`; `to hear a door tells
  nothing of it`; `the dead learn nothing`; `only senses/doors.ts asks for a belief to change`
  (architecture). For the brain: `a brain's world has the doors as it believes them`; `it goes to
  the handle of the door on its way, opens it and walks on`; `it asks once and waits for the door`;
  `it walks up to a door that it believed open, sees it and opens it`; `it goes to a door that it
  believed shut, sees it open and walks through`; `of several who come, each in reach lays a hand on
  the door, and all walk on when it is open`; `one that flees opens no door`; `one that roams opens
  no door`; `one that searches, heeds a call or goes back to its post opens the doors on its way and
  leaves them open`; `no door is ever shut by a brain` (random fights in two rooms with a door,
  both ways round; compare first); `in a place without doors a brain gives the commands that it
  gave`. With the real content: `everyone sees a door that its hand gets at` (`around` no less than
  the hand's reach, for every character); `in the fight doors the goblin behind the door hears the
  fight, opens the door and joins it`; the pin of the bot's file passes untouched. Break `noteDoors`
  once (let it copy the truth unseen) and see `a belief changes only when its holder sees the door`
  fail.
- **Verify:** `make check` with both lines of `check:cost`. After `make fights-update` the diff of
  the five older fights and of the kept dungeon shows the version only, and `doors.json` is new.
  `make difficulty`: the same five lines. `make e2e ARGS=e2e/replay.spec.ts`: the browser replays
  `doors.json` to the same hashes, which holds Jolt to the plain world with a door in it. In
  Chrome, `?fight=doors`: fight the first goblin by the door, and the second comes through it.
  `?room=doors`: open the door, let the goblin see you, go back and shut it: it opens it and comes.
  Hide: it searches, goes home and leaves the door open. The overlay gives its reasons.
- **Not here:** no new key in a personality; `average-player.json` is not touched. No option and
  no weight for a door.
- **As built (2026-12-26):**
  - As planned, with what follows. `RULES_VERSION` went from 19 to 20. Slice 11 had made `makeFor` into `walkBy`, and `openDoor` is called there. `view.own.eyes` was the height of the eyes already. `createViews` is handed, for each character, its `Surroundings`: its world and its `DoorQuery`. All brain worlds share one near grid.
  - **A place on this side of a door leads through none.** `before` gives no door when the end of the leg is clear of the door's near face. Without that, the body of an orc brute that walks for a Warrior with his back to the door reaches into the door, and the brute would open it behind him. Of a door and a wall that are met at once, the wall counts.
  - **At a waypoint it is otherwise** (mended after the review). A way is made with every door open, so it can bend just short of one, where a shut door leaves the body no room. The brain then opens that door. Before, an orc warrior on its way home in the dungeon of seed 29 trembled before one for ever.
  - **Two looks had to give way in `decide.ts`.** Who searches or goes home looked at its place after `goTo`, over the look at the handle. A broad body at a door's face is more than 0.5 m from the handle, so it has to face it: it would have stood there for good. A test holds it with the body of the orc brute.
  - `Deeds` of the measure count `opened`, so that the recorder can choose. `e2e/fights/doors.json` is the bot with seed 15, 572 ticks. The other kept fights and the twelve catacombs differ in `rulesVersion` only.
  - **Played headless** in the room `doors`, six seeds each, one and two of each kind, the Warrior on the other side of the shut door:
    - Standing or walking, he is never noticed. Running, the goblins notice him and the orcs do not: with a hearing of 0.8 a run reaches 9.6 m, less than the muffle. A fight they all hear.
    - From noticing to the door open: 2.4 s a goblin, 2.6 s the orc warrior, 2.9 s the brute, of which 1 s is `investigateAfter`.
    - No enemy stood against the door, or waited within 1.5 m of it, for more than 2 s without working it.
    - **He can hold one off** by shutting the door again as soon as his hand will, from close by: no single enemy got through in 90 s. From 1.3 m nearly all do.
    - Shut in its face again and again, it opens it again every time.
    - Of two, both are through 0.6 to 0.8 s after it opens. Two brutes do not fit abreast and take 4.7 to 6.1 s.
    - One that flees opens none. It goes along the wall, to the open doorway or until it rallies.
    - No archer began a shot at a door that had been shut for half a second. Arrows stick in a door that shuts while the bow is drawn or while they fly.
  - **Cost:** with the machine at a load of 14, the twelve catacombs gave 328 µs a tick and the twelve door rooms 175 µs.

### 17a. Doors in the picture (after 15c, alongside 16a and 16b; about 3 h; no version)

The leaf itself (the first three files) needs nothing of the rules and can be made at any time.

- **Files:** `tools/assets/pieces/doors.mjs` (new), `tools/assets/pieces/index.mjs`,
  `assets/pieces/` (by `make assets`, in Git LFS), `content/pieces/door-leaf.json` (new),
  `apps/game/src/content.ts`; `contracts/schemas/feel.schema.json`, generated types,
  `content/feel/standard.json`; `apps/game/src/scene/{doors.ts (new),room.ts,pieces.ts}`,
  `apps/game/src/boot.ts`, `apps/game/src/render/characters/clips.ts` and what gives it the pose,
  `apps/game/src/debug-hook.ts`, `apps/game/src/debug/shots.ts`;
  `apps/game/test/{doors-scene.test.ts (new),clips.test.ts,wall-fade.test.ts,shadow-proxies.test.ts,content-invariants.test.ts,debug-hook.test.ts}`;
  `e2e/doors.spec.ts` (new); `docs/adr/0007-the-picture-budget.md`, `docs/design/{look,light}.md`,
  `docs/glossary.md`, `CLAUDE.md`, `README.md`.
- **Do:** defaults 32 to 36, 39 and 40.
  - **The leaf.** `tools/assets/pieces/doors.mjs` exports `DOORS`, one piece `door-leaf`, built as
    the furniture is (`{ id, build(mesh) }`, joined to `PIECES` in `index.mjs`): upright planks of
    `wood`, three bands and a ring of `iron`, 1.05 m long, 3.3 m high, 0.12 m thick. No texture
    and no download. `content/pieces/door-leaf.json` has that one box and `fades: true`, so
    `tests/pieces-fit.test.ts` holds the model to it. No room and no template names it among its
    `pieces`: there it would be solid for ever.
  - **`scene/doors.ts`.** For each doorway with a door: two leaves, each half the length of the box
    and as high, in the middle of its thickness, scaled from the model's measures (so 1 to 1 in a
    dungeon). Drawn through what draws a piece (`addPiece`, `scene/pieces.ts:55`, which then also
    gives back its entity) with `castShadows: false`, as every model of a room.
  - **Shut and open.** Shut, the leaves meet in the middle. Open, each is drawn back by its own
    length into the wall beside it, and is not drawn at all once it rests there.
    `followDoors(part)` runs in the draw of `boot.ts`, beside the room's `followLights`: it reads
    `doorOf(duel.sim, door, out)` each time, takes the share from `since` and `feel.door.slide`
    (0.25 s, read where it is used), and writes a place only when the share has changed. It
    allocates nothing. A restart needs no code: the new simulation's doors have stood since −1000.
  - **Shadow.** One proxy for each door, from its box by `proxyGeometry`
    (`scene/shadow-proxies.ts:46`), on the layer of the room's proxies, there exactly while
    `doorOf` says shut. It follows the truth at once, as the light level does, while the leaves
    still slide.
  - **Fade.** One `Fadeable` (`render/wall-fade.ts:13`) for each door, of its box and its two
    leaves, added to the `walls` that `buildRoom` gives. An open door has nothing drawn to fade.
  - **The figure.** For the works `open` and `shut` (`workOf`) `clips.ts:116` shows the look's clip
    `interact`, which every look has and nothing uses; for a pick-up `pickUp`, as today.
  - **The hook.** `__mastema.doors()` gives `{ shut, share }` for each door, for the browser tests.
  - **Shots.** `doors-shut`: the room `doors`, seed 1, no script, tick 30, `hud: true`, so that
    the line of `F` shows. `doors-open`: the same with `interact` at tick 0, held at tick 60, when
    the leaves rest. Places for both: `the floor beside him` at (1.4, 0, −1.8) and `the doorway` at
    (0.3, 1.5, −3.5).
  - **ADR 0007** gets a row: two draws for a door on the screen, one more box for each light that
    casts on a shut door, nothing for an open one. It is a thing of the room, so it has no switch.
- **Port:** nothing.
- **Tests:** `a door's leaves fill its doorway when it is shut`; `an open door's leaves lie within
  the walls beside it and are not drawn`; `the leaves slide for the seconds of the feel, from the
  tick on which the door changed`; `a door that has stood since the start is at rest`; `a door
  along z is drawn as one along x, turned`; `a shut door has a shadow box and an open one none`;
  `a shut door fades when it hides him, as a wall does`; `a hand at a door shows the clip Interact,
  and one that picks up the clip PickUp`; `no room and no template places a door leaf`; `the hook
  tells of each door`. Browser, `e2e/doors.spec.ts`, by numbers through the hook and with
  `off=soft`: `a shut door casts and an open one does not` (`castingBoxes`); `the picture before
  the door follows the light level, shut and open`, at (2.5, 0, −3), where the brazier's light
  falls through (`calibration=1`, as `e2e/light-kinds.spec.ts` does), and `the light level there is
  higher once the door is open`; `F is offered at the door, and the door opens` (`hud=1`, the text
  of the HUD, then `doors()`); `the leaves are half drawn back half way through the slide`. No
  reference picture.
- **Verify:** `make assets`, then `git status` shows the leaf and nothing else changed under
  `assets/`, and `du -sh assets` stays at 15 MB. Restart `make dev`. `make check`;
  `make e2e ARGS=e2e/doors.spec.ts`; `make gallery`, and look at `reports/gallery/doors-shut.png`
  and `doors-open.png`. In Chrome, `?room=doors`: the door reads as a door in the torch's light;
  it opens and shuts; the brazier's light and the door's shadow come and go with it; walk round
  behind the wall and it fades with the wall. The same with `off=soft`.
- **Not here:** no sound. Nothing in `packages/`. Not the atmosphere `plain`.
- **As built (2026-12-26):**
  - As planned, with what follows. Nothing in `packages/` changed, `RULES_VERSION` did not move,
    `make fights-update` changed no file, and the reference pictures are what they were.
  - **The line of `F` does not show in a shot.** A paused game leaves it empty, so that text does not
    end up in kept pictures, and a shot is paused. The shots have `hud: true` and show the bars alone.
    `e2e/doors.spec.ts` asks for the line in a game that runs.
  - **The proxy of a door has a core,** 1 cm to either side of its middle. A proxy of the bare box
    casts by its far face, so light from behind reached the floor and the wall end between a leaf and
    the near face, and drew a bright frame round a shut door. `proxyGeometry` takes the depth of a
    core along each axis, for a core 15 cm inside is more than a door is thick.
  - **The leaves hang 5 mm low.** The head of an outer plank is as high as the wall, and the two
    would lie in one plane.
  - **A door on the screen is 4 draws, not 2,** for a leaf has two materials, and 4 more in the depth
    pass ([ADR 0007](../adr/0007-the-picture-budget.md)).
  - `scene/doors.ts` draws them: `leafStandings` for the leaves, loaded by `buildPieces`, and
    `createDoorView` for all that moves. A piece that is drawn now gives the entity that it hangs
    from (`place`), `createProxy` makes one proxy, and `buildRoom` gives `doors`.
  - `Posed` has `atDoor`, from `workOf`.
  - `__mastema.doors()` gives `share` as how far the leaves are drawn back: 0 shut, 1 open.
  - **The browser test of the floor before the door says little,** for his torch lights that spot
    too: the level goes from 0.81 to 1 and the picture by 19 % as the door opens.
  - **Seen in the pictures and left:** the shadow comes and goes at once while the leaves still slide
    (default 35), so for a quarter of a second a half-open door throws a whole shadow; from behind,
    `Interact` is a small movement of the arms; his hand does not reach the door, which he may work
    from 1.5 m; and the faint edges of the sight cone lie past a shut door, as they do past a wall.

### 17b. Doors in the ear (after 17a and 16a, alongside 16b; about 1.5 h; no version)

- **Files:** `apps/game/src/audio/{sounds,synth}.ts`, `apps/game/src/feel/index.ts`,
  `apps/game/test/{feel,audio}.test.ts`, `e2e/{sounds,doors}.spec.ts`, `README.md`.
- **Do:** default 38.
  - `doorOpen`: a click of iron, then 0.25 s of wood that rumbles. `doorShut`: the rumble, then a
    dull knock. Layers in `SOUNDS` (`audio/sounds.ts:73`), as every sound is made.
  - `SOUND_OF.opened` and `SOUND_OF.shut` (`feel/index.ts:65`) name them.
  - `reachOf` (`feel/index.ts:170`) gives `combat.door.noise` for both, as it gives the noise of a
    work at a light: the hand's own noise is gone on the tick on which the work is done.
  - Heard from where the worker stands (`event.at`), by `placeSound` and so by the way of the sound;
    the player's own always. So the ear learns of a door only what the noise rule lets through: one
    that opens beyond the reach of its noise, or behind too many shut doors, is silent, though the
    picture shows it if it is on the screen (default 32).
- **Port:** nothing.
- **Tests:** `a door is heard as far as its work carries, from where the worker stands`; `the
  player's own door is always heard`; `a door that another opens beyond a shut door is heard only as
  its way allows` (with a world that has `sound`); the rows of `doorOpen` and `doorShut` in
  `e2e/sounds.spec.ts`; in `e2e/doors.spec.ts`: `the door is heard when it opens`
  (`__mastema.sounds()`).
- **Verify:** `make check`; `make e2e`; then ask for a listener: the files are in
  `test-results/sounds/`.
- **Not here:** no sound for a door that is refused beyond `refused`, which is there.
- **As built (2026-12-26):**
  - As planned, with what follows. Nothing in `packages/` or `content/` changed, `RULES_VERSION` did not move and `make fights-update` changed no file.
  - **Three sounds, not two** (default 38). An enemy who opens a door behind the player has to be told from the player himself, and nothing else would do it: a sound leans only left or right, and within 3 m it is at its loudest. So `opened` by another is `doorForced`: a blow on the iron, two rough jerks and a rattle. No brain shuts a door, so shutting has one sound.
  - A row of `SOUND_OF` is now given the listener, to know whose hand it was.
  - **Muffled is the way, not the sound.** A shut door on the way makes it longer, so fainter or not heard. There is no filter.
  - **The door is heard as the work left it,** for the sound is placed on the tick on which it changed. An opening passes its own doorway freely, though the simulation heard the work through the shut door until then. A shutting is muffled by the door itself for one on the far side: today only the player shuts, and he always hears his own.
  - **The thud of `doorShut` is at 0.25 s in code,** which is `door.slide`. `e2e/sounds.spec.ts` holds the two together. A slide changed in the debug panel does not move the thud.
  - **By numbers** (peak, length, brightness): `doorOpen` 0.41, 0.36 s, 567 Hz; `doorShut` 0.71, 0.52 s, 573 Hz; `doorForced` 0.57, 0.55 s, 1,813 Hz. All three are over before the next work at a door can be done (0.75 s). Every sound is still told from every other in two ways. Nobody has listened yet.
  - `audio/synth.ts` did not have to change.

### 17c. Doors in the dungeon (after 16b and 17b; about 1 h; no version)

- **Files:** `content/dungeons/catacombs.json`, `tests/dungeons.test.ts`, `e2e/dungeon.spec.ts`,
  `apps/game/src/debug/shots.ts` if slice 14 gave the dungeon a shot, whatever slice 14 keeps of
  hashes of a dungeon, `docs/milestones/m4.md` (as built), `docs/roadmap.md`, `BACKLOG.md`,
  `README.md`.
- **Do:** `"doors": { "into": ["side", "exit"] }`. No code. Record the digest of
  `tests/dungeons.test.ts:178` again: the kind changed, the generator did not. After a change of
  content alone, kept hashes are recorded again without a new version.
- **Port:** nothing.
- **Tests:** over the seeds 0 to 999: `have a shut door in every doorway into a side room or the
  exit room, and none elsewhere`, with the tally printed (3 to 5 are expected); the rules of 15a,
  which already hold for every doorway; slice 14's proof, untouched, for it builds the paths
  without doors. Browser: `dungeon=1 has doors, and all are shut`.
- **Verify:** `make check`, the thousand still under 90 s, and the line `dungeon 1` of the cost
  check before and after, under 1,000 µs. `make e2e ARGS=e2e/dungeon.spec.ts`. `make difficulty`:
  the same five lines, for no kind fights in a dungeon. In Chrome, `?dungeon=1` and `?dungeon=2`:
  find a side room, open its door, walk in, shut it behind you, press `R`.
- **As built (2026-12-26):**
  - **3 to 8 doors a dungeon,** mostly 4. Over the seeds 0 to 999: 3 in 201, 4 in 365, 5 in 299, 6 in 120, 7 in 14 and 8 in 1. The plan had guessed 3 to 5: a room that a loop joins as well has a door there too.
  - **`content.ts`** says `as DungeonKind`, for the compiler reads the parts as plain strings.
  - **The Warrior who walks to the exit** (`apps/game/test/walker.ts`) opens each shut door before him with his hand. He gets there in the seeds 1 to 20.
  - `make difficulty` was not needed: no kind fights in a dungeon.

## 5. Starting numbers

All in `content/`, each with its unit and bounds in its schema. They are where to start: step 5
tunes nothing, and M3's tuning owns the feel of a fight.

| Number | Home | Start | Why |
|---|---|---|---|
| `combat.door.seconds` | `content/combat/rules.json` | 0.5 s | A little under putting a torch out (0.6 s): long enough to be caught at it. |
| `combat.door.noise` | the same | 6 m | As a walk. A torch put out is 4 m, a throw 8 m. |
| `senses.door.muffles` | `content/senses/rules.json` | 10 m | A walk (7.8 m to a goblin) is never heard through a shut door, a run (15.6 m) from 5.6 m of way, a fight (26 m) from 16 m. |
| `door.slide` | `content/feel/standard.json` | 0.25 s | Half the work: the leaves rest before he is through. |
| `doors.into` | `content/dungeons/catacombs.json` | `[]`, and `["side", "exit"]` in 17c | 3 to 5 doors, none on the way between main rooms. |
| Doorways and areas of a room, at most | `contracts/schemas/room.schema.json` | 64 each | A flip then costs 134 µs at most; a dungeon has some 20. |

Two numbers are constants of the code, beside their like: how far ahead a brain looks for a door
on its leg, 3 m, in `brain/doors.ts` (as `AHEAD` in `brain/steer.ts:10`); and how near a door's box
a stuck arrow counts as stuck in it, 4 cm, twice the `CLEAR` of `projectiles/`.

## 6. To look at again when the slices before are in

Line numbers in this plan are those of `936e6c4`. Slices 8 to 11 change `hand.ts`, `actions.ts`,
`sweep.ts`, `sim.ts`, `hash.ts` and the feel table: find each place again by its name.

- **Slice 8, falls** (`feat/m4-falls`: the action `fall`, `Fighter.fall`, `sim.bottom`, the events
  `fell` and `landed`).
  - One who falls is not `free`, so no work at a door begins in the air. Check that the test of
    `act` (`actions.ts:421`) still says so.
  - In the way of shutting: one who falls counts by where it will land (`fall.onto`), not only by
    where it is, or it lands inside a shut door.
  - A door's top is ground while it is shut. One who stood on it falls when it opens: slice 8's
    rule does that through `ground`, with no line here. Add the test `one who stands on a door falls
    when it opens`.
  - The feel table has the rows `fell` and `landed` by then: `opened` and `shut` go beside them.
- **Slice 9, heights** (`feat/m4-heights`). If the hand has a reach in height by then, the handle
  must be within it for a body on the door's floor: it lies at the height of the eyes. `shakeLoose`
  lets an arrow down as that slice's `fall` does, to `sim.bottom` at the least.
- **Slice 10, floors over floors.** A waypoint then has a height. `DoorQuery.before` asks on a
  level move, as `sweep` does, so give it the leg at the body's own height and check a door at the
  head of a stair. If the path grids are built for each floor, they are still built without doors.
- **Slice 11, edges.** `clearance` then asks `ground` of `view.world`: the brain's world answers
  with the doors as it believes them. A door's top is as the top of the wall beside it, 3 m up and
  level with the floor of the next storey: where a body can get onto that wall it can stand on a
  shut door, and it falls when the door opens (slice 8). Check that no brain takes the foot of a
  shut door for an edge, and none walks out onto a door's top.
- **Slice 14, the proof and `?dungeon=`.** The rules of 15a join the module of room rules that it
  made. `?dungeon=` must hand the generated room's `areas` and `doorways` to `setupOf` as a room of
  content is handed. The cost check's `dungeon 1` is the line that 17c compares. If slice 14 moved
  `tick-cost.test.ts` or the cost file, the second line of 15b goes where the first is.
- **Slices 12 and 13, as built.** Every plug of a −x or −z socket is one box today, and 15a tests
  it. `Join.at` lies on the border between the two templates; the doorway's box of 15a lies beside
  it, in the full wall, 0.1 m in.
- **After step 5.** Slice 18's handmade templates: a plug of several boxes or with a piece breaks
  the rule "the door is the plug's box"; then a socket states its door's box itself. Slice 19, rooms
  over rooms: areas then need their true heights, and the near grid of the areas knows no height,
  so each one found is still tested. Slice 20, filling: a group behind a door hears the fight and
  comes through it, as the fight `doors` shows; measure its kinds with doors in them. Slice 21,
  drawing by room: the areas are the rooms to draw by.

## 7. Verification

**The gates of every slice,** in this order where they apply:

1. `make contracts` after a change of a schema; then `git status --short contracts/src/generated`
   is clean once committed (`make check` runs the same check).
2. `make assets` after a change under `tools/assets/` (17a only); commit `assets/` with it.
3. Raise `RULES_VERSION`, then `make fights-update` (15c, 16a, 16b). Never `DUEL=changed`: if it
   asks for that, the duel moved and the slice is wrong.
4. `make check`: format, lint, types, contracts, tests with coverage of 90 % of `packages/*/src`,
   `check:cost`, the browser tests. `make check-no-browser` while working.
5. `make difficulty` before and after a slice that changes `content/` or `packages/sim`; both sets
   of five lines go into the pull request.
6. `make e2e ARGS=e2e/doors.spec.ts`, `make e2e ARGS=e2e/replay.spec.ts`, `make gallery` (17a on).

**Three proofs that the duel and the kept fights did not move,** asked of 15b, 15c, 16a and 16b:

- `make difficulty` prints one goblin 1,611 of 2,000, and the other four lines as before.
- After `make fights-update`, `git diff e2e/fights apps/game/test/kept` has no changed line under
  `checkpoints`, `commands` or `ticks` of `duel-1`, `duel-2`, `catacomb`, `group`, `archer` or the
  twelve catacombs: only `rulesVersion` and the new numbers of the rules.
- The tests `a run without doorways has the world that it was given` and `a run without doorways
  hashes as it did` pass, and the pin of `average-player.json` is untouched.

**By hand, in Chrome, when all eight are in:** `?room=doors`: open and shut the door with `F`; it
does not shut on you; the brazier's light and the door's shadow follow it at once; run before the
shut door and the goblin comes and opens it; shut it in its face and it opens it again; the door
is heard, and fainter when the goblin works it from the far side. `?fight=doors`: the second
goblin comes through the door. `?dungeon=1`: side rooms and the exit room have doors. `?room=duel`
and `?room=catacomb`: nothing has changed.

**Done means:** the eight pull requests are merged, each with its lines of `make difficulty` and
`check:cost`; `m4.md` has "As built" for each and the decisions of section 2 with the user's word
on them; ADR 0011 is written; the glossary, `CLAUDE.md`, `README.md` and `BACKLOG.md` say what
section 9 lists; and step 6 (slice 18) can place a door by writing a doorway.

## 8. Risks and fallbacks

- **The duel moves.** Then the slice is wrong: stop. The three proofs above catch it.
- **The world with doors costs more than reckoned.** The line `twelve door rooms` shows it in 15b.
  Then the doors' answer begins with one test against the box about all doors, before the near
  grid. A run without doors cannot be touched by it either way.
- **A list with gaps is slow, or lint minds the wider type.** Write `undefined` into the list and
  never `delete`. If it still costs, the makers get a mask instead: one more branch for each box
  found, and then the twelve catacombs must be measured before and after.
- **A route never goes round a shut door.** By design: a brain opens it. It becomes wrong on the
  day a door can be locked, and ADR 0011 says what that needs.
- **A brain stands at a door that it cannot work,** because something stands before the handle. The
  test `every door can be worked from both sides by every body` of 15a (a free place within reach
  of each handle, with a line to it) keeps content from making one. If a fight still makes one,
  count the refusals in `sim.doors`, which is hashed only where there are doors, never in `Mind`.
- **Sound is straight from doorway to doorway.** In a room with a bend it takes the corner short,
  so it carries a little too far there, never less than the straight way. If that is heard, a room
  with a bend is written as two areas with a doorway without a door between.
- **Areas are one more thing to get wrong by hand.** The rules of 15a hold them: no overlap, all
  joined, every doorway between two.
- **A door of 3.3 m that slides reads oddly.** Only the picture changes then: a lintel and a lower
  leaf, or hinges, with the box as it is. Look at it in `?room=doors` before 17c.
- **The picture tells the player of a door that his character cannot see** (default 32). The
  backlog has the other way; the beliefs of 16b are kept for the player's character too, so that
  way needs no new rule.
- **The dead lie in a shut door and show through the leaves.** Rare and ugly. The backlog has the
  wedge.
- **The kept fight `doors` does not happen** for any seed that the recorder tries: move the two
  goblins of `content/fights/doors.json`, never the room, which 17a's pictures stand on.
- **"Door" is already a word of the code:** the one file through which a brain sees the simulation
  (`DOOR_READS`, `BRAIN_DOOR` in `tests/architecture.test.ts`), and "the one door to content". The
  names stay. The glossary says which is which, and `brain/doors.ts` is about real doors.
- **The slices before move the ground.** Section 6. And step 5 waits for the verdicts (decision
  E), so "Check again" of `m4.md` comes first.
- **Assets:** 15 of 20 MB, and the leaf adds some 50 KB. Nothing is downloaded.

## 9. Words, rules for agents, backlog

### Glossary (`docs/glossary.md`)

| Term | Meaning |
|---|---|
| **Doorway** (widened) | A gap in a wall that a room states: its box and the two areas that it joins. In a dungeon, the middle 2 m of a cell's side where two templates are joined. |
| **Door** | What fills a doorway while it is shut: the doorway's own box, there or not. It is open or shut and nothing between. Not the "one door" of the architecture tests, which is a file. |
| **Leaf** | One of the two halves of a door as it is drawn. It has no box. |
| **Handle** | The point where a hand works a door: the middle of the door, on the worker's side, at the height of its eyes. |
| **In the way** | What keeps a door from shutting: a living body, a torch on the floor or in the air. The refusal is `blocked`. |
| **Area** | A room to the ear: a box that a room states. A sound goes straight within one and through doorways between two. |
| **Way of a sound** | Its length in metres from where it is made to an ear: never less than the straight way. |
| **Muffle** | The metres that a shut door adds to the way of a sound. |
| **Belief** (of a door) | Whether a character takes a door to be shut: as it stood at the start, until it sees otherwise. |

### Lines for `CLAUDE.md`

Simulation:
- A door is the box of its doorway, there while it is shut. Only `doors.ts` changes one, only a
  hand's work asks for it, and it opens or shuts in the actions, before anyone moves.
- No list of boxes, no path grid and no body of Jolt holds a door (ADR 0011). `createSim` wraps the
  world that it is given, so ask `sim.world` and never the world that the game made.
- A door does not shut on a living body or a torch (`blocked`). The dead and arrows do not hold it.
- The hand of a character that a brain commands finds no work at an open door: no brain shuts one.
- Only `senses/doors.ts` decides what one knows of a door. A brain's `view.world` has the doors as
  it believes them, and its routes know none.
- A sound goes by areas and doorways (`sound.ts`), never a shorter way than the straight one:
  `isBeyond` rests on that. A place without doorways is one room to the ear.
- `hashSim` takes the doors only where a run has doorways, and no record of a fight has a key for
  them. So a change of the doors leaves every checkpoint of `e2e/fights/` but those of `doors.json`
  as it is: if one moves, stop.

Contracts and content:
- A room states its `doorways` and `areas`. A doorway's box overlaps the walls beside it and the
  floor by 5 cm or more, and every body can work its door from both sides.
- In a dungeon a doorway is the plug of the join's −x or −z socket, so such a plug is one box.
  Which doorways have a door is `doors.into` of the kind.

The game:
- The picture reads a door through `doorOf` and draws it as it is (`scene/doors.ts`). Its shadow
  proxy is there exactly while it is shut.
- `door-leaf` is never a piece of a room or a template: there it would be solid.

### `BACKLOG.md`, all `[new]`

- [new] **Kinds of doors** in `content/doors/`: when a lock or a second look comes.
- [new] **One that flees shuts the door behind it.** Then a command must say what the hand shall
  do, and the rule that no brain shuts a door falls.
- [new] **A flanker takes the other way round,** through a second doorway.
- [new] **A search by rooms first,** over the areas and doorways that the simulation now has, if a
  far route is dear.
- [new] **A door drawn as the player's character last saw it.** His belief is kept already.
- [new] **What lies in a doorway wedges the door:** the dead, a thing on the floor.
- [new] **A door with a lintel and hinges** in the handmade rooms.
- [new] **A sound that seems to come from the doorway** that it came through.
- [new] **Listening at a door:** a brain, or the player, learns of a door or of what is behind it by
  ear.
- [new] **The overlay shows what a brain believes of the doors.**
- [new] **A door that opens or shuts by a hand unseen is a sign,** as a light that is not as it
  was: one who sees it grows suspicious at the door.

Notes on two items that are there: **Locks and keys** (a locked door must close cells of the path
grids or be asked in the search, ADR 0011; `door` gets a fourth value). **Doors that can be
destroyed** (a broken door is one that stays open and takes no more work: one flag beside `shut`,
and the paths need nothing).

Remove nothing yet: "Random dungeons" goes at the end of M4, as `m4.md` says.
