# 11. A door is a box that the package puts into the world itself

Date: 2026-12-26. Status: **accepted** with [the plan of doors and sound](../milestones/m4-doors.md) (defaults 16, 17, 20 and 26). The world with doors is built (slice 15b) and so are the ways of sound (26, slice 16a). So is what a brain knows of a door (20, slice 16b): each brain's world is the walls and the doors as that one believes them, and a `DoorQuery` tells it which of those is on its way.

## Context

A door comes and goes during a run. Nothing else did then (a barrel or a crate that has burnt out does now, [ADR 0014](0014-what-burns-away.md)): the boxes of a world are fixed when it is made, the path grids are built once, Jolt holds static bodies, and a sound goes straight through every wall. A shut door has to stop walking, arrows, sight and light, the same in tests, in the game and in a replay, and a run without doors has to stay as it was.

## Decision

A door is the box of its doorway, there while it is shut and gone while it is open.

1. **No world holds a door** (default 16). `createSim` wraps the world that it is given (`withDoors`, `packages/sim/src/doors.ts`). The doors' part of every answer is the package's own arithmetic, over a near grid of the doorways alone, in which an open door is a gap in the list. So it is the same code over `FakeWorld` and over Jolt, a restart on the same world and a replay need nothing, and a run without a doorway gets the very world that was given. Each question is the walls' answer and the doors' together: of the two, the first counts, and the wall on a tie. To the last bit it is a world of the walls followed by the shut doors. The one exception is a body that starts inside a wall and a door at once, which gets the way out of the wall, for the walls' world does not say how deep it is. No run can hold such a body.
2. **The path grids are built with every door open and never change** (default 17). A route goes through every doorway, for a brain can open every door. A flip then costs the grids nothing.
3. **A brain's world has the doors as it believes them** (default 20). Its routes do not know doors. So steering, being cornered and roaming take a door that it believes shut for a wall, and never read what is true.
4. **Sound goes by areas and doorways, not by the path grid** (default 26): straight within an area, from one area to another through the doorways, and never shorter than the straight way. So `isBeyond` stays right. A shut door adds to the way. The ways between all doorways are a table (`packages/sim/src/sound.ts`), made once and worked out again, without new memory, when a door changes.

**Fire** (2027-01-01, M8). A wooden door is also a thing that burns. While it burns it is a wall to every body and no wall to light, so there is a third list, `opaque`: `live` without the doors that burn. `sim.lightWorld` is the walls with that list, and only light and the sight of a flame ask it. A door that has burnt through is an open one for good: `flipDoor` throws for it. Only `door-fire.ts` lets fire change a door.

## Options that were not taken

- **Doors in the list of boxes behind a mask, and Jolt bodies added and removed.** Two places would have to agree, and every question about a wall would pay for the mask.
- **Closing the cells of a shut door in the path grids.** The parts of one radius alone would cost 1.7 ms and 2.2 MB made in the tick.
- **A search on the path grid for each sound,** at 16 to 96 µs a pair.

## Measurements

Reckoned before the work, on 2026-12-26, in the `dev` container on a busy machine; the fastest of 15 to 30 runs:

| What | Cost |
|---|---|
| A line of sight that also asks 4, 32, 64 doors, through the doors' own near grid | 23 to 37, 22 to 70, 25 to 92 ns |
| The same by a plain loop over the doors | 27, 74 to 100, 126 to 166 ns |
| A move of one tick that also asks the doors | 31 to 37 ns |
| All pairs of sound ways among 16, 32, 64, 128 doorways | 4, 18, 134, 940 µs |
| The parts of a path grid of 276,000 cells, for one radius (`partsOf`, without pockets) | 1.7 ms, and two arrays of 1.1 MB |

Measured on the world as built, the same day: a tick of the fight in the twelve catacombs, with shut doors hung high overhead, so that they are asked about as any door and the run is the same to the last place. The fastest of 15 runs, twice:

| Doors | A tick |
|---|---|
| None | 204 and 208 µs |
| 4, all in the first copy | 217 and 218 µs |
| 32, about three in each copy | 211 and 212 µs |

So doors cost about 5 to 13 µs a tick, less than reckoned. What they cost depends on where they stand: a question far from all of them is put to the outermost cells of their grid. `check:cost` times twelve copies of the room `doors`, 25 characters and 12 shut doors, at 137 to 146 µs a tick, against the 1,000 µs of decision 6.

Measured on the sound as built (2026-12-26), in the `dev` container on a busy machine, the fastest of 300 to 2,000 runs, on dungeons of the kind `catacombs` with doors into the side rooms and the exit. Over 1,000 seeds a dungeon has 14 to 29 doorways, 20 in the middle one:

| Areas and doorways | Building the table and its grid | A flip | One way of a sound |
|---|---|---|---|
| 20 and 20 | 31 µs | 9 µs | 45 ns in one area, 69 ns across the dungeon |
| 28 and 29 | 59 µs | 26 µs | 49 ns in one area, 81 ns across the dungeon |

A tick of the fights of `check:cost`, with and without the sound handed to the world, four turns each in alternation, the fastest of each: the twelve door rooms 166 µs without and 137 µs with, the twelve catacombs, which ask none of it, 238 and 240 µs. The door rooms are not the same fight both ways, for fewer hear through a shut door, so this shows only that the sound costs no more than it saves there.

## What a lock will need

A route goes through every doorway, which is right only while every door can be opened. A locked door has to close the cells of its doorway in the path grids, or the search has to ask about it.
