# 8. Ways round walls come from our own grid

Date: 2026-12-24. Status: **accepted on trial** by the user the same day (decision C of [M3](../milestones/m3.md)): it is judged when goblins walk these paths in a fight.

## Context

A brain goes straight and steers round what is just ahead. To flank and to flee, goblins need ways round tombs and piers. The roadmap names Recast Navigation. A way must be the same in tests, in the game and in a replay.

## Options

1. **A grid of our own in `packages/sim`,** behind `PathQuery`. Plain arithmetic, so it replays like the rest, and `FakeWorld` needs no stand-in for it. It knows only upright boxes on one floor.
2. **Recast Navigation.** It builds a navigation mesh and handles slopes and several floors. It is a WebAssembly package, and the tests would need a fake that agrees with it. It is not installed, and its size and speed were not measured.
3. **No paths in M3.** Goblins would stick at tombs when they flank or flee.

## Decision

Option 1. How it finds a way is in [ai](../design/ai.md#ways-round-walls). ADR 0004 took movement from Jolt for the same reason: what the rules ask of the world must be exact and the same everywhere.

## What it guarantees

- **No leg is stopped** by the sweep that moves a character, nor by an edge, in the direction in which it is walked. At one height, a step between two free cells stays at least 2 cm clear for every radius of 0.3 m or more, and so does a straight run of them. Every other step of the grid, and every leg that cuts across cells, is walked by the movement's own rule before it is taken. One leg is not: the first from a place where the body cannot stand, for nothing can be swept from there.
- **A way back is the way there,** reversed. But to a place that hangs on a rim it ends short, and from such a place it starts.
- **A wider body never finds a cheaper way over the cells.** The length after pulling straight may still differ: over 5,000 pairs in the catacomb a brute's way was the shorter one in 305, by up to 6 %.
- **A passage along x or z is found** when it is at least twice the radius and 0.35 m wide: 0.95 m for a goblin, 1.15 m for the Warrior, 1.45 m for a brute. Narrower or slanted gaps may be missed. The level generator of M4 should keep to these widths.
- **Pockets.** A gap between corners can leave a free cell that no step leads to, though the body can walk out. They are found when the grid is built. A place where nobody can stand never meets one, and a place in one takes a cell that leads on where it must. The catacomb has one, for the brute.

## Measurements

`tests/paths-catacomb.test.ts` prints the size and the cost:

    docker compose run --build --rm dev npx vitest run tests/paths-catacomb.test.ts

Machine: Apple M5 Max, in the arm64 container (Node 26.15.1), on 2026-12-24, with other work running. CI and Chromium were not measured. `make check` runs the test under coverage, where it prints some five times these figures.

In the catacomb (211 boxes) a grid has **7,600 cells** and is built in a few milliseconds at most. For a goblin, 1,000 questions between random places, each the fastest of 3 after a warm-up:

| Microseconds a question | Seven runs |
|---|---|
| Median | 55 to 81 |
| 99th of 100 | 119 to 188 |
| The dearest | 150 to 291 |

All four sizes of M3 (0.3, 0.4, 0.45 and 0.55 m) find a way between any two of 1,000 pairs of free places, and from one cell to every free cell of the floor.

**The cost is above what the plan hoped for,** a tenth of the tick's limit of 1,000 µs, in the dearest questions. A brain asks at most twice a second, so it shows only when several ask on one tick.

- Most of it is the sweep, which looks at every box: 7 to 8 µs each, 7 a question on average and some 20 at worst. The grid for sweeps that ADR 0004 expects for M4 would lower it.
- **Wider cells do not help.** With cells of 0.5 m the median was 58 µs and the dearest 199 µs, for the sweeps stay. Free cells were cut off at all four sizes, and a step between cells was no longer sure to be clear. So the cells stay at 0.25 m.
- **The line is pulled only at its bends.** A first version, which tried every cell and swept more at the ends, took a median of 317 µs and 773 µs at worst. Ways are now 1.1 % longer over 3,000 questions, and the worst one 11 %.

## A question pays for what it searches (M4)

Added 2026-12-26. Every route is the route it was, to the last bit: the paths of before are kept in `packages/sim/test/reference/` as the measure, and `paths/measure.test.ts` and `tests/paths-twelve.test.ts` hold the two together.

- **The search clears nothing.** It counts its questions and marks a cell with the count. What an earlier question left in a cell is then lower, and counts for nothing.
- **A place where nobody can stand** takes the nearest free cell of all. It is looked for ring by ring outward from the place, until no cell further out can be as near. Before, every cell of the grid was looked at.
- **The free cells** are filled from the boxes that the near grid finds about each piece of 2 m by 2 m.

`tests/paths-twelve.test.ts` holds that the same two places cost at most 1.5 times as much in the twelve catacombs (2,544 boxes, 73,124 cells) as in one. Before and after, run right after each other, seven times, on 2026-12-26 in the arm64 container, with other work running:

| Goblin, two radii built | Twelve catacombs, 91 × 51 m | 45 catacombs, 113 × 147 m |
|---|---|---|
| A way round a tomb | 20 → 10 µs | 28 → 14 µs |
| A way to a place in a tomb | 1,320 → 10 µs | 4,500 → 16 µs |
| 1,000 random questions, median | 55 → 16 µs | 80 → 29 µs |
| 99th of 100 | 2,810 → 63 µs | 11,600 → 146 µs |
| The dearest | 2,940 → 96 µs | 12,300 → 236 µs |
| To build the grids | 44 → 43 ms | 176 → 173 ms |

- **Building did not get faster.** The grids were filled box by box already. Most of a build in these places is the search for pockets, which sweeps from the cells of every part but the largest: 39 of 47 ms in the twelve, which are closed rooms. With four radii the twelve build in 80 ms and the 45 in 330 ms.
- **Memory.** A grid holds 132 bytes a cell, 96 of them the heap of the search, and 5 more for each radius. That is 10 MB in the twelve with two radii, and about 40 MB for 120 × 140 m.

## Floors (M4, slice 10)

Added 2026-12-26. Stairs, galleries and pits need no second library: a cell holds every height at which a body can stand, and two cells are neighbours where the movement goes from one to the other. How it works is in [ai](../design/ai.md#ways-round-walls).

- **In a flat room** every route is the route it was, to the last bit, against the same measure (`paths/measure.test.ts`, `tests/paths-twelve.test.ts`). A room with a heap that a body steps onto is not flat: a way may now go over the heap.
- **A route is walked.** Over random terraces with stairs, every way found is walked in a run by the commands of a player (`paths/floors.test.ts`). In the catacomb and in `heights`, every body of the game finds a way from every place where it can stand to every other (`tests/paths-heights.test.ts`).
- **A leg over more than one height** is not sampled every 0.125 m, as was planned. The ground is the same between the borders of two boxes, so it is asked once between each two that the line crosses. No edge is too narrow to be seen.

Measured before and after on 2026-12-26, one right after the other, in the arm64 container with other work running: five characters (four radii), 1,000 questions of a goblin between random places, each the fastest of 3. "Dungeon" is a made-up place of the plan's size, 86 × 82 m with 1,145 boxes of the templates on four storeys: the generator does not exist yet.

| | Cells | Nodes | To build the grids | Median | 99th of 100 | The dearest | Memory |
|---|---|---|---|---|---|---|---|
| Catacomb | 7,600 | 9,753 | 4 → 38 ms | 14 → 62 µs | 108 → 312 µs | 146 → 360 µs | 1.2 → 1.8 MB |
| `heights` | 7,680 | 9,774 | 3 → 70 ms | 10 → 46 µs | 137 → 378 µs | 223 → 574 µs | 1.2 → 1.8 MB |
| Twelve catacombs | 74,256 | 99,964 | 82 → 592 ms | 18 → 47 µs | 138 → 355 µs | 637 → 1,482 µs | 11 → 18 MB |
| Dungeon | 112,832 | 145,026 | 40 → 543 ms | 589 → 1,006 µs | 17 → 21 ms | 31 → 36 ms | 17 → 27 MB |

With the two radii of its fight the twelve build in about 0.2 s, some five times what they did.

- **What costs.** A question walks where it swept: it asks the ground as well. A build finds out for each step near an edge or a low box whether it can be walked, and the tops of walls are nodes too.
- **What is saved.** Tiles of 2 m that are level all over are walked at once. A step that one box holds is not walked. A node is paid for only where a cell has a second height.
- **The bound of 300 µs is missed** by the dearest questions, far above it in the dungeon, where it was missed before: a long way is a search over much of the grid. Questions within 16 m in the dungeon take a median of 149 µs, and the 99th of 100 takes 9 ms.
- **Memory.** 20 bytes a node, 6 more for each radius, and 140 for the scratch of a question, 96 of them the heap.

## Mends after a review (M4)

Added 2026-12-26. These change routes, so the rules version went up, and the measure of the building in `test/reference/floor-*.ts` builds by the same new rules, written out again. The flat measure did not change: a flat room answers as before.

- **A step that one box holds** is taken unwalked only where neither cell has a higher node on it. A tread that stands on the floor's own box was linked to the floor without a walk.
- **No node within 5 cm of a drop.** A body passes a waypoint within 5 cm, so one that lay on the rim of a pit or on the side line of a stair left the body just outside, where it paced or crept for minutes. It is worked out once for all radii, with the levels, so no step is walked for it.
- **And a waypoint is passed only when the body can go on** ([ai](../design/ai.md#ways-round-walls)). The margin alone did not do: beside a stair, 4 cm from a node, a tread that was a step up is a wall once the body is off the tread.
- **A goal on a rim** ends the way at the node before it: the last leg was checked from the goal and then walked the other way.
- **The open floor** is told by the nodes on ground and on top of nothing, not by size. In a dungeon the largest part was the empty space outside the rooms, 45,000 of 70,000 nodes. In a place with no floor box at all, the tops of boxes count as its floor.

**Held by walking.** `paths/walking.test.ts` follows routes as a brain does, over random terraces, pits, rims, galleries and walls, at every offset to the cells, with all four radii: none stands still for 3 s, takes over three times as long as the way is long, or falls. Over 14,400 such routes on 2026-12-26 the longest took 1.6 times. Before the mends, of 8,106, 37 stood still, 35 never came and 12 more took over three times as long.

**Building** costs the same or up to a quarter more, the best of 15 runs, old and new in turns in one process, on a busy arm64 machine:

| Milliseconds to build | One radius | Four radii |
|---|---|---|
| Catacomb | 4.2 → 5.2 | 14 → 16 |
| `heights` | 12 → 13 | 45 → 46 |
| Twelve catacombs | 53 → 63 | 182 → 200 |
| Dungeon of seed 10 | 38 → 40 | 145 → 141 |
| Dungeon of seed 11 | 44 → 44 | 159 → 156 |

## A thousand dungeons (M4, slice 14)

Added 2026-12-26. `check:dungeons` (`tests/proof/`) asks the paths about the dungeons of the seeds 0 to 999: the Warrior gets from the mark `start` to every other mark and back, all five bodies do in the seeds 0 to 99, and the rooms of the seeds 0 to 19 hold the rules of a room. No seed failed. It runs outside coverage, in ten files side by side, each test under 90 s. It takes about 30 s on the Mac with 16 cores, and 150 s held to 4 cores while other work ran.

## Doors

The grids are built with every door open and never change, so a route goes through every doorway ([ADR 0011](0011-doors.md)).

## Building made quick (M4, slice 10)

Added 2026-12-26. The floors made building the grids 5 to 20 times slower, and slice 14 builds them for a thousand dungeons. Every node, link, part and shut part is as it was, to the last bit: the building of before is kept in `packages/sim/test/reference/floor-*.ts` as the measure (`paths/building.test.ts`, `tests/paths-building.test.ts`).

- **Level floor asks nothing.** Between nodes that are level ground at one height the movement goes. Where both are the only node of their cell, as almost everywhere, one pass links all eight steps. Elsewhere the walk is still asked, at edges, treads and low boxes, but for a step that one box holds.
- **The pockets** are looked for only from a node with something larger about it. Most nodes of a floor have nothing but their own part for 3 cells around.
- **No call and no list for each cell** where one loop does.
- **The heap** of a search has room for one step between the two nodes of each linked pair, not eight for each node. A step is taken at most once between two nodes, for the one that is done with is not looked at again.

One radius (the Warrior) and four, 15 runs each, old and new in turns in one process, in the arm64 container with other work running. A dungeon is one of `?dungeon=<seed>` with the templates of today.

| Milliseconds to build | One radius | Four radii |
|---|---|---|
| Catacomb | 5.2 → 2.7 | 16 → 8 |
| `heights` | 6.4 → 5.5 | 21 → 20 |
| Twelve catacombs | 59 → 27 | 206 → 95 |
| Dungeon of seed 10 (about 53,000 cells) | 32 → 17 | 113 → 64 |
| Dungeon of seed 11 (about 96,000 cells) | 43 → 25 | 146 → 79 |

- **What is left** is mostly the walks of stairs, two for each step near a tread. That is why `heights` gained least.
- **Memory.** A dungeon of about 53,000 cells and four radii holds 9 MB where it held 13, the twelve 11 MB for 18.

## A fire by height (M4, slice 10)

A fire closes a node, and bars a straight leg, only where it reaches a body whose feet are at that height, by the rule of `fires.ts` that says whom it burns. A leg over more than one height is looked at stretch by stretch. In a flat room nothing changes.

## What a long question costs

A search goes over the cells by the straight distance to the goal, which sees no wall. A way that goes round through passages is found only after most of what can be reached has been searched, at 0.1 to 0.2 µs a node. In the dungeons of today that is 1 to 2 ms from the entrance to the farthest room. In the made-up place above, of 145,000 nodes on four storeys, it was 30 ms.

The search by rooms first, planned with the doors (step 5), would bound it: a graph of rooms and doorways finds the rooms to go by, and the grid is searched only as far as the next doorway or two. Its cost is then that of a room, not of the dungeon.

## When to look at Recast again

- A route that a body cannot walk.
- A question over 300 µs in a real dungeon: see the figures above. A search by rooms first (step 5) comes before a mesh.
- Slopes, or walls that are not square to the axes.
- Passages narrower than those above that a level needs.
