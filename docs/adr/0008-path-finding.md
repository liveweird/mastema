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

- **No leg is stopped** by the sweep that moves a character. A step between two free cells stays at least 2 cm clear for every radius of 0.3 m or more, and so does a straight run of them. Every leg that cuts across cells is swept before it is taken. One leg is not: the first from a place where the body cannot stand, for nothing can be swept from there.
- **A way back is the way there,** reversed.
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

## Doors

The grids are built with every door open and never change, so a route goes through every doorway ([ADR 0011](0011-doors.md)).

## When to look at Recast again

- Stairs, galleries or pits (M4): one grid has one floor.
- Slopes, or walls that are not square to the axes.
- Rooms so large that the grid or a search costs too much, with a grid for the sweeps in place.
- Passages narrower than those above that a level needs.
